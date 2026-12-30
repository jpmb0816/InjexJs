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
