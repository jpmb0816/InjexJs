const {chromium} = require('playwright-core')
const path = require('node:path')
const assert = require('node:assert/strict')
const extension = path.resolve(__dirname,'../extension')

async function run() {
  const ctx = await chromium.launchPersistentContext('',{channel:'chromium',headless:true,
    args:['--disable-extensions-except='+extension,'--load-extension='+extension]})
  try {
    ctx.setDefaultTimeout(10000)
    const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker')
    const page = await ctx.newPage()
    const errors = []
    ctx.on('weberror',e => errors.push(e.error().message))
    ctx.on('console',m => { if (m.type()==='error') console.error(m.location().url,m.text()) })
    await page.goto('chrome://extensions')
    await page.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({inDeveloperMode:true}))
    await ctx.route(/^https?:/,route => route.fulfill({contentType:'text/html',body:'<html><head><link rel="icon" href="data:,"></head><body>Fixture</body></html>'}))
    await page.goto(new URL('library.html',worker.url()).href)
    const groups = [{id:'g',enabled:true,matches:['https://example.test/*','https://other.test/*']}]
    const make = (id,code) => ({id,group:'g',enabled:true,inherit:true,code})
    const scripts = ['testA','testB','restricted'].map(id => make(id,
      '// ==UserScript==\n// @storage local\n// ==/UserScript==\nwindow.'+id+' = injector.storage'))
    scripts[2].inherit = false
    scripts[2].matches = ['https://example.test/*']
    const result = await page.evaluate(library => chrome.runtime.sendMessage({library}),{groups,scripts,revision:0})
    assert.equal(result.ok,true,result.error)
    const url = 'https://example.test/demo'
    const a = await ctx.newPage(), b = await ctx.newPage()
    await a.goto(url)
    await a.waitForFunction(() => window.testA)
    await a.evaluate(() => testA.setMany({first:1,second:{ok:true}}))
    assert.equal(await a.evaluate(() => testB.get('first')),null)
    await b.goto('https://other.test/')
    await b.waitForFunction(() => window.testA)
    assert.equal(await b.evaluate(() => testA.get('first')),null)
    const denied = await b.evaluate(() => new Promise(resolve => {
      window.addEventListener('message',e => {
        if (e.data?.injexReply === 'restricted') resolve(e.data.error)
      })
      window.postMessage({injexStorage:'restricted',request:'out-of-scope',op:'getAll'},location.origin)
    }))
    assert.equal(denied,'Script storage unavailable here')
    await b.goto(url)
    await b.waitForFunction(() => window.testA)
    await b.evaluate(() => { testA.onChange(k => window.changed = k) })
    await a.evaluate(() => testA.remove('first'))
    await b.waitForFunction(() => window.changed === 'first')
    await a.reload()
    await a.waitForFunction(() => window.testA)
    assert.deepEqual(await a.evaluate(() => testA.getAll()),{second:{ok:true}})
    assert.deepEqual(errors,[])
    console.log('PASS local storage, isolation, changes and reload')
  } finally { await ctx.close() }
}
run().catch(e => {console.error(e); process.exitCode=1})
