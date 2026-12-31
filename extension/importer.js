// Importers are intentionally text-only. A saved page never becomes a document,
// so import cannot run markup or request icons, images or tracking resources.
export const MAX_BYTES = 12 * 1024 * 1024;
export const MAX_ROWS = 50000;
export const SCHEMA = 'tabspool/v1';
const MAX_URL = 8192;
const controls = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g;
const words = (s,n) => typeof s==='string' ? s.replace(controls, ' ').trim().slice(0,n) : '';
const blank = () => new Set();

export function canonical(value) {
  if (typeof value !== 'string' || value.length > MAX_URL) return null;
  const raw = value.trim();
  // The URL parser silently strips some whitespace and repairs backslashes.
  // Refuse ambiguous inputs before asking the browser to canonicalize them.
  if (!/^https?:\/\/[^/?#\\]/i.test(raw) ||
      /[\s\\\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(raw)) return null;
  try {
    const url = new URL(raw);
    if (!url.hostname || url.username || url.password ||
        raw.slice(raw.indexOf('//')+2).split(/[/?#]/,1)[0].includes('@') || url.href.length>MAX_URL) return null;
    return url.href;
  } catch {
    return null;
  }
}

function newRow(value,title,group) {
  const url = canonical(value);
  if (!url) {
    // Never retain potentially credential-bearing or unsafe input in the queue.
    return {url:'',title:'Unsupported entry',group:words(group,120)};
  }
  return {url,title:words(title,300),group:words(group,120)};
}

function insert(rows,row) {
  if (rows.length>=MAX_ROWS) throw Error('Split the list into files of at most 50,000 entries.');
  rows.push(row);
}

function* lines(text) {
  const newline=/\r\n?|\n/g;
  let start=0;
  for(let match; (match=newline.exec(text));) {
    yield text.slice(start,match.index);
    start=newline.lastIndex;
  }
  yield text.slice(start);
}

function plain(text) {
  const rows=[];
  let title='', segment=1, gap=false;
  for (const raw of lines(text)) {
    const line=raw.trim();
    if (!line) {
      if (rows.length) gap=true;
      continue;
    }
    if (gap) {segment++; title=''; gap=false;}
    // Optional group heading. Normal OneTab exports separate groups by blanks.
    if (/^#(?:\s|$)/.test(line)) {
      title=words(line.slice(1),120);
      continue;
    }
    const separator=line.search(/ \||\t/);
    const url=separator<0?line:line.slice(0,separator);
    const label=separator<0?'':line.slice(separator).replace(/^\s*\|?\s*/,'');
    insert(rows,newRow(url,label,title||'Group '+segment));
  }
  return rows;
}

function decode(text) {
  const named={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
  return text.replace(/&(#(?:x[\da-f]+|\d+)|amp|lt|gt|quot|apos|nbsp);/gi,(_,code)=>{
    const key=code.toLowerCase();
    if (key[0]!=='#') return named[key];
    const cp=key[1]==='x'?Number.parseInt(key.slice(2),16):Number(key.slice(1));
    return cp>0 && cp<=0x10ffff && !(cp>=0xd800&&cp<=0xdfff) ? String.fromCodePoint(cp) : '\ufffd';
  });
}

// Read the handful of tags used by Netscape bookmarks. Move over quoted
// attributes in one pass, including large embedded favicons. Only the href
// value is needed. Nothing in the input is mounted as HTML.
function* bookmarkTags(text) {
  const head=/<(!--|\/?dl\b|h3\b|a\b)/gi;
  for (let match; (match=head.exec(text));) {
    const tag=match[1].toLowerCase();
    if (tag==='!--') {
      const end=text.indexOf('-->',head.lastIndex);
      if (end<0) return;
      head.lastIndex=end+3;
      continue;
    }
    const start=head.lastIndex;
    let offset=start, quote='';
    for (; offset<text.length;offset++) {
      const ch=text[offset];
      if (quote) { if (ch===quote) quote=''; }
      else if (ch==='"'||ch==="'") quote=ch;
      else if (ch==='>'||ch==='<') break;
    }
    head.lastIndex=offset;
    if (text[offset]!=='>') continue;
    head.lastIndex++;
    const attrs=text.slice(start,offset);
    let href=null;
    if (tag==='a') {
      const attributes=/([^\s="'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+)))?/g;
      for (const part of attrs.matchAll(attributes)) {
        if(part[1].toLowerCase()==='href') {
          href=part[2]??part[3]??part[4]??'';
          break;
        }
      }
      if (href===null) continue;
    }
    const label=text.slice(offset+1,offset+2049).split('<',1)[0];
    yield {tag,href,label};
  }
}

function bookmarks(text) {
  const rows=[];
  const folders=[];
  let heading='';
  for (const {tag,href,label} of bookmarkTags(text)) {
    switch (tag) {
      case 'h3': heading=words(decode(label),90); break;
      case 'dl':
        if (folders.length>=256) throw Error('This bookmark folder structure is too deep.');
        folders.push(heading); heading=''; break;
      case '/dl': folders.pop(); break;
      case 'a': {
        const name=folders.filter(Boolean).join(' / ')||'Bookmarks';
        insert(rows,newRow(href.length>MAX_URL*6?'':decode(href),decode(label),name));
        break;
      }
    }
  }
  if (!rows.length) throw Error('No bookmark links found. Choose a browser bookmarks export or paste one link per line.');
  return rows;
}

function checkNumbers(numbers,count) {
  if (!Array.isArray(numbers) || numbers.length>count ||
    numbers.some(n=>!Number.isSafeInteger(n)||n<1||n>count)) throw Error('This checkpoint contains an invalid tab number.');
  const result=new Set(numbers);
  if (result.size!==numbers.length) throw Error('This checkpoint repeats a tab number.');
  return result;
}

export function unpackState(record,count) {
  if (!record || typeof record!=='object') throw Error('This checkpoint is missing its progress.');
  const done=checkNumbers(record.done,count);
  const held=checkNumbers(record.held,count);
  const excluded=checkNumbers(record.excluded,count);
  const matched=record.matched==null?null:checkNumbers(record.matched,count);
  if (Array.from(held).some(n=>done.has(n))) throw Error('This checkpoint has conflicting progress. Try an earlier copy.');
  if (Array.from(excluded).some(n=>done.has(n)||held.has(n))) {
    throw Error('This checkpoint excludes a tab it also marks as opened or interrupted.');
  }
  const opts=record.options || {};
  for (const [key,limit] of [['range',1000],['search',180],['group',120]]) {
    if (opts[key]!=null&&(typeof opts[key]!=='string'||opts[key].length>limit)) throw Error('A saved filter is invalid.');
  }
  const options={
    range:words(opts.range,1000),
    search:words(opts.search,180),
    group:words(opts.group,120),
    batch:[1,3,5,10].includes(opts.batch) ? opts.batch : 3
  };
  return {done,held,excluded,matched,options};
}

function checkpoint(text) {
  let data;
  try {data=JSON.parse(text);} catch {throw Error('Cannot read this backup. Choose a complete Tabspool JSON file.');}
  if (data?.schema!==SCHEMA || !Array.isArray(data.tabs)) {
    throw Error('Choose a Tabspool backup, a bookmarks HTML export or a text list of links.');
  }
  const rows=[];
  for (const row of data.tabs) {
    if (!Array.isArray(row) || row.length!==3 || row.some(v=>typeof v!=='string')) {
      throw Error('This backup contains a damaged tab entry.');
    }
    insert(rows,newRow(...row));
  }
  const state=unpackState(data.progress,rows.length);
  if (state.options.group&&!rows.some(row=>row.group===state.options.group)) throw Error('The saved group could not be found.');
  for (const set of [state.done,state.held,state.excluded,state.matched||[]]) {
    for (const n of set) if (!rows[n-1].url) throw Error('This checkpoint has progress for an unsupported tab.');
  }
  return {rows,name:words(data.name,100),...state};
}

export function create(rows,name) {
  if (!rows.length) throw Error('The list is empty. Paste one website address per line or choose a saved file.');
  if (rows.length>MAX_ROWS) throw Error('Split the list into files of at most 50,000 entries.');
  if (!rows.some(r=>r.url)) throw Error('No usable links found. Use full addresses starting with https:// or http:// and omit embedded passwords.');
  return {rows,name:words(name,100)||'Saved tabs',done:blank(),held:blank(),excluded:blank(),matched:null,options:{range:'',search:'',group:'',batch:3}};
}

export function parseInput(value,name='Pasted links') {
  if (typeof value!=='string' || new Blob([value]).size>MAX_BYTES) throw Error('Choose a smaller file. The limit is 12 MiB.');
  const text=value.replace(/^\uFEFF/,'').trim();
  if (text.includes('\0')) throw Error('This looks like a binary file. Use a UTF-8 text, bookmarks or Tabspool file.');
  if (/^[{\[]/.test(text)) {
    const parsed=checkpoint(text);
    return {...create(parsed.rows,parsed.name||name),done:parsed.done,held:parsed.held,excluded:parsed.excluded,matched:parsed.matched,options:parsed.options};
  }
  const html=/^<(?:!doctype|!--|html\b|title\b|meta\b|h1\b|dl\b|dt\b|a\s)/i.test(text);
  return create(html?bookmarks(text):plain(text),name);
}

export function backupTabs(tabs) {
  const rows=[];
  const windows=new Map();
  let skipped=0;
  for (const tab of tabs) {
    const value=tab.pendingUrl || tab.url;
    if (tab.incognito || !canonical(value)) {skipped++; continue;}
    if (!windows.has(tab.windowId)) windows.set(tab.windowId,windows.size+1);
    insert(rows,newRow(value,tab.title,'Window '+windows.get(tab.windowId)));
  }
  if (!rows.length) throw Error('There are no regular web pages to save in these windows.');
  return {list:create(rows,'Open tabs'),skipped};
}

export function packState(list) {
  return {done:[...list.done],held:[...list.held],excluded:[...list.excluded],matched:list.matched?[...list.matched]:null,options:list.options};
}

export function serialize(list) {
  const raw=JSON.stringify({schema:SCHEMA,name:list.name,tabs:list.rows.map(r=>[r.url,r.title,r.group]),progress:packState(list)});
  if (new Blob([raw]).size>MAX_BYTES) throw Error('This backup exceeds 12 MiB. Export a smaller selection as text.');
  return raw;
}

export function asText(rows) {
  const lines=[];
  let last;
  for (const row of rows) {
    if (!row.url) continue;
    if (row.group!==last) {
      if (lines.length) lines.push('');
      if (row.group) lines.push('# '+row.group);
      last=row.group;
    }
    lines.push(row.url+(row.title?' | '+row.title:''));
  }
  return lines.length?lines.join('\n')+'\n':'';
}
