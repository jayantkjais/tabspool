import {asText,parseInput,serialize} from './importer.js';
import {excludedByUser,matchSecondList,openBatch} from './plan.js';
import {forgetQueue,recall,replaceQueue,saveProgress} from './persistence.js';
import {addresses,askAccess,backupPrompt,copyReady,download,exportChoices,hasAccess,
  installed,readFile,removeAccess,saveBookmarks} from './transfer.js';
import {compareFiles} from './recovery.js';
import {sample} from './example.js';
import {$,announce,bind,close,count,dialog,el,fail,render,run,selectList,status,syncInputs} from './view.js';

let list=null;
let page=null;
let working=false;
let stopped=false;
let owner=false;
let rangeTimer;
const ui={open:null,page:0,view:'all',web:!installed};

function theme(dark) {
  document.documentElement.dataset.dark=String(dark);
  const label='Switch to '+(dark?'light':'dark')+' mode';
  $('theme').setAttribute('aria-label',label);
  $('theme').title=label;
  $('theme').querySelector('use').setAttribute('href',dark?'#i-sun':'#i-moon');
}

const system=matchMedia('(prefers-color-scheme: dark)');
let override;
try { override=localStorage.getItem('tabspool.theme'); } catch { /* Optional. */ }
theme(override?override==='dark':system.matches);
system.addEventListener('change',e=>{ if (!override) theme(e.matches); });
bind('theme',()=>{
  const dark=document.documentElement.dataset.dark!=='true';
  override=dark?'dark':'light';
  theme(dark);
  try { localStorage.setItem('tabspool.theme',override); } catch { /* Optional. */ }
});

function help() {
  const examples=el('code','https://example.org/ | A page title\nhttps://example.org/read\n\n# Books\nhttps://example.com/');
  dialog('How Tabspool works',[
    'Paste a OneTab export or one full web address per line. Blank lines separate groups. You can also choose a bookmarks HTML export or a Tabspool JSON backup.',
    'Choose Compare lists. Put the older list in A and what you already saved in B. Paste either side or choose files, then pick Review A without B to keep missing links. You can also drop two files together.',
    examples,
    'For a section, enter 41–70 or 2, 8–12. The batch follows the range, search and group together. Numbers refer to the original rows. Select a title to see the full address.',
    'Only the first eligible copy of each address is queued. Paths, query strings and fragments matter. Compare a second saved list to skip matches.',
    installed?'Review unfamiliar links before opening. Every batch needs a click. Opening a page contacts that website. The list itself stays in your browser.':
      'Save ready URLs as a bookmarks file to import into another browser. Copy ready URLs puts one address per line on your clipboard. The web app never opens the links.',
    'Use Export to keep a copy of your progress. A backup cannot recover tabs that were never saved or restore a signed-in session.'
  ]);
}

bind('help',help);
bind('privacy',()=>dialog('Your links stay on this device',[
  'Tabspool reads the files and text you provide in this browser. It never loads imported pages or their icons to compare lists. No analytics or accounts.',
  installed?'Chrome keeps the queue in session storage. Backups and comparisons with open windows require optional tabs access. Opening a batch visits the selected websites.':
    'Your list lives in this page. Download progress before closing or reloading. Only your color theme is stored in this browser.',
  'A link may contain a private search or access token. Keep exports private. Copying URLs places them on the system clipboard, which may sync to other devices.'
]));
bind('getExtension',()=>{
  const link=el('a','Get Tabspool for desktop Chrome');
  link.href='https://github.com/jayantkjais/tabspool/releases/latest';
  link.rel='noopener noreferrer';
  link.target='_blank';
  dialog('Open missing tabs in batches',[
    'To compare your list with open windows or to open up to ten tabs per click, use the desktop Chrome extension.',
    'To continue in the extension, save progress as JSON. Download and extract the ZIP from GitHub. In chrome://extensions turn on Developer mode, choose Load unpacked and select its extension folder.',
    link
  ]);
});
bind('close',close);
bind('dismiss',()=>{ $('error').hidden=true; });
$('sheet').addEventListener('close',()=>{
  if (!$('sheet').open) {
    $('content').replaceChildren();
    $('buttons').replaceChildren();
  }
});

