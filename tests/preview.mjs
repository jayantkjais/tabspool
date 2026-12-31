import {session} from './support.mjs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const src=pathToFileURL(resolve(process.argv[2]||'.artifacts/tabspool.html')).href;
await session(async({context})=>{
  const p=await context.newPage();
  const problems=[];
  p.setDefaultTimeout(8000);
  p.on('request',r=>{ if(!r.url().startsWith('data:')&&!r.url().startsWith('blob:')&&r.url()!==src) problems.push(r.url().slice(0,120)); });
  p.on('console',m=>{ if (m.type()==='error') problems.push(m.text().slice(0,110)); });
  p.on('pageerror',e=>problems.push(e.message));
  await context.setOffline(true);
  await p.goto(src);
  await p.waitForSelector('#start:not([inert])');
  await p.evaluate(()=>document.fonts.ready);
  assert.equal(await p.innerText('#headline'),'Find the missing tabs.');
  assert(!await p.isVisible('#backup'));
  for (const width of [320,390,1280]) {
    await p.setViewportSize({width,height:760});
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  const urls=['one','two','three','four','one'].map(name=>'https://'+name+'.example.test/');
  await p.fill('#paste',urls.join('\n'));
  await p.click('#import');
  await p.waitForSelector('#desk:visible');
  assert(!await p.isVisible('#detect'));
  await p.click('#compare');
  await p.click('#buttons .primary');
  await p.setInputFiles('#referenceFile',{name:'other.txt',mimeType:'text/plain',buffer:Buffer.from(urls[0]+'\n'+urls[2])});
  await p.waitForSelector('#reference:visible');
  assert.deepEqual(await p.locator('#preview .num').allTextContents(),['2','4']);
  const [file]=await Promise.all([p.waitForEvent('download'),p.click('#action')]);
  const exported=await readFile(await file.path(),'utf8');
  assert.equal(exported,'# Group 1\n'+urls[1]+'\n'+urls[3]+'\n');
  await p.getByRole('button',{name:'Exclude these links'}).click();
  assert(await p.isDisabled('#action'));
  assert.deepEqual(problems,[]);
  console.log('Offline, two-list comparison, exact text download, font loading and zero external requests passed');
});
