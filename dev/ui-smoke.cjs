// Theme, switches, search and dialogs. Set SHOTS to a folder to save screenshots.
const {chromium} = require('playwright-core')
const path = require('node:path')
const assert = require('node:assert/strict')
const extension = path.resolve(__dirname,'../extension')

async function run() {
  const ctx = await chromium.launchPersistentContext('',{channel:'chromium',headless:true,colorScheme:'dark',
    viewport:{width:1180,height:820},
    args:['--disable-extensions-except='+extension,'--load-extension='+extension]})
  try {
    ctx.setDefaultTimeout(8000)
    const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker')
    const page = await ctx.newPage()
    const errors = []
    ctx.on('weberror',e => errors.push(e.error().message))
    const shot = async (name,target = page) => {
      if (!process.env.SHOTS) return
      await target.bringToFront()
      await target.waitForTimeout(200)
      await target.screenshot({path:path.join(process.env.SHOTS,name+'.png')})
    }
    const url = name => new URL(name,worker.url()).href
    const theme = (target = page) => target.evaluate(() => document.documentElement.dataset.theme)
    await page.goto('chrome://extensions')
    await page.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({inDeveloperMode:true}))
    await page.goto(url('library.html'))
    await page.waitForSelector('.empty')
    await shot('empty-dark')
    const code = '// ==UserScript==\n// @name Cart helper\n// @version 1.2.0\n// @author Demo\n// ==/UserScript==\n\nconst total = 42\ndocument.title = `Total ${total}`\n'
    const base = {group:'shop',inherit:true,matches:[],code,enabled:true,url:'',version:'1.2.0',history:[]}
    const library = {revision:0,onOpen:false,groups:[
      {id:'shop',name:'Shop tools',description:'Checkout and cart helpers',enabled:true,matches:['*://*.example.com/*','https://example.org/orders/*']},
      {id:'docs',name:'Documentation',description:'',enabled:false,matches:['*://docs.example.net/*']}
    ],scripts:[
      {...base,id:'a',name:'Cart helper',description:'Shows the running total in the title',custom:true,url:'https://raw.githubusercontent.com/demo/scripts/main/cart.js',
        repo:{name:'demo/scripts',branch:'main',path:'cart.js'}},
      {...base,id:'b',name:'Order export',description:'Adds a CSV button',enabled:false,inherit:false,matches:['https://example.org/orders/*']},
      {...base,id:'c',group:'docs',name:'Wide layout'}
    ]}
    const saved = await page.evaluate(library => chrome.runtime.sendMessage({library}),library)
    assert.equal(saved.ok,true,saved.error)
    await page.reload()
    await page.waitForSelector('.group')

    // System follows the device. An explicit choice wins, persists and reaches other open pages.
    assert.equal(await theme(),'dark')
    await shot('library-dark')
    await page.emulateMedia({colorScheme:'light'})
    await page.waitForSelector('html[data-theme=light]')
    await shot('library-light')
    const other = await ctx.newPage()
    await other.goto(url('settings.html'))
    await page.getByRole('radio',{name:'Dark theme'}).check()
    await other.waitForSelector('html[data-theme=dark]')
    assert.equal(await other.getByRole('radio',{name:'Dark theme'}).isChecked(),true)
    await shot('settings-dark',other)
    await page.reload()
    assert.equal(await theme(),'dark')

    // Switches save without a reload, even when flipped in quick succession.
    await page.evaluate(() => { window.sameDocument = true })
    await page.getByRole('switch',{name:'Enable Cart helper'}).uncheck()
    await page.getByRole('switch',{name:'Enable Order export'}).check()
    await page.getByRole('switch',{name:'Enable Documentation'}).check()
    let stored
    for (let i = 0; i < 50 && stored?.revision !== 4; i++) {
      if (i) await page.waitForTimeout(50)
      stored = await page.evaluate(async () => (await chrome.storage.local.get('library')).library)
    }
    assert.equal(stored.revision,4)
    assert.deepEqual(stored.scripts.map(s => s.enabled),[false,true,true])
    assert.equal(stored.groups[1].enabled,true)
    assert.equal(await page.evaluate(() => window.sameDocument),true)

    // The group switch controls every member. One script can wake a group that is off.
    const enabled = async expected => {
      let state
      for (let i = 0; i < 40 && state !== expected; i++) {
        if (i) await page.waitForTimeout(50)
        const {library} = await page.evaluate(() => chrome.storage.local.get('library'))
        state = [...library.groups,...library.scripts].map(i => +i.enabled).join('')
      }
      assert.equal(state,expected)
    }
    const flip = name => page.getByRole('switch',{name,exact:true}).click()
    await flip('Enable Shop tools')
    await enabled('01001')
    await flip('Enable Shop tools')
    await enabled('11111')
    await flip('Enable Documentation')
    await flip('Enable Wide layout')
    await enabled('11111')
    await flip('Enable Cart helper')
    await flip('Enable Order export')
    await enabled('01001')
    await flip('Enable Order export')
    await enabled('11011')

    // Collapsing survives a reload.
    await page.getByRole('button',{name:'Collapse Shop tools'}).click()
    assert.equal(await page.locator('.script').count(),1)
    await page.reload()
    await page.waitForSelector('.script')
    assert.equal(await page.locator('.script').count(),1)
    await page.getByRole('button',{name:'Expand all groups'}).click()
    assert.equal(await page.locator('.script').count(),3)
    await page.getByRole('button',{name:'More actions for Shop tools'}).click()
    await shot('menu')
    await page.getByRole('menuitem',{name:'Move group down'}).click()
    assert.match(await page.locator('.group strong').first().innerText(),/Documentation/)
    await page.getByRole('button',{name:'More actions for Shop tools'}).click()
    await page.getByRole('menuitem',{name:'Move group up'}).click()

    await page.fill('[type=search]','csv')
    assert.equal(await page.locator('.row:not(.group)').count(),1)
    await page.fill('[type=search]','nothing here')
    await page.waitForSelector('text=No matches')
    await page.fill('[type=search]','')

    await page.bringToFront() // Ace only draws in a visible tab.
    // Editor follows the theme and suggestions appear above the modal dialog.
    const row = page.locator('.row').filter({hasText:'Order export'})
    await row.getByRole('button',{name:'Edit'}).click()
    await page.waitForSelector('.ace-tomorrow-night')
    await page.evaluate(() => { const e = ace.edit('editor'); e.focus(); e.navigateFileEnd() })
    await page.keyboard.type('docu')
    await page.waitForSelector('#scriptDialog .ace_autocomplete')
    await page.waitForTimeout(200)
    const gap = await page.evaluate(() => {
      const caret = document.querySelector('#editor .ace_cursor').getBoundingClientRect()
      const list = document.querySelector('.ace_autocomplete').getBoundingClientRect()
      return [list.top - caret.bottom,caret.left - list.left,caret.left - document.querySelector('#editor .ace_content').getBoundingClientRect().left - 20,
        caret.top - list.bottom]
    })
    await shot('editor-dark')
    assert.ok((Math.abs(gap[0]) < 10 || Math.abs(gap[3]) < 10) && Math.abs(gap[1]) < 80 && gap[2] > 0,'Suggestions are away from the caret: ' + gap)
    await page.evaluate(() => { ace.edit('editor').completer.detach(); injexTheme.set('light') })
    await page.waitForSelector('.ace-github-light-default')
    await shot('editor-light')
    await page.fill('#scriptForm [name=sites]','not a url pattern')
    await page.click('#scriptForm .primary')
    await page.waitForSelector('#scriptForm .error p')
    await shot('editor-error')
    await page.click('#scriptForm .danger')
    await page.waitForSelector('.ask')
    await shot('confirm-light')
    await page.keyboard.press('Escape')
    await page.waitForSelector('.ask',{state:'detached'})
    assert.equal(await page.locator('#scriptDialog').isVisible(),true)
    await page.locator('#scriptDialog .close').click()
    await page.getByRole('button',{name:'Injection order'}).click()
    await page.fill('#manage input','https://example.org/orders/1')
    await shot('order-light')
    await page.locator('#manage .close').click()
    await row.getByRole('button',{name:/Versions/}).click()
    await page.getByRole('button',{name:'Back up current'}).click()
    await shot('versions-light')
    await page.keyboard.press('Escape')
    await page.getByRole('button',{name:'Import repository'}).click()
    await shot('repo-light')
    await page.keyboard.press('Escape')
    await shot('settings-light',other)

    await other.setViewportSize({width:410,height:560})
    await other.goto(url('popup.html'))
    await other.waitForSelector('.group')
    assert.equal(await theme(other),'light')
    assert.equal(await other.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true)
    await shot('popup-light',other)
    assert.ok(await other.evaluate(() => [...document.querySelectorAll('.group')].every(row => {
      const [first,...rest] = [...row.querySelectorAll('button')].map(b => b.getBoundingClientRect())
      return rest.every(b => Math.abs(b.top+b.bottom-first.top-first.bottom) < 6)
    })),'Popup group buttons wrap')
    assert.equal(await other.locator('.script .tag:has-text("document-idle")').count(),0)
    await other.getByRole('button',{name:'Expand details for Cart helper'}).click()
    assert.equal(await other.locator('.script .tag:has-text("document-idle")').count(),1)
    await shot('popup-one',other)
    await other.getByRole('button',{name:'Show script details'}).click()
    assert.equal(await other.locator('.script .tag:has-text("document-idle")').count(),3)
    await other.getByRole('radio',{name:'Dark theme'}).check()
    await shot('popup-dark',other)
    await page.setViewportSize({width:420,height:800})
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true)
    await shot('narrow-dark')
    await page.setViewportSize({width:1000,height:900})
    await page.goto(url('guide.html'))
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('a[href^="#"]')].filter(a => !document.querySelector(a.hash)).map(a => a.hash)),[])
    await shot('guide')
    assert.deepEqual(errors,[])
    console.log('PASS themes, in-place switches, search, editor theme, suggestions, inline errors and confirmations')
  } finally { await ctx.close() }
}
run().catch(e => {console.error(e); process.exitCode=1})
