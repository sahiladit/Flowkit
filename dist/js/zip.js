import { safeName, asBlob, fileItem } from './types.js';
const encoder = new TextEncoder(), decoder = new TextDecoder();
const limit = 128 * 1024 * 1024;
const table = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let i = 0; i < 8; i++)
        n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
});
export function crc32(data) {
    let c = 0xffffffff;
    for (const b of data)
        c = table[(c ^ b) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}
function header(n) { const a = new Uint8Array(n); return { a, v: new DataView(a.buffer) }; }
export async function zip(items) {
    if (items.length > 1000)
        throw Error('Maximum 1000 archive entries');
    const chunks = [], central = [];
    let offset = 0, cs = 0;
    const seen = new Set();
    for (const i of items) {
        let name = safeName(i.name), n = 2;
        while (seen.has(name.toLowerCase()))
            name = `${n++}-${safeName(i.name)}`;
        seen.add(name.toLowerCase());
        const bytes = new Uint8Array(await asBlob(i).arrayBuffer()), nb = encoder.encode(name), crc = crc32(bytes);
        if (offset + bytes.length > limit)
            throw Error('Archive exceeds 128 MiB');
        const { a, v } = header(30);
        v.setUint32(0, 0x04034b50, true);
        v.setUint16(4, 20, true);
        v.setUint16(6, 0x800, true);
        v.setUint32(14, crc, true);
        v.setUint32(18, bytes.length, true);
        v.setUint32(22, bytes.length, true);
        v.setUint16(26, nb.length, true);
        chunks.push(a, nb, bytes);
        const { a: c, v: d } = header(46);
        d.setUint32(0, 0x02014b50, true);
        d.setUint16(4, 20, true);
        d.setUint16(6, 20, true);
        d.setUint16(8, 0x800, true);
        d.setUint32(16, crc, true);
        d.setUint32(20, bytes.length, true);
        d.setUint32(24, bytes.length, true);
        d.setUint16(28, nb.length, true);
        d.setUint32(42, offset, true);
        central.push(c, nb);
        cs += 46 + nb.length;
        offset += 30 + nb.length + bytes.length;
    }
    const { a, v } = header(22);
    v.setUint32(0, 0x06054b50, true);
    v.setUint16(8, items.length, true);
    v.setUint16(10, items.length, true);
    v.setUint32(12, cs, true);
    v.setUint32(16, offset, true);
    return new Blob([...chunks, ...central, a], { type: 'application/zip' });
}
export async function unzip(blob) {
    if (blob.size > limit)
        throw Error('Archive too large');
    const a = new Uint8Array(await blob.arrayBuffer()), v = new DataView(a.buffer);
    let end = a.length - 22;
    while (end >= Math.max(0, a.length - 65557) && v.getUint32(end, true) !== 0x06054b50)
        end--;
    if (end < 0 || end < Math.max(0, a.length - 65557))
        throw Error('Invalid ZIP');
    const count = v.getUint16(end + 10, true);
    if (count > 1000 || v.getUint16(end + 4, true) || v.getUint16(end + 6, true))
        throw Error('Unsupported ZIP');
    let p = v.getUint32(end + 16, true), total = 0;
    const result = [], seen = new Set();
    for (let j = 0; j < count; j++) {
        if (p + 46 > a.length || v.getUint32(p, true) !== 0x02014b50)
            throw Error('Invalid central directory');
        const flags = v.getUint16(p + 8, true), method = v.getUint16(p + 10, true), crc = v.getUint32(p + 16, true), size = v.getUint32(p + 20, true), raw = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), el = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
        if (p + 46 + nl + el + cl > a.length)
            throw Error('Invalid ZIP entry');
        const name = decoder.decode(a.slice(p + 46, p + 46 + nl));
        p += 46 + nl + el + cl;
        if (name.endsWith('/'))
            continue;
        if (flags & 1 || ![0, 8].includes(method) || name.startsWith('/') || name.includes('\\') || name.split('/').includes('..') || /^[a-z]:/i.test(name))
            throw Error('Unsafe or unsupported archive entry');
        total += raw;
        if (total > limit || raw > 64 * 1024 * 1024 || raw > Math.max(1024 * 1024, size * 250))
            throw Error('Archive expansion limit exceeded');
        if (off + 30 > a.length || v.getUint32(off, true) !== 0x04034b50)
            throw Error('Invalid local header');
        const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
        if (start + size > a.length)
            throw Error('Truncated ZIP');
        let bytes = a.slice(start, start + size);
        if (method === 8) {
            const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
            const parts = [];
            let length = 0;
            try {
                while (true) {
                    const r = await reader.read();
                    if (r.done)
                        break;
                    length += r.value.length;
                    if (length > raw || length > limit)
                        throw Error('ZIP expansion limit exceeded');
                    parts.push(r.value);
                }
            }
            finally {
                await reader.cancel().catch(() => { });
            }
            bytes = new Uint8Array(length);
            let pos = 0;
            for (const b of parts) {
                bytes.set(b, pos);
                pos += b.length;
            }
        }
        if (bytes.length !== raw || crc32(bytes) !== crc)
            throw Error('ZIP checksum mismatch');
        let clean = safeName(name), n = 2;
        while (seen.has(clean.toLowerCase()))
            clean = `${n++}-${safeName(name)}`;
        seen.add(clean.toLowerCase());
        result.push(fileItem(clean, new Blob([bytes], { type: mime(clean) })));
    }
    return result;
}
export function mime(n) { return { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', json: 'application/json' }[n.split('.').pop()?.toLowerCase() || ''] || 'application/octet-stream'; }
