import {canonical,MAX_BYTES} from './importer.js';

// Direction is a user decision. File pickers do not guarantee chronological
// order, so label both inputs and let the reader choose which one to recover.
export function compareFiles(a,b) {
  const addresses=list=>new Set(list.rows.map(r=>r.url).filter(Boolean));
  const left=addresses(a);
  const right=addresses(b);
  let shared=0;
  for (const url of left) if (right.has(url)) shared++;
  return {onlyA:left.size-shared,shared,onlyB:right.size-shared};
}

const escapeHTML=value=>value.replace(/[&<>"']/g,ch=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
})[ch]);

function exportSize(text) {
  if (!text) throw Error('No links are ready. Check your filters.');
  if (new Blob([text]).size>MAX_BYTES) {
    throw Error('This export exceeds 12 MiB. Select a smaller range and try again.');
  }
  return text;
}

function checked(url) {
  if (!url||canonical(url)!==url) throw Error('The selection contains an unsupported address.');
  return url;
}

// Deliberately omit titles and group labels from the clipboard. This format
// works wherever the destination expects exactly one address on each line.
export function addressesOnly(ready) {
  return exportSize(ready.map(row=>checked(row.url)).join('\n'));
}

// Write Netscape bookmark HTML. Never render imported HTML or copy original
// tags, favicons or scripts. Preserve order by starting a folder for each run.
export function asBookmarks(ready) {
  if (!ready.length) throw Error('No links are ready. Check your filters.');
  const lines=[
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<META HTTP-EQUIV="Content-Security-Policy" CONTENT="default-src \'none\'; base-uri \'none\'">',
    '<META HTTP-EQUIV="x-dns-prefetch-control" CONTENT="off">',
    '<META NAME="referrer" CONTENT="no-referrer">',
    '<TITLE>Tabspool bookmarks</TITLE>',
    '<H1>Tabspool bookmarks</H1>',
    '<DL><p>'
  ];
  let folder='';
  for (const row of ready) {
    if (row.group!==folder) {
      if (folder) lines.push('    </DL><p>');
      folder=row.group;
      if (folder) lines.push('    <DT><H3>'+escapeHTML(folder)+'</H3>','    <DL><p>');
    }
    const href=escapeHTML(checked(row.url));
    const label=escapeHTML(row.title||row.url);
    lines.push((folder?'        ':'    ')+'<DT><A HREF="'+href+'">'+label+'</A>');
  }
  if (folder) lines.push('    </DL><p>');
  lines.push('</DL><p>','');
  return exportSize(lines.join('\n'));
}
