import {labels,plan} from './plan.js';

export const $=id=>document.getElementById(id);
const fmt=new Intl.NumberFormat('en-US');
const number=value=>fmt.format(value);
export const count=(n,word='tab')=>number(n)+' '+word+(n===1?'':'s');

export function el(tag,text,style) {
  const node=document.createElement(tag);
  if (text!=null) node.textContent=text;
  if (style) node.className=style;
  return node;
}

export function close() {
  $('sheet').close();
  $('content').replaceChildren();
  $('buttons').replaceChildren();
}

export function dialog(title,paragraphs,actions=[]) {
  $('modalTitle').textContent=title;
  $('content').replaceChildren(...paragraphs.map(p=>typeof p==='string'?el('p',p):p));
  $('buttons').replaceChildren(...actions.map(([label,handler,style])=>{
    const button=el('button',label,style||'light');
    button.addEventListener('click',()=>{
      close();
      run(handler);
    });
    return button;
  }));
  $('sheet').showModal();
  $('sheet').scrollTop=0;
}

export function announce(message) {
  $('announcement').textContent=message;
}

export function fail(error) {
  const box=$('error');
  box.querySelector('span').textContent=error.message||'The operation did not finish. Please try again.';
  box.hidden=false;
  box.focus();
}

export async function run(task) {
  $('error').hidden=true;
  try { return await task(); }
  catch(error) { fail(error); }
}

export function bind(id,handler,event='click') {
  $(id).addEventListener(event,e=>run(()=>handler(e)));
}

const perPage=30;
const views={
  all:['All',()=>true],
  ready:['Ready',r=>r.status==='ready'],
  paused:['Skipped',r=>!['ready','done','held'].includes(r.status)],
  done:['Opened',r=>r.status==='done'],
  held:['Check first',r=>r.status==='held']
};

function address(row) {
  if (!row.url) return 'Excluded from all batches';
  return new URL(row.url).host;
}

export function status(item,demo) {
  if (item.status==='repeat') return 'Same as #'+item.first;
  if (item.status==='done' && demo) return 'Rehearsed';
  return labels[item.status];
}

function rowElement(row,demo) {
  const li=el('li');
  li.dataset.kind=row.status;
  li.dataset.position=row.n;
  li.value=row.n;
  const check=el('input');
  check.type='checkbox';
  check.disabled=!['ready','skipped','repeat'].includes(row.status);
  check.checked=row.status==='ready';
  check.setAttribute('aria-label','Include tab '+row.n+' '+address(row));
  const inspect=el('button',null,'inspect');
  const subtitle=row.url?[address(row),row.group].filter(Boolean).join('  ·  '):address(row);
  inspect.append(el('strong',row.title||row.url),el('small',subtitle));
  inspect.setAttribute('aria-label','Inspect tab '+row.n+' '+(row.title||address(row)));
  const state=el('span',status(row,demo),'state');
  state.id='state-'+row.n;
  check.setAttribute('aria-describedby',state.id);
  inspect.setAttribute('aria-describedby',state.id);
  li.append(check,el('span',row.n,'num'),inspect,state);
  return li;
}

function nextLine(row) {
  const b=el('button',null,'line');
  b.dataset.position=row.n;
  const text=el('div');
  text.append(el('strong',row.title||row.url),el('small',address(row)));
  b.append(el('span',row.n,'num'),text);
  b.setAttribute('aria-label','Inspect next tab '+row.n+' '+address(row));
  return b;
}

function filterButtons(current,stats,demo,web) {
  const host=$('views');
  for (const [key,[name]] of Object.entries(views)) {
    let b=host.querySelector('[data-view="'+key+'"]');
    if (!b) {
      b=el('button');
      b.dataset.view=key;
      b.append(el('span'));
      host.append(b);
    }
    b.hidden=(key==='held'||(web&&key==='done'))&&!stats[key]&&current!==key;
    b.setAttribute('aria-pressed',String(key===current));
    b.replaceChildren(key==='done' && demo?'Rehearsed':name,el('span',number(stats[key])));
  }
}

export function selectList(list) {
  const groups=new Set(list.rows.map(row=>row.group).filter(Boolean));
  // Very large bookmark sets stay searchable without building 50,000 options.
  const select=$('group');
  const group=list.options.group;
  if (group && !groups.has(group)) list.options.group='';
  const choices=Array.from(groups).slice(0,500);
  if (list.options.group && !choices.includes(group)) choices.push(group);
  select.replaceChildren(new Option('All groups',''),...choices.map(g=>new Option(g,g)));
  const info=$('groupInfo');
  info.hidden=groups.size<=500;
  info.textContent=info.hidden?'':'Use search to find groups beyond the first 500.';
  $('listName').textContent=list.name;
  $('range').placeholder='1–'+list.rows.length;
  $('sampleNote').hidden=!list.demo;
  $('compare').hidden=!!list.demo;
  $('detect').parentElement.hidden=!!list.demo;
  $('why').hidden=!!list.demo;
  $('memory').textContent=list.demo?'These sample links stay closed. Clear the example when you’re done.':
    'Saved in this Chrome session. Export progress before closing Chrome or updating the extension.';
  syncInputs(list);
}

