import test from 'node:test';
import assert from 'node:assert/strict';
import {workerRunner} from '../dist/js/runner.js';
import {makeNode,execute,direct} from '../dist/js/engine.js';
import {textItem} from '../dist/js/types.js';
import {fromTemplate} from '../dist/js/templates.js';
const ctx=(text='',files=[])=>({text,files,signal:new AbortController().signal,log:()=>{}});
const workflow=(...steps)=>fromTemplate({name:'test',description:'',category:'Test',steps});
const original=globalThis.Worker;
function useWorker(t, W){globalThis.Worker=W;t.after(()=>{if(original===undefined)delete globalThis.Worker;else globalThis.Worker=original;});}
class BlockedWorker { constructor(){throw new DOMException('Blocked by policy','SecurityError');} }
test('simple quick text tool completes without a worker or eval',async t=>{useWorker(t,BlockedWorker);const r=await execute(workflow('text','upper'),ctx('hello flowkit'),{runner:workerRunner});assert.equal(r.failed,false);assert.equal(r.outputs[0].text,'HELLO FLOWKIT');});
test('blocked worker falls back for a bounded checksum operation',async t=>{useWorker(t,BlockedWorker);const r=await execute(workflow('files','hash'),ctx('',[new File(['abc'],'a.txt')]),{runner:workerRunner});assert.equal(r.failed,false);assert.match(r.outputs[0].text,/^ba7816bf8f01cfea/);});
test('blocked worker never runs user regex on main thread',async t=>{useWorker(t,BlockedWorker);await assert.rejects(()=>workerRunner(makeNode('regex-replace'),{in:[textItem('x')]},ctx()),/Processing worker unavailable/);});
test('worker ready handshake executes actual registry function',async t=>{class ReadyWorker{constructor(){queueMicrotask(()=>this.onmessage({data:{ready:true}}));}postMessage(data){void direct(data.node,data.inputs,ctx(data.text,data.files)).then(result=>this.onmessage({data:{result}}));}terminate(){this.terminated=true;}}useWorker(t,ReadyWorker);const r=await workerRunner(makeNode('hash'),{in:[textItem('abc')]},ctx());assert.match(r.out[0].text,/^ba7816bf8f01cfea/);});
test('worker processing errors do not trigger fallback or hang',async t=>{class ErrorWorker{constructor(){queueMicrotask(()=>this.onmessage({data:{ready:true}}));}postMessage(){queueMicrotask(()=>this.onmessage({data:{error:'actual worker error'}}));}terminate(){}}useWorker(t,ErrorWorker);await assert.rejects(()=>workerRunner(makeNode('hash'),{in:[textItem('abc')]},ctx()),/actual worker error/);});
test('invalid JSON fails clearly instead of returning a fake output',async()=>{const r=await execute(workflow('text','json-format'),ctx('bad json'),{runner:workerRunner});assert.equal(r.failed,true);assert.equal(r.outputs.length,0);});
test('empty filtered branch reports zero outputs without failure',async()=>{const r=await execute(workflow('files','extension'),ctx('',[new File(['x'],'a.txt')]),{runner:workerRunner});assert.equal(r.failed,false);assert.equal(r.outputs.length,0);});
