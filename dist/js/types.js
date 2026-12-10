import { stringifyCSV } from './csv.js';
export const uid = () => crypto.randomUUID();
export const newWorkflow = (name = 'Untitled workflow') => ({ schemaVersion: 1, id: uid(), name, description: '', nodes: [], edges: [], createdAt: new Date().toISOString(), modifiedAt: new Date().toISOString(), favorite: false });
export const safeName = (s) => s.replace(/[\\/\u0000-\u001f\u007f:*?"<>|]/g, '_').replace(/^\.+/, '_').slice(0, 180) || 'file';
export const fileItem = (name, blob) => ({ kind: /^image\/(png|jpeg|webp|gif|bmp|avif)$/.test(blob.type) ? 'image' : 'file', name: safeName(name), blob });
export const textItem = (text, name = 'output.txt') => ({ kind: 'text', name, text });
export const asBlob = (i) => 'blob' in i ? i.blob : new Blob([i.kind === 'text' ? i.text : stringifyCSV(i.rows)], { type: i.kind === 'table' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8' });
export const asText = async (i) => {
    if (i.kind === 'text')
        return i.text;
    if (i.kind === 'table')
        return stringifyCSV(i.rows);
    if (i.blob.size > 16 * 1024 * 1024)
        throw Error('Text exceeds 16 MiB');
    const value = new TextDecoder('utf-8', { fatal: true }).decode(await i.blob.arrayBuffer());
    if (value.includes('\u0000'))
        throw Error('Input appears to be binary, not UTF-8 text');
    return value;
};
export const checkAbort = (s) => {
    if (s.aborted)
        throw new DOMException('Cancelled', 'AbortError');
};
