import {read,github,metadata,ordered,targets,usesOwn,sharesPatterns,runSettings,rules,accepts,
  switchGroup,switchScript,moveGroup,removeGroup} from './core.js'
import {repoKey,fetchScript,available,installUpdate,parallel} from './repositories.js'
import {repoDialog} from './repo-dialog.js'
import {el,icon,button,iconButton,setLabel,showError,themePicker,menuButton,openGuide,ask,tooltip,clearTooltips} from './ui.js'
import {tokenFor} from './vault.js'
import {loadUpdates,editUpdates,remember,prune,versions,needsReview,details} from './updates.js'
const popup = document.body.classList.contains('popup')
const main = document.querySelector('main')
const db = await read()
// Pending updates by script ID, and updates that were denied.
const updates = new Map(), denied = new Map()
function readUpdates(all) {
  updates.clear()
  denied.clear()
  for (const s of db.scripts) if (all[s.id]) (all[s.id].denied || s.ignore ? denied : updates).set(s.id,all[s.id])
}
const failures = new Map()
let dialogs, query = ''
function go(action) {
  if (popup) return chrome.tabs.create({url:chrome.runtime.getURL('library.html#' + action)})
  if (action === 'import') return repoDialog(db,save,send)
  dialogs.open(action)
}
async function send(library) {
  const result = await chrome.runtime.sendMessage({library})
  if (!result?.ok) throw Error(result?.error || 'Could not save library.')
}
async function save(next,message) {
  await send(next)
  if (message) sessionStorage.setItem('result',message)
  history.replaceState(null,'',location.pathname)
  location.reload()
}
// Switches save in place, one at a time, so each write carries the current revision.
let writes = Promise.resolve()
function commit() {
  const job = writes.then(async () => {
    await send(db)
    db.revision++
  })
  writes = job.catch(() => {})
  return job
}
// Apply a change on screen, then save it. Put everything back if saving fails.
async function change(apply) {
  const before = structuredClone({groups:db.groups,scripts:db.scripts})
  showError(error)
  apply()
  render()
  try { await commit(); return true }
  catch(e) {
    Object.assign(db,before)
    render()
    showError(error,e.message)
  }
}
function toggle(id,on,label,title,apply) {
  const input = el('input','','switch')
  input.type = 'checkbox'
  input.id = 'on-' + id
  input.setAttribute('role','switch')
  input.checked = on
  input.title = title || label
  input.setAttribute('aria-label',label)
  input.onchange = () => change(() => apply(input.checked))
  return input
}

// What is folded away. The popup starts compact and the library starts detailed.
const viewKey = popup ? 'popupView' : 'libraryView'
let view = {details:!popup,flipped:[],collapsed:[]}
try { view = {...view,...JSON.parse(localStorage.getItem(viewKey))} } catch {}
const flip = (items,id) => items.includes(id) ? items.filter(i => i !== id) : [...items,id]
const detailed = s => view.details !== view.flipped.includes(s.id)
const collapsed = group => !query && view.collapsed.includes(group.id)
function setView(next) {
  Object.assign(view,next)
  localStorage.setItem(viewKey,JSON.stringify(view))
  render()
}
function fold(id,name,open,next) {
  const btn = iconButton((open ? 'Collapse ' : 'Expand ') + name,() => setView(next()),'chevron-down','ghost fold')
  btn.id = 'fold-' + id
  btn.setAttribute('aria-expanded',open)
  return btn
}

const error = el('div')
error.id = 'error'
error.setAttribute('role','alert')
const header = el('header')
const logo = el('img','','logo')
logo.src = 'icons/icon128.png'
logo.alt = ''
header.append(logo,el('h1','InjexJs'),el('div','','spacer'),themePicker())
header.append(iconButton('Guide',() => openGuide(),'circle-help'))
if (popup) header.append(
  iconButton('Settings',() => chrome.tabs.create({url:chrome.runtime.getURL('settings.html')}),'settings'),
  button('Library',() => go(''),'','arrow-up-right'))
else header.append(
  iconButton('Settings',() => location.assign('settings.html'),'settings'),
  button('Import from GitHub',() => go('import'),'','folder-git-2'),
  button('New group',() => go('group'),'','folder-plus'),
  button('New script',() => go('script'),'primary','plus'))
