import {session} from '../tests/support.mjs';
import {webSession} from '../tests/web-session.mjs';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const dir=resolve(process.argv[2]||'docs');
await mkdir(dir,{recursive:true});
await session(async({context,root})=>{
  const p=await context.newPage();
  await p.goto(root+'index.html');
  await p.waitForSelector('#start:not([inert])');
  await p.evaluate(()=>document.fonts.ready);
  const shot=async(name,width,height)=>{
    await p.setViewportSize({width,height});
    await p.mouse.move(0,0);
    await p.evaluate(()=>{window.scrollTo(0,0);});
    await p.screenshot({path:resolve(dir,name+'.jpg'),quality:94,animations:'disabled'});
  };
  const trip=(await readFile('examples/reading-list.txt','utf8')).split('\n\n')[0];
  await p.fill('#paste',trip);
  await p.evaluate(()=>{const t=document.activeElement;t.scrollTop=0;t.scrollLeft=0;t.blur();});
  await shot('welcome',1440,937);
  await p.click('#theme');
  await p.fill('#paste',(await readFile('examples/already-saved.txt','utf8')).trim());
  await p.evaluate(()=>document.activeElement.blur());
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

async function webGallery({context,src},mobile) {
  const p=await context.newPage();
  const image=async name=>{
    await p.mouse.move(0,0);
    await p.evaluate(async()=>{await document.fonts.ready;window.scrollTo(0,0);});
    await p.screenshot({path:resolve(dir,name+'.jpg'),quality:94,animations:'disabled'});
  };
  await p.goto(src);
  await p.waitForSelector('#start:not([inert])');
  if (!mobile) await p.setViewportSize({width:1410,height:860});

  const files=await Promise.all(['reading-list.txt','already-saved.txt'].map(async name=>({
    name,mimeType:'text/plain',buffer:await readFile(new URL('../examples/'+name,import.meta.url))
  })));
  await p.click('#twoLists');
  await p.setInputFiles('#file',files[0]);
  await p.waitForSelector('#removeA:visible');
  await p.fill('#pasteB',files[1].buffer.toString().trim());
  await p.evaluate(()=>{const t=document.activeElement;t.scrollTop=0;t.scrollLeft=0;t.blur();});
  await image(mobile?'phone':'web');
  await p.click('#import');
  await p.waitForSelector('#sheet[open] .difference');
  if (mobile) await image('pair');
  await p.getByRole('button',{name:'Review A without B'}).click();
  await p.waitForSelector('#reference:visible');
  if (!mobile) {
    await image('recovery');
    await p.click('#theme');
    await p.click('#views [data-view=ready]');
  }
  await image(mobile?'mobile-recovery':'web-recovery');
  if (!mobile) await shareImage(p);
}

// Use the actual bookmark count, titles and artwork from the sample above.
// Render this separate link preview only in the gallery build.
async function shareImage(source) {
  const parts=await source.evaluate(()=>({
    css:document.querySelector('style').textContent,
    symbols:document.querySelector('.symbols').outerHTML,
    mark:document.getElementById('home').outerHTML,
    art:document.querySelector('.spool').outerHTML,
    ticket:document.querySelector('.ticket').outerHTML
  }));
  const page=await source.context().newPage();
  await page.setViewportSize({width:1200,height:630});
  const css=await readFile(new URL('share.css',import.meta.url),'utf8');
  await page.setContent(`<!doctype html><html lang="en">
    <meta charset="utf-8">
    <style>${parts.css}\n${css}</style>
    <body>${parts.symbols}
      <article>
        ${parts.mark}
        <h1>Recover your<br>missing tabs</h1>
        <p>Compare bookmarks and saved links<br>in your browser.</p>
        ${parts.art}
      </article>
      <aside>${parts.ticket}</aside>
    </body></html>`);
  await page.evaluate(()=>document.fonts.ready);
  const fits=await page.evaluate(()=>document.body.scrollHeight===630&&document.body.scrollWidth===1200);
  if (!fits) throw Error('Social preview no longer fits its canvas.');
  await page.screenshot({path:resolve(dir,'preview.jpg'),quality:96,animations:'disabled'});
}

for (const mobile of [false,true]) {
  await webSession(state=>webGallery(state,mobile),{filename:'docs/index.html',hosted:true,mobile});
}
