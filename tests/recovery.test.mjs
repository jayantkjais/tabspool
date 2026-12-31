import {strict as assert} from 'node:assert';
import test from 'node:test';
import {parseInput,serialize} from '../extension/importer.js';
import {plan,matchSecondList} from '../extension/plan.js';
import {addressesOnly,asBookmarks,compareFiles} from '../extension/recovery.js';

const a=parseInput([
  '# City & train','https://bus.test/?a=2&b=3 | City <line> "2"','https://BUS.test:443/?a=2&b=3 | Duplicate',
  'https://train.test/ | Train','file:///private','https://user:password@site.test/',
  '# Maps','https://map.test/#west | North west','https://map.test/#east | East'
].join('\n'));
const b=parseInput(['https://map.test/#west','https://map.test/#west','https://new.test/',
  'https://train.test/','chrome://newtab/'].join('\n'));

test('differences count unique usable links and can be read in either direction',()=>{
  assert.deepEqual(compareFiles(a,b),{onlyA:2,shared:2,onlyB:1});
  assert.deepEqual(compareFiles(b,a),{onlyA:1,shared:2,onlyB:2});
  assert.deepEqual(compareFiles(b,b),{onlyA:0,shared:3,onlyB:0});
  assert.equal(a.matched,null);
  assert.equal(b.matched,null);
});

test('copy and bookmark exports follow active selection in original order',()=>{
  const base=parseInput(serialize(a));
  base.matched=matchSecondList(base,b);
  const ready=plan(base).queue;
  assert.equal(addressesOnly(ready),'https://bus.test/?a=2&b=3\nhttps://map.test/#east');
  const html=asBookmarks(ready);
  assert.match(html,/<!DOCTYPE NETSCAPE-Bookmark-file-1>/);
  assert.match(html,/City &amp; train/);
  assert.match(html,/City &lt;line&gt; &quot;2&quot;/);
  assert.doesNotMatch(html,/password|private|<line>|Duplicate|#west|train.test/);
  assert.deepEqual(parseInput(html).rows,[a.rows[0],a.rows[6]]);
  base.options.range='2-6';
  assert.equal(addressesOnly(plan(base).queue),'https://bus.test/?a=2&b=3');
  assert.equal(parseInput(asBookmarks(plan(base).queue)).rows[0].title,'Duplicate');
  assert.doesNotMatch(serialize(base),/new.test/);
});

test('bookmark folders stay in order, including repeated and non-ASCII names',()=>{
  const raw='# 東京\nhttps://one.test/ | «١»\n# New\nhttps://two.test/ | B\n# 東京\nhttps://three.test/ | C';
  const list=parseInput(raw);
  assert.deepEqual(parseInput(asBookmarks(list.rows)).rows,list.rows);
});

test('markup-looking titles are encoded and no original scripts or icons survive',()=>{
  const list=parseInput('# </H3><script>\nhttps://one.test/?q=x&y=2 | </A><img src="https://other.test/x">&lt;');
  const html=asBookmarks(list.rows);
  assert.doesNotMatch(html,/<img|<script|ICON=/i);
  assert.match(html,/q=x&amp;y=2/);
  assert.deepEqual(parseInput(html).rows,list.rows);
});

test('clipboard and import exports refuse unsupported, missing or over-limit addresses',()=>{
  const huge=[...Array(1600)].map((_,i)=>({title:'',group:'A',url:'https://file.test/'+i+'?'+'a'.repeat(8000)}));
  for(const exportFile of [addressesOnly,asBookmarks]){
    assert.throws(()=>exportFile([]),/No links/);
    assert.throws(()=>exportFile([{url:'file:///x'}]),/unsupported/);
    assert.throws(()=>exportFile([{url:'https://a:b@host.test/'}]),/unsupported/);
    assert.throws(()=>exportFile(huge),/12 MiB/);
  }
});
