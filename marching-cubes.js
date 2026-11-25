/*
 * Marching Squares cases: + means field >= 0, - means field < 0.
 * The o marks an interpolated edge crossing; lines connect the crossings.
 * Crossings are drawn at edge midpoints for illustration only.
 *
 *      0              1              2              3
 *    -   -          -   -          -   -          -   -
 *
 *                   o                  o          o---o
 *                    \                /
 *    -   -          + o -          - o +          +   +
 *
 *      4              5*             6              7
 *    - o +          - o +          - o +          - o +
 *       \            /               |             /
 *        o          o   o            |            o
 *                      /             |
 *    -   -          + o -          - o +          +   +
 *
 *      8              9             10*            11
 *    + o -          + o -          + o -          + o -
 *     /               |             /                \
 *    o                |            o   o              o
 *                     |               /
 *    -   -          + o -          - o +          +   +
 *
 *     12             13             14             15
 *    +   +          +   +          +   +          +   +
 *
 *    o---o              o          o
 *                      /            \
 *    -   -          + o -          - o +          +   +
 *
 * Corner bits and edge indices:
 *
 *       bit 3            bit 2
 *         +---- edge 2 ----+
 *         |               |
 *       edge 3          edge 1
 *         |               |
 *         +---- edge 0 ----+
 *       bit 0            bit 1
 *
 * case = b0 + 2*b1 + 4*b2 + 8*b3
 */
const cases = [
    [],
    [[3, 0]],
    [[0, 1]],
    [[3, 1]],
    [[1, 2]],
    [[0, 1], [2, 3]],
    [[0, 2]],
    [[3, 2]],
    [[2, 3]],
    [[0, 2]],
    [[3, 0], [1, 2]],
    [[1, 2]],
    [[1, 3]],
    [[0, 1]],
    [[3, 0]],
    [],
];

const corners = [
    [0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1],
    [0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1],
];
const edges = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
];
const faces = [
    { corners: [0, 1, 2, 3], edges: [0, 1, 2, 3] },
    { corners: [4, 5, 6, 7], edges: [4, 5, 6, 7] },
    { corners: [0, 1, 5, 4], edges: [0, 9, 4, 8] },
    { corners: [3, 2, 6, 7], edges: [2, 10, 6, 11] },
    { corners: [0, 3, 7, 4], edges: [3, 11, 7, 8] },
    { corners: [1, 2, 6, 5], edges: [1, 10, 5, 9] },
];

function createTriangleTable() {
    const table = [];

    for (let mask = 0; mask < 256; mask++) {
        const segments = [];
        for (const face of faces) {
            let squareCase = 0;
            for (let bit = 0; bit < 4; bit++) {
                if ((mask >> face.corners[bit]) & 1) {
                    squareCase += 1 << bit;
                }
            }
            for (const [a, b] of cases[squareCase]) {
                segments.push([face.edges[a], face.edges[b]]);
            }
        }

        const triangles = [];
        while (segments.length > 0) {
            const loop = segments.pop();
            while (loop[0] !== loop[loop.length - 1]) {
                const last = loop[loop.length - 1];
                const s = segments.findIndex(([a, b]) => a === last || b === last);
                const [a, b] = segments.splice(s, 1)[0];
                loop.push(a === last ? b : a);
            }
            loop.pop();
            for (let i = 1; i < loop.length - 1; i++) {
                triangles.push(loop[0], loop[i], loop[i + 1]);
            }
        }
        table.push(triangles);
    }

    return table;
}

const triTable = createTriangleTable();

function gradient(field, [x, y, z]) {
    const h = 1e-4;
    const g = [
        field(x + h, y, z) - field(x - h, y, z),
        field(x, y + h, z) - field(x, y - h, z),
        field(x, y, z + h) - field(x, y, z - h),
    ];
    const length = Math.hypot(...g);
    return g.map((value) => value / length);
}

export function marchingCubes(field, bounds, [columns, rows, layers]) {
    const { minX, maxX, minY, maxY, minZ, maxZ } = bounds;
    const dx = (maxX - minX) / columns;
    const dy = (maxY - minY) / rows;
    const dz = (maxZ - minZ) / layers;
    const sizeX = columns + 1;
    const sizeY = rows + 1;

    const samples = new Float64Array(sizeX * sizeY * (layers + 1));
    for (let k = 0; k <= layers; k++) {
        for (let i = 0; i <= rows; i++) {
            for (let j = 0; j <= columns; j++) {
                samples[(k * sizeY + i) * sizeX + j] = field(minX + j * dx, minY + i * dy, minZ + k * dz);
            }
        }
    }

    const positions = [];
    const normals = [];
    for (let k = 0; k < layers; k++) {
        for (let i = 0; i < rows; i++) {
            for (let j = 0; j < columns; j++) {
                const values = corners.map(([cx, cy, cz]) =>
                    samples[((k + cz) * sizeY + i + cy) * sizeX + j + cx]);
                let mask = 0;
                for (let corner = 0; corner < 8; corner++) {
                    if (values[corner] >= 0) {
                        mask += 1 << corner;
                    }
                }
                if (triTable[mask].length === 0) {
                    continue;
                }

                const points = corners.map(([cx, cy, cz]) =>
                    [minX + (j + cx) * dx, minY + (i + cy) * dy, minZ + (k + cz) * dz]);
                for (const edge of triTable[mask]) {
                    const [a, b] = edges[edge];
                    const t = values[a] / (values[a] - values[b]);
                    const p = points[a].map((value, c) => value + t * (points[b][c] - value));
                    positions.push(...p, 1);
                    normals.push(...gradient(field, p), 0);
                }
            }
        }
    }
    return { positions: new Float32Array(positions), normals: new Float32Array(normals) };
}
