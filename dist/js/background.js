/** Border-connected color removal. This is intentionally not semantic/AI segmentation. */
export function removeBackgroundPixels(data, width, height, options) {
    const count = width * height;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || count > 12_000_000 || data.length !== count * 4)
        throw Error('Background remover supports up to 12 megapixels. Resize larger images first.');
    const { tolerance, soften } = options;
    if (!Number.isFinite(tolerance) || tolerance < 0 || tolerance > 100 || !Number.isFinite(soften) || soften < 0 || soften > 100)
        throw Error('Tolerance and edge softness must be between 0 and 100.');
    const edge = (fn) => { for (let x = 0; x < width; x++) {
        fn(x);
        if (height > 1)
            fn((height - 1) * width + x);
    } for (let y = 1; y < height - 1; y++) {
        fn(y * width);
        if (width > 1)
            fn(y * width + width - 1);
    } };
    let rgb;
    if (options.color.trim().toLowerCase() === 'auto') {
        // Quantized perimeter histogram, excluding already transparent pixels.
        const bins = new Map();
        edge(i => { const j = i * 4; if (data[j + 3] < 16)
            return; const r = data[j], g = data[j + 1], b = data[j + 2], k = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5); const a = bins.get(k) || [0, 0, 0, 0]; a[0]++; a[1] += r; a[2] += g; a[3] += b; bins.set(k, a); });
        const best = [...bins.values()].sort((a, b) => b[0] - a[0])[0];
        rgb = best ? best.slice(1).map(v => Math.round(v / best[0])) : [255, 255, 255];
    }
    else {
        const hex = options.color.trim();
        if (!/^#[0-9a-f]{6}$/i.test(hex))
            throw Error('Enter auto or a six-digit hex color such as #ffffff.');
        rgb = [1, 3, 5].map(j => parseInt(hex.slice(j, j + 2), 16));
    }
    const color = '#' + rgb.map(x => x.toString(16).padStart(2, '0')).join('');
    const limit = tolerance * 4.41672956; // normalized Euclidean RGB distance (0–441.67)
    const distance = (i) => { const j = i * 4; return (data[j] - rgb[0]) ** 2 + (data[j + 1] - rgb[1]) ** 2 + (data[j + 2] - rgb[2]) ** 2; };
    const mask = new Uint8Array(count), queue = new Uint32Array(count);
    let head = 0, tail = 0;
    const enqueue = (i) => { if (!mask[i] && (data[i * 4 + 3] === 0 || distance(i) <= limit * limit)) {
        mask[i] = 1;
        queue[tail++] = i;
    } };
    edge(enqueue);
    const neighbors = (i, fn) => { const x = i % width; if (x > 0)
        fn(i - 1); if (x < width - 1)
        fn(i + 1); if (i >= width)
        fn(i - width); if (i < count - width)
        fn(i + width); };
    while (head < tail)
        neighbors(queue[head++], enqueue);
    let removed = 0;
    for (let i = 0; i < count; i++)
        if (mask[i]) {
            if (data[i * 4 + 3])
                removed++;
            data[i * 4 + 3] = 0;
        }
    // Soften only foreground pixels immediately adjacent to the removed area.
    // Existing transparency is preserved and disconnected matching details stay intact.
    const ramp = soften * 4.41672956;
    if (ramp > 0)
        for (let i = 0; i < count; i++)
            if (mask[i])
                neighbors(i, j => { if (mask[j] || data[j * 4 + 3] === 0)
                    return; const d = Math.sqrt(distance(j)); if (d < limit + ramp) {
                    data[j * 4 + 3] = Math.min(data[j * 4 + 3], Math.round(255 * Math.max(0, (d - limit) / ramp)));
                } });
    return { removed, color };
}
