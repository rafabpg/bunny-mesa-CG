import vertShaderSrc from './illumination.vert.js';
import fragShaderSrc from './illumination.frag.js';
import textureVertShaderSrc from './texture.vert.js';
import textureFragShaderSrc from './texture.frag.js';
import WebGPU from './lib/webgpu.js';
import { HalfEdgeDS } from './lib/half-edge.js';
import { loadPly } from './load-ply.js';
import { marchingCubes } from './marching-cubes.js';
import {
    createLookAtMat4,
    createNormalMat4,
    createPerspectiveMat4,
    createScaleMat4,
    createTranslationMat4,
    multiplyMat4,
} from './lib/utils.js';

function createFloorGeometry() {
    const half = 9;
    const repeat = 2;

    const corners = [
        [-half, 0, half],
        [half, 0, half],
        [half, 0, -half],
        [-half, 0, -half],
    ];

    const uvs = [
        [0, repeat],
        [repeat, repeat],
        [repeat, 0],
        [0, 0],
    ];

    const positions = [];
    const texCoords = [];
    const normals = [];

    for (let i = 0; i < 4; i++) {
        positions.push(...corners[i], 1);
        texCoords.push(...uvs[i]);
        normals.push(0, 1, 0, 0);
    }

    return {
        positions,
        uvs: texCoords,
        normals,
        indices: [0, 1, 2, 0, 2, 3],
        vertexCount: 4,
    };
}

function tableField(x, y, z) {
    return Math.max(x * x + z * z - 0.36 - 2.5 * (y - 0.8) ** 2, -y, y - 1.6);
}

function createTableGeometry() {
    const bounds = { minX: -1.6, maxX: 1.6, minY: -0.2, maxY: 1.8, minZ: -1.6, maxZ: 1.6 };
    return marchingCubes(tableField, bounds, [128, 80, 128]);
}

class ImplicitMesh {
    constructor(gpu, program, geometry, color, material) {
        this.program = program;
        this.material = material;
        const vertexCount = geometry.positions.length / 4;
        const colors = new Float32Array(4 * vertexCount);
        for (let i = 0; i < vertexCount; i++) {
            colors.set(color, 4 * i);
        }
        this.shape = gpu.createShape({
            buffers: [geometry.positions, colors, geometry.normals],
            vertexCount,
        });
        this.uniform = gpu.createUniform(program, new Float32Array(88));
    }

    createModelMatrix() {
        return createTranslationMat4(0, 0, 0);
    }

    updateUniform(model, view, projection, light) {
        const modelView = multiplyMat4(view, model);
        const normalMatrix = createNormalMat4(modelView);

        this.uniform.data.set(model, 0);
        this.uniform.data.set(view, 16);
        this.uniform.data.set(projection, 32);
        this.uniform.data.set(normalMatrix, 48);
        this.uniform.data.set(light.positions[0], 64);
        this.uniform.data.set(light.positions[1], 68);
        this.uniform.data.set(this.material.ambient, 72);
        this.uniform.data.set(this.material.diffuse, 76);
        this.uniform.data.set(this.material.specular, 80);
        this.uniform.data.set(this.material.params, 84);
    }

    draw(gpu, view, projection, light) {
        const model = this.createModelMatrix();

        this.updateUniform(model, view, projection, light);
        gpu.writeBuffer(this.uniform.buffer, this.uniform.data);
        gpu.draw(this.program, this.shape, [this.uniform.bindGroup]);
    }
}

class TexturedMesh {
    constructor(gpu, program, geometry, texture, material) {
        this.program = program;
        this.material = material;
        this.shape = gpu.createShape({
            buffers: [geometry.positions, geometry.uvs, geometry.normals],
            indices: geometry.indices,
            indexFormat: 'uint32',
            vertexCount: geometry.vertexCount,
        });

        this.uniform = {
            data: new Float32Array(88),
            buffer: gpu.createUniformBuffer(new Float32Array(88)),
        };
        this.sampler = gpu.createSampler({
            addressModeU: 'repeat',
            addressModeV: 'repeat',
            magFilter: 'linear',
            minFilter: 'linear',
        });
        this.bindGroup = gpu.createBindGroup(program, [
            { binding: 0, resource: { buffer: this.uniform.buffer } },
            { binding: 1, resource: this.sampler },
            { binding: 2, resource: texture.createView() },
        ]);
    }

