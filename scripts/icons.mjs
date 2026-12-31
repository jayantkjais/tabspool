import {session} from '../tests/support.mjs';
import {mkdir,readFile,writeFile} from 'node:fs/promises';

const icons=new URL('../extension/icons/',import.meta.url);
const mark=await readFile(new URL('../extension/mark.svg',import.meta.url),'utf8');
await mkdir(icons,{recursive:true});
await session(async({context})=>{
  const page=await context.newPage();
  for(const size of [16,24,32,48,64,128]) {
    const data=await page.evaluate(async({svg,size})=>{
      const source=new Image(size,size);
      const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
      try {
        source.src=url;
        await source.decode();
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=size;
        const ctx=canvas.getContext('2d');
        ctx.drawImage(source,0,0,size,size);
        if (!ctx.getImageData(0,0,size,size).data.some(n=>n)) throw Error('Empty icon');
        return canvas.toDataURL('image/png').split(',')[1];
      } finally { URL.revokeObjectURL(url); }
    },{svg:mark,size});
    await writeFile(new URL(size+'.png',icons),Buffer.from(data,'base64'));
  }
});