export function syncInputs(list) {
  $('query').value=list.options.search;
  $('range').value=list.options.range;
  $('group').value=list.options.group;
  document.querySelector('input[name=batch][value="'+list.options.batch+'"]').checked=true;
}

export function render(list,ui) {
  const demo=!!list.demo;
  const web=ui.web&&!demo;
  let result,problem='';
  try { result=plan(list,ui.open); }
  catch(e) { problem=e.message; }
  $('rangeError').hidden=!problem;
  $('rangeError').textContent=problem;
  $('range').setAttribute('aria-invalid',String(!!problem));
  const {items=[],queue=[],counts={}}=result||{};
  const next=web?queue.slice(0,3):(result?.next||[]);
  const totals={all:items.length,ready:queue.length,done:counts.done||0,held:counts.held||0};
  totals.paused=totals.all-totals.done-totals.held-totals.ready;
  if (ui.view==='held'&&!totals.held) ui.view='all';
  filterButtons(ui.view,totals,demo,web);
  const rows=ui.view==='all'?items:items.filter(views[ui.view][1]);
  const pages=Math.max(1,Math.ceil(rows.length/perPage));
  ui.page=Math.max(0,Math.min(ui.page,pages-1));
  const offset=ui.page*perPage;
  const shown=rows.slice(offset,offset+perPage);
  $('rows').replaceChildren(...shown.map(r=>rowElement(r,demo)));
  const available=shown.filter(row=>['ready','skipped','repeat'].includes(row.status));
  const included=available.filter(row=>row.status!=='skipped').length;
  $('markAll').disabled=!available.length;
  $('markAll').checked=available.length>0 && included===available.length;
  $('markAll').indeterminate=included>0 && included<available.length;
  $('pageInfo').textContent=rows.length?number(offset+1)+'–'+number(offset+shown.length)+' of '+number(rows.length):'';
  $('pages').textContent='Page '+number(ui.page+1)+' of '+number(pages);
  $('pages').parentElement.hidden=pages<=1;
  $('prev').disabled=ui.page===0;
  $('next').disabled=ui.page+1>=pages;
  $('empty').hidden=!!shown.length || !!problem;
  $('empty').querySelector('p').textContent='No tabs match these filters.';
  $('caption').textContent=count(list.rows.length)+(web&&!list.done.size?'':'  ·  '+number(list.done.size)+(demo?' rehearsed':' opened'))+
    (totals.all===list.rows.length?'':'  ·  '+number(totals.all)+' in view');
  $('unsure').hidden=!list.held.size;
  $('unsure').querySelector('span').textContent=count(list.held.size)+' may already have opened. Check before trying again.';
  $('reference').hidden=!list.matched;
  const matches=$('reference').querySelector('p');
  if (list.matched) {
    const unique=new Set(Array.from(list.matched,n=>list.rows[n-1].url)).size;
    // Matches belong to the original list, even for previously opened or excluded rows.
    matches.textContent=unique?'Full list · '+count(unique,'shared link')+' across '+
      count(list.matched.size,'row')+'.':'The lists have no addresses in common.';
  } else matches.textContent='';
  $('compare').querySelector('span').textContent=list.matched?'Replace comparison':'Compare lists';
  $('sampleCompare').hidden=!!list.matched;
  $('comparison').hidden=$('detect').parentElement.hidden && !list.matched;
  $('detect').checked=ui.open!==null;
  $('refresh').hidden=ui.open===null;
  $('why').textContent=ui.open!==null?'Checked across regular windows. Turn off to remove access to tab addresses.':
    'Optional. Chrome will ask for permission to read open tab addresses.';
  const {range,group,search}=list.options;
  const filtered=range.trim()||group||search.trim();
  $('scope').textContent=problem?'Fix the range before continuing.':
    (filtered?'Filtered list · ':'')+number(queue.length)+' ready  ·  '+number(totals.paused)+' skipped';
  $('queueTitle').textContent=web?'Restore list':'Next batch';
  $('sizes').hidden=web;
  const preview=$('preview');
  preview.replaceChildren(...next.map(nextLine));
  if (web&&queue.length>next.length) preview.append(el('p','Plus '+count(queue.length-next.length,'more link')+'.','more'));
  preview.scrollTop=0;
  if (!next.length) preview.append(el('p',problem?'Waiting for a valid range.':
    !items.length?'Clear the filters to see the rest of your list.':
    totals.held?'Review interrupted tabs before continuing.':
    list.done.size===list.rows.length?'You’ve reached the end of this list.':
    'No more eligible links in this selection.'));
  const canOpen=ui.view==='ready'||ui.view==='all';
  const action=$('action');
  action.textContent=next.length?(canOpen?(demo?'Rehearse ':'Open ')+count(next.length):'Review ready tabs'):'No tabs ready';
  if (web&&next.length&&canOpen) action.textContent='Save '+count(queue.length,'bookmark');
  action.disabled=!next.length;
  $('copyReady').hidden=!web;
  $('copyReady').disabled=!queue.length||!canOpen;
  return {shown,next,queue,canOpen,problem};
}
