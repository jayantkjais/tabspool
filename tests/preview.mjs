import {webSession} from './web-session.mjs';
import {parseInput} from '../extension/importer.js';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const hosted=process.argv.includes('--hosted');
const filename=process.argv[2]||'.artifacts/tabspool.html';
const file=(name,text)=>({name,mimeType:'text/plain',buffer:Buffer.from(text)});
const example=name=>readFile(new URL('../examples/'+name,import.meta.url),'utf8');
const original=await example('reading-list.txt');
const existing=await example('already-saved.txt');

async function download(p,label) {
  const [d]=await Promise.all([p.waitForEvent('download'),
    p.getByRole('button',{name:label,exact:true}).click()]);
  return [d.suggestedFilename(),await readFile(await d.path(),'utf8')];
}

async function layout(p) {
  const initial=p.viewportSize();
  for (const fontSize of [16,24]) {
    await p.evaluate(n=>document.documentElement.style.fontSize=n+'px',fontSize);
    for(const w of [320,360,375,390,414,615,620,768,811,1060,1280,1920]) {
      await p.setViewportSize({width:w,height:w<615?568:826});
      const spill=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('dialog[open]')]
        .map(e=>e.scrollWidth-e.clientWidth));
      assert(spill.every(n=>n<=1),'horizontal overflow at '+w+' / '+fontSize+'px');
    }
  }
  await p.evaluate(()=>document.documentElement.style.removeProperty('font-size'));
  await p.setViewportSize(initial);
}

async function drop(p,files,target="body") {
  await p.evaluate(({files,target})=>{
    const transfer=new DataTransfer();
    for(const [name,text] of files) transfer.items.add(new File([text],name,{type:'text/plain'}));
    for (const type of ['dragenter','dragover','drop']) {
      const event=new DragEvent(type,{dataTransfer:transfer,bubbles:true,cancelable:true});
      if (document.querySelector(target).dispatchEvent(event)) throw Error(type+' was not intercepted');
    }
  },{files,target});
}

async function comparePanes(p) {
  await p.press('#oneList','ArrowRight');
  assert(await p.locator('#twoLists').evaluate(node=>document.activeElement===node));
  assert.equal(await p.getAttribute('#twoLists','aria-pressed'),'true');
  assert.equal(await p.innerText('#hint'),'Keep links in A that are missing from B.');
  await layout(p);
  await p.fill('#paste',original);
  await p.click('#import');
  assert.match(await p.innerText('#error'),/list B/);
  await p.fill('#pasteB','file:///invalid');
  await p.click('#import');
  assert.match(await p.innerText('#error'),/List B.*No usable links/);
  await p.fill('#pasteB',existing);
  await p.press('#twoLists','ArrowLeft');
  assert(!await p.isVisible('#paneB'));
  await p.click('#twoLists');
  assert.equal(await p.inputValue('#paste'),original);
  assert.equal(await p.inputValue('#pasteB'),existing);
  await p.press('#import','Enter');
  await p.waitForSelector('#sheet[open]');
  assert.deepEqual(await p.locator('.difference span:last-child').allTextContents(),['10 links only in A','0 links only in B']);
  await p.keyboard.press('Escape');

  // A bad file must never clear a good attachment or its underlying draft.
  await drop(p,[['already-saved.txt',existing]],'#pasteB');
  await p.waitForSelector('#removeB:visible');
  assert.equal(await p.locator('#paneB .attachment li').count(),3);
  await p.setInputFiles('#fileB',file('broken.json','{'));
  await p.waitForSelector('#error:visible');
  assert.equal(await p.innerText('#paneB .attachment strong'),'already-saved.txt');
  await p.click('#removeB');
  assert.equal(await p.inputValue('#pasteB'),existing);
  assert(await p.locator('#pasteB').evaluate(n=>document.activeElement===n));
  await p.setInputFiles('#file',file('reading-list.txt',original));
  await p.waitForSelector('#removeA:visible');
  await p.click('#import');
  await p.getByRole('button',{name:'Review A without B'}).click();
  await p.waitForSelector('#desk:visible');
  assert.equal(await p.innerText('#listName'),'reading-list.txt');
  // A range changes what will be saved. Full-list matches include repeats.
  const full='Full list · 5 shared links across 7 rows.';
  assert.equal(await p.textContent('#reference p'),full);
  await p.fill('#range','1–2');
  assert.equal(await p.innerText('#scope'),'Filtered list · 1 ready · 1 skipped');
  assert.equal(await p.textContent('#reference p'),full);
  assert.equal(await p.textContent('#action'),'Save 1 bookmark');
  await p.fill('#range','3–1');
  assert.equal(await p.innerText('#scope'),'Fix the range before continuing.');
  assert(await p.isDisabled('#action'));
  await p.fill('#range','');
  await p.fill('#query','not-present-123');
  assert.equal(await p.innerText('#scope'),'Filtered list · 0 ready · 0 skipped');
  assert.equal(await p.textContent('#reference p'),full);
  await p.fill('#query','');
  await p.selectOption('#group',{label:'Weekend trip'});
  assert.equal(await p.innerText('#scope'),'Filtered list · 2 ready · 4 skipped');
  await p.click('#reset');
  assert.equal(await p.innerText('#scope'),'10 ready · 7 skipped');
  assert.equal(await p.textContent('#reference p'),full);
  assert.equal(await p.textContent('#action'),'Save 10 bookmarks');
  await p.click('#clear');
  await p.click('#buttons .primary');
  await p.waitForSelector('#start:not([inert])');
  assert.equal(await p.getAttribute('#oneList','aria-pressed'),'true');
  for (const id of ['#paste','#pasteB','#file','#fileB']) assert.equal(await p.inputValue(id),'');
  assert.deepEqual(await p.locator('.attachment strong').allTextContents(),['','']);
  console.log('Two-pane paste, mixed inputs, draft recovery, malformed files and clearing passed');
}