function busy(value,batch=false) {
  working=value;
  for (const node of document.querySelectorAll(
    '#start, #home, #backup, #getExtension, #resume, .summary, .collection, #sizes, #comparison, #preview, #refresh, #unsure, #help, #privacy, #copyReady'
  )) node.inert=value;
  $('desk').setAttribute('aria-busy',String(value));
  $('action').inert=value;
  $('pause').hidden=!(batch&&value);
  $('pause').disabled=false;
}

// Run destructive transitions one at a time. The current session survives
// a parse error, a refused replacement, or a failed storage write.
async function exclusive(fn,batch=false) {
  if (working||!owner) return;
  busy(true,batch);
  try { return await fn(); }
  finally { busy(false); }
}

function refresh() {
  clearTimeout(rangeTimer);
  if (!list) return;
  $('rows').inert=false;
  page=render(list,ui);
  if (!installed&&!list.demo) {
    $('memory').textContent='Import the bookmarks file in your browser or copy just the URLs. Export progress before leaving.';
    $('detect').parentElement.hidden=true;
    $('why').hidden=true;
    $('comparison').hidden=!list.matched;
  }
}

function persist() {
  if (!installed||list.demo) return;
  const current=list;
  saveProgress(list).catch(()=>{
    if (list===current) fail(Error('Could not save changes for this session. Export progress before closing.'));
  });
}

function change({start=false,filters=false}={}) {
  if (filters) ui.view='all';
  if (start||filters) ui.page=0;
  $('progress').textContent='';
  persist();
  refresh();
}

function home() {
  $('start').hidden=false;
  $('desk').hidden=true;
  $('resume').hidden=!list;
  $('resume').querySelector('span').textContent=list?'Resume '+list.name+' · '+count(list.rows.length):'';
  $('error').hidden=true;
  window.scrollTo(0,0);
  (list?$('continue'):$('paste').hidden?$('removeA'):$('paste')).focus({preventScroll:true});
}

function desk() {
  $('start').hidden=true;
  $('resume').hidden=true;
  $('desk').hidden=false;
  clearDrafts();
  $('progress').textContent='';
  selectList(list);
  refresh();
  window.scrollTo(0,0);
  $('listName').focus({preventScroll:true});
}

bind('home',home);
bind('back',home);
bind('continue',desk);

async function adopt(next) {
  await exclusive(async()=>{
    let open=null;
    if (installed) {
      if (next.demo) {
        if (ui.open!==null) await removeAccess();
        await forgetQueue();
      } else {
        if (await hasAccess()) open=await addresses();
        try { await replaceQueue(next); }
        catch (e) {
          if (e.message.includes('12 MiB')) throw e;
          throw Error('This list could not be saved. Try a smaller file. The previous list is unchanged.');
        }
      }
    }
    list=next;
    ui.open=open;
    ui.page=0;
    ui.view='all';
  });
  if (list===next) desk();
}

function offer(next) {
  if (!list||list.demo) return adopt(next);
  dialog('Replace your list?',[
    'You’re reviewing '+list.name+' with '+count(list.rows.length)+'. Replacing the list removes its saved position from this session. Your open tabs stay in place.',
    'Save progress first if you might want to return to this list.'
  ],[
    ['Save current progress',()=>download(serialize(list),'tabspool-progress.json'),'primary'],
    ['Replace with '+count(next.rows.length),()=>adopt(next)],
    ['Keep current list',desk,'link']
  ]);
}

async function clearList() {
  await exclusive(async()=>{
    if (installed) {
      if (ui.open!==null) await removeAccess();
      await forgetQueue();
    }
    list=null;
    page=null;
    ui.open=null;
    clearTimeout(rangeTimer);
    for (const id of ['rows','preview','listName','caption','reference','progress','pageInfo']) {
      if (id==='reference') $(id).querySelector('p').textContent='';
      else $(id).replaceChildren();
    }
    clearDrafts();
    for (const id of ['range','query','file','fileB','referenceFile']) $(id).value='';
    $('group').replaceChildren(new Option('All groups',''));
  });
  if (!list) home();
}

