import {asText,backupTabs,MAX_BYTES,parseInput,serialize} from './importer.js';
import {openURLs} from './plan.js';
import {$,count,dialog,el} from './view.js';
import {addressesOnly,asBookmarks} from './recovery.js';

const grant={permissions:['tabs']};
export const installed=location.protocol==='chrome-extension:'&&!!globalThis.chrome?.storage?.session;
export const hasAccess=()=>installed?chrome.permissions.contains(grant):Promise.resolve(false);

// Permission requests must run synchronously from a click. Do not await
// unrelated work before this call.
export async function askAccess() {
  if (!installed) throw Error('Please open Tabspool from the Chrome extensions menu.');
  if (!await chrome.permissions.request(grant)) {
    throw Error('Chrome did not grant tab access. You can still review a saved file or compare two lists.');
  }
}

export async function removeAccess() {
  if (await hasAccess()) await chrome.permissions.remove(grant);
  if (await hasAccess()) throw Error('Could not remove tab access. Review the extension in Chrome settings.');
}

export async function addresses() {
  if (!await hasAccess()) throw Error('Tab access changed. Review the list and choose whether to enable it again.');
  const tabs=await chrome.tabs.query({windowType:'normal'});
  if (!await hasAccess()) throw Error('The open tabs could not be checked. Try refreshing.');
  return openURLs(tabs);
}

export async function readFile(file) {
  if (file.size>MAX_BYTES) throw Error('Choose a smaller file. The limit is 12 MiB.');
  let text;
  try { text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()); }
  catch { throw Error('Could not read this file. Save it as UTF-8 or try pasting the list.'); }
  return parseInput(text,file.name);
}

export function download(data,filename) {
  const a=document.createElement('a');
  a.download=filename;
  const type=filename.endsWith('.json')?'application/json':
    filename.endsWith('.html')?'text/html;charset=utf-8':'text/plain;charset=utf-8';
  a.href=URL.createObjectURL(new Blob([data],{type}));
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}

export function saveBookmarks(queue) {
  download(asBookmarks(queue),'tabspool-bookmarks.html');
  dialog('Bring these links into your browser',[
    'Save tabspool-bookmarks.html, then choose Import bookmarks in your browser’s bookmark manager.',
    'The file contains '+count(queue.length,'link')+' grouped by folder. Importing twice may create duplicates. No tabs were opened.'
  ],[['Done',()=>{},'primary']]);
}

export async function copyReady(queue) {
  const text=addressesOnly(queue);
  const progress=$('progress');
  progress.textContent='Copying…';
  try {
    await navigator.clipboard.writeText(text);
    const message='Copied '+count(queue.length,'link')+'.';
    progress.textContent=message;
  } catch {
    progress.textContent='';
    const field=el('textarea');
    field.readOnly=true;
    field.autocomplete='off';
    field.spellcheck=false;
    field.value=text;
    field.setAttribute('aria-label','Ready links to copy');
    dialog('Copy these links',[
      'Your browser blocked automatic copying. Use the Copy command on the selected text.',field
    ]);
    field.focus();
    field.select();
  }
}

export function exportChoices(list,queue,problem,batch=null) {
  const text=queue.length&&!problem?['Save '+count(queue.length,'ready link')+' as text',
    ()=>download(asText(queue),'tabspool-ready.txt')]:null;
  const choices=[
    ['Save progress as JSON',()=>download(serialize(list),'tabspool-progress.json'),'primary'],
    text,
    text&&batch?['Save the next batch ('+count(Math.min(3,queue.length),'link')+')',batch]:null,
    ...(installed&&text?[
      ['Save ready links as bookmarks',()=>saveBookmarks(queue)],
      ['Copy ready URLs',()=>copyReady(queue)]
    ]:[]),
    ['Save all usable links as text',()=>download(asText(list.rows),'tabspool-links.txt')]
  ].filter(Boolean);
  dialog('Export your list',[
    'JSON keeps the full list, filters, exclusions and progress. Load it in Tabspool to resume later.',
    'Text exports contain links, titles and group headings. Ready links follow the current filters. Saving all links includes duplicates and opened tabs.',
    'Exports can include private addresses, search terms and access links. Store them somewhere safe.'
  ],choices);
}

export function backupPrompt(comparing) {
  dialog('Back up open tabs',[
    'Save titles and web addresses from all regular Chrome windows in a local JSON file. The browser will keep every tab open.',
    'The file groups tabs by window. It excludes private windows, internal pages, embedded passwords and non-web links. It cannot save page contents or form entries.',
    comparing?'Your current list and its comparison settings stay unchanged.':
      'Chrome may ask to read tab addresses. Tabspool releases this permission after making the backup.'
  ],[['Read open tabs',async()=>{
    await askAccess();
    let result;
    try { result=backupTabs(await chrome.tabs.query({windowType:'normal'})); }
    finally { if (!comparing) await removeAccess(); }
    const {list,skipped}=result;
    dialog('Save '+count(list.rows.length)+'?',[
      count(skipped)+' skipped, including Tabspool itself. Your current list stays in place.',
      'This file may contain sensitive links and page titles. Keep it private.'
    ],[['Save backup',()=>download(serialize(list),'tabspool-windows.json'),'primary']]);
  },'primary']]);
}
