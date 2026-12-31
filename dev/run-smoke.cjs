// Regex matches, run-at, inject-into, group patterns and @match imports in a real browser.
const {chromium} = require('playwright-core')
const path = require('node:path')
const assert = require('node:assert/strict')
const extension = path.resolve(__dirname,'../extension')
const head = (...lines) => ['// ==UserScript==',...lines.map(l => '// '+l),'// ==/UserScript==',''].join('\n')
const regex = String.raw`/^https:\/\/shop\.test\/index\.php\?(.*&)?eventId=\d+/`

async function run() {
  const ctx = await chromium.launchPersistentContext('',{channel:'chromium',headless:true,viewport:{width:1100,height:900},
    args:['--disable-extensions-except='+extension,'--load-extension='+extension]})
  try {
    ctx.setDefaultTimeout(8000)
    const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker')
    const page = await ctx.newPage(), errors = []
    ctx.on('weberror',e => errors.push(e.error().message))
    const shot = async name => { if (process.env.SHOTS) await page.bringToFront(), await page.screenshot({path:path.join(process.env.SHOTS,name+'.png')}) }
    await page.goto('chrome://extensions')
    await page.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({inDeveloperMode:true}))
    const files = {
      'feature.js':head('@name Feature','@version 1','@depends core','@match '+regex,'@match https://other.test/*')+'window.log.push("feature:" + !!window.core)',
      'core.js':head('@name Core','@id core','@version 1','@match '+regex,'@reload-on-disable')+'(window.log ||= []).push("core"); window.core = 1',
      'plain.js':'window.plain = 1'
    }
    await ctx.route(/^https:/,route => {
      const url = new URL(route.request().url())
      if (url.hostname === 'api.github.com') return route.fulfill({json:url.pathname.includes('/trees/') ? {tree:Object.keys(files).map(path => ({type:'blob',path}))} :
        url.pathname.includes('/commits/') ? {sha:'abc'} : {default_branch:'main'}})
      if (url.hostname === 'raw.githubusercontent.com') return route.fulfill({contentType:'text/javascript',body:files[url.pathname.split('/').pop()]})
      return route.fulfill({contentType:'text/html',body:'<html><head><link rel="icon" href="data:,"><script>window.log = ["page:" + (window.early || "none") + ":" + !!document.documentElement.dataset.content]</script></head><body>Demo</body></html>'})
    })
    await page.goto(new URL('library.html',worker.url()).href)
    const click = name => page.getByRole('button',{name,exact:true}).click()
    const library = () => page.evaluate(async () => (await chrome.storage.local.get('library')).library)

    // Import: each file keeps its own @match. A file without one is explained, not guessed.
    await page.locator('.intro').getByRole('button',{name:'Import from GitHub'}).click()
    await page.fill('#repoForm [name=source]','demo/scripts')
    await click('Find scripts')
    await page.waitForSelector('#repoFiles label')
    await click('Import selected')
    await page.getByText('do not say where to run: plain.js').waitFor()
    await shot('import')
    await page.getByLabel('plain.js').uncheck()
    await click('Import selected')
    await page.getByText('2 scripts imported').waitFor()
    assert.equal(await page.locator('.intro').count(),0)
    assert.equal(await page.locator('.group [role=switch]').isChecked(),false)
    await shot('imported')
    await click('Turn on all 2')
    await page.getByRole('button',{name:'Reload matching tabs'}).waitFor()
    await page.waitForTimeout(200)
    let db = await library()
    assert.ok(db.scripts.every(s => s.enabled) && db.groups[0].enabled)
    assert.equal(db.groups[0].shared,false)
    assert.deepEqual(db.scripts.map(s => [s.name,s.inherit,s.matches]),[['Core',false,[regex]],['Feature',false,[regex,'https://other.test/*']]])
    const site = await ctx.newPage()
    await page.bringToFront() // Background tabs draw once a second.
    const log = async (url,length) => {
      await site.goto(url)
      await site.waitForFunction(n => window.log.length >= n,length,{polling:100})
      await site.waitForTimeout(150)
      return site.evaluate(() => window.log)
    }
    assert.deepEqual(await log('https://shop.test/index.php?a=1&eventId=7',3),['page:none:false','core','feature:true'])
    assert.deepEqual(await log('https://shop.test/index.php?eventId=',1),['page:none:false'])
    assert.deepEqual(await log('https://other.test/',2),['page:none:false','feature:false'])

    // Editing @match in the code moves the script. Header settings are followed and can be overridden.
    const script = name => page.locator('.script').filter({hasText:name})
    await script('Core').getByRole('button',{name:'Edit'}).click()
    await page.getByText('does not use @reload-on-disable').waitFor()
    const write = code => page.evaluate(code => ace.edit('editor').setValue(code,-1),code)
    await write(head('@name Core','@version 1','@match https://shop.test/*','@match https://two.test/*','@run-at document-start','@inject-into page')+
      'window.early = "yes"; document.documentElement && (window.html = 1)')
    assert.equal(await page.inputValue('#scriptForm [name=sites]'),'https://shop.test/*\nhttps://two.test/*')
    assert.match(await page.locator('#scriptForm [name=runAt] option').first().innerText(),/document-start/)
    await page.locator('#matchHint').scrollIntoViewIfNeeded()
    await shot('script-settings')
    await page.click('#scriptForm .primary')
    await page.waitForSelector('#scriptDialog',{state:'hidden'})
    await script('Core').getByText('document-start').waitFor()
    await script('Feature').getByRole('button',{name:'Edit'}).click()
    await write(head('@name Feature','@version 1','@match https://two.test/*')+'document.documentElement.dataset.content = [typeof window.early,!!document.body].join()')
    await page.selectOption('#scriptForm [name=injectInto]','content')
    await page.selectOption('#scriptForm [name=runAt]','document-body')
    await page.click('#scriptForm .primary')
    await script('Feature').getByText('Isolated').waitFor()
    assert.deepEqual(await log('https://two.test/',1),['page:yes:false'])
    assert.equal(await site.evaluate(() => document.documentElement.dataset.content),'undefined,true')

    // Group patterns on: members that opt in share the list. Off: back to their own.
    const editGroup = () => page.locator('.group').getByRole('button',{name:'Edit',exact:true}).click()
    await editGroup()
    await page.check('#groupForm [name=shared]')
    await page.fill('#groupForm textarea','three.test\n/^https:\\/\\/four\\.test\\/a/')
    await page.click('#groupForm .primary')
    await page.getByText('*://three.test/* · /^https').waitFor()
    await script('Core').getByRole('button',{name:'Edit'}).click()
    await page.check('#scriptForm [name=inherit]')
    await page.getByText('differ from the group').waitFor()
    await page.click('#scriptForm .primary')
    await script('Core').getByText('Group URLs').waitFor()
    assert.deepEqual(await log('https://four.test/abc',1),['page:yes:false'])
    assert.deepEqual(await log('https://two.test/',1),['page:none:false'])
    await editGroup()
    await page.uncheck('#groupForm [name=shared]')
    await shot('group-off')
    await page.click('#groupForm .primary')
    await page.getByText('Each script uses its own URL patterns').waitFor()
    db = await library()
    assert.equal(db.groups[0].matches.length,2)
    assert.deepEqual(await log('https://three.test/',1),['page:none:false'])
    assert.deepEqual(await log('https://two.test/',1),['page:yes:false'])

    // Delete the group and everything in it from the menu.
    await page.getByRole('button',{name:/More actions/}).click()
    await page.getByRole('menuitem',{name:'Delete group'}).click()
    await page.click('.ask .accept')
    await page.waitForSelector('.intro')
    for (let i = 0; i < 40 && (await library()).scripts.length; i++) await page.waitForTimeout(50)
    assert.deepEqual((await library()).scripts,[])
    assert.deepEqual(errors,[])
    console.log('PASS regex and repeated @match, imports, run-at, inject-into, group patterns and group deletion')
  } catch(e) {
    console.error(await ctx.pages()[1]?.locator('dialog[open]').innerText({timeout:500}).catch(() => ''))
    throw e
  } finally { await ctx.close() }
}
run().catch(e => {console.error(e); process.exitCode=1})
