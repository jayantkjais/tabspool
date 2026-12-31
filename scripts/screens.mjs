import {session} from '../tests/support.mjs';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const dir=resolve('docs');
await mkdir(dir,{recursive:true});
await session(async({context,root})=>{
  const p=await context.newPage();
  await p.goto(root+'index.html');
  await p.waitForSelector('#start:not([inert])');
  await p.evaluate(()=>document.fonts.ready);
  const shot=async(name,width,height)=>{
    await p.setViewportSize({width,height});
    await p.evaluate(()=>{window.scrollTo(0,0);});
    await p.screenshot({path:resolve(dir,name+'.jpg'),quality:94,animations:'disabled'});
  };
  await shot('welcome',1440,850);
  await p.click('#theme');
  await shot('narrow',390,844);
  await p.click('#theme');
  await p.press('#sample','Enter');
  await p.waitForSelector('#desk');
  await p.click('#sampleCompare');
  await shot('sample',1366,878);
  await p.click('#clear');
  await p.waitForSelector('#start:not([inert])');
  const pick=async(id,name)=>{
    const data=await readFile(new URL('../examples/'+name,import.meta.url));
    await p.setInputFiles(id,{name,mimeType:'text/plain',buffer:data});
  };
  await pick('#file','reading-list.txt');
  await p.waitForSelector('#desk');
  await p.click('#compare');
  await p.click('#buttons .primary');
  await pick('#referenceFile','already-saved.txt');
  await p.waitForSelector('#reference:visible');
  await p.click('#theme');
  await shot('compare',1420,970);
  await shot('queue',390,844);
  await p.click('#theme');
  await p.click('#export');
  await shot('export',390,844);
});
