import {canonical} from './importer.js';

export const labels = {
  invalid:'Unsupported', held:'Check first', done:'Opened', skipped:'Excluded',
  active:'Already open', matched:'In both', repeat:'Duplicate', ready:'Ready'
};

export function parseRange(raw,count) {
  const text=raw.trim().replace(/[–—]/g,'-');
  if (!text) return null;
  if (text.length>1000) throw Error('Use a shorter range.');
  const sections=text.split(',');
  const mask=new Uint8Array(count+1);
  for (const part of sections) {
    const match=/^\s*(\d+)(?:\s*-\s*(\d+))?\s*$/.exec(part);
    if (!match) throw Error('Use numbers or ranges separated by commas, such as 2, 5-12.');
    const from=Number(match[1]), to=Number(match[2]??match[1]);
    if (from<1 || to>count || from>to) {
      throw Error('Choose tab numbers from 1 to '+count.toLocaleString('en-US')+', in ascending ranges.');
    }
    mask.fill(1,from,to+1);
  }
  return mask;
}

export function openURLs(tabs) {
  const addresses=new Set();
  for (const t of tabs) {
    if (t.incognito) continue;
    for (const source of [t.url,t.pendingUrl]) {
      const url=canonical(source);
      if (url) addresses.add(url);
    }
  }
  return addresses;
}

// The range and search determine the scope before duplicate selection.
// If #12 is outside the range, its twin #58 remains eligible in 41–70.
export function plan(list,open=null) {
  const {rows,done,held,excluded,options}=list;
  const mask=parseRange(options.range,rows.length);
  const query=options.search.trim().toLowerCase();
  const seen=new Map();
  const items=[],queue=[];
  const counts=Object.fromEntries(Object.keys(labels).map(key=>[key,0]));
  for (const n of done) if (rows[n-1]?.url) seen.set(rows[n-1].url,n);
  for (const n of held) if (rows[n-1]?.url) seen.set(rows[n-1].url,n);
  for (const [i,row] of rows.entries()) {
    const n=i+1;
    if (mask && !mask[n]) continue;
    if (options.group && options.group!==row.group) continue;
    if (query && !(row.title+'\n'+row.url+'\n'+row.group).toLowerCase().includes(query)) continue;
    const first=seen.get(row.url);
    let status;
    if (!row.url) status='invalid';
    else if (held.has(n)) status='held';
    else if (done.has(n)) status='done';
    else if (excluded.has(n)) status='skipped';
    else if (list.matched?.has(n)) status='matched';
    else if (open?.has(row.url)) status='active';
    else if (first) status='repeat';
    else { status='ready'; seen.set(row.url,n); }
    const item={...row,n,status,first};
    items.push(item);
    counts[status]++;
    if (status==='ready') queue.push(item);
  }
  return {items,counts,queue,next:queue.slice(0,options.batch)};
}

export function excludedByUser(list,items,checked) {
  for (const {n,status} of items) {
    if (!['ready','repeat','skipped'].includes(status)) continue;
    if (checked) list.excluded.delete(n);
    else list.excluded.add(n);
  }
}

// Persist matching row numbers only. Neither the second file nor its title
// needs to be kept, even when this queue is resumed from an export.
export function matchSecondList(list, other) {
  const urls=new Set(other.rows.map(row=>row.url).filter(Boolean));
  const matching=new Set();
  list.rows.forEach((row,i)=>{ if (urls.has(row.url)) matching.add(i+1); });
  return matching;
}

// A preview may become stale, but it must never expand silently. Recheck
// addresses against live tabs, then restrict work to the rows shown earlier.
export function intersectPreview(list,preview,open) {
  const allowed=new Map(plan(list,open).next.map(item=>[item.n,item.url]));
  return preview.filter(item=>allowed.get(item.n)===item.url && !!item.url);
}

// A handoff is written before every tab-open request. If the workbench closes
// between create() and confirmation, the row is held for the user to resolve.
export async function openBatch(list,preview,{save,createTab,open=null,stop=()=>false,progress=()=>{},beforeNext=null}) {
  if (preview.length>list.options.batch || preview.length>10) throw Error('Batch exceeds the chosen size.');
  const safe=intersectPreview(list,preview,open);
  if (safe.length!==preview.length || new Set(safe.map(item=>item.n)).size!==safe.length) {
    throw Error('This selection changed. Review the next batch again.');
  }
  const opened=[];
  for (const item of safe) {
    if (stop()) break;
    if (opened.length && beforeNext) {
      await beforeNext(item);
      if (stop()) break;
    }
    if (!item.url || canonical(item.url)!==item.url) throw Error('Unsupported address.');
    list.held.add(item.n);
    try {
      await save(list);
    } catch {
      list.held.delete(item.n);
      throw Error('Could not save your position. No further tabs were opened. Download progress before closing.');
    }
    if (stop()) {
      list.held.delete(item.n);
      await save(list);
      break;
    }
    try {
      await createTab(item.url);
    } catch {
      throw Error('Opening tab '+item.n+' was interrupted. Check your browser, then resolve this row.');
    }
    list.held.delete(item.n);
    list.done.add(item.n);
    opened.push(item.n);
    try {
      await save(list);
    } catch {
      list.done.delete(item.n);
      list.held.add(item.n);
      throw Error('Tab '+item.n+' opened, but saving failed. Resolve this row and download progress.');
    }
    progress(opened.length,item);
  }
  return opened;
}
