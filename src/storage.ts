import type { Workflow } from './types.js';
import { parseWorkflow } from './engine.js';
export type Prefs = {
    theme: 'system' | 'light' | 'dark';
    concurrency: number;
    stopOnError: boolean;
    autoDownload: boolean;
    favorites: string[];
    minimap: boolean;
};
export const defaultPrefs: Prefs = { theme: 'system', concurrency: 2, stopOnError: true, autoDownload: false, favorites: [], minimap: true };
const db = () => new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('flowkit', 1); r.onupgradeneeded = () => { r.result.createObjectStore('workflows', { keyPath: 'id' }); r.result.createObjectStore('settings'); r.result.createObjectStore('history', { keyPath: 'id' }); }; r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
async function transact<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> { const d = await db(); return new Promise((resolve, reject) => { const t = d.transaction(store, mode), r = fn(t.objectStore(store)); t.oncomplete = () => { d.close(); resolve(r.result); }; t.onabort = t.onerror = () => { d.close(); reject(t.error || r.error); }; }); }
export const all = () => transact<Workflow[]>('workflows', 'readonly', s => s.getAll());
export const save = (w: Workflow) => transact('workflows', 'readwrite', s => s.put(w));
export const remove = (id: string) => transact('workflows', 'readwrite', s => s.delete(id));
export const getPrefs = async () => ({ ...defaultPrefs, ...await transact<Prefs | undefined>('settings', 'readonly', s => s.get('prefs')) });
export const setPrefs = (p: Prefs) => transact('settings', 'readwrite', s => s.put(p, 'prefs'));
export const history = (h: {
    id: string;
    workflowId: string;
    date: string;
    duration: number;
    count: number;
    failed: boolean;
}) => transact('history', 'readwrite', s => s.put(h));
export const getHistory = () => transact('history', 'readonly', s => s.getAll());
export const clearAll = async () => { for (const store of ['workflows', 'settings', 'history'])
    await transact(store, 'readwrite', s => s.clear()); };
export async function importData(x: unknown) { if (!x || typeof x !== 'object' || !('workflows' in x) || !Array.isArray(x.workflows) || x.workflows.length > 500)
    throw Error('Invalid application backup'); const ws = x.workflows.map(parseWorkflow); let p = { ...defaultPrefs }; if ('preferences' in x && x.preferences && typeof x.preferences === 'object') {
    const v = x.preferences as Partial<Prefs>;
    if (v.theme && ['system', 'light', 'dark'].includes(v.theme))
        p.theme = v.theme;
    if (Number.isInteger(v.concurrency) && v.concurrency! >= 1 && v.concurrency! <= 4)
        p.concurrency = v.concurrency!;
    for (const k of ['stopOnError', 'autoDownload', 'minimap'] as const)
        if (typeof v[k] === 'boolean')
            p[k] = v[k]!;
    if (Array.isArray(v.favorites))
        p.favorites = v.favorites.filter(s => typeof s === 'string').slice(0, 100);
} for (const w of ws)
    await save(w); await setPrefs(p); return p; }
