import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {session} from './support.mjs';

const requests=[];
const errors=[];
const server=createServer((req,res)=>{
  if (/^\/\d+$/.test(req.url)) requests.push(Number(req.url.slice(1)));
  res.writeHead(200,{'content-type':'text/html; charset=utf-8'});
  res.end('<!doctype html><title>Saved tab</title><p>Restored locally</p>');
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port+'/';
const many=n=>Array.from({length:n},(_,i)=>base+(i+1)+' | Link '+(i+1)).join('\n');
const file=(name,text)=>({name,mimeType:'text/plain',buffer:Buffer.from(text)});
const tabs=p=>p.locator('#preview .num').allTextContents();
const by=label=>({name:label,exact:true});

async function download(p,label) {
  const [d]=await Promise.all([p.waitForEvent('download'),p.getByRole('button',by(label)).click()]);
  return readFile(await d.path(),'utf8');
}

async function until(condition) {
  for(let i=0;i<120;i++) {
    if(await condition()) return;
    await delay(50);
  }
  assert.fail('Timed out waiting for '+condition.toString());
}

async function app({context,root}) {
  const p=await context.newPage();
  p.setDefaultTimeout(12500);
  p.on('pageerror',e=>errors.push(e.message));
  // An importer must not contact any listed sites. Only permit this local
  // HTTP server for actual tab-open tests.
  await context.route(/^https?:/,route=>{
    const u=route.request().url();
    if (u.startsWith(base)) return route.continue();
    errors.push('Unexpected network request');
    return route.abort();
  });
  await p.goto(root+'index.html');
  await p.waitForSelector('#start:not([inert])');
  await p.evaluate(()=>document.fonts.ready);
  return p;
}

async function layout(p) {
  for(const size of [16,24]) {
    await p.evaluate(n=>document.documentElement.style.fontSize=n+'px',size);
    for(const w of [320,375,390,620,768,812,1024,1366,1920]) {
      await p.setViewportSize({width:w,height:w<750?600:830});
      const spill=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('dialog[open]')]
        .map(e=>e.scrollWidth-e.clientWidth));
      assert(spill.every(n=>n<=1),'horizontal overflow at '+w+' / '+size+'px');
    }
  }
  await p.evaluate(()=>document.documentElement.style.removeProperty('font-size'));
  await p.setViewportSize({width:1390,height:900});
}

async function clear(p) {
  await p.click('#clear');
  if (await p.isVisible('#sheet[open]')) await p.click('#buttons .primary');
  await p.waitForSelector('#start:not([inert])');
}

