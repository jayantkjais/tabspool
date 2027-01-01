// Build an offline list comparison tool. No server or extension required.
import {build} from 'esbuild-wasm';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const folder=resolve(process.argv[2]||'.artifacts');
const web=process.argv[3]==='index.html';
const name=web?'index.html':'tabspool.html';
const read=path=>readFile(path,'utf8');
const inline=async(path,type)=>'data:'+type+';base64,'+(await readFile('extension/'+path)).toString('base64');
const checksum=text=>"'sha256-"+createHash('sha256').update(text).digest('base64')+"'";
const logo=await inline('mark.svg','image/svg+xml');
const {outputFiles}=await build({
  entryPoints:['extension/app.js'],bundle:true,write:false,format:'iife',platform:'browser',
  minify:true,legalComments:'none',target:['chrome116','safari17','firefox125']
});
const js=outputFiles[0].text.trim();
let css=(await read('extension/style.css')).replace(/\r\n?/g,'\n').trim();
for (const [token,font] of css.matchAll(/url\((fonts\/[\w-]+\.woff2)\)/g)) {
  css=css.replace(token,'url('+await inline(font,'font/woff2')+')');
}
const policy=[
  "default-src 'none'","style-src "+checksum(css),"script-src "+checksum(js),
  'font-src data:','img-src data:',"connect-src 'none'","object-src 'none'",
  "base-uri 'none'","form-action 'none'"
].join('; ');
const notices=[];
for (const name of ['LICENSE',...['bricolage','jetbrains-mono','public-sans'].map(n=>'extension/fonts/'+n+'-OFL.txt')]) {
  notices.push((await read(name)).replaceAll('&','&amp;').replaceAll('<','&lt;'));
}
if (/<\/script/i.test(js)||/<\/style/i.test(css)||/url\((?!data:)/.test(css)) throw Error('Unexpected inline dependency.');
const html=(await read('extension/index.html'))
  .replace('<meta charset="utf-8">','<meta charset="utf-8">\n  <meta http-equiv="Content-Security-Policy" content="'+policy+'">')
  .replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+css+'</style>')
  .replace('  <script src="app.js" type="module"></script>','')
  .replaceAll('"mark.svg"','"'+logo+'"')
  .replace('Tabspool · Restore saved tabs','Tabspool · Compare bookmarks and recover missing tabs')
  .replace(/<meta name="description" [^>]*>/,
    '<meta name="description" content="Compare browser bookmarks, OneTab exports or saved tab lists on this device. Save missing links as bookmarks or copy just the URLs. No account or installation required.">')
  .replace('>Restore saved tabs</h1>','>Recover missing tabs</h1>')
  .replace('>an example</span>','>a comparison</span>')
  .replace(/<p id="lead">[^<]*<\/p>/,'<p id="lead">Remove duplicates or compare two lists and save only the missing links as bookmarks.</p>')
  .replace('<meta name="color-scheme"',`<meta name="theme-color" content="#204ced">
  <meta property="og:type" content="website">
  <meta property="og:title" content="Tabspool · Recover missing tabs">
  <meta property="og:description" content="Compare two bookmark exports or saved tab lists, skip duplicates and save the missing links. Everything runs in your browser.">
  <meta property="og:url" content="https://jayantkjais.github.io/tabspool/">
  <meta property="og:image" content="https://jayantkjais.github.io/tabspool/preview.jpg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="Tabspool comparing saved tabs and bookmarks on this device.">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="color-scheme"`)
  .replace('</body>',()=>'<template id="license-notices">'+notices.join('\n\n')+'</template>\n<script>'+js+'</script>\n</body>');
// Check markup only. The bookmark writer contains literal HREF attributes
// in its JavaScript string templates. They aren't part of the app document.
const markup=html.replace('<script>'+js+'</script>','');
if (markup===html||!markup.includes('<style>'+css+'</style>')||
    /\s(?:src|href)\s*=\s*["']?(?!data:|#)[^"'\s]/i.test(markup)) {
  throw Error('Standalone build still needs an external asset.');
}
await mkdir(folder,{recursive:true});
await writeFile(join(folder,name),html);
if (web) await writeFile(join(folder,'.nojekyll'),'');
console.log('Wrote '+name+' ('+Buffer.byteLength(html)+' bytes).');
