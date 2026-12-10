import { stringifyCSV } from './csv.js';
export type Kind = 'file' | 'image' | 'text' | 'table';
export type Item = {
    kind: 'file' | 'image';
    name: string;
    blob: Blob;
} | {
    kind: 'text';
    name: string;
    text: string;
} | {
    kind: 'table';
    name: string;
    rows: string[][];
};
export type Param = string | number | boolean;
export type Config = Record<string, Param>;
export type Field = {
    key: string;
    label: string;
    type: 'text' | 'textarea' | 'number' | 'boolean' | 'select';
    default: Param;
    options?: string[];
    min?: number;
    max?: number;
};
export type Port = {
    id: string;
    kind: Kind | 'any';
};
export type NodeDef = {
    id: string;
    label: string;
    category: string;
    description: string;
    inputs: Port[];
    outputs: Port[];
    fields: Field[];
    version: 1;
    run: (inputs: Record<string, Item[]>, config: Config, ctx: Context) => Promise<Record<string, Item[]>> | Record<string, Item[]>;
};
export type Context = {
    signal: AbortSignal;
    files: File[];
    text: string;
    log: (message: string) => void;
};
export type Node = {
    id: string;
    type: string;
    config: Config;
    x: number;
    y: number;
};
export type Edge = {
    id: string;
    from: string;
    out: string;
    to: string;
    in: string;
};
export type Workflow = {
    schemaVersion: 1;
    id: string;
    name: string;
    description: string;
    nodes: Node[];
    edges: Edge[];
    createdAt: string;
    modifiedAt: string;
    favorite: boolean;
};
export type Status = 'pending' | 'running' | 'completed' | 'failed' | 'skipped' | 'cancelled';
export type Update = {
    id: string;
    status: Status;
    message?: string;
    ms?: number;
};
export const uid = () => crypto.randomUUID();
export const newWorkflow = (name = 'Untitled workflow'): Workflow => ({ schemaVersion: 1, id: uid(), name, description: '', nodes: [], edges: [], createdAt: new Date().toISOString(), modifiedAt: new Date().toISOString(), favorite: false });
export const safeName = (s: string) => s.replace(/[\\/\u0000-\u001f\u007f:*?"<>|]/g, '_').replace(/^\.+/, '_').slice(0, 180) || 'file';
export const fileItem = (name: string, blob: Blob): Item => ({ kind: /^image\/(png|jpeg|webp|gif|bmp|avif)$/.test(blob.type) ? 'image' : 'file', name: safeName(name), blob });
export const textItem = (text: string, name = 'output.txt'): Item => ({ kind: 'text', name, text });
export const asBlob = (i: Item): Blob => 'blob' in i ? i.blob : new Blob([i.kind === 'text' ? i.text : stringifyCSV(i.rows)], { type: i.kind === 'table' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8' });
export const asText = async (i: Item) => { if (i.kind === 'text')
    return i.text; if (i.kind === 'table')
    return stringifyCSV(i.rows); if (i.blob.size > 16 * 1024 * 1024)
    throw Error('Text exceeds 16 MiB'); const value = new TextDecoder('utf-8', { fatal: true }).decode(await i.blob.arrayBuffer()); if (value.includes('\u0000'))
    throw Error('Input appears to be binary, not UTF-8 text'); return value; };
export const checkAbort = (s: AbortSignal) => { if (s.aborted)
    throw new DOMException('Cancelled', 'AbortError'); };
