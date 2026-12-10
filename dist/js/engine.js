import { registry, defaults } from './nodes.js';
import { uid, checkAbort, asBlob } from './types.js';
export const compatible = (a, b) => a.kind === 'any' || b.kind === 'any' || a.kind === b.kind || (a.kind === 'image' && b.kind === 'file');
export function validateConfig(n) {
    const d = registry.get(n.type);
    if (!d)
        throw Error(`Unknown node ${n.type}`);
    if (!n.config || typeof n.config !== 'object' || Array.isArray(n.config))
        throw Error('Invalid configuration');
    for (const key of Object.keys(n.config))
        if (!d.fields.some(f => f.key === key))
            throw Error(`Unknown parameter ${key}`);
    for (const f of d.fields) {
        const v = n.config[f.key];
        if (typeof v !== typeof f.default || (typeof v === 'number' && (!Number.isFinite(v) || v < (f.min ?? -Infinity) || v > (f.max ?? Infinity) || !Number.isInteger(v))) || (typeof v === 'string' && v.length > 4096) || (f.options && !f.options.includes(String(v))))
            throw Error(`${d.label}: invalid ${f.label}`);
    }
}
export function order(w, requireInputs = true) {
    if (w.nodes.length > 100 || w.edges.length > 500)
        throw Error('Workflow exceeds graph limits');
    const nodes = new Map(w.nodes.map(n => [n.id, n]));
    if (nodes.size !== w.nodes.length)
        throw Error('Duplicate node ID');
    if (new Set(w.edges.map(e => e.id)).size !== w.edges.length)
        throw Error('Duplicate connection ID');
    const degree = new Map(w.nodes.map(n => [n.id, 0]));
    const pairs = new Set();
    for (const n of w.nodes)
        validateConfig(n);
    for (const e of w.edges) {
        const a = nodes.get(e.from), b = nodes.get(e.to);
        if (!a || !b)
            throw Error('Missing connection endpoint');
        const ao = registry.get(a.type).outputs.find(p => p.id === e.out), bi = registry.get(b.type).inputs.find(p => p.id === e.in);
        if (!ao || !bi || !compatible(ao, bi))
            throw Error('Incompatible connection');
        const key = JSON.stringify([e.from, e.out, e.to, e.in]);
        if (pairs.has(key))
            throw Error('Duplicate connection');
        pairs.add(key);
        degree.set(b.id, degree.get(b.id) + 1);
    }
    if (requireInputs)
        for (const n of w.nodes)
            for (const p of registry.get(n.type).inputs)
                if (!w.edges.some(e => e.to === n.id && e.in === p.id))
                    throw Error(`${registry.get(n.type).label}: missing input`);
    const q = w.nodes.filter(n => degree.get(n.id) === 0), out = [];
    while (q.length) {
        const n = q.shift();
        out.push(n);
        for (const e of w.edges.filter(e => e.from === n.id)) {
            degree.set(e.to, degree.get(e.to) - 1);
            if (!degree.get(e.to))
                q.push(nodes.get(e.to));
        }
    }
    if (out.length !== w.nodes.length)
        throw Error('Cycles are not allowed');
    return out;
}
export const makeNode = (type, x = 0, y = 0) => ({ id: uid(), type, config: defaults(registry.get(type)), x, y });
export function connect(w, from, out, to, input = 'in') { const e = { id: uid(), from, out, to, in: input }; order({ ...w, edges: [...w.edges, e] }, false); return e; }
const isRecord = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v, max = 256) => typeof v === 'string' && v.length <= max && v.length > 0;
export function parseWorkflow(raw) {
    if (!isRecord(raw) || raw.schemaVersion !== 1 || !str(raw.id) || !str(raw.name) || typeof raw.description !== 'string' || raw.description.length > 4096 || !Array.isArray(raw.nodes) || !Array.isArray(raw.edges) || !str(raw.createdAt) || !str(raw.modifiedAt) || !Number.isFinite(Date.parse(raw.createdAt)) || !Number.isFinite(Date.parse(raw.modifiedAt)))
        throw Error('Invalid or unsupported workflow schema');
    if (raw.nodes.length > 100 || raw.edges.length > 500)
        throw Error('Workflow too large');
    const nodes = raw.nodes.map(n => {
        if (!isRecord(n) || !str(n.id) || !str(n.type) || !registry.has(n.type) || !isRecord(n.config) || typeof n.x !== 'number' || typeof n.y !== 'number' || !Number.isFinite(n.x) || !Number.isFinite(n.y) || Math.abs(n.x) > 100000 || Math.abs(n.y) > 100000)
            throw Error('Invalid node');
        const config = Object.fromEntries(Object.entries(n.config));
        const node = { id: n.id, type: n.type, config, x: n.x, y: n.y };
        validateConfig(node);
        return node;
    });
    const edges = raw.edges.map(e => {
        if (!isRecord(e) || !str(e.id) || !str(e.from) || !str(e.to) || !str(e.out) || !str(e.in))
            throw Error('Invalid connection');
        return { id: e.id, from: e.from, to: e.to, out: e.out, in: e.in };
    });
    const w = { schemaVersion: 1, id: raw.id, name: raw.name, description: raw.description, nodes, edges, createdAt: raw.createdAt, modifiedAt: raw.modifiedAt, favorite: raw.favorite === true };
    order(w, false);
    return w;
}
export async function direct(n, inputs, ctx) { return registry.get(n.type).run(inputs, n.config, ctx); }
export async function execute(w, ctx, opts = {}) {
    const sorted = order(w);
    if (!sorted.length)
        throw Error('Add a node first');
    if (ctx.files.length > 100 || ctx.files.reduce((s, f) => s + f.size, 0) > 128 * 1024 * 1024)
        throw Error('Input limit: 100 files / 128 MiB');
    if (ctx.text.length > 16 * 1024 * 1024)
        throw Error('Runtime text too large');
    const results = new Map(), remaining = new Map(w.nodes.flatMap(n => registry.get(n.type).outputs.map(p => [JSON.stringify([n.id, p.id]), w.edges.filter(e => e.from === n.id && e.out === p.id).length]))), states = new Map(), active = new Map();
    const publish = (id, status, message, ms) => { states.set(id, status); opts.update?.({ id, status, message, ms }); };
    for (const n of sorted)
        publish(n.id, 'pending');
    let failed = false;
    const start = async (n) => {
        const at = performance.now();
        publish(n.id, 'running');
        try {
            checkAbort(ctx.signal);
            const d = registry.get(n.type), inputs = {};
            for (const p of d.inputs) {
                inputs[p.id] = w.edges.filter(e => e.to === n.id && e.in === p.id).flatMap(e => results.get(e.from)?.[e.out] || []);
                if (p.kind !== 'any' && inputs[p.id].some(i => i.kind !== p.kind && !(p.kind === 'file' && i.kind === 'image')))
                    throw Error(`Expected ${p.kind} input`);
            }
            for (const e of w.edges.filter(e => e.to === n.id)) {
                const key = JSON.stringify([e.from, e.out]);
                const count = (remaining.get(key) || 1) - 1;
                remaining.set(key, count);
                const source = w.nodes.find(x => x.id === e.from);
                if (!count && !['download', 'preview'].includes(source.type)) {
                    const prior = results.get(e.from);
                    if (prior)
                        delete prior[e.out];
                }
            }
            if (d.inputs.length && d.inputs.every(p => !inputs[p.id].length)) {
                results.set(n.id, Object.fromEntries(d.outputs.map(p => [p.id, []])));
                publish(n.id, 'skipped', 'No items on this branch');
                return;
            }
            const out = await (opts.runner || direct)(n, inputs, ctx);
            checkAbort(ctx.signal);
            let size = 0;
            for (const p of d.outputs) {
                if (!Array.isArray(out[p.id]))
                    throw Error('Missing output port');
                for (const i of out[p.id]) {
                    if (p.kind !== 'any' && i.kind !== p.kind && !(p.kind === 'file' && i.kind === 'image'))
                        throw Error('Unexpected output type');
                    size += asBlob(i).size;
                }
            }
            if (size > 128 * 1024 * 1024)
                throw Error('Node output exceeds 128 MiB');
            const retained = [...results.values()].flatMap(x => Object.values(x)).flat().reduce((sum, i) => sum + asBlob(i).size, 0);
            if (size + retained > 256 * 1024 * 1024)
                throw Error('Retained outputs exceed 256 MiB');
            ctx.log(`${d.label}: ${Object.values(inputs).flat().reduce((sum, i) => sum + asBlob(i).size, 0)} input bytes → ${size} output bytes`);
            results.set(n.id, out);
            publish(n.id, 'completed', undefined, performance.now() - at);
        }
        catch (e) {
            if (ctx.signal.aborted)
                publish(n.id, 'cancelled', 'Cancelled');
            else {
                failed = true;
                publish(n.id, 'failed', e instanceof Error ? e.message : String(e), performance.now() - at);
            }
        }
    };
    const max = Math.max(1, Math.min(4, opts.concurrency || 1));
    while (sorted.some(n => states.get(n.id) === 'pending') || active.size) {
        for (const n of sorted) {
            if (states.get(n.id) !== 'pending')
                continue;
            const deps = w.edges.filter(e => e.to === n.id).map(e => states.get(e.from));
            if (ctx.signal.aborted) {
                publish(n.id, 'cancelled');
                continue;
            }
            if ((failed && opts.stopOnError !== false) || deps.some(s => s === 'failed' || s === 'cancelled')) {
                publish(n.id, 'skipped', 'Upstream failure or stop-on-error');
                continue;
            }
            if (active.size < max && deps.every(s => s === 'completed' || s === 'skipped')) {
                const work = start(n).finally(() => active.delete(n.id));
                active.set(n.id, work);
            }
        }
        if (active.size)
            await Promise.race(active.values());
    }
    const outputs = sorted.flatMap(n => Object.entries(results.get(n.id) || {}).filter(([port]) => n.type === 'download' || n.type === 'preview' || !w.edges.some(e => e.from === n.id && e.out === port)).flatMap(([, v]) => v));
    return { outputs, states, failed };
}
