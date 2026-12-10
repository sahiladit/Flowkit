import { direct } from './engine.js';
import { asBlob, checkAbort } from './types.js';
// Small, deterministic operations do not need a worker. User-controlled regex
// always stays in a terminable worker, even when workers are unavailable.
const smallText = new Set(['upper', 'lower', 'title', 'trim', 'empty-lines', 'replace', 'sort-lines', 'unique-lines', 'word-count', 'char-count', 'base64-encode', 'base64-decode', 'url-encode', 'url-decode', 'slug', 'json-format', 'json-min', 'json-check', 'json-sort', 'trim-lines', 'normalize-unicode', 'text-file', 'parse-csv', 'json-csv', 'csv-json']);
const sources = new Set(['files', 'images', 'text']);
const passthrough = new Set(['download', 'preview', 'pass']);
export const workerRunner = async (node, inputs, ctx) => {
    checkAbort(ctx.signal);
    const items = Object.values(inputs).flat();
    const size = items.reduce((n, i) => n + asBlob(i).size, 0) + ctx.text.length * 2;
    if (sources.has(node.type) || passthrough.has(node.type) || ((smallText.has(node.type) || ['csv', 'json'].includes(node.type)) && size <= 256 * 1024)) {
        return direct(node, inputs, ctx);
    }
    // Only retry if the worker failed BEFORE processing began. Never rerun a
    // timed-out, cancelled or failed processor, or regex on the main thread.
    const fallback = (reason) => {
        checkAbort(ctx.signal);
        if (node.type === 'regex-replace' || size + ctx.files.reduce((n, f) => n + f.size, 0) > 8 * 1024 * 1024 || items.length > 10 || ctx.files.length > 10) {
            throw Error(`Processing worker unavailable: ${reason}. Open FlowKit on localhost in an up-to-date browser.`);
        }
        ctx.log(`Worker unavailable; processing this small task directly (${reason}).`);
        return direct(node, inputs, ctx);
    };
    return new Promise((resolve, reject) => {
        let worker;
        try {
            worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
        }
        catch (e) {
            Promise.resolve().then(() => fallback(String(e))).then(resolve, reject);
            return;
        }
        let started = false, settled = false, timer;
        const finish = () => { if (settled)
            return false; settled = true; clearTimeout(timer); worker.terminate(); ctx.signal.removeEventListener('abort', abort); return true; };
        const abort = () => { if (finish())
            reject(new DOMException('Cancelled', 'AbortError')); };
        const startupFailed = (message) => { if (!finish())
            return; if (started)
            reject(Error(message));
        else
            Promise.resolve().then(() => fallback(message)).then(resolve, reject); };
        timer = setTimeout(() => startupFailed('Worker did not initialize'), 4000);
        ctx.signal.addEventListener('abort', abort, { once: true });
        if (ctx.signal.aborted) {
            abort();
            return;
        }
        worker.onmessage = e => {
            if (settled)
                return;
            if (e.data.ready && !started) {
                started = true;
                clearTimeout(timer);
                timer = setTimeout(() => startupFailed('Processing time limit exceeded'), node.type === 'regex-replace' ? 3000 : 120000);
                try {
                    worker.postMessage({ node, inputs, files: [], text: ['csv', 'json'].includes(node.type) ? ctx.text : '' });
                }
                catch (err) {
                    startupFailed(String(err));
                }
                return;
            }
            if (!started)
                return;
            if (e.data.log) {
                ctx.log(e.data.log);
                return;
            }
            if (finish()) {
                if (e.data.error !== undefined)
                    reject(Error(String(e.data.error)));
                else if (e.data.result)
                    resolve(e.data.result);
                else
                    reject(Error('Worker returned no result'));
            }
        };
        worker.onerror = e => { e.preventDefault(); startupFailed(e.message || 'Worker script failed to load'); };
        worker.onmessageerror = () => startupFailed('Worker message could not be read');
    });
};
