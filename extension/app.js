import {asText,parseInput,serialize} from './importer.js';
import {excludedByUser,matchSecondList,openBatch} from './plan.js';
import {forgetQueue,recall,replaceQueue,saveProgress} from './persistence.js';
import {addresses,askAccess,backupPrompt,download,exportChoices,hasAccess,installed,readFile,removeAccess} from './transfer.js';
import {sample} from './example.js';
import {$,announce,bind,close,count,dialog,el,fail,render,run,selectList,status,syncInputs} from './view.js';

let list=null;
let page=null;
let working=false;
let stopped=false;
let owner=false;
let rangeTimer;
const ui={open:null,page:0,view:'all'};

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
    'Paste a OneTab export or one full web address per line. Blank lines separate groups. You can also drop a browser bookmarks HTML file or a Tabspool JSON backup.',
    examples,
    'For a section, enter 41–70 or 2, 8–12. The batch follows the range, search and group together. Numbers refer to the original rows. Select a title to see the full address.',
    'Only the first eligible copy of each address is queued. Paths, query strings and fragments matter. If Chrome restored some tabs, compare open windows or a second saved list to skip matches.',
    installed?'Review unfamiliar links before opening. Every batch needs a click. Opening a page contacts that website. The list itself stays in your browser.':
      'This preview can sort and export lists. Use the Chrome extension to restore tabs directly.',
    'Use Export to keep a copy of your progress. A backup cannot recover tabs that were never saved or restore a signed-in session.'
  ]);
}

bind('help',help);
bind('privacy',help);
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
    '#start, #home, #backup, #resume, .summary, .collection, #sizes, #comparison, #preview, #refresh, #unsure, #help, #privacy'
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
    $('memory').textContent='Preview only. Export your progress before leaving this page.';
    $('detect').parentElement.hidden=true;
    $('why').hidden=true;
    $('comparison').hidden=!list.matched;
    if (page.canOpen&&page.next.length) $('action').textContent='Save '+count(page.next.length,'link');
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
  (list?$('continue'):$('paste')).focus({preventScroll:true});
}

function desk() {
  $('start').hidden=true;
  $('resume').hidden=true;
  $('desk').hidden=false;
  $('paste').value='';
  $('file').value='';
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
    'You’re reviewing '+list.name+' with '+count(list.rows.length)+'. Replacing the list removes its saved position from this session. Your Chrome tabs stay open.',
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
    for (const id of ['range','query','file','paste','referenceFile']) $(id).value='';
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

bind('import',()=>offer(parseInput($('paste').value)));
bind('sample',()=>offer(sample()));
bind('pick',()=>$('file').click());
bind('insert',async()=>{
  const target=$('paste');
  try {
    const text=await navigator.clipboard.readText();
    if (!text) throw Error('empty');
    target.setRangeText(text,target.selectionStart,target.selectionEnd,'end');
    target.focus();
  } catch {
    target.focus();
    throw Error('Click inside the list and use the keyboard shortcut or Paste menu instead.');
  }
});

async function fileInput(file,reference=false) {
  if (!file||working) return;
  const next=await exclusive(()=>readFile(file));
  if (!next) return;
  if (!reference) return offer(next);
  list.matched=matchSecondList(list,next);
  change({filters:true});
  announce($('reference').querySelector('p').textContent);
}

for (const id of ['file','referenceFile']) bind(id,e=>{
  const file=e.target.files[0];
  e.target.value='';
  return fileInput(file,id==='referenceFile');
},'change');

let entered=0;
function hasFiles(e) { return (e.dataTransfer?.types||[]).includes('Files'); }
window.addEventListener('dragenter',e=>{
  if (!hasFiles(e)) return;
  e.preventDefault();
  if (owner&&!working&&!$('sheet').open) { entered++; $('drop').hidden=false; }
});
window.addEventListener('dragleave',()=>{
  entered=Math.max(0,entered-1);
  if(!entered) $('drop').hidden=true;
});
window.addEventListener('dragover',e=>{if (hasFiles(e)) e.preventDefault();});
window.addEventListener('drop',e=>{
  if (!hasFiles(e)) return;
  e.preventDefault();
  entered=0;
  $('drop').hidden=true;
  if (!owner||working||$('sheet').open) return;
  if (e.dataTransfer.files.length!==1) return fail(Error('Drop one file at a time.'));
  run(()=>fileInput(e.dataTransfer.files[0]));
});

bind('compare',()=>dialog('Find missing tabs',[
  'Choose a second saved list. If this list is a backup, compare it with a newer export to see which links are still missing.',
  'Exact address matches will be skipped in every group. Only matching row numbers are saved. The other file stays unchanged.'
],[['Choose comparison file',()=>$('referenceFile').click(),'primary']]));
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

bind('export',()=>{
  refresh();
  exportChoices(list,page.queue,page.problem);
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
    download(asText(preview),'tabspool-batch.txt');
    dialog('Keep your place',[
      'Your browser requested a text file with '+count(preview.length,'link')+'. The preview leaves websites closed.',
      'If you have finished with these links, exclude them to move to the next batch. You can include them again from Skipped.'
    ],[
      ['Exclude these links',()=>{ excludedByUser(list,preview,false);change(); },'primary'],
      ['Keep in queue',()=>{}]
    ]);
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
  $('backup').hidden=!installed;
  if (!installed) {
    $('headline').textContent='Find the missing tabs.';
    $('lead').textContent='Preview which links you still need and export a clean list. The Chrome extension also opens tabs in small batches.';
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
