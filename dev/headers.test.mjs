import vm from 'node:vm'
import test from 'node:test'
import assert from 'node:assert/strict'
import {accepts,rules,patterns,metadata,headerMatches,ignoredHeaders,registrations,runSettings,starter,usable} from '../extension/core.js'
import {installUpdate} from '../extension/repositories.js'

const head = (...lines) => ['// ==UserScript==',...lines.map(l => '// ' + l),'// ==/UserScript==',''].join('\n')
const hits = (pattern,url) => accepts(rules(patterns(pattern)),new URL(url))
const scope = pattern => rules(patterns(pattern)).map(([s,h,w]) => s + '://' + (w ? '*.' : '') + h)[0]
const event = String.raw`/^https:\/\/anypricer\.com\/index_cerjy\.php\?(.*&)?eventId=\d+/`

test('regex @match checks the whole address and stays on its site',() => {
  assert.ok(hits(event,'https://anypricer.com/index_cerjy.php?a=1&eventId=42#top'))
  assert.ok(!hits(event,'https://anypricer.com/index_cerjy.php?eventId='))
  assert.ok(!hits(event,'https://anypricer.com.evil.test/index_cerjy.php?eventId=42'))
  assert.equal(scope(event),'https://anypricer.com')
  assert.equal(scope(String.raw`/^https?:\/\/(www\.)?shop\.test\/a|b/`),'*://*')
  assert.equal(scope(String.raw`/^https?:\/\/(?:www\.)?shop\.test\/(a|b)/i`),'*://*.shop.test')
  assert.equal(scope(String.raw`/^https:\/\/[^/]+\.shop\.test\//`),'https://*.shop.test')
  for (const wide of [String.raw`/shop\.test/`,String.raw`/^https:\/\/shop\.test.*/`,String.raw`/^https:\/\/shop\.tests?\//`])
    assert.equal(scope(wide),'*://*',wide)
  assert.ok(hits(String.raw`/^https?:\/\/(?:www\.)?shop\.test\/(a|b)/i`,'http://shop.test/B'))
  for (const bad of ['/(/','/open','/a/q']) assert.throws(() => patterns(bad),/Invalid regex/)
})
test('every @match line counts, duplicates merge and bad ones are reported',() => {
  const code = head('@match https://a.test/*','@match '+event,'@match https://a.test/*','@include http*://b.test/*','@match a.test b.test')
  assert.deepEqual(headerMatches(code),{matches:['https://a.test/*',event,'*://b.test/*'],invalid:['a.test b.test']})
  assert.deepEqual(usable(['<all_urls>']).matches,['*://*/*'])
  assert.deepEqual(headerMatches(starter([event,'https://a.test/$&/*'])).matches,[event,'https://a.test/$&/*'])
})
test('run-at and inject-into come from the header unless overridden',() => {
  const code = head('@run-at document_start','@inject-into content','@reload-on-disable','@grant none','@require x')
  assert.deepEqual(runSettings({code}),{runAt:'document-start',injectInto:'content'})
  assert.deepEqual(runSettings({code,runAt:'document-end',injectInto:'page'}),{runAt:'document-end',injectInto:'page'})
  assert.deepEqual(runSettings({code:head('@run-at whenever')}),{runAt:'document-idle',injectInto:'page'})
  assert.deepEqual(ignoredHeaders(code),['@reload-on-disable','@require'])
})
test('group patterns can be switched off for all members',() => {
  const group = {id:'g',enabled:true,matches:['*://group.test/*']}
  const make = (name,extra) => ({id:name,group:'g',enabled:true,inherit:true,matches:[],code:head('@match https://'+name+'.test/*')+'log.push("'+name+'")',...extra})
  const db = {groups:[group],scripts:[make('a'),make('b',{matches:['/^https:\\/\\/b\\.test\\/x/']}),make('c',{code:'log.push("c")'}),
    make('d',{inherit:false,runAt:'document-start',injectInto:'content'})]}
  const visit = url => {
    const log = []
    for (const r of registrations(db)) for (const {code} of r.js) vm.runInNewContext(code,{window:{location:new URL(url)},log})
    return log
  }
  assert.deepEqual(visit('https://group.test/'),['a','b','c'])
  group.shared = false
  assert.deepEqual(visit('https://group.test/'),[])
  assert.deepEqual(visit('https://a.test/'),['a'])
  assert.deepEqual(visit('https://b.test/x'),['b'])
  assert.deepEqual(visit('https://b.test/y'),[])
  assert.deepEqual(registrations(db).map(r => [r.runAt,r.world,r.matches]),
    [['document_idle','MAIN',['https://a.test/*','https://b.test/*']],['document_start','USER_SCRIPT',['https://d.test/*']]])
})
test('bulk updates never move a script to new sites unreviewed',() => {
  const old = {name:'x',version:'1',inherit:false,matches:['https://a.test/*'],code:head('@match https://a.test/*')}
  const next = {version:'2',code:head('@match https://a.test/*','@match *://*/*')}
  assert.throws(() => installUpdate(old,next),/@match lines changed/)
  assert.deepEqual(installUpdate({...old,inherit:true},next).matches,['https://a.test/*','*://*/*'])
  assert.deepEqual(installUpdate({...old,matches:['https://mine.test/*']},next).matches,['https://mine.test/*'])
})
