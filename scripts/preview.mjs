// Build an offline list comparison tool. No server or extension required.
import {build} from 'esbuild-wasm';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const folder=resolve(process.argv[2]||'.artifacts');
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
  .replace('<script src="app.js" type="module"></script>','')
  .replaceAll('"mark.svg"','"'+logo+'"')
  .replace('Tabspool · Restore saved tabs','Tabspool · Compare saved tab lists')
  .replace('</body>',()=>'<template id="license-notices">'+notices.join('\n\n')+'</template>\n<script>'+js+'</script>\n</body>');
if (!html.includes('<script>'+js+'</script>')||!html.includes('<style>'+css+'</style>')||
    /(?:src|href)="(?!data:|#)/i.test(html)) throw Error('Standalone build still needs an external asset.');
await mkdir(folder,{recursive:true});
await writeFile(join(folder,'tabspool.html'),html);
console.log('Wrote standalone tabspool.html ('+Buffer.byteLength(html)+' bytes).');
