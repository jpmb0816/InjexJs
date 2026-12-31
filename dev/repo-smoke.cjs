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
        const meta = '// ==UserScript==\n// @name '+file+'\n// @version '+version+'\n// @changelog Fixed totals\n// @released 2026-12-31\n'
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
    const click = name => page.getByRole('button',{name,exact:true}).click()
    const read = () => page.evaluate(async () => (await chrome.storage.local.get('library')).library.scripts)
    await page.locator('header').getByRole('button',{name:'Import from GitHub'}).click()
    await page.fill('#repoForm [name=source]','https://github.com/user/sample.git')
    // A private repository gets its key without leaving the import.
    await page.check('#repoForm [name=private]')
    assert.match(await page.getAttribute('#tokenLink','href'),/contents=read&target_name=user$/)
    await click('Find scripts')
    await page.getByText('Finish the key first').waitFor()
    await page.fill('#repoForm [name=token]','mock-token')
    await page.fill('#repoForm [name=pass]','short')
    await click('Save key')
    await page.getByText('at least 12 characters.').waitFor()
    if (process.env.SHOTS) await page.screenshot({path:path.join(process.env.SHOTS,'import-key.png')})
    await page.fill('#repoForm [name=pass]','temporary test key')
    await click('Save key')
    await page.getByText('Key saved.').waitFor()
    assert.equal(await page.evaluate(async () => JSON.stringify(await chrome.storage.local.get()).includes('mock-token')),false)
    await click('Find scripts')
    await page.waitForSelector('#repoFiles label')
    assert.equal(await page.locator('#repoFiles input:checked').count(),4)
    await page.fill('#repoForm [name=sites]','example.com')
    await page.check('#repoForm [name=runNew]')
    await click('Import selected')
    await page.getByText('4 scripts imported').waitFor()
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
    // Nothing is installed until the list is confirmed.
    await page.getByText('Install 3 updates?').waitFor()
    if (process.env.SHOTS) await page.screenshot({path:path.join(process.env.SHOTS,'updates.png')})
    assert.equal(await page.locator('.choices .custom').count(),1)
    assert.match(await page.locator('.choices label').first().innerText(),/1 → 2/)
    await click('Cancel')
    assert.deepEqual((await read()).map(s=>s.version),['1','1','','1'])

    // Found updates stay marked after a reload, in the popup and on the toolbar icon.
    await page.reload()
    const marked = page.locator('.has-update')
    await marked.first().waitFor()
    assert.equal(await marked.count(),3)
    const badge = async text => {
      for (let i = 0; i < 40; i++) {
        if (await page.evaluate(() => chrome.action.getBadgeText({})) === text) return
        await page.waitForTimeout(50)
      }
      assert.fail('Badge is not ' + text)
    }
    await badge('3')
    const popup = await ctx.newPage()
    await popup.setViewportSize({width:410,height:600})
    await popup.goto(new URL('popup.html',worker.url()).href)
    await popup.locator('.has-update').first().waitFor()
    assert.equal(await popup.locator('.has-update').count(),3)
    if (process.env.SHOTS) await popup.screenshot({path:path.join(process.env.SHOTS,'popup-updates.png')})
    assert.ok(await popup.evaluate(() => [...document.querySelectorAll('.has-update')].every(row => {
      const name = row.querySelector('strong').getBoundingClientRect(), bar = row.querySelector('.update-bar').getBoundingClientRect()
      const buttons = [...row.querySelectorAll('.update-bar button')].map(b => b.getBoundingClientRect())
      return name.height < 30 && bar.top >= name.bottom && buttons.every(b => b.right <= innerWidth && b.top === buttons[0].top)
    })),'Popup updates are not laid out below the name')
    await page.bringToFront()
    const checks = requests.length
    const row = name => page.locator('.script').filter({has:page.locator('strong',{hasText:name})})
    await row('sub/a.user.js').locator('.pending').hover()
    const tip = page.locator('.tooltip')
    await tip.waitFor()
    for (const text of ['Installed','What changed','Fixed totals','2026-12-31','Found']) assert.match(await tip.innerText(),new RegExp(text))
    if (process.env.SHOTS) await page.screenshot({path:path.join(process.env.SHOTS,'update-tooltip.png')})
    await page.mouse.move(2,2)
    await tip.waitFor({state:'detached'})
    await page.locator('.group-updates .pending').focus()
    assert.match(await tip.innerText(),/other\.js[^]*edited by you/)
    await page.keyboard.press('Escape')
    await tip.waitFor({state:'detached'})

    // Deny one. The open popup follows. Checking again does not bring it back.
    await row('sub/a.user.js').getByRole('button',{name:'Deny'}).click()
    await marked.nth(2).waitFor({state:'detached'})
    await popup.locator('.has-update').nth(2).waitFor({state:'detached'})
    await badge('2')
    await popup.close()
    assert.equal(requests.length,checks)
    await click('Check updates')
    await page.getByText('2 updates · 0 failed · 1 denied earlier').waitFor()
    await row('sub/a.user.js').getByText('Denied 2').waitFor()
    await click('Undo deny')
    await marked.nth(2).waitFor()

    // Accept one, with no download and no page reload.
    const seen = requests.length
    await row('sub/a core.js').getByRole('button',{name:'Accept'}).click()
    await page.getByText('1 script updated').waitFor()
    assert.deepEqual((await read()).map(s=>s.version),['2','1','','1'])
    assert.equal(requests.length,seen)

    // Deny everything in the group. A newer version asks again.
    await click('Deny all')
    await marked.first().waitFor({state:'detached'})
    await badge('')
    version = 3
    await click('Check updates')
    await marked.nth(2).waitFor()

    // Accept everything in the group. The edited script is confirmed first.
    await click('Accept all')
    await page.getByText('Install 3 updates?').waitFor()
    await click('Install selected')
    await page.getByText('3 scripts updated').waitFor()
    await marked.first().waitFor({state:'detached'})
    await badge('')
    const updated = await read()
    assert.deepEqual(updated.map(s=>s.version),['3','3','','1'])
    assert.deepEqual(updated.map(s=>s.id),old.map(s=>s.id))
    assert.equal(updated[2].history[0].code,'window.other = 42')
    assert.equal(updated[2].code,'window.other = 3')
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
