export function parsePly(text) {
    const [header, body] = text.split('end_header');
    const nv = Number(header.match(/element vertex (\d+)/)[1]);
    const nf = Number(header.match(/element face (\d+)/)[1]);
    const properties = header.split('element face')[0].match(/property/g).length;
    const data = body.trim().split(/\s+/).map(Number);

    const coords = [];
    for (let v = 0; v < nv; v++) {
        const i = v * properties;
        coords.push(data[i], data[i + 1], data[i + 2], 1);
    }

    const indices = data.slice(nv * properties);
    if (indices.length !== 4 * nf) {
        throw new Error('Only triangular PLY faces are supported.');
    }
    const triangles = [];
    for (let f = 0; f < nf; f++) {
        triangles.push(indices[4 * f + 1], indices[4 * f + 2], indices[4 * f + 3]);
    }

    return { coords, indices: triangles };
}

export async function loadPly(url) {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Could not load PLY: HTTP ${response.status}.`);
    }
    return parsePly(await response.text());
}
