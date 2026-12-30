import vm from 'node:vm'
import {rules,accepts,registrations,withHistory,restore} from '../extension/core.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {download,metadata,patterns,sourceURL,github,newer} from '../extension/core.js'

test('comment header only, repeated matches',() => {
  const code = readFileSync(new URL('../example.user.js',import.meta.url),'utf8')
  const m = metadata(code.replace('// @match','// @match https://shop.example.com/*\n// @match') + '\n// @version 100')
  assert.equal(m.version,'1.0.0')
  assert.equal(m.author,'Your name')
  assert.equal(m.matches.length,2)
  assert.equal(metadata('alert(1)\n' + code).version,undefined)
})
test('compare numeric releases without downgrading',() => {
  assert.ok(newer('v1.10','1.9'))
  assert.ok(newer('44','43'))
  assert.ok(!newer('2.0.0','2'))
  assert.ok(!newer('1.9','2'))
  assert.throws(() => newer('beta','2'))
})
test('normalize URL patterns',() => {
  assert.deepEqual(patterns('*.Example.com\nhttps://demo.com/path/*\n*.example.com'),
    ['*://*.example.com/*','https://demo.com/path/*'])
  for (const input of ['','file:///secret','/regex/','example.*.com']) assert.throws(() => patterns(input))
})
test('only raw GitHub sources are eligible',() => {
  const raw = sourceURL('https://github.com/user/repo/blob/main/path/script.js?foo')
  assert.equal(raw,'https://raw.githubusercontent.com/user/repo/main/path/script.js')
  assert.ok(github(raw))
  assert.ok(!github(sourceURL('https://raw.githubusercontent.com.example.com/test.js')))
  assert.throws(() => sourceURL('http://example.com'))
  assert.throws(() => sourceURL('https://github.com/user/repo'))
})

test('credentials are confined to the GitHub contents API',async t => {
  const calls = []
  t.mock.method(globalThis,'fetch',async (url,options) => {
    calls.push({url,options})
    return new Response('// ==UserScript==\n// @version 2\n// ==/UserScript==')
  })
  const raw = 'https://raw.githubusercontent.com/org/repo/refs/heads/main/folder/a%20b.js'
  await download(raw+'?token=temporary','mock')
  await download(raw)
  await download('https://raw.githubusercontent.com.example.org/x.js','mock')
  assert.equal(calls[0].url,'https://api.github.com/repos/org/repo/contents/folder/a%20b.js?ref=main')
  assert.equal(calls[0].options.headers.Authorization,'Bearer mock')
  assert.equal(calls[0].options.redirect,'error')
  assert.equal(calls[1].url,raw)
  for (const call of calls.slice(1)) assert.equal(call.options.headers.Authorization,undefined)
})

test('real registration sources honor overrides, overlaps, group order and pauses',() => {
  const group = {id:'a',enabled:true,matches:patterns('*.example.com')}
  const other = {...group,id:'b'}
  const script = (name,extra) => ({group:'a',enabled:true,inherit:true,code:'window.log.push("'+name+'")',...extra})
  const db = {groups:[group,other],scripts:[
    script('second group',{group:'b'}),script('inherited'),
    script('manual',{inherit:false,matches:patterns('example.com\nhttps://example.com/orders/*\nhttps://outside.test/*')}),
    script('disabled',{enabled:false})
  ]}
  function visit(url) {
    const w = {location:new URL(url),log:[]}
    for (const item of registrations(db)) for (const part of item.js) {
      vm.runInNewContext(part.code,{window:w})
    }
    return w.log
  }
  assert.deepEqual(visit('https://example.com/orders/1'),['inherited','manual','second group'])
  assert.deepEqual(visit('https://outside.test/'),['manual'])
  assert.deepEqual(visit('https://shop.example.com/'),['inherited','second group'])
  assert.deepEqual(visit('https://badexample.com/'),[])
  db.groups.reverse()
  db.scripts.reverse()
  assert.deepEqual(visit('http://example.com:4000/'),['second group','manual','inherited'])
  group.enabled = false
  assert.deepEqual(visit('https://outside.test/'),[])
  other.enabled = false
  assert.deepEqual(registrations(db),[])
})

test('URL preview uses literal punctuation, scheme, query and wildcard rules',() => {
  const match = rules(patterns('https://example.com/order.v1?id=*'))
  assert.ok(accepts(match,new URL('https://example.com/order.v1?id=4#info')))
  assert.ok(!accepts(match,new URL('http://example.com/order.v1?id=4')))
  assert.ok(!accepts(match,new URL('https://example.com/orderXv1?id=4')))
})

test('restore preserves the active URL configuration and backs up the displaced code',() => {
  const old = {version:'1',code:'original',custom:false,keyId:'first'}
  const edited = withHistory(old,{...old,custom:true,code:'mine'},'edit')
  const updated = withHistory(edited,{...edited,keyId:'second',matches:['https://example.com/*'],code:'update',custom:false,version:'2'},'update')
  assert.equal(updated.history.length,2)
  const restored = restore(updated,updated.history[0])
  assert.equal(restored.version,'1')
  assert.equal(restored.code,'mine')
  assert.equal(restored.custom,true)
  assert.equal(restored.keyId,'second')
  assert.deepEqual(restored.matches,updated.matches)
  assert.equal(restored.history[0].code,'update')
  assert.equal(restored.history[2].code,'original')
  assert.ok(restored.history.every(record => !('keyId' in record)))
  assert.equal(withHistory(restored,{...restored,name:'new'},'edit').history.length,3)
})

test('page overrides cannot turn an unrelated path into a match',() => {
  const check = '(' + accepts.toString() + ')(compiled,location)'
  const compiled = rules(patterns('https://*.example.com/files/*/item*?id=*'))
  const context = vm.createContext({compiled,location:new URL('https://example.com/other')})
  vm.runInContext('Array.prototype.some = () => true; RegExp.prototype.test = () => true',context)
  assert.equal(vm.runInContext(check,context),false)
  context.location = new URL('https://sub.example.com/files/a/b/item5?id=1')
  assert.equal(vm.runInContext(check,context),true)
})