bind('clear',()=>{
  if (list.demo) return clearList();
  dialog('Clear this list?',[
    'This removes the list, filters and progress in Tabspool. Your open tabs and downloaded backups stay where they are.'
  ],[['Clear list',clearList,'primary'],['Keep list',()=>{}]]);
});

// An attachment takes precedence over the draft underneath it. Removing it
// restores that draft. Switching modes preserves both inputs until import.
const panes=['A','B'].map((letter,i)=>{
  const pane=$('pane'+letter);
  const input=pane.querySelector('textarea');
  const gutter=pane.querySelector('.gutter');
  const attachment=pane.querySelector('.attachment');
  const suffix=i?'B':'';
  let file=null;

  function attach(next) {
    file=next;
    attachment.hidden=!next;
    gutter.hidden=input.hidden=!!next;
    $('insert'+suffix).hidden=!!next;
    attachment.querySelector('strong').textContent=next?.name||'';
    attachment.querySelector('p').textContent=next?count(next.rows.length):'';
    const preview=attachment.querySelector('ol');
    preview.replaceChildren();
    if (!next) return drawNumbers();
    for (const row of next.rows) {
      if (row.url) preview.append(el('li',row.title||new URL(row.url).host));
      if (preview.childElementCount===3) break;
    }
  }

  // Draw only the visible line numbers, including on large exports.
  let lines=1;
  function updateLines() {
    const value=input.value;
    lines=1;
    for (let i=value.indexOf('\n');i!==-1;i=value.indexOf('\n',i+1)) lines++;
    gutter.classList.toggle('wide',lines>999);
    drawNumbers();
  }
  function drawNumbers() {
    if (!input.clientHeight) return;
    const height=parseFloat(getComputedStyle(input).lineHeight);
    const start=Math.floor(input.scrollTop/height);
    const size=Math.min(lines-start,Math.ceil(input.clientHeight/height)+1);
    gutter.textContent=Array.from({length:size},(_,n)=>String(start+n+1)).join('\n');
    gutter.scrollTop=input.scrollTop-start*height;
  }
  new ResizeObserver(drawNumbers).observe(input);
  input.addEventListener('scroll',drawNumbers);
  input.addEventListener('input',updateLines);
  bind('remove'+letter,()=>{
    attach(null);
    input.focus();
  });
  bind('pick'+suffix,()=>$('file'+suffix).click());
  bind('insert'+suffix,async()=>{
    try {
      const text=await navigator.clipboard.readText();
      if (!text) throw Error('empty');
      input.setRangeText(text,input.selectionStart,input.selectionEnd,'end');
      updateLines();
      input.focus();
    } catch {
      input.focus();
      throw Error('Click inside the list and use the keyboard shortcut or Paste menu instead.');
    }
  });
  return {
    attach,
    reset() {
      input.value='';
      updateLines();
      attach(null);
    },
    read() {
      if (file) return file;
      if (!paired()) return parseInput(input.value);
      if (!input.value.trim()) throw Error('Add links or a file to list '+letter+'.');
      try { return parseInput(input.value,letter==='A'?'Recover from':'Already saved'); }
      catch (error) { throw Error('List '+letter+' · '+error.message); }
    }
  };
});

function paired() { return !$('paneB').hidden; }

function mode(pair) {
  $('paneB').hidden=!pair;
  $('oneList').setAttribute('aria-pressed',String(!pair));
  $('twoLists').setAttribute('aria-pressed',String(pair));
  $('file').multiple=!pair;
  $('fileB').multiple=false;
  $('paneA').querySelector('label').textContent=pair?'A · Recover from':'Saved tabs';
  $('pick').querySelector('span').textContent=pair?'Choose file':'Choose files';
  $('pickB').querySelector('span').textContent='Choose file';
  $('import').querySelector('span').textContent=pair?'Find missing links':'Review tabs';
  $('hint').textContent=pair?'Keep links in A that are missing from B.':'Choose one file or two to compare.';
}