const toolbar = el('div','','line toolbar')
const checkButton = button('Check updates',() => check(),'','refresh-cw')
toolbar.append(checkButton)
if (!popup && db.groups.length) toolbar.append(button('Injection order',() => go('order'),'','list-ordered'))
const foldAll = iconButton('',() => setView({collapsed:view.collapsed.length ? [] : db.groups.map(g => g.id)}),'chevrons-down-up')
const showDetails = iconButton('',() => setView({details:!view.details,flipped:[]}),'list-collapse')
const deniedButton = button('',() => manageDenied(),'','ban')
deniedButton.title = 'See denied updates and remove rules'
function paintTools() {
  const count = db.scripts.filter(isDenied).length
  setLabel(deniedButton,'Denied (' + count + ')')
  deniedButton.hidden = !count
  const shut = view.collapsed.length > 0
  foldAll.replaceChildren(icon(shut ? 'chevrons-up-down' : 'chevrons-down-up'))
  foldAll.title = shut ? 'Expand all groups' : 'Collapse all groups'
  showDetails.title = view.details ? 'Hide script details' : 'Show script details'
  showDetails.setAttribute('aria-pressed',view.details)
  for (const btn of [foldAll,showDetails]) {
    btn.setAttribute('aria-label',btn.title)
    btn.hidden = !db.scripts.length
  }
}
toolbar.append(deniedButton,el('div','','spacer'),foldAll,showDetails)
if (!popup && db.scripts.length) {
  const search = el('label','','search')
  const input = el('input')
  input.type = 'search'
  input.placeholder = 'Search scripts, groups or sites'
  input.setAttribute('aria-label',input.placeholder)
  input.oninput = () => { query = input.value.trim().toLowerCase(); render() }
  search.append(icon('search'),input)
  toolbar.append(search)
}
const status = el('div')
status.id = 'status'
status.setAttribute('role','status')
status.textContent = sessionStorage.getItem('result') || ''
sessionStorage.removeItem('result')
const progress = el('progress')
progress.hidden = true
const list = el('div')
main.append(header,toolbar,status,progress,error,list)
let checking = false
const groupOf = s => db.groups.find(g => g.id === s.group)
const found = (...text) => text.join('\n').toLowerCase().includes(query)
const scriptFound = s => found(s.name,s.description,s.repo?.path,groupOf(s) && usesOwn(groupOf(s),s) ? targets(groupOf(s),s).join('\n') : '')
const groupFound = g => found(g.name,g.description,g.matches.join('\n'))
function tag(text,symbol,cls = '') {
  const node = el('small','','tag ' + cls)
  node.append(icon(symbol),text)
  return node
}
function empty(symbol,title,text) {
  const card = el('section','','empty')
  card.append(icon(symbol),el('h2',title),el('p',text))
  list.append(card)
}
function repositories() {
  const repos = new Map()
  for (const s of db.scripts) if (s.repo) {
    const key = repoKey(s.repo)
    if (!repos.has(key)) repos.set(key,[])
    repos.get(key).push(s)
  }
  const shown = [...repos.values()].filter(scripts => found(scripts[0].repo.name))
  if (!shown.length) return
  list.append(el('h2','Repositories'))
  for (const scripts of shown) {
    const first = scripts[0], repo = first.repo
    const card = el('section','','row repository')
    const info = el('div','','grow')
    info.append(el('strong',repo.name),el('p',repo.branch + ' · ' + scripts.length + ' imported · Previous versions backed up'))
    const update = button('Check & update',() => check(null,scripts),'primary','refresh-cw')
    update.disabled = checking
    card.append(icon('folder-git-2'),info,button('Add files',() => repoDialog(db,save,send,first),'','plus'),update)
    list.append(card)
  }
  list.append(el('h2','Groups'))
}
function facts(group,s) {
  const box = el('div','','facts')
  const meta = metadata(s.code)
  if (s.description) box.append(el('p',s.description))
  const version = s.version ? 'v' + s.version.replace(/^v/i,'') : ''
  const about = [version,meta.author || meta.creator,meta.released || meta.date,s.repo && s.repo.name + ' / ' + s.repo.path].filter(Boolean).join(' · ')
  if (about) box.append(el('p',about))
  if (!usesOwn(group,s)) box.append(tag('Group URLs','layers'))
  else for (const match of targets(group,s)) box.append(tag(match,'globe'))
  const {runAt,injectInto} = runSettings(s)
  box.append(tag(runAt,'clock'))
  if (injectInto === 'content') box.append(tag('Isolated','box'))
  if (github(s.url)) box.append(tag('GitHub','git-branch'))
  return box
}
const plural = (n,word) => n + ' ' + word + (n === 1 ? '' : 's')
const ownSites = s => usesOwn(groupOf(s),s)
const reviewOnly = s => needsReview(s,updates.get(s.id),ownSites(s))
// "Once" hides an update until the next check. "Always" is a rule that skips every update of the script.
const always = s => !!s.ignore || !!denied.get(s.id)?.rule
const isDenied = s => denied.has(s.id) || !!s.ignore
async function deny(scripts,rule) {
  if (rule && !await change(() => { for (const s of scripts) s.ignore = true })) return
  readUpdates(await editUpdates(all => { for (const s of scripts) if (all[s.id]) Object.assign(all[s.id],{denied:true},rule && {rule:true}) }))
  const names = scripts.length === 1 ? scripts[0].name : plural(scripts.length,'script')
  status.textContent = rule ? 'Updates always denied for ' + names : 'Denied once for ' + names + '. The next check asks again.'
  render()
}
// Undo either kind. A saved update shows again right away.
async function allow(scripts) {
  const ids = scripts.map(s => s.id)
  if (scripts.some(s => s.ignore) && !await change(() => { for (const s of db.scripts) if (ids.includes(s.id)) s.ignore = false })) return
  readUpdates(await editUpdates(all => { for (const id of ids) if (all[id]) { all[id].denied = false; delete all[id].rule } }))
  status.textContent = (ids.length === 1 ? scripts[0].name : plural(ids.length,'script')) + (ids.some(id => updates.has(id)) ? ': the update is back' : ' can get updates again')
  render()
  return true
}
const denyMenu = (text,scripts) => {
  const btn = button(text,null,'','x')
  btn.append(icon('chevron-down'))
  return menuButton('',() => [
    {text:'Deny once',hint:'Hide it now. The next check asks again.',icon:'clock',run:() => deny(scripts,false)},
    {text:'Always deny',hint:'Skip every update of ' + (scripts.length === 1 ? 'this script' : 'these ' + scripts.length + ' scripts') + ' until you remove the rule.',icon:'ban',run:() => deny(scripts,true)}
  ],btn)
}
const deniedTag = s => {
  const rule = always(s), next = denied.get(s.id)
  return tooltip(tag(rule ? 'Always denied' : 'Denied once',rule ? 'ban' : 'clock',rule ? 'blocked' : 'custom'),
    rule ? 'Every update is skipped' : 'This update is hidden for now',() => [
      ['Until',rule ? 'You remove the rule' : 'The next update check'],...(next ? details(s,next,ownSites(s)) : [])])
}
const allowText = s => always(s) ? 'Remove rule' : 'Show now'
// Shown on the script itself, so its state is clear without opening anything.
function deniedBar(s) {
  const bar = el('div','','update-bar denied-bar'), undo = button(allowText(s),() => allow([s]),'','rotate-ccw')
  undo.setAttribute('aria-label',allowText(s) + ' for ' + s.name)
  bar.append(deniedTag(s),el('small',popup ? (always(s) ? 'Until removed' : 'Until next check') : always(s) ? 'Every update is skipped until you remove the rule' : 'Asks again at the next check'),el('div','','spacer'),undo)
  return bar
}
// Every denied update and rule in one place.
async function manageDenied() {
  const field = el('div'), all = () => db.scripts.filter(isDenied)
  const draw = () => {
    field.replaceChildren()
    for (const [title,text,scripts] of [
      ['Denied once','Hidden until the next update check.',all().filter(s => !always(s))],
      ['Always denied','Rules that skip every update until you remove them.',all().filter(always)]
    ]) {
      if (!scripts.length) continue
      const box = el('section','','choices')
      for (const s of scripts) {
        const row = el('div','','line'), info = el('div','','grow'), next = denied.get(s.id)
        info.append(el('strong',s.name),el('p',next ? versions(s,next) : (s.version ? 'v' + s.version.replace(/^v/i,'') + ' · ' : '') + 'no update found yet'))
        const undo = button(allowText(s),async () => {
          await allow([s])
          if (all().length) draw()
          else field.closest('dialog').close()
        },'','rotate-ccw')
        undo.setAttribute('aria-label',allowText(s) + ' for ' + s.name)
        row.append(icon(always(s) ? 'ban' : 'clock'),info,undo)
        box.append(row)
      }
      field.append(el('h3',title),el('p',text),box)
    }
  }
  draw()
  if (await ask('Denied updates','Your installed versions stay as they are.','Remove all',false,field,'Close')) await allow(all())
  else render()
}
// Install saved updates. Edited scripts are always confirmed first.
async function accept(scripts,choose = false) {
  scripts = scripts.filter(s => updates.has(s.id))
  const ready = scripts.filter(s => !reviewOnly(s)), held = scripts.filter(s => !ready.includes(s))
  if (choose || ready.some(s => s.custom)) {
    if (!ready.length) return
    const chosen = await chooseUpdates(ready,held)
    if (!chosen) return
    for (let i = ready.length; i--;) if (!chosen.includes(ready[i].id)) ready.splice(i,1)
  }
  if (ready.length) {
    const fresh = new Map(ready.map(s => {
      const {code,version,sourceHash} = updates.get(s.id)
      return [s.id,installUpdate(s,{code,version,...(sourceHash ? {sourceHash} : {})},ownSites(s))]
    }))
    if (!await change(() => { db.scripts = db.scripts.map(s => fresh.has(s.id) ? {...fresh.get(s.id),enabled:s.enabled} : s) })) return
    readUpdates(await editUpdates(all => prune(all,db.scripts)))
    notice = {ids:[...fresh.keys()],updated:true}
  }
  status.textContent = held.length ? plural(held.length,'update') + (held.length === 1 ? ' needs' : ' need') + ' a review first: ' + held.map(s => s.name).join(', ') : ''
  render()
}
const pill = (text,title,rows) => tooltip(tag(text,'circle-arrow-up','pending'),title,rows)
function updateBar(s) {
  const next = updates.get(s.id), bar = el('div','','update-bar'), held = reviewOnly(s)
  bar.append(pill(versions(s,next),s.name + ' has an update',() => details(s,next,ownSites(s))),el('div','','spacer'),
    button('Review',() => go('update/' + s.id),'update','eye'),
    denyMenu('Deny',[s]))
  if (!held) bar.append(button('Accept',() => accept([s]),'primary','check'))
  for (const b of bar.querySelectorAll('button')) b.setAttribute('aria-label',b.textContent + ' update for ' + s.name)
  return bar
}
function groupUpdates(group,scripts) {
  const bar = el('div','','update-bar group-updates')
  bar.append(pill(plural(scripts.length,'update'),'Updates in ' + group.name,() => scripts.map(s =>
    [s.name,versions(s,updates.get(s.id)) + (s.custom ? ' · edited by you' : '') + (reviewOnly(s) ? ' · needs review' : '')])),
    el('div','','spacer'),denyMenu('Deny all',scripts),button('Accept all',() => accept(scripts),'primary','check'))
  return bar
}
function scriptRow(group,s) {
  const open = detailed(s)
  const item = el('div','','row script' + (s.enabled ? '' : ' off'))
  const details = el('div','','grow')
  details.append(el('strong',s.name))
  if (s.custom) details.append(tag('Customized','pencil','custom'))
  if (!targets(group,s).length) details.append(tag('No URL patterns. Edit to add one','triangle-alert','custom'))
  if (open && !popup) details.append(facts(group,s))
  if (failures.has(s.id)) details.append(el('p',failures.get(s.id),'danger'))
  item.append(fold(s.id,'details for ' + s.name,open,() => ({flipped:flip(view.flipped,s.id)})),
    toggle(s.id,s.enabled,'Enable ' + s.name,'',on => switchScript(db,s,on)),details)
  if (open && github(s.url) && !s.ignore) {
    const run = () => check(s)
    const one = popup ? iconButton('Check ' + s.name + ' for updates',run,'refresh-cw','ghost') : button('Check',run,'ghost','refresh-cw')
    one.disabled = checking
    one.title = 'Check ' + s.name + ' for updates'
    item.append(one)
  }
  const edit = () => go('edit/' + s.id)
  if (popup) {
    item.append(iconButton('Edit ' + s.name,edit,'pencil','ghost'))
    // The popup is narrow, so details get their own full-width line.
    if (open) item.append(facts(group,s))
  }
  else item.append(button('Edit',edit,'ghost','pencil'),
    button('Versions (' + (s.history?.length || 0) + ')',() => go('versions/' + s.id),'ghost','history'))
  if (updates.has(s.id)) {
    item.classList.add('has-update')
    item.append(updateBar(s))
  } else if (isDenied(s)) item.append(deniedBar(s))
  return item
}
async function reloadTabs(scripts,name) {
  const compiled = scripts.map(s => rules(targets(groupOf(s),s)))
  const tabs = (await chrome.tabs.query({})).filter(tab => tab.url && compiled.some(c => accepts(c,new URL(tab.url))))
  await Promise.all(tabs.map(tab => chrome.tabs.reload(tab.id)))
  status.textContent = tabs.length ? tabs.length + (tabs.length === 1 ? ' tab' : ' tabs') + ' reloaded' : 'No open tabs match ' + name + '. Open the website to see the result.'
}
async function moveScripts(group,scripts) {
  const field = el('label','Destination group'), select = el('select')
  select.append(...db.groups.filter(g => g !== group).map(g => new Option(g.name,g.id)))
  field.append(select)
  if (!await ask('Move all scripts?','Scripts that use group URL patterns will follow the new group.','Move scripts',false,field)) return
  const next = db.groups.find(g => g.id === select.value)
  change(() => {
    // Keep what runs the same, even when only one of the groups is on.
    if (!group.enabled) for (const s of scripts) s.enabled = false
    if (!next.enabled && scripts.some(s => s.enabled)) {
      switchGroup(db,next,false)
      next.enabled = true
    }
    for (const s of scripts) s.group = next.id
  })
}
// Show or hide the details of every script in one group.
function groupDetails(group,scripts) {
  const open = scripts.some(detailed)
  const btn = iconButton((open ? 'Hide' : 'Show') + ' all details in ' + group.name,() => {
    const others = view.flipped.filter(id => !scripts.some(s => s.id === id))
    setView({flipped:view.details === !open ? others : [...others,...scripts.map(s => s.id)]})
  },'list-collapse','ghost')
  btn.id = 'fold-all-' + group.id
  btn.setAttribute('aria-pressed',open)
  return btn
}
function groupMenu(group,scripts) {
  const i = db.groups.indexOf(group)
  const run = task => () => task().catch(e => showError(error,e.message))
  return menuButton('More actions for ' + group.name,() => [
    popup && {text:'Edit group',icon:'pencil',run:() => go('group/' + group.id)},
    {text:'Check for updates',icon:'refresh-cw',disabled:checking || !scripts.some(s => github(s.url) && !s.ignore),run:() => check(null,scripts,false)},
    {text:'Reload matching tabs',icon:'rotate-ccw',disabled:!scripts.length,run:run(() => reloadTabs(scripts,group.name))},
    {text:'Move group up',icon:'arrow-up',disabled:i === 0,run:() => change(() => moveGroup(db,group,-1))},
    {text:'Move group down',icon:'arrow-down',disabled:i === db.groups.length-1,run:() => change(() => moveGroup(db,group,1))},
    {text:'Move scripts to…',icon:'folder-input',disabled:!scripts.length || db.groups.length < 2,run:run(() => moveScripts(group,scripts))},
    {text:'Delete group',icon:'trash-2',danger:true,run:run(async () => {
      if (await ask('Delete ' + group.name + '?',scripts.length ? 'This also deletes its scripts (' + scripts.length + ') and all their backups. This cannot be undone.' :
        'The group is empty.','Delete group',true)) change(() => removeGroup(db,group))
    })}
  ])
}
// Lead new users through setup. Each step shows whether it is done.
let blocked = false
function introCard() {
  const running = !blocked && ordered(db).length > 0
  if (running) localStorage.setItem('introDone','1')
  if (running || db.scripts.length && !blocked && localStorage.getItem('introDone')) return
  const card = el('section','','intro'), steps = el('ol')
  card.append(el('h2','Get started'),el('p','InjexJs runs your own JavaScript on the websites you choose.'),steps)
  let current = true
  const add = (done,title,text,...actions) => {
    const item = el('li','',done ? 'done' : ''), info = el('div','','grow')
    item.append(icon(done ? 'circle-check' : 'circle'),info)
    info.append(el('strong',title))
    if (!done) {
      info.append(el('p',text))
      if (current && actions.length) { const bar = el('div','','line'); bar.append(...actions); info.append(bar) }
      current = false
    }
    steps.append(item)
  }
  add(!blocked,'Allow InjexJs to run scripts','Chrome blocks this until you say yes. On the page that opens, switch on Allow User Scripts, then come back here.',
    button('Open Chrome settings',() => chrome.tabs.create({url:'chrome://extensions/?id=' + chrome.runtime.id}),'primary','settings'),
    button('I did it',() => location.reload(),'','refresh-cw'))
  add(db.scripts.length > 0,'Add your first script','Bring scripts from a GitHub repository, or write or paste one yourself.',
    button('Import from GitHub',() => go('import'),'primary','folder-git-2'),button('Write or paste',() => go('script'),'','code-xml'))
  add(running,'Turn it on','Use the switch beside the script. Then reload the website.',
    ...(db.scripts.length ? [button('Turn on all scripts',() => change(() => db.groups.forEach(g => switchGroup(db,g,true))),'primary','power')] : []))
  const help = el('p','','help')
  const link = el('a','Show me how')
  link.href = 'guide.html'
  link.target = '_blank'
  help.append('Not sure where to begin? ',link)
  card.append(help)
  list.append(card)
}
// Say what happens on the website behind the popup.
const [tab] = popup ? await chrome.tabs.query({active:true,currentWindow:true}) : []
function pageCard() {
  if (!db.scripts.length) return
  let page
  try { page = new URL(tab.url) } catch {}
  const card = el('section','','row page'), info = el('div','','grow')
  if (!page || !/^https?:$/.test(page.protocol)) {
    info.append(el('p','Scripts cannot run on this page. Open a website to see what runs there.'))
    card.append(icon('globe'),info)
    return list.append(card)
  }
  const here = db.scripts.filter(s => accepts(rules(targets(groupOf(s),s)),page))
  const on = here.filter(s => s.enabled && groupOf(s).enabled), off = here.filter(s => !on.includes(s))
  info.append(el('strong',page.hostname))
  const names = items => items.map(s => s.name).join(', ')
  const text = el('p',!here.length ? 'No scripts run here yet' : on.length ? on.length + ' of ' + here.length + ' scripts for this page are on' : 'Scripts for this page are all off','sites')
  text.title = here.length ? [on.length && 'On: ' + names(on),off.length && 'Off: ' + names(off)].filter(Boolean).join('\n') : ''
  info.append(text)
  card.append(icon('globe'),info)
  if (!here.length) card.append(button('Add script here',() => go('site/' + page.hostname),'','plus'))
  // Scripts that are off beside running ones were switched off on purpose.
  if (off.length && !on.length) card.append(button(off.length === 1 ? 'Turn on' : 'Turn on all ' + off.length,() => change(() => off.forEach(s => switchScript(db,s,true))),'','power'))
  if (here.length) card.append(iconButton('Reload this page to apply changes',() => chrome.tabs.reload(tab.id),'rotate-ccw','ghost'))
  list.append(card)
}
// Next steps after an import or update.
let notice = {ids:popup ? [] : JSON.parse(sessionStorage.getItem('imported') || '[]')}
sessionStorage.removeItem('imported')
function importedCard() {
  const scripts = db.scripts.filter(s => notice.ids.includes(s.id))
  if (!scripts.length) return
  // Updating never changes which scripts are on, so only offer that after an import.
  const idle = scripts.filter(s => !s.enabled || !groupOf(s).enabled), off = notice.updated || idle.length < scripts.length ? [] : idle
  const card = el('section','','row imported'), info = el('div','','grow')
  info.append(el('strong',plural(scripts.length,'script') + (notice.updated ? ' updated' : ' imported')),
    el('p',notice.updated ? 'Reload the website to use the new code. The old code is in Versions.' : off.length ? 'Next: turn them on. You can read the code first with Edit.' : (idle.length ? scripts.length - idle.length + ' of ' + scripts.length + ' are on.' : 'They are on.') + ' Reload the website to see them work.'))
  card.append(icon('circle-check'),info)
  if (off.length) card.append(button('Turn on ' + (off.length === 1 ? 'the script' : 'all ' + off.length),() => change(() => off.forEach(s => switchScript(db,s,true))),'primary','power'))
  else card.append(button('Reload matching tabs',() => reloadTabs(scripts,'these scripts'),'primary','rotate-ccw'))
  card.append(iconButton('Dismiss',() => { notice = {ids:[]}; render() },'x','ghost'))
  list.append(card)
  return true
}
function groupCard(group) {
  const all = db.scripts.filter(s => s.group === group.id)
  const scripts = groupFound(group) ? all : all.filter(scriptFound)
  if (!scripts.length && !groupFound(group)) return
  const shut = collapsed(group)
  const on = group.enabled ? all.filter(s => s.enabled).length : 0
  // Show the switch as on only while something in the group can run.
  const live = all.length ? on > 0 : group.enabled
  const card = el('section','','group-card' + (live ? '' : ' paused'))
  const row = el('div','','row group')
  const info = el('div','','grow')
  info.append(el('strong',group.name),el('small',all.length ? on + ' of ' + all.length + ' on' : 'Empty','count'))
  const waiting = all.filter(s => updates.has(s.id))
  if (!shut) {
    if (group.description) info.append(el('p',group.description))
    const sites = el('p',sharesPatterns(group) ? group.matches.join(' · ') : 'Each script uses its own URL patterns','sites')
    sites.title = sites.textContent
    info.append(sites)
  }
  const edit = () => go('group/' + group.id), add = () => go('script/' + group.id)
  row.append(fold(group.id,group.name,!shut,() => ({collapsed:flip(view.collapsed,group.id)})),
    toggle(group.id,live,'Enable ' + group.name,'Turn every script in this group on or off',value => switchGroup(db,group,value)),icon('folder'),info)
  if (!shut && all.length) row.append(groupDetails(group,all))
  if (popup) row.append(iconButton('Add script to ' + group.name,add,'plus','ghost'))
  else row.append(button('Edit',edit,'ghost','pencil'),button('Add script',add,'','plus'))
  row.append(groupMenu(group,all))
  card.append(row)
  if (waiting.length) card.append(groupUpdates(group,waiting))
  if (!shut) {
    const children = el('div','','children')
    children.append(...scripts.map(s => scriptRow(group,s)))
    if (!all.length) children.append(el('p','No scripts yet. Add one to run it on these sites.','row hint'))
    card.append(children)
  }
  list.append(card)
}
function render() {
  // Keep keyboard users in place. Mouse clicks need no focus ring.
  const focused = document.querySelector(':focus-visible')?.id
  paintTools()
  draw()
  if (/^(on|fold)-/.test(focused) && document.activeElement === document.body) document.getElementById(focused)?.focus()
}
function draw() {
  clearTooltips()
  list.replaceChildren()
  if (!query) {
    // After an import its card already gives the next step.
    if (!importedCard()) introCard()
    if (popup) pageCard()
  }
  if (!db.groups.length) return
  if (!popup) repositories()
  const before = list.childElementCount
  db.groups.forEach(groupCard)
  if (query && list.childElementCount === before) {
    list.replaceChildren()
    empty('search','No matches','Try a different script name, group or site.')
  }
}
// One ticked script in a list of updates.
function choice(box,s,next) {
  const label = el('label','','line'), input = el('input'), info = el('div','','grow')
  input.type = 'checkbox'
  input.checked = true
  input.value = s.id
  info.append(el('strong',s.name),el('p',versions(s,next)))
  label.append(input,info)
  box.append(label)
  return {input,info}
}
// Let people pick from a list of updates. Resolves to the chosen IDs, or null if cancelled.
async function chooseUpdates(scripts,held) {
  const field = el('div'), box = el('section','','choices'), boxes = []
  for (const s of scripts) {
    const {input,info} = choice(box,s,updates.get(s.id))
    boxes.push(input)
    if (s.custom) info.append(tag('You edited this script. Your code will be replaced','pencil','custom'))
  }
  field.append(box)
  const skipped = [...held.map(s => [s,reviewOnly(s)]),...[...failures].map(([id,why]) => [db.scripts.find(s => s.id === id),why])].filter(([s]) => s)
  if (skipped.length) {
    field.append(el('strong','Not included'))
    for (const [s,why] of skipped) field.append(el('p',s.name + ' — ' + why))
  }
  const answer = ask(boxes.length === 1 ? 'Install 1 update?' : 'Install ' + boxes.length + ' updates?',
    'Clear any script you want to decide on later. The current code is saved in Versions first.','Install selected',false,field)
  const confirm = field.closest('dialog').querySelector('.accept')
  box.onchange = () => { confirm.disabled = !boxes.some(b => b.checked) }
  return await answer ? boxes.filter(b => b.checked).map(b => b.value) : null
}
// Checking only marks scripts. Repository cards then offer to install what they found.
async function check(single,scripts,install = !!scripts) {
  if (checking) return
  checking = true
  const scope = (scripts || (single ? [single] : db.scripts)).filter(s => github(s.url)), eligible = scope.filter(s => !s.ignore)
  const ids = new Set(eligible.map(s => s.id))
  failures.clear()
  showError(error)
  const controller = new AbortController()
  const signal = controller.signal
  setLabel(checkButton,'Cancel check')
  checkButton.classList.add('busy')
  checkButton.onclick = () => controller.abort()
  progress.max = eligible.length || 1
  progress.value = 0
  progress.hidden = false
  status.textContent = 'Checking 0 of ' + eligible.length
  render()
  try {
    await parallel(eligible,signal,async s => {
      try {
        const next = await fetchScript(s,await tokenFor(db.vault,s.keyId),signal)
        if (!signal.aborted) {
          const found = available(s,next)
          // Save right away. The popup can close at any moment.
          await editUpdates(all => { if (found) remember(all,s.id,next); else delete all[s.id] })
        }
      } catch(e) {
        if (!signal.aborted) failures.set(s.id,e.message)
      }
      if (!signal.aborted) status.textContent = 'Checked ' + (++progress.value) + ' of ' + eligible.length
    })
  } catch(e) {
    if (!signal.aborted) showError(error,e.message)
  }
  readUpdates(await loadUpdates())
  checking = false
  progress.hidden = true
  const ready = db.scripts.filter(s => ids.has(s.id) && updates.has(s.id)), skipped = scope.length - eligible.length
  status.textContent = signal.aborted ? 'Cancelled · checked ' + progress.value + ' of ' + eligible.length :
    eligible.length ? (single ? single.name + ' · ' : '') + plural(ready.length,'update') + ' · ' + failures.size + ' failed' + (skipped ? ' · ' + skipped + ' always denied' : '') : 'No GitHub scripts to check'
  setLabel(checkButton,'Check updates')
  checkButton.classList.remove('busy')
  checkButton.onclick = () => check()
  render()
  if (install && !signal.aborted && ready.length) await accept(ready,true)
}
readUpdates(await editUpdates(all => prune(all,db.scripts)))
// Another InjexJs page may accept, deny or find updates.
chrome.storage.onChanged.addListener((changes,area) => {
  if (area !== 'local' || !changes.updates || checking) return
  readUpdates(changes.updates.newValue || {})
  if (!document.querySelector('dialog[open]')) render()
})

if (!popup) dialogs = (await import('./dialogs.js')).setup(db,save,message => showError(error,message))
render()
const result = await chrome.runtime.sendMessage({})
if (result.error) {
  // The checklist explains this one. Everything else is an error.
  blocked = result.error.includes('Allow User Scripts')
  if (blocked) render()
  if (!blocked || !list.querySelector('.intro')) showError(error,result.error)
}
if (db.scripts.some(s => s.token)) showError(error,'Older GitHub tokens are unencrypted. Open Settings to protect or remove them.')
if (!popup && location.hash) go(location.hash.slice(1))
