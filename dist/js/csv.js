export function parseCSV(text, delimiter = ',') {
    if (text.length > 16 * 1024 * 1024)
        throw Error('Text exceeds 16 MiB');
    text = text.replace(/^\uFEFF/, '');
    if (!text)
        return [];
    let rows = [], row = [], field = '', quoted = false, closed = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quoted) {
            if (c === '"') {
                if (text[i + 1] === '"') {
                    field += '"';
                    i++;
                }
                else {
                    quoted = false;
                    closed = true;
                }
            }
            else
                field += c;
            continue;
        }
        if (c === delimiter) {
            row.push(field);
            field = '';
            closed = false;
        }
        else if (c === '\n' || c === '\r') {
            if (c === '\r' && text[i + 1] === '\n')
                i++;
            row.push(field);
            rows.push(row);
            row = [];
            field = '';
            closed = false;
        }
        else if (closed)
            throw Error('Unexpected character after quoted field');
        else if (c === '"') {
            if (field)
                throw Error('Unexpected quote');
            quoted = true;
        }
        else
            field += c;
    }
    if (quoted)
        throw Error('Unclosed quoted field');
    if (field || row.length || closed || !/[\r\n]$/.test(text)) {
        row.push(field);
        rows.push(row);
    }
    if (rows.length > 100000)
        throw Error('Maximum 100,000 rows');
    if (rows.some(r => r.length !== rows[0].length))
        throw Error('CSV rows have inconsistent column counts');
    return rows;
}
export function stringifyCSV(rows) { return rows.map(r => r.map(s => /[",\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s).join(',')).join('\r\n'); }
export function jsonRows(text) {
    const a = JSON.parse(text);
    if (!Array.isArray(a) || !a.every(x => x && typeof x === 'object' && !Array.isArray(x)))
        throw Error('Expected an array of JSON objects');
    const keys = [...new Set(a.flatMap(x => Object.keys(x)))];
    return [keys, ...a.map(x => keys.map(k => Object.hasOwn(x, k) ? typeof x[k] === 'string' ? x[k] : JSON.stringify(x[k]) ?? '' : ''))];
}
