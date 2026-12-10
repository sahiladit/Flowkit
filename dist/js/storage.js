import { parseWorkflow } from './engine.js';
export const defaultPrefs = { theme: 'system', concurrency: 2, stopOnError: true, autoDownload: false, favorites: [], minimap: true };
const db = () => new Promise((resolve, reject) => { const r = indexedDB.open('flowkit', 1); r.onupgradeneeded = () => { r.result.createObjectStore('workflows', { keyPath: 'id' }); r.result.createObjectStore('settings'); r.result.createObjectStore('history', { keyPath: 'id' }); }; r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
async function transact(store, mode, fn) { const d = await db(); return new Promise((resolve, reject) => { const t = d.transaction(store, mode), r = fn(t.objectStore(store)); t.oncomplete = () => { d.close(); resolve(r.result); }; t.onabort = t.onerror = () => { d.close(); reject(t.error || r.error); }; }); }
export const all = () => transact('workflows', 'readonly', s => s.getAll());
export const save = (w) => transact('workflows', 'readwrite', s => s.put(w));
export const remove = (id) => transact('workflows', 'readwrite', s => s.delete(id));
export const getPrefs = async () => ({ ...defaultPrefs, ...await transact('settings', 'readonly', s => s.get('prefs')) });
export const setPrefs = (p) => transact('settings', 'readwrite', s => s.put(p, 'prefs'));
export const history = (h) => transact('history', 'readwrite', s => s.put(h));
export const getHistory = () => transact('history', 'readonly', s => s.getAll());
export const clearAll = async () => {
    for (const store of ['workflows', 'settings', 'history'])
        await transact(store, 'readwrite', s => s.clear());
};
export async function importData(x) {
    if (!x || typeof x !== 'object' || !('workflows' in x) || !Array.isArray(x.workflows) || x.workflows.length > 500)
        throw Error('Invalid application backup');
    const ws = x.workflows.map(parseWorkflow);
    let p = { ...defaultPrefs };
    if ('preferences' in x && x.preferences && typeof x.preferences === 'object') {
        const v = x.preferences;
        if (v.theme && ['system', 'light', 'dark'].includes(v.theme))
            p.theme = v.theme;
        if (Number.isInteger(v.concurrency) && v.concurrency >= 1 && v.concurrency <= 4)
            p.concurrency = v.concurrency;
        for (const k of ['stopOnError', 'autoDownload', 'minimap'])
            if (typeof v[k] === 'boolean')
                p[k] = v[k];
        if (Array.isArray(v.favorites))
            p.favorites = v.favorites.filter(s => typeof s === 'string').slice(0, 100);
    }
    for (const w of ws)
        await save(w);
    await setPrefs(p);
    return p;
}
