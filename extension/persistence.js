import {packState,parseInput,serialize,unpackState} from './importer.js';

// Only the current Chrome session can keep a queue. Long-term backups require
// an explicit file download. Compress the immutable rows once on import.
const storage=globalThis.chrome?.storage?.session;
const DATA='tabspool.input';
const STATE='tabspool.state';
let pending=Promise.resolve();

async function compress(text) {
  const bytes=new Uint8Array(await new Response(
    new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  let binary='';
  for (let i=0; i<bytes.length; i+=0x4000) binary+=String.fromCharCode(...bytes.subarray(i,i+0x4000));
  return btoa(binary);
}

async function expand(code) {
  const bytes=Uint8Array.from(atob(code),s=>s.charCodeAt(0));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
}

// Capture each change at call time, and serialize writes so a late search
// save cannot overwrite the recovery marker of an in-flight tab.
function schedule(task) {
  if (!storage) return Promise.resolve();
  const result=pending.then(task);
  pending=result.catch(()=>{});
  return result;
}

export function replaceQueue(list) {
  if (!storage) return Promise.resolve();
  const data=serialize(list), state=JSON.stringify(packState(list));
  return schedule(async()=>{
    const encoded=await compress(data);
    await storage.set({[DATA]:encoded,[STATE]:state});
  });
}

export function saveProgress(list) {
  const state=JSON.stringify(packState(list));
  return schedule(()=>storage.set({[STATE]:state}));
}

export function forgetQueue() {
  return schedule(()=>storage.remove([DATA,STATE]));
}

export async function recall() {
  if (!storage) return null;
  const saved=await storage.get([DATA,STATE]);
  if (!saved[DATA]) return null;
  const list=parseInput(await expand(saved[DATA]));
  if (!saved[STATE]) throw Error('Missing progress record.');
  Object.assign(list,unpackState(JSON.parse(saved[STATE]),list.rows.length));
  return list;
}
