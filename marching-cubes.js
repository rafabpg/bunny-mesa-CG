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

/*
 * Cube corner bits (b) and edge indices (e), y up and z into the page:
 *
 *            b7 +------ e6 ------+ b6
 *              /|               /|
 *            e7 e11           e5 e10
 *            /  |             /  |
 *       b4 +------ e4 ------+ b5 |
 *          |    |           |    |
 *          | b3 +------ e2 -|----+ b2
 *         e8   /           e9   /
 *          | e3             | e1
 *          |/               |/
 *       b0 +------ e0 ------+ b1
 *
 * case = b0 + 2*b1 + ... + 128*b7
 */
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
    [0, 1, 2, 3],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [3, 2, 6, 7],
    [0, 3, 7, 4],
    [1, 2, 6, 5],
];

function findEdge(a, b) {
    return edges.findIndex(([p, q]) => (p === a && q === b) || (p === b && q === a));
}

function createTriangleTable() {
    const table = [];

    for (let mask = 0; mask < 256; mask++) {
        const neighbors = new Map();

        for (const [c0, c1, c2, c3] of faces) {
            const squareEdges = [
                findEdge(c0, c1), findEdge(c1, c2), findEdge(c3, c2), findEdge(c0, c3),
            ];
            const squareCase = [c0, c1, c2, c3].reduce(
                (value, corner, bit) => value + (((mask >> corner) & 1) << bit), 0);

            for (const [a, b] of cases[squareCase]) {
                const p = squareEdges[a];
                const q = squareEdges[b];
                if (!neighbors.has(p)) neighbors.set(p, []);
                if (!neighbors.has(q)) neighbors.set(q, []);
                neighbors.get(p).push(q);
                neighbors.get(q).push(p);
            }
        }

        const triangles = [];
        const visited = new Set();

        for (const start of neighbors.keys()) {
            if (visited.has(start)) {
                continue;
            }

            const loop = [start];
            visited.add(start);
            let previous = start;
            let current = neighbors.get(start)[0];

            while (current !== start) {
                loop.push(current);
                visited.add(current);
                const [n0, n1] = neighbors.get(current);
                const next = n0 === previous ? n1 : n0;
                previous = current;
                current = next;
            }

            for (let i = 1; i < loop.length - 1; i++) {
                triangles.push(loop[0], loop[i], loop[i + 1]);
            }
        }

        table.push(triangles);
    }

    return table;
}

const triTable = createTriangleTable();

function gradient(field, x, y, z, h) {
    const g = [
        field(x + h, y, z) - field(x - h, y, z),
        field(x, y + h, z) - field(x, y - h, z),
        field(x, y, z + h) - field(x, y, z - h),
    ];
    const length = Math.hypot(...g) || 1;
    return g.map((value) => value / length);
}

/**
 * Sample field(x, y, z) = 0 and return independent triangles as packed
 * x, y, z, w positions with x, y, z, 0 normals given by the field gradient.
 * Resolution is a cell count, either one integer or [columns, rows, layers].
 */
export function marchingCubes(field, bounds = {}, resolution = 64) {
    const {
        minX = -2, maxX = 2, minY = -2, maxY = 2, minZ = -2, maxZ = 2,
    } = bounds;
    const [columns, rows, layers] = Array.isArray(resolution)
        ? resolution
        : [resolution, resolution, resolution];
    if (typeof field !== 'function') {
        throw new TypeError('The implicit field must be a function.');
    }
    if (![minX, maxX, minY, maxY, minZ, maxZ].every(Number.isFinite)
        || minX >= maxX || minY >= maxY || minZ >= maxZ) {
        throw new RangeError('Bounds must be finite and strictly increasing.');
    }
    if (![columns, rows, layers].every((value) => Number.isSafeInteger(value) && value > 0)) {
        throw new RangeError('Grid resolution must contain positive integers.');
    }

    const dx = (maxX - minX) / columns;
    const dy = (maxY - minY) / rows;
    const dz = (maxZ - minZ) / layers;
    const sizeX = columns + 1;
    const sizeY = rows + 1;
    const samples = new Float64Array(sizeX * sizeY * (layers + 1));
    for (let k = 0; k <= layers; k++) {
        for (let i = 0; i <= rows; i++) {
            for (let j = 0; j <= columns; j++) {
                const value = field(minX + j * dx, minY + i * dy, minZ + k * dz);
                if (!Number.isFinite(value)) {
                    throw new RangeError('The implicit field must return finite numbers at every grid vertex.');
                }
                samples[(k * sizeY + i) * sizeX + j] = value;
            }
        }
    }

    const h = 1e-4;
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
                const triangles = triTable[mask];
                if (triangles.length === 0) {
                    continue;
                }

                const x = minX + j * dx;
                const y = minY + i * dy;
                const z = minZ + k * dz;
                const points = corners.map(([cx, cy, cz]) => [x + cx * dx, y + cy * dy, z + cz * dz]);
                const intersections = edges.map(([a, b]) => {
                    if ((values[a] >= 0) === (values[b] >= 0)) {
                        return null;
                    }
                    const scale = Math.max(Math.abs(values[a]), Math.abs(values[b]));
                    const va = values[a] / scale;
                    const vb = values[b] / scale;
                    const t = va / (va - vb);
                    return points[a].map((value, c) => value + t * (points[b][c] - value));
                });

                for (let t = 0; t < triangles.length; t += 3) {
                    let [a, b, c] = triangles.slice(t, t + 3).map((edge) => intersections[edge]);
                    const [na, nb, nc] = [a, b, c].map((p) => gradient(field, ...p, h));

                    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
                    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
                    const n = [
                        ab[1] * ac[2] - ab[2] * ac[1],
                        ab[2] * ac[0] - ab[0] * ac[2],
                        ab[0] * ac[1] - ab[1] * ac[0],
                    ];
                    const sum = [0, 1, 2].map((d) => na[d] + nb[d] + nc[d]);
                    const vertices = n[0] * sum[0] + n[1] * sum[1] + n[2] * sum[2] < 0
                        ? [[a, na], [c, nc], [b, nb]]
                        : [[a, na], [b, nb], [c, nc]];

                    for (const [p, normal] of vertices) {
                        positions.push(...p, 1);
                        normals.push(...normal, 0);
                    }
                }
            }
        }
    }
    return { positions: new Float32Array(positions), normals: new Float32Array(normals) };
}
