const {chromium} = require('playwright-core')
const path = require('node:path')
const assert = require('node:assert/strict')
const extension = path.resolve(__dirname,'../extension')

async function run() {
  const ctx = await chromium.launchPersistentContext('',{channel:'chromium',headless:true,
    args:['--disable-extensions-except='+extension,'--load-extension='+extension]})
  const page = await ctx.newPage()
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror',e => errors.push(e.message))
  try {
    const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker')
    const library = new URL('library.html',worker.url()).href
    await page.goto('chrome://extensions')
    await page.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({inDeveloperMode:true}))
    const paths = ['sub/a.user.js','sub/a core.js','other.js','tool.js']
    const requests = []
    let version = 1
    await ctx.route('https://api.github.com/**',route => {
      const url = new URL(route.request().url())
      requests.push([url.pathname,route.request().headers().authorization])
      const file = decodeURIComponent(url.pathname.split('/contents/')[1] || '')
      if (file) {
        const meta = '// ==UserScript==\n// @name '+file+'\n// @version '+version+'\n'
        const content = file === 'other.js' ? 'window.other = '+version :
          meta+(file === 'sub/a.user.js' ? '// @depends core\n' : file === 'sub/a core.js' ? '// @id core\n' : '')+
          '// ==/UserScript==\nwindow.test = '+version
        return route.fulfill({contentType:'text/javascript',body:content})
      }
      const json = url.pathname.includes('/git/trees/') ? {tree:[...paths,'README.md'].map(path=>({type:'blob',path}))} :
        url.pathname.includes('/commits/') ? {sha:'0123456789'} : {default_branch:'main'}
      return route.fulfill({json})
    })
    await page.goto(library)
    await page.evaluate(async () => {
      const vaultApi = await import('./vault.js')
      const {vault,secret} = await vaultApi.create('temporary test key')
      await vaultApi.storeKey(vault,'Repo','mock-token',undefined,secret)
      await vaultApi.remember(vault,secret)
      const r = await chrome.runtime.sendMessage({library:{groups:[],scripts:[],onOpen:false,vault,revision:0}})
      if (!r.ok) throw Error(r.error)
    })
    await page.reload()
    const click = name => page.getByRole('button',{name,exact:true}).click()
    const read = () => page.evaluate(async () => (await chrome.storage.local.get('library')).library.scripts)
    await click('Import repository')
    await page.fill('#repoForm [name=source]','https://github.com/user/sample.git')
    await page.selectOption('#repoForm [name=key]',{label:'Repo'})
    await page.fill('#repoForm [name=sites]','example.com')
    await click('Scan repository')
    await page.waitForSelector('#repoFiles label')
    assert.equal(await page.locator('#repoFiles input:checked').count(),4)
    await page.check('#repoForm [name=runNew]')
    await click('Import selected')
    await page.waitForSelector('.repository')
    const old = await read()
    assert.deepEqual(old.map(s => s.repo.path),[paths[1],paths[0],paths[2],paths[3]])
    assert.ok(old.every(s => s.enabled && s.inherit))
    await page.evaluate(async () => {
      const {library} = await chrome.storage.local.get('library')
      library.scripts[3].ignore = true
      library.scripts[2].custom = true
      library.scripts[2].code = 'window.other = 42'
      const result = await chrome.runtime.sendMessage({library})
      if (!result.ok) throw Error(result.error)
    })
    await page.reload()
    version = 2
    const before = requests.length
    await page.getByRole('button',{name:'Check',exact:true}).first().click()
    await page.waitForSelector('.update')
    assert.equal(requests.length,before+1)
    assert.equal((await read())[0].version,'1')
    await click('Check & update')
    await page.waitForSelector('text=3 updated.')
    const updated = await read()
    assert.deepEqual(updated.map(s=>s.version),['2','2','','1'])
    assert.deepEqual(updated.map(s=>s.id),old.map(s=>s.id))
    assert.equal(updated[2].history[0].code,'window.other = 42')
    assert.equal(updated[2].code,'window.other = 2')
    assert.ok(requests.every(([,auth]) => auth === 'Bearer mock-token'))
    paths.push('new.js')
    await click('Add files')
    await page.waitForSelector('#repoFiles label')
    assert.equal(await page.locator('#repoFiles input:checked').count(),1)
    await click('Cancel')
    assert.deepEqual(errors,[])
    console.log('PASS private repo import, nested JS, dependency order, individual checks, bulk updates, backups, ignored files and rescan')
  } catch(e) {
    console.error(errors,await page.locator('body').innerText().catch(()=>''),await page.locator('#repoStatus').textContent().catch(()=>''))
    throw e
  } finally { await ctx.close() }
}
run().catch(e => {console.error(e); process.exitCode=1})
