import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {asText,backupTabs,canonical,MAX_BYTES,MAX_ROWS,parseInput,packState,serialize,unpackState} from '../extension/importer.js';
import {excludedByUser,intersectPreview,matchSecondList,openBatch,openURLs,parseRange,plan} from '../extension/plan.js';
import {sample} from '../extension/example.js';

const url=n=>'https://example.test/'+n;
const many=size=>Array.from({length:size},(_,i)=>url(i+1)).join('\n');
const make=n=>parseInput(many(n));
const indices=items=>items.map(row=>row.n);
const labels=rows=>rows.map(r=>r.title);
const empty=async()=>{};

test('the production manifest has no host access, content scripts or remote code',async()=>{
  const manifest=JSON.parse(await readFile(new URL('../extension/manifest.json',import.meta.url),'utf8'));
  assert.equal(manifest.manifest_version,3);
  assert.deepEqual(manifest.permissions,['storage']);
  assert.deepEqual(manifest.optional_permissions,['tabs']);
  for (const property of ['host_permissions','content_scripts','externally_connectable','web_accessible_resources']) {
    assert.equal(manifest[property],undefined);
  }
  assert.equal(manifest.incognito,'not_allowed');
  assert.match(manifest.content_security_policy.extension_pages,/connect-src 'none'/);
});

test('addresses preserve identity-bearing query strings, fragments and public @ paths',()=>{
  assert.equal(canonical(' HTTPS://ExAmPle.Test:443/@Person?abc=2#Part '),'https://example.test/@Person?abc=2#Part');
  assert.equal(canonical('https://BÜCHER.test/'), 'https://xn--bcher-kva.test/');
  for (const input of [null,'blob:x','file:///etc','ftp://example.test','https:///example.test',
    'javascript:void(0)','chrome://settings','//example.test','http://user@example.test',
    'https://@example.test/a','https://a:b@foo.test','https:\\example.test','http://example.test/x\u202ey',
    'http://example.test/a b','https://example.test/'+ 'a'.repeat(8200)]) {
    assert.equal(canonical(input),null);
  }
});

test('text preserves OneTab titles, named and unnamed groups, tabs and CRLF',()=>{
  const list=parseInput('\uFEFF# Books\r\nhttps://a.test/ | A | B\r\nhttps://b.test/\tHi\r\n\r\nhttps://z.test');
  assert.deepEqual(labels(list.rows),['A | B','Hi','']);
  assert.deepEqual(list.rows.map(t=>t.group),['Books','Books','Group 2']);
  assert.deepEqual(parseInput(asText(list.rows)).rows,list.rows);
});

test('bookmark imports preserve escaped names, nested folders and query parameters',()=>{
  const input='<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><DT><H3>Work &amp; travel</H3><DL>'+
    '<DT><H3>Drives</H3><DL><DT><A HREF="https://example.test/go?a=1&amp;b=2">Day &#x31;</A>'+
    '</DL><DT><A href=https://maps.example.test>Maps</A></DL></DL>';
  const rows=parseInput(input).rows;
  assert.deepEqual(rows[0],{url:'https://example.test/go?a=1&b=2',title:'Day 1',group:'Work & travel / Drives'});
  assert.deepEqual(rows[1],{url:'https://maps.example.test/',title:'Maps',group:'Work & travel'});
});

test('unsupported URLs keep their row but never leak into exported text or JSON',()=>{
  const list=parseInput('https://example.test/ | safe\nhttps://name:secret@example.test/ | do not keep\njavascript:alert(1)');
  assert.equal(list.rows.length,3);
  assert.deepEqual(indices(plan(list).next),[1]);
  assert.equal(plan(list).counts.invalid,2);
  for (const text of [asText(list.rows),serialize(list)]) assert.doesNotMatch(text,/alert|secret|do not keep/);
  assert.deepEqual(parseInput(serialize(list)),list);
});

test('import rejects broken input with a user-facing explanation',()=>{
  for (const [bad,pattern] of [
    [' \n ',/empty/],['x\0',/binary/],['{',/backup/],['{}',/Tabspool/],
    ['<html></html>',/bookmark/i],['a'.repeat(MAX_BYTES+1),/12 MiB/],
    ['ftp://host.test',/usable links/],[many(MAX_ROWS+1),/50,000/]
  ]) assert.throws(()=>parseInput(bad),pattern);
});