    createModelMatrix() {
        return createTranslationMat4(0, 0, 0);
    }

    updateUniform(model, view, projection, light) {
        const modelView = multiplyMat4(view, model);
        const normalMatrix = createNormalMat4(modelView);

        this.uniform.data.set(model, 0);
        this.uniform.data.set(view, 16);
        this.uniform.data.set(projection, 32);
        this.uniform.data.set(normalMatrix, 48);
        this.uniform.data.set(light.positions[0], 64);
        this.uniform.data.set(light.positions[1], 68);
        this.uniform.data.set(this.material.ambient, 72);
        this.uniform.data.set(this.material.diffuse, 76);
        this.uniform.data.set(this.material.specular, 80);
        this.uniform.data.set(this.material.params, 84);
    }

    draw(gpu, view, projection, light) {
        const model = this.createModelMatrix();

        this.updateUniform(model, view, projection, light);
        gpu.writeBuffer(this.uniform.buffer, this.uniform.data);
        gpu.draw(this.program, this.shape, [this.bindGroup]);
    }
}

class Mesh {
    constructor(gpu, program, position, scale, coords, indices, color, material) {
        this.position = position;
        this.material = material;
        this.scale = scale;
        this.program = program;

        const bounds = this.computeBounds(coords);
        this.base = [
            (bounds.min[0] + bounds.max[0]) / 2,
            bounds.min[1],
            (bounds.min[2] + bounds.max[2]) / 2,
        ];

        this.heds = new HalfEdgeDS();
        this.heds.build(coords, indices);
        for (const vertex of this.heds.vertices) {
            vertex.color = color;
        }
        const [positions, colors, normals, triangles] = this.heds.getVBOs();
        this.shape = gpu.createShape({
            buffers: [positions, colors, normals],
            indices: triangles,
            indexFormat: 'uint32',
            vertexCount: this.heds.vertices.length,
        });
        this.uniform = gpu.createUniform(program, new Float32Array(88));
    }

    computeBounds(positions) {
        const min = [Infinity, Infinity, Infinity];
        const max = [-Infinity, -Infinity, -Infinity];

        for (let i = 0; i < positions.length; i += 4) {
            for (let c = 0; c < 3; c++) {
                min[c] = Math.min(min[c], positions[i + c]);
                max[c] = Math.max(max[c], positions[i + c]);
            }
        }

        return { min, max };
    }

    createModelMatrix() {
        const base = createTranslationMat4(-this.base[0], -this.base[1], -this.base[2]);
        const scale = createScaleMat4(this.scale, this.scale, this.scale);
        const translate = createTranslationMat4(...this.position);

        let model = base;
        model = multiplyMat4(scale, model);

        return multiplyMat4(translate, model);
    }

    updateUniform(model, view, projection, light) {
        const modelView = multiplyMat4(view, model);
        const normalMatrix = createNormalMat4(modelView);

        this.uniform.data.set(model, 0);
        this.uniform.data.set(view, 16);
        this.uniform.data.set(projection, 32);
        this.uniform.data.set(normalMatrix, 48);
        this.uniform.data.set(light.positions[0], 64);
        this.uniform.data.set(light.positions[1], 68);
        this.uniform.data.set(this.material.ambient, 72);
        this.uniform.data.set(this.material.diffuse, 76);
        this.uniform.data.set(this.material.specular, 80);
        this.uniform.data.set(this.material.params, 84);
    }

    draw(gpu, view, projection, light) {
        const model = this.createModelMatrix();

        this.updateUniform(model, view, projection, light);
        gpu.writeBuffer(this.uniform.buffer, this.uniform.data);
        gpu.draw(this.program, this.shape, [this.uniform.bindGroup]);
    }
}