function clearDrafts() {
  panes.forEach(pane=>pane.reset());
  mode(false);
}

bind('oneList',()=>mode(false));
bind('twoLists',()=>mode(true));
for (const id of ['oneList','twoLists']) {
  $(id).addEventListener('keydown',event=>{
    if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const target=event.key==='ArrowRight'?'twoLists':'oneList';
    $(target).focus();
    $(target).click();
  });
}
bind('import',()=>paired()?comparePair(panes[0].read(),panes[1].read()):offer(panes[0].read()));

bind('sample',()=>{
  const example=sample();
  if (installed) return offer(example);
  // Let web users test the real bookmark export with the bundled example.
  // Never mix the sample with a user’s open windows or saved session.
  const saved=[1,3,6,7,15].map(n=>example.rows[n-1].url).join('\n');
  const first=parseInput(asText(example.rows),'Example · Reading list');
  const second=parseInput(saved,'Example · Already saved');
  return comparePair(first,second);
});
function applyComparison(other) {
  list.matched=matchSecondList(list,other);
  change({filters:true});
  announce($('reference').querySelector('p').textContent);
  $('clearReference').focus({preventScroll:true});
}

function comparePair(a,b) {
  const {onlyA,onlyB,shared}=compareFiles(a,b);
  const summary=el('div',null,'difference');
  const item=(side,list,total)=>{
    const row=el('div');
    row.append(el('span',side),el('strong',list.name),el('span',count(total,'link')+' only in '+side));
    summary.append(row);
  };
  item('A',a,onlyA);
  item('B',b,onlyB);
  // Keep an attached backup intact if the user cancels replacement.
  const recover=(base,other)=>()=>offer({...base,matched:matchSecondList(base,other)});
  const message=onlyA+onlyB
    ? 'Choose the list to recover. Shared links will be skipped.'
    : 'Both lists have the same web addresses. Titles, folders and repeated entries can differ.';
  dialog('Compare two lists',[
    message,summary,
    count(shared,'distinct link')+' in both lists. Counts ignore unsupported addresses.'+
      ([a,b].some(f=>f.done.size||f.excluded.size||f.held.size||f.options.group||f.options.range||f.options.search)?
        ' Saved filters and progress apply during review.':'')
  ],[
    ['Review A without B',recover(a,b),onlyA||!onlyB?'primary':'light'],
    ['Review B without A',recover(b,a),!onlyA&&onlyB?'primary':'light'],
    ['Cancel',()=>{},'link']
  ]);
}

async function fileInput(files,reference=false,side=0) {
  if (!files.length||working) return;
  if (files.length>2||(reference&&files.length>1)) {
    throw Error(reference?'Choose a single comparison file.':'Choose a list or two files to compare.');
  }
  const parsed=await exclusive(async()=>{
    const result=[];
    for (const file of files) result.push(await readFile(file));
    return result;
  });
  if (!parsed) return;
  if (reference) return applyComparison(parsed[0]);
  if (parsed.length===2) return comparePair(...parsed);
  if (paired()) {
    panes[side].attach(parsed[0]);
    $('remove'+(side?'B':'A')).focus({preventScroll:true});
    announce(parsed[0].name+' added to list '+(side?'B':'A')+'.');
    return;
  }
  return offer(parsed[0]);
}

for (const id of ['file','fileB','referenceFile']) bind(id,e=>{
  const files=Array.from(e.target.files);
  e.target.value='';
  return fileInput(files,id==='referenceFile',id==='fileB'?1:0);
},'change');