test('a checkpoint has validated indices, options and separate comparison state',()=>{
  const list=make(5);
  list.options={range:'1-4',group:'Group 1',batch:1,search:'test'};
  list.held.add(1);list.excluded.add(3);list.done.add(4);
  list.matched=new Set([2]);
  assert.deepEqual(parseInput(serialize(list)),list);
  const data=packState(list);
  for (const value of [{done:[1]},{held:[4]},{excluded:[1]},{done:[8]},{matched:[0]},{held:[null]},{done:'a'}]) {
    assert.throws(()=>unpackState({...data,...value},5),/checkpoint/);
  }
  assert.equal(unpackState({...data,options:{batch:500}},5).options.batch,3);
});

test('range masks combine gaps, overlaps, single numbers and pasted dashes',()=>{
  assert.equal(parseRange(' ',99),null);
  const mask=parseRange('1, 3 – 5,4-6 ,8—9',10);
  assert.deepEqual([...mask],[0,1,0,1,1,1,1,0,1,1,0]);
  for (const expr of ['0','5-3','1,,2','3,','-1','-','10-11','3.5','1 x','1e2','a'.repeat(1001)]) {
    assert.throws(()=>parseRange(expr,10));
  }
});

test('filtering happens before duplicate choice, including range 41 through 70',()=>{
  const list=parseInput(many(57)+'\n'+url(12)+'\n'+many(70));
  list.options.range='41-70';
  const p=plan(list);
  assert.equal(p.items.length,30);
  assert.equal(p.items.find(r=>r.n===58).status,'ready');
  assert.equal(p.items.find(r=>r.n===70).first,58);
  list.done.add(12);
  assert.equal(plan(list).items.find(r=>r.n===58).status,'repeat');
});

test('each URL is scheduled once and excludes are reversible',()=>{
  const list=sample();
  const p=plan(list);
  assert.equal(p.counts.repeat,2);
  assert.equal(p.counts.invalid,1);
  assert.equal(p.queue.length,15);
  excludedByUser(list,p.items.slice(0,1),false);
  assert.deepEqual(indices(plan(list).next),[2,3,4]);
  excludedByUser(list,p.items,true);
  assert.deepEqual(indices(plan(list).next),[1,2,3]);
  list.options.group='Reading list';
  list.options.search='illustrated';
  assert.deepEqual(indices(plan(list).next),[8]);
});

test('comparing two lists persists only matched source row numbers',()=>{
  const list=make(4);
  const other=parseInput(url(2)+'\n'+url(4)+'\nhttps://secret.test/');
  list.matched=matchSecondList(list,other);
  assert.deepEqual([...list.matched],[2,4]);
  assert.equal(plan(list).counts.matched,2);
  assert.deepEqual(indices(plan(parseInput(serialize(list))).next),[1,3]);
  assert.doesNotMatch(serialize(list),/secret.test/);
});

test('matching uses full addresses including fragments, URL arguments and pending tabs',()=>{
  const list=parseInput([url(1),url(1)+'?x=2',url(1)+'#part',url(2)].join('\n'));
  const open=openURLs([{url:url(2),pendingUrl:url(1)},{url:url(1)+'#part',incognito:true}]);
  assert.deepEqual(indices(plan(list,open).next),[2,3]);
});

test('backups omit non-web and private tabs and separate normal windows',()=>{
  const {list,skipped}=backupTabs([
    {url:url(1),windowId:45,title:'Work'},{url:'chrome://newtab',windowId:45},
    {pendingUrl:url(2),windowId:45},{url:url(3),windowId:56,incognito:true},
    {url:url(4),windowId:67},{url:'https://u:p@test.com'}
  ]);
  assert.equal(skipped,3);
  assert.deepEqual(list.rows.map(t=>t.group),['Window 1','Window 1','Window 2']);
  assert.throws(()=>backupTabs([]),/no regular/);
});

test('revalidation never pulls in an unseen row to fill a batch',async()=>{
  const list=make(7);
  const start=plan(list).next;
  const open=new Set([url(2)]);
  assert.deepEqual(indices(intersectPreview(list,start,open)),[1,3]);
  let calls=0;
  await assert.rejects(openBatch(list,start,{save:empty,createTab:async()=>calls++,open}),/selection changed/);
  assert.equal(calls,0);
  await assert.rejects(openBatch(list,[...start,start[0]],{save:empty,createTab:empty}),/exceeds/);
  await assert.rejects(openBatch(list,[start[0],start[0]],{save:empty,createTab:empty}),/selection changed/);
});