class Scene {
    constructor(gpu, coords, indices, texture) {
        this.distance = 6.5;
        gpu.canvas.addEventListener('wheel', (event) => {
            event.preventDefault();
            this.distance *= Math.exp(event.deltaY * 0.001);
            this.distance = Math.min(15, Math.max(3, this.distance));
        }, { passive: false });

        this.light = {
            positions: [
                [-3, 5, 4, 1],
                [4, 4, -3, 1],
            ],
        };

        this.materials = {
            floor: {
                ambient: [1, 1, 1, 0.3],
                diffuse: [1, 1, 1, 0.55],
                specular: [1, 1, 1, 0.05],
                params: [16, 0, 0, 0],
            },
            table: {
                ambient: [1, 1, 1, 0.25],
                diffuse: [1, 1, 1, 0.5],
                specular: [1, 1, 1, 0.15],
                params: [32, 0, 0, 0],
            },
            bunny: {
                ambient: [1, 1, 1, 0.25],
                diffuse: [1, 1, 1, 0.5],
                specular: [1, 1, 1, 0.1],
                params: [24, 0, 0, 0],
            },
        };

        this.program = gpu.createProgram(vertShaderSrc, fragShaderSrc, {
            cullMode: 'none',
            buffers: [
                {
                    arrayStride: 4 * 4,
                    attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x4' }],
                },
                {
                    arrayStride: 4 * 4,
                    attributes: [{ shaderLocation: 1, offset: 0, format: 'float32x4' }],
                },
                {
                    arrayStride: 4 * 4,
                    attributes: [{ shaderLocation: 2, offset: 0, format: 'float32x4' }],
                },
            ],
        });

        this.textureProgram = gpu.createProgram(textureVertShaderSrc, textureFragShaderSrc, {
            cullMode: 'back',
            buffers: [
                {
                    arrayStride: 4 * 4,
                    attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x4' }],
                },
                {
                    arrayStride: 2 * 4,
                    attributes: [{ shaderLocation: 1, offset: 0, format: 'float32x2' }],
                },
                {
                    arrayStride: 4 * 4,
                    attributes: [{ shaderLocation: 2, offset: 0, format: 'float32x4' }],
                },
            ],
        });

        this.meshes = [
            new TexturedMesh(gpu, this.textureProgram, createFloorGeometry(), texture,
                this.materials.floor),
            new ImplicitMesh(gpu, this.program, createTableGeometry(), [0.3, 0.5, 0.9, 1],
                this.materials.table),
            new Mesh(gpu, this.program, [0, 1.6, 0], 8, coords, indices, [0.95, 0.92, 0.82, 1],
                this.materials.bunny),
        ];
    }

    createViewMatrix() {
        const at = [0, 1.1, 0];
        const direction = [0.15, 0.32, 0.9355];
        const eye = at.map((c, i) => c + this.distance * direction[i]);
        const up = [0, 1, 0];

        return createLookAtMat4(eye, at, up, true);
    }

    createProjectionMatrix() {
        const aspect = 1024 / 768;
        return createPerspectiveMat4(Math.PI / 4, aspect, 0.1, 100);
    }

    draw(gpu) {
        const view = this.createViewMatrix();
        const projection = this.createProjectionMatrix();

        for (const mesh of this.meshes) {
            mesh.draw(gpu, view, projection, this.light);
        }
    }
}

class Main {
    async init() {
        this.gpu = await WebGPU.createCanvas('#glcanvas', 1024, 768, {
            clearColor: { r: 0.2, g: 0.2, b: 0.21, a: 1 },
        });
        const [{ coords, indices }, texture] = await Promise.all([
            loadPly(new URL('./bun_zipper.ply', import.meta.url)),
            this.gpu.createTextureFromImage(new URL('./Tiles074_1K-JPG_Color.jpg', import.meta.url)),
        ]);
        this.scene = new Scene(this.gpu, coords, indices, texture);
    }

    draw() {
        this.gpu.start();
        this.scene.draw(this.gpu);
        this.gpu.finish();
        requestAnimationFrame(this.draw.bind(this));
    }
}

try {
    const app = new Main();
    await app.init();
    app.draw();
} catch (error) {
    console.error(error);
    document.body.insertAdjacentHTML('beforeend', `<p>${error.message}</p>`);
}