let entered=0;
function hasFiles(e) { return (e.dataTransfer?.types||[]).includes('Files'); }
function acceptsDrop() { return owner&&!working&&!$('sheet').open; }
function dropSide(e) {
  return $('paneB').contains(e.target)?'B':'A';
}
window.addEventListener('dragenter',e=>{
  if (!hasFiles(e)) return;
  e.preventDefault();
  if (!acceptsDrop()) return;
  entered++;
  if (paired()) {
    const side=dropSide(e);
    $('drop').dataset.side=side;
    $('drop').textContent='Drop a file into '+side+' or two files to compare';
    $('drop').hidden=false;
    return;
  }
  if (entered===1) {
    delete $('drop').dataset.side;
    $('drop').textContent=$('desk').hidden?'Drop a list or two files to compare':
      list.demo?'Drop a list to leave the example':'Drop one file to compare with this list';
    $('drop').hidden=false;
  }
});
window.addEventListener('dragleave',()=>{
  entered=Math.max(0,entered-1);
  if (!entered) $('drop').hidden=true;
});
window.addEventListener('dragover',e=>{if (hasFiles(e)) e.preventDefault();});
window.addEventListener('drop',e=>{
  if (!hasFiles(e)) return;
  e.preventDefault();
  entered=0;
  $('drop').hidden=true;
  if (!acceptsDrop()) return;
  const files=Array.from(e.dataTransfer.files);
  if (!files.length) return fail(Error('Drop a saved file or use Choose files.'));
  run(()=>fileInput(files,!$('desk').hidden&&!list.demo,dropSide(e)==='B'?1:0));
});

bind('compare',()=>{
  const field=el('textarea');
  field.setAttribute('aria-label','Second list');
  field.autocomplete='off';
  field.autocapitalize='none';
  field.spellcheck=false;
  field.placeholder='Paste the second list here…';
  const feedback=el('p',null,'inlineError');
  feedback.setAttribute('role','alert');
  const submit=el('button','Compare pasted links','light');
  submit.disabled=true;
  field.addEventListener('input',()=>{
    submit.disabled=!field.value.trim();
    feedback.textContent='';
  });
  submit.addEventListener('click',()=>{
    let other;
    try { other=parseInput(field.value); }
    catch (error) { feedback.textContent=error.message; field.focus(); return; }
    close();
    applyComparison(other);
  });
  dialog('Find missing tabs',[
    'Compare your list with a newer export. Exact matches will be skipped. Only matching row numbers are saved.',
    field,feedback,submit
  ],[['Choose comparison file',()=>$('referenceFile').click(),'primary']]);
});
bind('sampleCompare',()=>{
  const recent=[1,2,5,8,15].map(n=>list.rows[n-1]);
  list.matched=matchSecondList(list,{rows:recent});
  change({filters:true});
  $('progress').textContent='Only the links missing from the other list are ready.';
  $('clearReference').focus({preventScroll:true});
});
bind('clearReference',()=>{
  list.matched=null;
  change({filters:true});
});

function resetFilters() {
  Object.assign(list.options,{range:'',search:'',group:''});
  syncInputs(list);
  change({filters:true});
}

bind('reset',resetFilters);
bind('seeAll',resetFilters);
bind('findHeld',()=>{
  const n=list.held.values().next().value;
  if (n) inspect({...list.rows[n-1],n,status:'held'});
});

// On large lists, avoid rebuilding the queue on every keystroke. Disable
// the batch control while a new filter has not yet reached the preview.
for (const [id,key] of [['range','range'],['query','search'],['group','group']]) {
  bind(id,e=>{
    list.options[key]=e.target.value;
    ui.page=0;
    ui.view='all';
    $('progress').textContent='';
    persist();
    clearTimeout(rangeTimer);
    if (list.rows.length>3000&&id!=='group') {
      $('action').disabled=true;
      $('copyReady').disabled=true;
      $('rows').inert=true;
      $('markAll').disabled=true;
      rangeTimer=setTimeout(refresh,130);
    } else refresh();
  },id==='group'?'change':'input');
}
bind('sizes',e=>{
  list.options.batch=Number(e.target.value);
  change();
},'change');
bind('views',e=>{
  const button=e.target.closest('[data-view]');
  if (!button) return;
  ui.view=button.dataset.view;
  ui.page=0;
  refresh();
});
for (const [id,step] of [['next',1],['prev',-1]]) bind(id,()=>{
  ui.page+=step;
  refresh();
  $('markAll').parentElement.scrollIntoView({block:'start'});
  const focus=$('rows').querySelector('.inspect');
  focus?.focus({preventScroll:true});
});
bind('markAll',()=>{
  excludedByUser(list,page.shown,$('markAll').checked);
  change();
},'change');

