import {chromium} from 'playwright-core';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

// Exercise the published document without installing the extension. The
// optional loopback server mirrors a project site hosted under /tabspool/.
export async function webSession(test,{filename='.artifacts/tabspool.html',hosted=false,mobile=false}={}) {
  const scratch=await mkdtemp(join(tmpdir(),'tabspool-web-'));
  let context,server;
  try {
    let src=pathToFileURL(resolve(filename)).href;
    if (hosted && process.env.SITE_URL) {
      src=process.env.SITE_URL;
    } else if (hosted) {
      const page=await readFile(filename);
      server=createServer((req,res)=>{
        if (req.url!=='/tabspool/') { res.writeHead(404);res.end();return; }
        res.writeHead(200,{'content-type':'text/html; charset=utf-8'});
        res.end(page);
      });
      server.listen(0,'127.0.0.1');
      await once(server,'listening');
      src='http://127.0.0.1:'+server.address().port+'/tabspool/';
    }
    context=await chromium.launchPersistentContext(join(scratch,'profile'),{
      executablePath:process.env.CHROME_BIN,headless:true,acceptDownloads:true,downloadsPath:scratch,
      artifactsDir:scratch,viewport:mobile?{width:390,height:844}:{width:1440,height:900},
      reducedMotion:'reduce',colorScheme:'light',isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,
      args:['--no-first-run','--disable-sync','--disable-background-networking',
        '--disable-component-update','--disable-crash-reporter','--disable-breakpad',
        '--disk-cache-dir='+scratch+'/cache','--crash-dumps-dir='+scratch+'/dumps']
    });
    if (!hosted) await context.setOffline(true);
    return await test({context,src,scratch});
  } finally {
    await context?.close();
    if (server) { server.closeAllConnections();server.close(); }
    await rm(scratch,{recursive:true,force:true,maxRetries:2});
  }
}