test('a fresh batch persists the handoff, then its completion, exactly in order',async()=>{
  const list=make(8);
  const log=[];
  const done=await openBatch(list,plan(list).next,{
    save:async state=>log.push([[...state.held],[...state.done]]),
    createTab:async value=>log.push(value)
  });
  assert.deepEqual(done,[1,2,3]);
  assert.deepEqual(log,[[[1],[]],url(1),[[],[1]],[[2],[1]],url(2),[[],[1,2]],[[3],[1,2]],url(3),[[],[1,2,3]]]);
  assert.deepEqual(indices(plan(list).next),[4,5,6]);
});

test('a storage failure before a tab opens prevents the browser call',async()=>{
  const list=make(4);
  let calls=0;
  await assert.rejects(openBatch(list,plan(list).next,{
    save:async()=>{ throw Error('storage'); },createTab:async()=>calls++
  }),/save your position/);
  assert.equal(calls,0);
  assert.equal(list.held.size,0);
});

test('uncertain handoffs and their duplicate URLs never reopen automatically',async()=>{
  for (const at of ['create','confirm']) {
    const list=parseInput(url(1)+'\n'+many(5));
    let writes=0;
    await assert.rejects(openBatch(list,plan(list).next,{
      save:async()=>{ if (++writes===2&&at==='confirm') throw Error(); },
      createTab:async()=>{ if (at==='create') throw Error(); }
    }),/interrupted|saving failed/);
    assert.deepEqual([...list.held],[1]);
    assert.deepEqual(indices(plan(parseInput(serialize(list))).next),[3,4,5]);
  }
});

test('the stop button can interrupt both before and after a tab-open request',async()=>{
  for (const at of ['write','create']) {
    let stop=false;
    const list=make(4);
    const done=await openBatch(list,plan(list).next,{
      save:async()=>{if (at==='write') stop=true;},
      createTab:async()=>{stop=true;},
      stop:()=>stop
    });
    assert.deepEqual(done,at==='write'?[]:[1]);
    assert.equal(list.held.size,0);
  }
});

test('fifty thousand links can be sliced and exported without reordering',()=>{
  const list=make(MAX_ROWS);
  list.options.range='49990–50000';
  assert.deepEqual(indices(plan(list).next),[49990,49991,49992]);
  const resumed=parseInput(serialize(list));
  assert.deepEqual(indices(plan(resumed).next),[49990,49991,49992]);
});

test('an oversized embedded favicon does not remove a bookmark or swallow the next tag',()=>{
  const source='<!DOCTYPE NETSCAPE-Bookmark-file-1>'+
    '<!--<A href="https://skip.test/">Old</A>--><DL>'+
    '<A data-tip="plain href=ignore.test" ICON="data:image/png;base64,'+'x'.repeat(70000)+
    '" HREF="https://news.test/1">One</A><A href=https://news.test/2>Two</A></DL>';
  assert.deepEqual(parseInput(source).rows.map(r=>r.url),['https://news.test/1','https://news.test/2']);
});

test('a checkpoint cannot expand a damaged filter or revive a discarded address',()=>{
  const input=JSON.parse(serialize(parseInput(url(1)+'\nfile:///missing')));
  input.progress.held=[2];
  assert.throws(()=>parseInput(JSON.stringify(input)),/unsupported tab/);
  input.progress.held=[];
  input.progress.options.group='Missing';
  assert.throws(()=>parseInput(JSON.stringify(input)),/group/);
  input.progress.options.group='';
  input.progress.options.range='1'.repeat(1001);
  assert.throws(()=>parseInput(JSON.stringify(input)),/filter/);
});

test('stopping while waiting between tabs cannot leave an extra handoff',async()=>{
  let stopped=false;
  const list=make(4);
  const result=await openBatch(list,plan(list).next,{
    save:empty,createTab:empty,stop:()=>stopped,beforeNext:async()=>{stopped=true;}
  });
  assert.deepEqual(result,[1]);
  assert.deepEqual([...list.done],[1]);
  assert.equal(list.held.size,0);
});

test('a tab seen in another window mid-batch ends the operation without substitutions',async()=>{
  const list=make(3);
  const requested=[];
  await assert.rejects(openBatch(list,plan(list).next,{
    save:empty,createTab:async value=>requested.push(value),beforeNext:async()=>{throw Error('newly open');}
  }),/newly open/);
  assert.deepEqual(requested,[url(1)]);
  assert.deepEqual([...list.done],[1]);
  assert.equal(list.held.size,0);
});