function refocus(n,selector) {
  const row=$('rows').querySelector('[data-position="'+n+'"] '+selector);
  if (row&&!row.disabled) row.focus({preventScroll:true});
  else $('views').querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
}
bind('rows',e=>{
  if (!e.target.matches('input[type=checkbox]')) return;
  const n=Number(e.target.closest('li').dataset.position);
  const item=page.shown.find(row=>row.n===n);
  if (!item) return;
  if (item.status==='repeat') {
    e.target.checked=false;
    inspect(item);
    return;
  }
  excludedByUser(list,[item],e.target.checked);
  change();
  refocus(n,'input');
},'change');

function inspect(item) {
  const lines=[status(item,list.demo)+' · '+(item.group||'Ungrouped')];
  const actions=[];
  if (item.url) lines.push(el('code',item.url));
  else lines.push('Only full HTTP and HTTPS addresses without embedded login details can be opened. The unsupported input was discarded.');
  if (item.status==='held') {
    lines.push('An earlier batch stopped before Tabspool could confirm this tab. Check your browser before choosing.');
    const resolve=opened=>()=>{
      list.held.delete(item.n);
      if (opened) list.done.add(item.n);
      change();
      refocus(item.n,'.inspect');
    };
    actions.push(['Mark as opened',resolve(true),'primary'],['Return to queue',resolve(false)]);
  } else if (item.status==='repeat') {
    lines.push('Tab '+item.first+' has the same address. Only the first eligible copy will be opened.');
    if (!list.done.has(item.first)&&!list.held.has(item.first)) {
      actions.push(['Use this copy instead',()=>{
        list.rows.forEach((row,i)=>{
          if (row.url===item.url&&i+1<item.n) list.excluded.add(i+1);
        });
        change();
        refocus(item.n,'.inspect');
      },'primary']);
    }
  } else if (item.status==='done') {
    actions.push(['Return to queue',()=>{
      list.done.delete(item.n);
      change();
      refocus(item.n,'.inspect');
    }]);
  } else if (['ready','skipped'].includes(item.status)) {
    actions.push([item.status==='ready'?'Exclude tab':'Include tab',()=>{
      excludedByUser(list,[item],item.status==='skipped');
      change();
      refocus(item.n,'.inspect');
    }]);
  }
  dialog('Tab '+item.n+' · '+(item.title||'Saved address'),lines,actions);
}

for (const id of ['rows','preview']) bind(id,e=>{
  const button=e.target.closest('button');
  if (!button) return;
  const n=Number(button.closest('[data-position]').dataset.position);
  const item=page.shown.find(row=>row.n===n)||page.next.find(row=>row.n===n);
  if (item) inspect(item);
});

function saveBatch() {
  const preview=page.next;
  download(asText(preview),'tabspool-batch.txt');
  dialog('Keep your place',[
    'Your browser requested a text file with '+count(preview.length,'link')+'. No websites were opened.',
    'If you have finished with these links, exclude them to move to the next batch. You can include them again from Skipped.'
  ],[
    ['Exclude these links',()=>{ excludedByUser(list,preview,false);change(); },'primary'],
    ['Keep in queue',()=>{}]
  ]);
}

bind('export',()=>{
  refresh();
  exportChoices(list,page.queue,page.problem,!installed&&!list.demo?saveBatch:null);
});

bind('copyReady',async()=>{
  if (page.problem||!page.canOpen||!page.queue.length) return;
  await exclusive(()=>copyReady(page.queue));
  if (!$('sheet').open) $('copyReady').focus({preventScroll:true});
});

bind('backup',()=>backupPrompt(ui.open!==null));
bind('detect',async()=>{
  const check=$('detect').checked;
  try {
    await exclusive(async()=>{
      if (check) {
        await askAccess();
        ui.open=await addresses();
      } else {
        await removeAccess();
        ui.open=null;
      }
    });
  } finally {
    refresh();
    $('detect').focus();
  }
},'change');
bind('refresh',async()=>{
  await exclusive(async()=>{ ui.open=await addresses(); });
  refresh();
  announce('Compared the list with open Chrome windows.');
});
bind('pause',()=>{
  stopped=true;
  $('pause').disabled=true;
  $('progress').textContent='Stopping…';
});

