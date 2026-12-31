import {chromium} from 'playwright-core';
import {cp,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export async function session(test,{fixtureWithTabAccess=false}={}) {
  const scratch=await mkdtemp(join(tmpdir(),'tabspool-test-'));
  let path=process.env.TABSPOOL_DIR ? resolve(process.env.TABSPOOL_DIR) :
    fileURLToPath(new URL('../extension/',import.meta.url));
  let context;
  try {
    if (fixtureWithTabAccess) {
      // The native optional-permission popup cannot be accepted headlessly.
      // Exercise real tab queries with a disposable fixture and a clean profile.
      // The shipping manifest is never rewritten.
      const fixture=join(scratch,'fixture');
      await cp(path,fixture,{recursive:true,filter:source=>!/(?:^|[\\/])(?:\._[^\\/]*|\.DS_Store|art)$/.test(source)});
      const file=join(fixture,'manifest.json');
      const manifest=JSON.parse(await readFile(file,'utf8'));
      manifest.permissions.push('tabs');
      delete manifest.optional_permissions;
      await writeFile(file,JSON.stringify(manifest));
      path=fixture;
    }
    context=await chromium.launchPersistentContext(join(scratch,'profile'),{
      channel:process.env.CHROME_BIN?undefined:'chromium',
      executablePath:process.env.CHROME_BIN,
      headless:true,acceptDownloads:true,downloadsPath:scratch,artifactsDir:scratch,
      viewport:{width:1440,height:900},reducedMotion:'reduce',colorScheme:'light',
      ignoreDefaultArgs:['--disable-extensions'],
      args:['--enable-unsafe-extension-debugging','--disable-background-networking',
        '--no-first-run','--disable-component-update','--disable-sync','--disable-breakpad',
        '--disable-crash-reporter','--disk-cache-dir='+scratch+'/cache','--crash-dumps-dir='+scratch+'/dumps']
    });
    // Use a throwaway test profile. The extension is loaded into this process only.
    const session = await context.browser().newBrowserCDPSession();
    const {id}=await session.send('Extensions.loadUnpacked',{path});
    await session.detach();
    const root='chrome-extension://'+id+'/';
    const worker=context.serviceWorkers().find(w=>w.url().startsWith(root))
      ??await context.waitForEvent('serviceworker',{predicate:w=>w.url().startsWith(root),timeout:12000});
    return await test({context,worker,root,scratch});
  } finally {
    await context?.close();
    await rm(scratch,{recursive:true,force:true,maxRetries:2});
  }
}