async function exercise({context,src}) {
  const p=await context.newPage();
  const problems=[];
  p.setDefaultTimeout(14000);
  await context.route(/^https?:/,route=>{
    if (route.request().url()===src) return route.continue();
    problems.push('Unexpected outbound request');
    return route.abort();
  });
  p.on('console',m=>{ if (m.type()==='error') problems.push(m.text().slice(0,110)); });
  p.on('pageerror',e=>problems.push(e.message));
  await p.goto(src);
  await p.waitForSelector('#start:not([inert])');
  await p.evaluate(()=>document.fonts.ready);
  assert.equal(await p.innerText('#headline'),'Recover missing tabs');
  assert(!await p.isVisible('#backup'));
  await p.click('#getExtension');
  assert.equal(await p.getAttribute('#content a','href'),'https://github.com/jayantkjais/tabspool/releases/latest');
  await p.keyboard.press('Escape');
  await layout(p);
  await comparePanes(p);
  await p.getByRole('button',{name:'Try a comparison'}).press('Enter');
  await p.getByRole('button',{name:'Review A without B'}).click();
  await p.waitForSelector('#reference:visible');
  assert.equal(await p.textContent('#action'),'Save 10 bookmarks');
  await p.click('#clear');
  await p.click('#buttons .primary');
  await p.waitForSelector('#start:not([inert])');
  await drop(p,[['a.txt',original],['b.txt',existing],['c.txt',existing]]);
  await p.waitForSelector('#error:visible');
  const two=[['reading-list.txt',original],['already-saved.txt',existing+'\nhttps://other.test/']];
  await drop(p,two);
  await p.waitForSelector('#sheet[open]');
  await layout(p);
  assert.deepEqual(await p.locator('.difference span:last-child').allTextContents(),['10 links only in A','1 link only in B']);
  assert.match(await p.textContent('#content'),/5 distinct links in both/);
  await p.getByRole('button',{name:'Review B without A'}).press('Enter');
  await p.waitForSelector('#desk:visible');
  assert.equal(await p.textContent('#action'),'Save 1 bookmark');
  assert.equal(await p.textContent('#listName'),'already-saved.txt');
  assert(!await p.isVisible('#detect'));
  await p.click('#back');
  await p.setInputFiles('#file',two.map(([name,value])=>file(name,value)));
  await p.waitForSelector('.difference');
  await p.getByRole('button',{name:'Review A without B'}).click();
  await p.getByRole('button',{name:'Replace with 17 tabs'}).click();
  await p.waitForSelector('#desk:visible');
  assert.equal(await p.textContent('#action'),'Save 10 bookmarks');
  assert.deepEqual(await p.locator('#preview .num').allTextContents(),['2','5','8']);
  await layout(p);
  const [name,bookmarks]=await download(p,'Save 10 bookmarks');
  assert.equal(name,'tabspool-bookmarks.html');
  const ready=parseInput(bookmarks).rows;
  assert.equal(ready.length,10);
  assert.equal(ready[0].title,'Trains and bus routes');
  assert.equal(ready[9].group,'Design references');
  assert(!ready.some(r=>/openstreetmap|other.test/.test(r.url)));
  // Use Chromium’s own HTML parser as a second reader. Keep the generated
  // document detached and compare order and labels against the text reader.
  const parsed=await p.evaluate(source=>{
    const document=new DOMParser().parseFromString(source,'text/html');
    return {
      rows:Array.from(document.links,a=>[a.href,a.textContent]),
      groups:Array.from(document.querySelectorAll('h3'),h=>h.textContent),
      active:document.querySelectorAll('script,img,iframe,link,video,audio,embed').length
    };
  },bookmarks);
  assert.deepEqual(parsed.rows,ready.map(r=>[r.url,r.title]));
  assert.deepEqual(parsed.groups,['Weekend trip','Reading','Design references']);
  assert.equal(parsed.active,0);
  await p.keyboard.press('Escape');
  await p.evaluate(()=>{
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copied=text;}}});
  });
  await p.click('#copyReady');
  assert.equal(await p.evaluate(()=>window.copied),ready.map(r=>r.url).join('\n'));
  await p.fill('#range','8-12');
  await p.click('#copyReady');
  assert.equal((await p.evaluate(()=>window.copied)).split('\n').length,4);
  await p.evaluate(()=>navigator.clipboard.writeText=async()=>{throw Error('denied');});
  await p.click('#copyReady');
  const field=p.locator('#content textarea');
  assert.equal((await field.inputValue()).split('\n').length,4);
  assert(await field.evaluate(t=>t.readOnly&&t.selectionStart===0&&t.selectionEnd===t.value.length));
  await p.keyboard.press('Escape');
  await p.click('#reset');
  await p.click('#clearReference');
  await p.click('#compare');
  await layout(p);
  await field.fill('file:///private');
  await p.getByRole('button',{name:'Compare pasted links'}).click();
  assert.match(await p.textContent('.inlineError'),/No usable/);
  await field.fill(existing);
  await p.getByRole('button',{name:'Compare pasted links'}).click();
  assert.equal(await p.textContent('#action'),'Save 10 bookmarks');
  await drop(p,[['bad.json','{']]);
  await p.waitForSelector('#error:visible');
  assert.equal(await p.textContent('#action'),'Save 10 bookmarks');
  await drop(p,[['partial.txt','https://www.loc.gov/']]);
  await p.waitForFunction(()=>document.getElementById('action').textContent==='Save 14 bookmarks');
  assert.equal(await p.textContent('#listName'),'reading-list.txt');
  await p.click('#clear');
  await p.click('#buttons .primary');
  await p.waitForSelector('#start:not([inert])');
  const urls=['one','two','three','four','one'].map(name=>'https://'+name+'.example.test/');
  await p.fill('#paste',urls.join('\n'));
  await p.click('#import');
  await p.waitForSelector('#desk:visible');
  await p.click('#compare');
  await p.click('#buttons .primary');
  await p.setInputFiles('#referenceFile',file('other.txt',urls[0]+'\n'+urls[2]));
  await p.waitForSelector('#reference:visible');
  assert.deepEqual(await p.locator('#preview .num').allTextContents(),['2','4']);
  await p.click('#export');
  const [,exported]=await download(p,'Save the next batch (2 links)');
  assert.equal(exported,'# Group 1\n'+urls[1]+'\n'+urls[3]+'\n');
  await p.getByRole('button',{name:'Exclude these links'}).click();
  assert(await p.isDisabled('#action'));
  assert(await p.isDisabled('#copyReady'));
  assert.deepEqual(await p.evaluate(()=>Object.keys(localStorage).filter(k=>k!=='tabspool.theme')),[]);
  assert.deepEqual(problems,[]);
  console.log('Paired import, direction, file replacement, bookmarks, clipboard fallback and no outbound requests passed');
}

async function phone({context,src}) {
  const p=await context.newPage();
  await p.goto(src);
  await p.waitForSelector('#start:not([inert])');
  await p.tap('#theme');
  await p.setViewportSize({width:320,height:568});
  for (const mode of ['#oneList','#twoLists']) {
    await p.tap(mode);
    const bottom=await p.locator('#import').evaluate(node=>node.getBoundingClientRect().bottom);
    assert(bottom<=568,'Primary action must fit on a short phone');
    assert(await p.locator('#oneList').evaluate(node=>
      node.offsetTop===document.querySelector('#twoLists').offsetTop));
  }
  await p.tap('#oneList');
  await p.setViewportSize({width:390,height:844});
  await p.fill('#paste',original);
  await p.tap('#import');
  await p.tap('#compare');
  await p.fill('#content textarea',existing);
  await p.getByRole('button',{name:'Compare pasted links'}).tap();
  assert.equal(await p.textContent('#action'),'Save 10 bookmarks');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('.strand')).animationName),'none');
  console.log('Touch, reduced motion and dark mode passed at 390 × 844');
}

await webSession(exercise,{filename,hosted});
await webSession(phone,{filename,hosted,mobile:true});