function recordProgress(opened,total) {
  if (stopped) return;
  $('progress').textContent=(list.demo?'Rehearsed ':'Opened ')+opened+' of '+total;
}

bind('action',async()=>{
  if (working||!page.next.length) return;
  if (!page.canOpen) {
    ui.view='ready';
    ui.page=0;
    refresh();
    $('rows').querySelector('.inspect')?.focus();
    return;
  }
  const preview=page.next;
  if (!installed&&!list.demo) {
    saveBookmarks(page.queue);
    return;
  }
  stopped=false;
  let completed=null;
  try {
    await exclusive(async()=>{
      if (ui.open!==null) ui.open=await addresses();
      recordProgress(0,preview.length);
      $('pause').focus({preventScroll:true});
      completed=await openBatch(list,preview,{
        open:ui.open,
        save:list.demo?async()=>{}:saveProgress,
        createTab:async url=>{
          if (list.demo) {
            await new Promise(resolve=>setTimeout(resolve,240));
            return;
          }
          const tab=await chrome.tabs.create({url,active:false});
          if (!Number.isInteger(tab.id)) throw Error('The browser did not confirm this tab.');
        },
        // Space requests so Chrome can paint the stop control. An address
        // opened in another window mid-batch must never be silently replaced.
        beforeNext:list.demo?null:async item=>{
          await new Promise(resolve=>setTimeout(resolve,450));
          if (!stopped&&ui.open!==null) {
            ui.open=await addresses();
            if (ui.open.has(item.url)) throw Error('Tab '+item.n+' is now open. Check the remaining batch.');
          }
        },
        stop:()=>stopped,
        progress:n=>recordProgress(n,preview.length)
      });
    },true);
  } finally {
    refresh();
    const action=list.demo?'Rehearsed ':'Opened ';
    $('progress').textContent=completed===null?'Batch interrupted.':(stopped?'Stopped. ':'')+
      action+count(completed.length)+'.'+(list.demo?' No sites opened.':'');
    if (!$('action').disabled) $('action').focus({preventScroll:true});
    else $('preview').focus({preventScroll:true});
  }
});

// One extension page owns the session. A duplicated or restored tab cannot
// run the same queue twice or overwrite progress with an older snapshot.
async function start() {
  owner=true;
  mode(false);
  $('backup').hidden=!installed;
  $('getExtension').hidden=installed;
  if (!installed) {
    busy(false);
    return;
  }
  chrome.permissions.onRemoved.addListener(permissions=>{
    if (!permissions.permissions?.includes('tabs')||ui.open===null) return;
    ui.open=null;
    if (working) { stopped=true; return; }
    refresh();
    fail(Error('Open-tab comparison was turned off. Review your next batch before opening it.'));
  });
  try {
    list=await recall();
    if (list&&await hasAccess()) ui.open=await addresses();
    busy(false);
    if (list) desk();
  } catch {
    busy(false);
    dialog('Couldn’t restore progress',[
      'The Chrome session could not be read. Retry or clear this session and import a saved backup. No websites have been opened.'
    ],[
      ['Retry',()=>location.reload(),'primary'],
      ['Clear session',clearList]
    ]);
  }
}

bind('retry',()=>location.reload());
busy(true);
if (installed) {
  navigator.locks.request('tabspool-session',{ifAvailable:true},async lock=>{
    if (!lock) {
      $('start').hidden=true;
      $('locked').hidden=false;
      $('retry').focus();
      return;
    }
    await start();
    await new Promise(resolve=>window.addEventListener('pagehide',resolve,{once:true}));
  }).catch(()=>fail(Error('Could not open this session. Close other Tabspool tabs and reload.')));
  window.addEventListener('pageshow',e=>{ if (e.persisted) location.reload(); });
} else {
  start();
}
