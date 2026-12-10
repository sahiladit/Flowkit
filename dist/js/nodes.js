import { removeBackgroundPixels } from './background.js';
import { asText, asBlob, fileItem, textItem, safeName, checkAbort } from './types.js';
import { zip, unzip, mime } from './zip.js';
import { parseCSV, stringifyCSV, jsonRows } from './csv.js';
const p = (kind = 'any', id = 'out') => ({ id, kind });
const f = (key, label, def, options, min, max) => ({ key, label, default: def, type: options ? 'select' : typeof def === 'number' ? 'number' : typeof def === 'boolean' ? 'boolean' : 'text', options, min, max });
const defs = [];
function add(id, label, category, description, inputs, outputs, fields, run) { defs.push({ id, label, category, description, inputs, outputs, fields, run, version: 1 }); }
const input = (kind = 'any') => [p(kind, 'in')];
const output = (kind = 'any') => [p(kind)];
const items = (i) => i.in || [];
const simple = (id, label, category, description, ik, ok, fields, fn) => add(id, label, category, description, input(ik), output(ok), fields, async (i, c, ctx) => ({ out: await fn(items(i), c, ctx) }));
const map = async (a, ctx, fn) => {
    const out = [];
    for (let j = 0; j < a.length; j++) {
        checkAbort(ctx.signal);
        out.push(await fn(a[j], j));
        ctx.log(`${j + 1}/${a.length} items`);
    }
    return out;
};
add('files', 'Import files', 'Input', 'Choose files at run time. Contents are never saved.', [], output(), [], (_, __, ctx) => {
    if (!ctx.files.length)
        throw Error('Choose at least one input file');
    return { out: ctx.files.map(x => fileItem(x.name, x.type ? x : new Blob([x], { type: mime(x.name) }))) };
});
add('images', 'Import images', 'Input', 'Choose PNG, JPEG, WebP or other supported raster images.', [], output('image'), [], (_, __, ctx) => {
    const a = ctx.files.map(x => fileItem(x.name, x.type ? x : new Blob([x], { type: mime(x.name) })));
    if (!a.length || a.some(x => x.kind !== 'image'))
        throw Error('Choose only supported image files');
    return { out: a };
});
add('text', 'Text input', 'Input', 'Enter text at run time; it is never saved in workflow definitions.', [], output('text'), [], (_, __, ctx) => ({ out: [textItem(ctx.text)] }));
add('csv', 'CSV input', 'Input', 'Parse runtime text as CSV.', [], output('table'), [], (_, __, ctx) => ({ out: [{ kind: 'table', name: 'data.csv', rows: parseCSV(ctx.text) }] }));
add('json', 'JSON input', 'Input', 'Validate runtime JSON text.', [], output('text'), [], (_, __, ctx) => ({ out: [textItem(JSON.stringify(JSON.parse(ctx.text), null, 2), 'data.json')] }));
simple('download', 'Download results', 'Output', 'Make items available in the results panel.', 'any', 'any', [], a => a);
simple('preview', 'Preview / inspect', 'Output', 'Inspect output items in the results panel.', 'any', 'any', [], a => a);
simple('zip', 'Export ZIP', 'File', 'Bundle files into an uncompressed ZIP archive.', 'any', 'file', [f('name', 'Archive name', 'results.zip')], async (a, c) => [fileItem(String(c.name), await zip(a))]);
simple('unzip', 'Extract ZIP', 'File', 'Extract stored or deflated archives within safety limits.', 'file', 'any', [], async (a) => (await Promise.all(a.map(i => unzip(asBlob(i))))).flat());
const text = (id, label, fields, fn) => simple(id, label, 'Text', `Apply ${label.toLowerCase()} to UTF-8 text.`, 'any', 'text', fields, async (a, c, ctx) => map(a, ctx, async (i) => {
    if (asBlob(i).size > 16 * 1024 * 1024)
        throw Error('Text input exceeds 16 MiB');
    return textItem(fn(await asText(i), c), i.name.replace(/\.[^.]+$/, '') + '.txt');
}));
text('regex-replace', 'Regex replace', [f('pattern', 'Pattern', '\\s+'), f('replacement', 'Replacement', ' '), f('flags', 'Flags', 'g', ['g', 'gi', 'gm', 'gim', 'gu', 'giu'])], (s, c) => {
    if (String(c.pattern).length > 256)
        throw Error('Pattern exceeds 256 characters');
    return s.replace(new RegExp(String(c.pattern), String(c.flags)), String(c.replacement));
});
text('upper', 'Uppercase', [], s => s.toUpperCase());
text('lower', 'Lowercase', [], s => s.toLowerCase());
text('title', 'Title case', [], s => s.toLowerCase().replace(/\p{L}+/gu, w => w[0].toUpperCase() + w.slice(1)));
text('trim', 'Trim whitespace', [], s => s.trim());
text('empty-lines', 'Remove empty lines', [], s => s.split(/\r?\n/).filter(x => x.trim()).join('\n'));
text('replace', 'Find and replace', [f('find', 'Find', 'old'), f('replace', 'Replace with', 'new')], (s, c) => String(c.find) ? s.replaceAll(String(c.find), String(c.replace)) : s);
text('sort-lines', 'Sort lines', [], s => s.split(/\r?\n/).sort().join('\n'));
text('unique-lines', 'Remove duplicate lines', [], s => [...new Set(s.split(/\r?\n/))].join('\n'));
text('word-count', 'Word count', [], s => String(s.trim() ? s.trim().split(/\s+/u).length : 0));
text('char-count', 'Character count', [], s => String([...s].length));
const b64 = (bytes) => {
    let s = '';
    for (let j = 0; j < bytes.length; j += 8192)
        s += String.fromCharCode(...bytes.subarray(j, j + 8192));
    return btoa(s);
};
text('base64-encode', 'Base64 encode', [], s => b64(new TextEncoder().encode(s)));
text('base64-decode', 'Base64 decode', [], s => new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(s), x => x.charCodeAt(0))));
text('url-encode', 'URL encode', [], s => encodeURIComponent(s));
text('url-decode', 'URL decode', [], s => decodeURIComponent(s));
text('slug', 'Generate slug', [], s => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
text('json-format', 'JSON format', [], s => JSON.stringify(JSON.parse(s), null, 2));
text('json-min', 'JSON minify', [], s => JSON.stringify(JSON.parse(s)));
text('json-check', 'JSON validate', [], s => { JSON.parse(s); return 'Valid JSON'; });
simple('markdown-html', 'Markdown to HTML', 'Text', 'Convert a safe subset of Markdown (headings, paragraphs, bold and code) to a downloadable HTML document. Raw HTML is escaped.', 'any', 'file', [], async (a, _, ctx) => map(a, ctx, async (i) => {
    const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
    const source = await asText(i);
    if (source.length > 2 * 1024 * 1024)
        throw Error('Markdown exceeds 2 MiB');
    const inline = (s) => escape(s).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>');
    const html = source.split(/\r?\n/).map(line => { const m = line.match(/^(#{1,6}) +(.+)$/); return m ? `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>` : line.trim() ? `<p>${inline(line)}</p>` : ''; }).join('\n');
    return fileItem(i.name.replace(/\.[^.]+$/, '') + '.html', new Blob(['<!doctype html><html lang="en"><meta charset="utf-8"><title>FlowKit document</title><body>' + html + '</body></html>'], { type: 'text/html' }));
}));
simple('text-file', 'Text to file', 'Text', 'Create UTF-8 file from text.', 'text', 'file', [f('name', 'Filename', 'output.txt')], (a, c) => a.map((i, j) => fileItem((j ? `${j + 1}-` : '') + String(c.name), asBlob(i))));
const rename = (id, label, fields, fn) => simple(id, label, 'File', 'Change names without altering contents.', 'any', 'any', fields, (a, c) => a.map((i, j) => ({ ...i, name: safeName(fn(i.name, c, j)) })));
rename('rename', 'Rename files', [f('name', 'New name', 'document')], (n, c, j) => `${c.name}${j ? '_' + (j + 1) : ''}${n.includes('.') ? '.' + n.split('.').pop() : ''}`);
rename('sequence', 'Sequential rename', [f('prefix', 'Prefix', 'file-'), f('start', 'Start', 1, undefined, 0, 100000)], (n, c, j) => `${c.prefix}${String(Number(c.start) + j).padStart(3, '0')}${n.includes('.') ? '.' + n.split('.').pop() : ''}`);
rename('prefix', 'Filename prefix', [f('value', 'Prefix', 'new-')], (n, c) => String(c.value) + n);
rename('suffix', 'Filename suffix', [f('value', 'Suffix', '-edited')], (n, c) => n.replace(/(\.[^.]+)?$/, String(c.value) + '$1'));
rename('file-replace', 'Replace filename text', [f('find', 'Find', 'old'), f('replace', 'Replace with', 'new')], (n, c) => String(c.find) ? n.replaceAll(String(c.find), String(c.replace)) : n);
const digest = async (i) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await asBlob(i).arrayBuffer())), x => x.toString(16).padStart(2, '0')).join('');
simple('hash', 'SHA-256 hash', 'File', 'Generate cryptographic checksums.', 'any', 'text', [], async (a, _, ctx) => map(a, ctx, async (i) => textItem(await digest(i) + '  ' + i.name, i.name + '.sha256')));
simple('file-info', 'File information', 'File', 'List filename, size and MIME type.', 'any', 'text', [], a => [textItem(JSON.stringify(a.map(i => ({ name: i.name, size: asBlob(i).size, type: asBlob(i).type })), null, 2), 'files.json')]);
simple('extension', 'Filter by extension', 'File', 'Keep matching filename extensions.', 'any', 'any', [f('extension', 'Extension', 'png')], (a, c) => a.filter(i => i.name.toLowerCase().endsWith('.' + String(c.extension).replace(/^\./, '').toLowerCase())));
simple('size', 'Filter by size', 'File', 'Keep items no larger than specified KiB.', 'any', 'any', [f('max', 'Maximum KiB', 1024, undefined, 0, 131072)], (a, c) => a.filter(i => asBlob(i).size <= Number(c.max) * 1024));
add('duplicates', 'Detect identical files', 'File', 'Split unique and duplicate items using SHA-256.', input(), [p('any', 'unique'), p('any', 'duplicates')], [], async (i, _, ctx) => {
    const seen = new Set(), unique = [], duplicates = [];
    for (const x of items(i)) {
        checkAbort(ctx.signal);
        const h = await digest(x);
        (seen.has(h) ? duplicates : unique).push(x);
        seen.add(h);
    }
    return { unique, duplicates };
});
simple('parse-csv', 'Parse CSV', 'Data', 'Parse quoted UTF-8 CSV into a table.', 'any', 'table', [], async (a, _, ctx) => map(a, ctx, async (i) => ({ kind: 'table', name: i.name, rows: parseCSV(await asText(i)) })));
simple('tsv', 'TSV to CSV', 'Data', 'Convert tab-separated text to CSV.', 'any', 'text', [], async (a, _, ctx) => map(a, ctx, async (i) => textItem(stringifyCSV(parseCSV(await asText(i), '\t')), i.name + '.csv')));
simple('json-csv', 'JSON to CSV', 'Data', 'Convert array of JSON objects to CSV.', 'any', 'text', [], async (a, _, ctx) => map(a, ctx, async (i) => textItem(stringifyCSV(jsonRows(await asText(i))), 'data.csv')));
simple('csv-json', 'CSV to JSON', 'Data', 'Convert CSV header and rows to JSON objects.', 'any', 'text', [], async (a, _, ctx) => map(a, ctx, async (i) => {
    const [h, ...r] = i.kind === 'table' ? i.rows : parseCSV(await asText(i));
    if (!h || new Set(h).size !== h.length)
        throw Error('Missing or duplicate headers');
    return textItem(JSON.stringify(r.map(x => Object.fromEntries(h.map((k, j) => [k, x[j]]))), null, 2), 'data.json');
}));
simple('table-csv', 'Export table as CSV', 'Data', 'Serialize a table as quoted CSV.', 'table', 'text', [], a => a.map(i => {
    if (i.kind !== 'table')
        throw Error('Expected table');
    return textItem(stringifyCSV(i.rows), 'data.csv');
}));
const tab = (id, label, fields, fn) => simple(id, label, 'Data', 'Transform CSV table rows; first row is the header.', 'table', 'table', fields, (a, c) => a.map(i => {
    if (i.kind !== 'table')
        throw Error('Expected table');
    return { ...i, rows: fn(i.rows, c) };
}));
const column = (h, n) => {
    const i = h.indexOf(String(n));
    if (i < 0)
        throw Error(`Unknown column: ${n}`);
    return i;
};
tab('select-columns', 'Select columns', [f('columns', 'Comma-separated headers', 'name,email')], ([h, ...r], c) => {
    if (!h)
        return [];
    const ix = String(c.columns).split(',').map(n => column(h, n.trim()));
    return [h, ...r].map(x => ix.map(i => x[i]));
});
tab('rename-column', 'Rename column', [f('column', 'Header', 'name'), f('name', 'New header', 'full_name')], ([h, ...r], c) => {
    if (!h)
        return [];
    const i = column(h, c.column);
    return [h.map((x, j) => j === i ? String(c.name) : x), ...r];
});
tab('unique-rows', 'Remove duplicate rows', [], ([h, ...r]) => {
    const seen = new Set();
    return h ? [h, ...r.filter(x => {
            const k = JSON.stringify(x);
            if (seen.has(k))
                return false;
            seen.add(k);
            return true;
        })] : [];
});
tab('empty-rows', 'Remove empty rows', [], ([h, ...r]) => h ? [h, ...r.filter(x => x.some(v => v.trim()))] : []);
tab('missing', 'Replace missing values', [f('value', 'Replacement', 'N/A')], ([h, ...r], c) => h ? [h, ...r.map(x => x.map(v => v.trim() ? v : String(c.value)))] : []);
tab('filter-rows', 'Filter rows', [f('column', 'Header', 'name'), f('value', 'Contains', '')], ([h, ...r], c) => h ? [h, ...r.filter(x => x[column(h, c.column)].includes(String(c.value)))] : []);
tab('sort-rows', 'Sort rows', [f('column', 'Header', 'name'), f('order', 'Order', 'ascending', ['ascending', 'descending'])], ([h, ...r], c) => {
    if (!h)
        return [];
    const i = column(h, c.column);
    return [h, ...r.sort((a, b) => a[i].localeCompare(b[i], undefined, { numeric: true }) * (c.order === 'descending' ? -1 : 1))];
});
simple('stats', 'Dataset statistics', 'Data', 'Count rows, columns, and blank cells.', 'table', 'text', [], a => a.map(i => {
    if (i.kind !== 'table')
        throw Error('Expected table');
    const [h, ...r] = i.rows;
    return textItem(JSON.stringify({ rows: r.length, columns: h?.length || 0, blankCells: r.flat().filter(x => !x.trim()).length }, null, 2), 'statistics.json');
}));
simple('aggregate', 'Aggregate numeric column', 'Data', 'Calculate count, sum, mean, minimum and maximum; blank values are ignored.', 'table', 'text', [f('column', 'Numeric header', 'amount')], (a, c) => a.map(i => {
    if (i.kind !== 'table')
        throw Error('Expected table');
    const [h, ...r] = i.rows;
    if (!h)
        throw Error('Empty table');
    const index = column(h, c.column);
    const nums = r.map(row => row[index]).filter(v => v.trim()).map(Number);
    if (nums.some(v => !Number.isFinite(v)))
        throw Error('Column contains a non-numeric value');
    const sum = nums.reduce((a, b) => a + b, 0);
    const min = nums.reduce((a, b) => Math.min(a, b), Infinity), max = nums.reduce((a, b) => Math.max(a, b), -Infinity);
    if (!Number.isFinite(sum))
        throw Error('Numeric overflow');
    return textItem(JSON.stringify({ count: nums.length, sum, mean: nums.length ? sum / nums.length : null, min: nums.length ? min : null, max: nums.length ? max : null }, null, 2), 'aggregation.json');
}));
simple('merge-tables', 'Merge tables', 'Data', 'Append rows from tables with identical headers.', 'table', 'table', [], a => {
    if (!a.length)
        return [];
    const rows = a.map(i => {
        if (i.kind !== 'table')
            throw Error('Expected table');
        return i.rows;
    });
    const h = rows[0][0];
    if (!h || rows.some(r => JSON.stringify(r[0]) !== JSON.stringify(h)))
        throw Error('Headers must match');
    return [{ kind: 'table', name: 'merged.csv', rows: [h, ...rows.flatMap(r => r.slice(1))] }];
});
add('route', 'Conditional route', 'Logic', 'Route items by filename substring.', input(), [p('any', 'match'), p('any', 'other')], [f('contains', 'Name contains', 'png')], (i, c) => ({ match: items(i).filter(x => x.name.includes(String(c.contains))), other: items(i).filter(x => !x.name.includes(String(c.contains))) }));
simple('limit', 'Limit items', 'Logic', 'Keep the first N items.', 'any', 'any', [f('count', 'Count', 5, undefined, 0, 1000)], (a, c) => a.slice(0, Number(c.count)));
simple('sort-items', 'Sort items', 'Logic', 'Sort by filename.', 'any', 'any', [], a => [...a].sort((x, y) => x.name.localeCompare(y.name)));
simple('pass', 'Pass through / merge', 'Logic', 'Combine incoming items unchanged.', 'any', 'any', [], a => a);
simple('delay', 'Delay', 'Logic', 'Wait before passing items on.', 'any', 'any', [f('ms', 'Milliseconds', 1000, undefined, 0, 10000)], async (a, c, ctx) => {
    await new Promise((resolve, reject) => {
        const abort = () => { clearTimeout(timer); reject(new DOMException('Cancelled', 'AbortError')); };
        const timer = setTimeout(() => { ctx.signal.removeEventListener('abort', abort); resolve(); }, Number(c.ms));
        ctx.signal.addEventListener('abort', abort, { once: true });
        if (ctx.signal.aborted)
            abort();
    });
    return a;
});
const sizeFields = [f('width', 'Width', 1200, undefined, 1, 8192), f('height', 'Height', 1200, undefined, 1, 8192), f('aspect', 'Preserve aspect ratio', true)];
const formatFields = [f('format', 'Format', 'image/webp', ['image/png', 'image/jpeg', 'image/webp']), f('quality', 'Quality (0–100)', 85, undefined, 1, 100)];
async function imageTransform(i, c, op) {
    if (i.kind !== 'image')
        throw Error('Expected raster image');
    const b = await createImageBitmap(i.blob);
    try {
        let w = b.width, h = b.height;
        const original = [w, h];
        if (w * h > 40e6)
            throw Error('Image exceeds 40 megapixels');
        if (op === 'resize' || op === 'thumb') {
            const x = Number(c.width), y = Number(c.height), scale = Math.min(x / w, y / h);
            if (c.aspect) {
                w = Math.max(1, Math.round(w * scale));
                h = Math.max(1, Math.round(h * scale));
            }
            else {
                w = x;
                h = y;
            }
        }
        if (op === 'crop') {
            w = Math.min(Number(c.width), w - Number(c.x));
            h = Math.min(Number(c.height), h - Number(c.y));
            if (w <= 0 || h <= 0)
                throw Error('Crop lies outside image');
        }
        if (op === 'rotate' && Number(c.angle) % 180 !== 0)
            [w, h] = [h, w];
        if (w * h > 40e6)
            throw Error('Output exceeds 40 megapixels');
        const canvas = new OffscreenCanvas(w, h), g = canvas.getContext('2d');
        if (!g)
            throw Error('Canvas unavailable');
        const fmt = String(c.format || (['image/png', 'image/jpeg', 'image/webp'].includes(i.blob.type) ? i.blob.type : 'image/png'));
        if (fmt === 'image/jpeg') {
            g.fillStyle = 'white';
            g.fillRect(0, 0, w, h);
        }
        if (op === 'rotate') {
            g.translate(w / 2, h / 2);
            g.rotate(Number(c.angle) * Math.PI / 180);
            g.drawImage(b, -original[0] / 2, -original[1] / 2);
        }
        else if (op === 'flip') {
            g.translate(c.axis === 'horizontal' ? w : 0, c.axis === 'vertical' ? h : 0);
            g.scale(c.axis === 'horizontal' ? -1 : 1, c.axis === 'vertical' ? -1 : 1);
            g.drawImage(b, 0, 0, w, h);
        }
        else if (op === 'crop')
            g.drawImage(b, Number(c.x), Number(c.y), w, h, 0, 0, w, h);
        else {
            if (['grayscale', 'brightness', 'contrast', 'saturate', 'blur'].includes(op) && !('filter' in g))
                throw Error('Canvas filters unavailable in this browser');
            if (op === 'grayscale')
                g.filter = 'grayscale(100%)';
            if (['brightness', 'contrast', 'saturate'].includes(op))
                g.filter = `${op}(${Number(c.amount)}%)`;
            if (op === 'blur')
                g.filter = `blur(${Number(c.amount)}px)`;
            g.drawImage(b, 0, 0, w, h);
            if (op === 'watermark') {
                const font = Math.max(12, Math.round(w * 0.045));
                g.font = `bold ${font}px sans-serif`;
                g.textAlign = 'right';
                g.textBaseline = 'bottom';
                g.lineWidth = 3;
                g.strokeStyle = 'rgba(0,0,0,.7)';
                g.fillStyle = 'white';
                g.strokeText(String(c.text), w - 12, h - 12, w - 24);
                g.fillText(String(c.text), w - 12, h - 12, w - 24);
            }
        }
        let blob = await canvas.convertToBlob({ type: fmt, quality: Number(c.quality ?? 90) / 100 });
        if (blob.type !== fmt)
            throw Error(`Browser cannot encode ${fmt}`);
        if (op === 'target') {
            const target = Number(c.kib) * 1024;
            for (let q = 0.85; blob.size > target && q >= 0.05; q -= 0.1)
                blob = await canvas.convertToBlob({ type: fmt, quality: q });
            if (blob.size > target)
                throw Error(`Target not achieved: smallest tested output ${Math.ceil(blob.size / 1024)} KiB. Resize first.`);
        }
        return fileItem(i.name.replace(/\.[^.]+$/, '') + '.' + (fmt === 'image/jpeg' ? 'jpg' : fmt.split('/')[1]), blob);
    }
    finally {
        b.close();
    }
}
const im = (id, label, fields, op = id) => simple(id, label, 'Image', 'Process raster images locally using Canvas. Animated images become still frames.', 'image', 'image', fields, (a, c, ctx) => map(a, ctx, i => imageTransform(i, c, op)));
simple('remove-background', 'Background remover', 'Image', 'Remove a solid or near-solid background connected to the image border. Adjust tolerance for product photos, logos and scans; not AI portrait segmentation. Exports transparent PNG.', 'image', 'image', [f('color', 'Background color (auto or #RRGGBB)', 'auto'), f('tolerance', 'Color tolerance (0–100)', 12, undefined, 0, 100), f('soften', 'Edge softness (0–100)', 8, undefined, 0, 100)], async (a, c, ctx) => map(a, ctx, async (i) => {
    if (i.kind !== 'image')
        throw Error('Expected raster image');
    const bitmap = await createImageBitmap(i.blob);
    try {
        if (bitmap.width * bitmap.height > 12_000_000)
            throw Error('Background remover supports up to 12 megapixels. Resize larger images first.');
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height), g = canvas.getContext('2d', { willReadFrequently: true });
        if (!g)
            throw Error('Canvas unavailable in this browser');
        g.drawImage(bitmap, 0, 0);
        const pixels = g.getImageData(0, 0, bitmap.width, bitmap.height);
        const result = removeBackgroundPixels(pixels.data, bitmap.width, bitmap.height, { color: String(c.color), tolerance: Number(c.tolerance), soften: Number(c.soften) });
        checkAbort(ctx.signal);
        g.putImageData(pixels, 0, 0);
        ctx.log(`Background ${result.color}: ${result.removed.toLocaleString()} pixels removed. ${result.removed === 0 ? 'Try another color or increase tolerance.' : ''}`);
        return fileItem(i.name.replace(/\.[^.]+$/, '') + '-transparent.png', await canvas.convertToBlob({ type: 'image/png' }));
    }
    finally {
        bitmap.close();
    }
}));
im('resize', 'Resize images', sizeFields);
im('thumb', 'Generate thumbnails', [f('width', 'Width', 320, undefined, 1, 8192), f('height', 'Height', 320, undefined, 1, 8192), f('aspect', 'Preserve aspect ratio', true)]);
im('crop', 'Crop images', [f('x', 'Left', 0, undefined, 0, 8192), f('y', 'Top', 0, undefined, 0, 8192), f('width', 'Width', 500, undefined, 1, 8192), f('height', 'Height', 500, undefined, 1, 8192)]);
im('rotate', 'Rotate images', [f('angle', 'Degrees', '90', ['90', '180', '270'])]);
im('flip', 'Flip images', [f('axis', 'Axis', 'horizontal', ['horizontal', 'vertical'])]);
im('convert', 'Convert image format', formatFields);
im('compress', 'Compress images', formatFields);
im('target', 'Target file size', [f('format', 'Format', 'image/webp', ['image/jpeg', 'image/webp']), f('kib', 'Target KiB', 100, undefined, 1, 100000)]);
im('metadata', 'Remove image metadata', []);
im('watermark', 'Text watermark', [f('text', 'Watermark', '© My work')]);
im('grayscale', 'Grayscale', []);
im('brightness', 'Brightness', [f('amount', 'Percent', 120, undefined, 0, 300)]);
im('contrast', 'Contrast', [f('amount', 'Percent', 120, undefined, 0, 300)]);
im('saturate', 'Saturation', [f('amount', 'Percent', 120, undefined, 0, 300)]);
im('blur', 'Blur', [f('amount', 'Radius (px)', 3, undefined, 0, 50)]);
simple('dimensions', 'Image dimensions', 'Image', 'Read pixel dimensions.', 'image', 'text', [], async (a, _, ctx) => map(a, ctx, async (i) => {
    const b = await createImageBitmap(asBlob(i));
    try {
        return textItem(`${i.name}: ${b.width} × ${b.height}`, i.name + '.txt');
    }
    finally {
        b.close();
    }
}));
simple('image-b64', 'Image to Base64', 'Image', 'Encode image as a data URL.', 'image', 'text', [], async (a, _, ctx) => map(a, ctx, async (i) => textItem(`data:${asBlob(i).type};base64,${b64(new Uint8Array(await asBlob(i).arrayBuffer()))}`, i.name + '.txt')));
simple('b64-image', 'Base64 to image', 'Image', 'Decode a raster image data URL.', 'text', 'image', [], async (a, _, ctx) => map(a, ctx, async (i) => {
    const s = await asText(i), m = s.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/);
    if (!m)
        throw Error('Expected raster image data URL');
    const b = new Blob([Uint8Array.from(atob(m[2]), x => x.charCodeAt(0))], { type: m[1] });
    const bm = await createImageBitmap(b);
    bm.close();
    return fileItem('decoded.' + (m[1] === 'image/jpeg' ? 'jpg' : m[1].split('/')[1]), b);
}));
// Real PDF generation using JPEG XObjects; no PDF parser or third-party dependency.
simple('images-pdf', 'Images to PDF', 'PDF', 'Create one PDF page per image; rasterized JPEG, not lossless.', 'image', 'file', [], async (a, _, ctx) => {
    if (!a.length)
        throw Error('No images');
    const enc = new TextEncoder(), parts = [], offsets = [0];
    let len = 0;
    const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
    const obj = (n, body) => { offsets[n] = len; push(`${n} 0 obj\n${body}\nendobj\n`); };
    push('%PDF-1.4\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, `<< /Type /Pages /Count ${a.length} /Kids [${a.map((_, j) => `${3 + j * 3} 0 R`).join(' ')}] >>`);
    for (let j = 0; j < a.length; j++) {
        checkAbort(ctx.signal);
        const i = a[j];
        const b = await createImageBitmap(asBlob(i));
        try {
            if (b.width * b.height > 40e6)
                throw Error('Image too large');
            const cv = new OffscreenCanvas(b.width, b.height), g = cv.getContext('2d');
            g.fillStyle = 'white';
            g.fillRect(0, 0, b.width, b.height);
            g.drawImage(b, 0, 0);
            const jpg = new Uint8Array(await (await cv.convertToBlob({ type: 'image/jpeg', quality: .9 })).arrayBuffer());
            const n = 3 + j * 3, w = Math.min(595, b.width), h = w * b.height / b.width;
            obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${n + 1} 0 R >> >> /Contents ${n + 2} 0 R >>`);
            offsets[n + 1] = len;
            push(`${n + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${b.width} /Height ${b.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`);
            push(jpg);
            push('\nendstream\nendobj\n');
            const cmd = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
            obj(n + 2, `<< /Length ${enc.encode(cmd).length} >>\nstream\n${cmd}\nendstream`);
        }
        finally {
            b.close();
        }
    }
    const xref = len;
    push(`xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets.slice(1).map(x => String(x).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return [fileItem('images.pdf', new Blob(parts, { type: 'application/pdf' }))];
});
// Additional local-first utilities, all registered in the same typed engine.
text('normalize-unicode', 'Normalize Unicode', [f('form', 'Normalization', 'NFC', ['NFC', 'NFKC', 'NFD', 'NFKD'])], (s, c) => s.normalize(String(c.form)));
text('trim-lines', 'Trim each line', [], s => s.split(/\r?\n/).map(x => x.trim()).join('\n'));
text('extract-emails', 'Extract email addresses', [], s => [...new Set(s.match(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+/gi) || [])].join('\n'));
text('extract-urls', 'Extract web URLs', [], s => [...new Set((s.match(/https?:\/\/[^\s<>"']+/gi) || []).map(x => x.replace(/[.,;!?\)\]]+$/, '')))].join('\n'));
text('line-numbers', 'Number lines', [f('start', 'Starting number', 1, undefined, 0, 100000)], (s, c) => s.split(/\r?\n/).map((x, j) => `${Number(c.start) + j}. ${x}`).join('\n'));
text('line-filter', 'Filter text lines', [f('contains', 'Contains', ''), f('exclude', 'Exclude matching lines', false)], (s, c) => s.split(/\r?\n/).filter(x => x.includes(String(c.contains)) !== c.exclude).join('\n'));
text('html-escape', 'Escape HTML characters', [], s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;'));
text('json-sort', 'Sort JSON object keys', [], s => { const sort = (v, depth = 0) => { if (depth > 100)
    throw Error('JSON nesting exceeds 100 levels'); if (Array.isArray(v))
    return v.map(x => sort(x, depth + 1)); if (v && typeof v === 'object')
    return Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k, x]) => [k, sort(x, depth + 1)])); return v; }; return JSON.stringify(sort(JSON.parse(s)), null, 2); });
simple('ndjson-json', 'NDJSON to JSON', 'Data', 'Parse one JSON value per non-empty line into an array.', 'any', 'text', [], async (a, _, ctx) => map(a, ctx, async (i) => { const lines = (await asText(i)).split(/\r?\n/).filter(x => x.trim()); if (lines.length > 100000)
    throw Error('Maximum 100,000 records'); return textItem(JSON.stringify(lines.map((x, j) => { try {
    return JSON.parse(x);
}
catch {
    throw Error(`Invalid JSON record ${j + 1}`);
} }), null, 2), 'records.json'); }));
simple('json-ndjson', 'JSON to NDJSON', 'Data', 'Serialize each array element on its own line.', 'any', 'text', [], async (a, _, ctx) => map(a, ctx, async (i) => { const v = JSON.parse(await asText(i)); if (!Array.isArray(v) || v.length > 100000)
    throw Error('Expected an array of up to 100,000 records'); return textItem(v.map(x => JSON.stringify(x)).join('\n'), 'records.ndjson'); }));
tab('trim-cells', 'Trim table cells', [], ([h, ...r]) => h ? [h, ...r.map(row => row.map(x => x.trim()))] : []);
tab('dedupe-key', 'Deduplicate by column', [f('column', 'Unique key header', 'id')], ([h, ...r], c) => { if (!h)
    return []; const j = column(h, c.column), seen = new Set(); return [h, ...r.filter(row => { const k = row[j]; if (seen.has(k))
        return false; seen.add(k); return true; })]; });
tab('drop-columns', 'Remove columns', [f('columns', 'Comma-separated headers', 'email')], ([h, ...r], c) => { if (!h)
    return []; const remove = new Set(String(c.columns).split(',').map(x => column(h, x.trim()))); if (remove.size === h.length)
    throw Error('Keep at least one column'); return [h, ...r].map(row => row.filter((_, j) => !remove.has(j))); });
tab('group-count', 'Group and count rows', [f('column', 'Group header', 'category')], ([h, ...r], c) => { if (!h)
    return []; const j = column(h, c.column), counts = new Map(); for (const row of r)
    counts.set(row[j], (counts.get(row[j]) || 0) + 1); return [[h[j], h[j] === 'count' ? 'row_count' : 'count'], ...[...counts].map(([key, count]) => [key, String(count)])]; });
tab('csv-safe', 'Neutralize spreadsheet formulas', [], rows => rows.map(row => row.map(s => /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(s) ? "'" + s : s)));
simple('split-table', 'Split table into chunks', 'Data', 'Split a table into numbered CSV tables with repeated headers.', 'table', 'table', [f('rows', 'Rows per chunk', 1000, undefined, 1, 100000)], (a, c) => { const out = []; for (const i of a) {
    if (i.kind !== 'table')
        throw Error('Expected table');
    const [h, ...r] = i.rows;
    if (!h)
        continue;
    const n = Number(c.rows);
    for (let j = 0; j < Math.max(1, r.length); j += n) {
        if (out.length >= 1000)
            throw Error('Maximum 1,000 chunks');
        out.push({ kind: 'table', name: `${i.name.replace(/\.[^.]+$/, '')}-${Math.floor(j / n) + 1}.csv`, rows: [h, ...r.slice(j, j + n)] });
    }
} return out; });
simple('checksum-manifest', 'Checksum manifest', 'File', 'Create a CSV manifest of filenames, sizes and SHA-256 hashes.', 'any', 'table', [], async (a, _, ctx) => { const rows = [['filename', 'bytes', 'sha256']]; const seen = new Set(['manifest.csv']); for (const i of a) {
    checkAbort(ctx.signal);
    const name = safeName(i.name);
    if (seen.has(name.toLowerCase()))
        throw Error('Filename collision in checksum manifest: ' + name + '. Rename inputs to unique names first.');
    seen.add(name.toLowerCase());
    rows.push([name, String(asBlob(i).size), await digest(i)]);
} return [{ kind: 'table', name: 'manifest.csv', rows }]; });
simple('join-text', 'Combine text files', 'Text', 'Concatenate UTF-8 inputs into one text file.', 'any', 'text', [f('separator', 'Separator', '\n\n')], async (a, c, ctx) => { const parts = []; let bytes = 0; for (const i of a) {
    checkAbort(ctx.signal);
    bytes += asBlob(i).size;
    if (bytes > 16 * 1024 * 1024)
        throw Error('Combined text exceeds 16 MiB');
    parts.push(await asText(i));
} return [textItem(parts.join(String(c.separator)), 'combined.txt')]; });
add('route-size', 'Route by file size', 'Logic', 'Send items to small or large branches by a KiB threshold.', input(), [p('any', 'small'), p('any', 'large')], [f('kib', 'Threshold KiB', 1024, undefined, 0, 131072)], (i, c) => { const small = [], large = []; for (const x of items(i))
    (asBlob(x).size <= Number(c.kib) * 1024 ? small : large).push(x); return { small, large }; });
add('route-extension', 'Route by extension', 'Logic', 'Split matching file extensions from remaining files.', input(), [p('any', 'match'), p('any', 'other')], [f('extensions', 'Comma-separated extensions', 'png,jpg,jpeg,webp')], (i, c) => { const ext = new Set(String(c.extensions).toLowerCase().split(',').map(s => s.trim().replace(/^\./, ''))); const match = [], other = []; for (const x of items(i))
    (ext.has(x.name.includes('.') ? x.name.split('.').pop().toLowerCase() : '') ? match : other).push(x); return { match, other }; });
simple('gzip', 'Gzip compress', 'File', 'Compress each file using the browser CompressionStream API.', 'any', 'file', [], async (a, _, ctx) => map(a, ctx, async (i) => { if (typeof CompressionStream === 'undefined')
    throw Error('Gzip is unsupported in this browser'); return fileItem(i.name + '.gz', new Blob([await new Response(asBlob(i).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()], { type: 'application/gzip' })); }));
simple('gunzip', 'Gzip decompress', 'File', 'Decompress Gzip files with a 64 MiB output limit per file.', 'any', 'file', [], async (a, _, ctx) => { let total = 0; return map(a, ctx, async (i) => { if (typeof DecompressionStream === 'undefined')
    throw Error('Gzip is unsupported in this browser'); const reader = asBlob(i).stream().pipeThrough(new DecompressionStream('gzip')).getReader(); const parts = []; let size = 0; try {
    for (;;) {
        checkAbort(ctx.signal);
        const { done, value } = await reader.read();
        if (done)
            break;
        size += value.byteLength;
        total += value.byteLength;
        if (size > 64 * 1024 * 1024 || total > 128 * 1024 * 1024)
            throw Error('Gzip output exceeds 64 MiB per file or 128 MiB total');
        parts.push(value);
    }
}
finally {
    await reader.cancel().catch(() => { });
    reader.releaseLock();
} const name = i.name.replace(/\.gz$/i, '') || 'decompressed'; return fileItem(name === i.name ? name + '.out' : name, new Blob(parts, { type: 'application/octet-stream' })); }); });
export const registry = new Map(defs.map(d => [d.id, d]));
export const catalog = defs;
export const defaults = (d) => Object.fromEntries(d.fields.map(x => [x.key, x.default]));