async function main(state) {
  const {context,root}=state;
  const p=await app(state);
  assert.equal(await p.evaluate(()=>chrome.permissions.contains({permissions:['tabs']})),false);
  await layout(p);
  await p.press('#help','Enter');
  await p.waitForSelector('#sheet[open]');
  await p.keyboard.press('Escape');
  await p.click('#theme');
  assert.equal(await p.getAttribute('html','data-dark'),'true');
  await p.press('#sample','Enter');
  await p.waitForSelector('#desk:visible');
  assert.equal(await p.textContent('#scope'),'15 ready  ·  3 skipped');
  await p.click('#sampleCompare');
  await p.waitForSelector('#reference:visible');
  assert.deepEqual(await tabs(p),['3','6','7']);
  await p.click('#clearReference');
  assert.deepEqual(await tabs(p),['1','2','3']);
  await p.check('#sizes input[value="10"]');
  await p.click('#action');
  await p.click('#pause');
  await p.waitForFunction(()=>document.getElementById('progress').textContent.includes('Stopped.'));
  assert.equal(context.pages().length,2);
  assert.equal(requests.length,0);
  assert.deepEqual(await p.evaluate(()=>chrome.storage.session.get(null)),{});
  await clear(p);
  console.log('Keyboard, theme, example isolation and cancellation passed');

  await p.click('#twoLists');
  await p.fill('#paste',many(5));
  await p.setInputFiles('#fileB',file('saved.txt',base+'2\n'+base+'4'));
  await p.waitForSelector('#removeB:visible');
  await p.click('#import');
  await p.getByRole('button',by('Review A without B')).click();
  await p.waitForSelector('#desk:visible');
  assert.deepEqual(await tabs(p),['1','3','5']);
  assert.equal(await p.textContent('#reference p'),'Full list · 2 shared links across 2 rows.');
  await p.fill('#range','1-2');
  assert.equal(await p.innerText('#scope'),'Filtered list · 1 ready · 1 skipped');
  await p.uncheck('#rows [data-position="1"] input');
  assert.equal(await p.innerText('#scope'),'Filtered list · 0 ready · 2 skipped');
  assert.equal(await p.textContent('#reference p'),'Full list · 2 shared links across 2 rows.');
  await p.click('#clearReference');
  assert(!await p.isVisible('#reference'));
  assert.equal(await p.innerText('#scope'),'Filtered list · 1 ready · 1 skipped');
  assert.equal(requests.length,0);
  await clear(p);
  console.log('Mixed file and paste comparison did not open any tabs');

  await p.fill('#paste','javascript:alert(1)');
  await p.click('#import');
  assert.match(await p.textContent('#error'),/No usable links/);
  await p.fill('#paste',many(80)+'\n'+base+'42 | Duplicate\nfile:///missing');
  await p.click('#import');
  await p.waitForSelector('#desk:visible');
  assert.equal(await p.textContent('#scope'),'80 ready  ·  2 skipped');
  assert.equal(requests.length,0);
  await layout(p);
  await p.click('#next');
  assert.equal(await p.locator('#rows li').first().getAttribute('data-position'),'31');
  await p.click('#prev');
  await p.fill('#range','400-700');
  assert.equal(await p.getAttribute('#range','aria-invalid'),'true');
  assert(await p.isDisabled('#action'));
  await p.fill('#range','41–70');
  assert.deepEqual(await tabs(p),['41','42','43']);
  await p.uncheck('#rows [data-position="42"] input');
  assert.deepEqual(await tabs(p),['41','43','44']);
  await p.check('#rows [data-position="42"] input');
  await p.click('#action');
  await until(()=>requests.length===3);
  await p.waitForFunction(()=>document.getElementById('progress').textContent==='Opened 3 tabs.');
  assert.deepEqual(requests.slice().sort(),[41,42,43]);
  assert.deepEqual(await tabs(p),['44','45','46']);
  await p.reload();
  await p.waitForSelector('#desk:visible');
  assert.equal(await p.inputValue('#range'),'41–70');
  assert.deepEqual(await tabs(p),['44','45','46']);
  assert.equal(await p.getAttribute('html','data-dark'),'true');
  const second=await context.newPage();
  await second.goto(root+'index.html');
  await second.waitForSelector('#locked:visible');
  assert(!await second.isVisible('#start'));
  await second.close();
  await p.click('#export');
  const saved=await download(p,'Save progress as JSON');
  assert.deepEqual(JSON.parse(saved).progress.done,[41,42,43]);
  assert.equal(JSON.parse(saved).tabs.length,82);
  console.log('Real tab creation, pagination, range, session recovery and duplicate-tab lock passed');

  await p.click('#compare');
  await p.click('#buttons .primary');
  await p.setInputFiles('#referenceFile',file('other.txt',base+'44\n'+base+'47\n'+base+'55'));
  await p.waitForSelector('#reference:visible');
  assert.deepEqual(await tabs(p),['45','46','48']);
  await p.click('#export');
  const text=await download(p,'Save 24 ready links as text');
  assert(text.includes(base+'45 | Link 45'));
  assert(!text.includes(base+'44 | Link 44'));
  await p.click('#export');
  const html=await download(p,'Save ready links as bookmarks');
  assert.equal(html.split('<DT><A HREF=').length-1,24);
  assert(html.includes(base+'45'));
  assert(!html.includes(base+'44'));
  await p.keyboard.press('Escape');
  await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{
    configurable:true,value:{writeText:async text=>{window.copied=text;}}
  }));
  await p.click('#export');
  await p.getByRole('button',by('Copy ready URLs')).click();
  const copied=await p.evaluate(()=>window.copied);
  assert.equal(copied.split('\n').length,24);
  assert.equal(copied.split('\n')[0],base+'45');
  assert.equal(await p.evaluate(()=>chrome.permissions.contains({permissions:['tabs']})),false);
  await p.reload();
  await p.waitForSelector('#reference:visible');
  assert.deepEqual(await tabs(p),['45','46','48']);
  await p.click('#clearReference');
  assert.deepEqual(await tabs(p),['44','45','46']);
  await p.click('#back');
  await p.setInputFiles('#file',file('damaged.json','{'));
  await p.waitForSelector('#error:visible');
  await p.click('#continue');
  assert.deepEqual(await tabs(p),['44','45','46']);
  await p.click('#back');
  await p.fill('#paste',many(12));await p.click('#import');
  await p.waitForSelector('#sheet[open]');
  await p.getByRole('button',by('Keep current list')).click();
  assert.deepEqual(await tabs(p),['44','45','46']);
  await clear(p);
  assert.deepEqual(await p.evaluate(()=>chrome.storage.session.get(null)),{});
  const interrupted=JSON.parse(saved);
  interrupted.progress.held=[44];
  await p.setInputFiles('#file',file('saved.json',JSON.stringify(interrupted)));
  await p.waitForSelector('#unsure:visible');
  assert.deepEqual(await tabs(p),['45','46','47']);
  await p.click('#findHeld');
  await p.getByRole('button',by('Return to queue')).click();
  assert.equal(await p.inputValue('#range'),'41–70');
  assert.deepEqual(await tabs(p),['44','45','46']);
  await clear(p);
  console.log('Missing-link comparison, plain text, invalid import, backup restore and unresolved handoff passed');

  await p.setInputFiles('#file',file('bookmarks.html',
    '<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><H3>News</H3><DL><A HREF="'+base+'7">&lt;img src=x&gt; Test</A></DL></DL>'));
  await p.waitForSelector('#desk:visible');
  assert.equal(await p.textContent('#rows strong'),'<img src=x> Test');
  assert.equal(await p.locator('#rows img').count(),0);
  await p.click('#rows .inspect');
  assert.equal(await p.textContent('#content code'),base+'7');
  await p.keyboard.press('Escape');
  await clear(p);
  const large=many(50000);
  await p.setInputFiles('#file',file('large.txt',large));
  await p.waitForSelector('#desk:visible',{timeout:35000});
  assert.equal(await p.locator('#rows li').count(),30);
  await p.fill('#range','49998-50000');
  await until(async()=>String(await tabs(p))==='49998,49999,50000');
  await p.reload();
  await p.waitForSelector('#desk:visible',{timeout:35000});
  assert.deepEqual(await tabs(p),['49998','49999','50000']);
  await clear(p);
  assert.deepEqual(requests.slice().sort(),[41,42,43]);
  console.log('Plain-text bookmark labels, 50,000-link import, filtering and reload passed');
}

async function permitted(state) {
  const {context}=state;
  const p=await app(state);
  const other=await context.newPage();
  await other.goto(base+'2');
  await p.fill('#paste',many(6));
  await p.click('#import');
  await p.waitForSelector('#desk:visible');
  assert(await p.isChecked('#detect'));
  assert.deepEqual(await tabs(p),['1','3','4']);
  await other.goto(base+'4');
  await p.click('#action');
  await p.waitForSelector('#error:visible');
  assert.match(await p.textContent('#error'),/selection changed/);
  assert.deepEqual(await tabs(p),['1','2','3']);
  assert.equal(requests.length,5);
  await p.click('#backup');
  await p.click('#buttons .primary');
  await p.getByRole('button',by('Save backup')).waitFor();
  const data=JSON.parse(await download(p,'Save backup'));
  assert.deepEqual(data.tabs.map(t=>t[0]),[base+'4']);
  assert.deepEqual(await tabs(p),['1','2','3']);
  console.log('Disposable access fixture passed real open-tab comparison, stale preview and window backup');
}

try {
  await session(main);
  await session(permitted,{fixtureWithTabAccess:true});
  assert.deepEqual(errors,[]);
} finally {
  server.closeAllConnections();
  server.close();
}
