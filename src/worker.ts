import { direct } from './engine.js';
import { type Node, type Item } from './types.js';
self.onmessage = async (e: MessageEvent<{
    node: Node;
    inputs: Record<string, Item[]>;
    files: File[];
    text: string;
}>) => { try {
    const result = await direct(e.data.node, e.data.inputs, { files: e.data.files, text: e.data.text, signal: new AbortController().signal, log: message => self.postMessage({ log: message }) });
    self.postMessage({ result });
}
catch (err) {
    self.postMessage({ error: err instanceof Error ? err.message : String(err) });
} };

self.postMessage({ ready: true });
