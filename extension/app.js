import {read,github,metadata,targets,usesOwn,sharesPatterns,runSettings,rules,accepts,
  switchGroup,switchScript,moveGroup,removeGroup} from './core.js'
import {repoKey,fetchScript,available,installUpdate,parallel} from './repositories.js'
import {repoDialog} from './repo-dialog.js'
import {el,icon,button,iconButton,setLabel,showError,themePicker,menuButton,openGuide,ask} from './ui.js'
import {tokenFor} from './vault.js'
const popup = document.body.classList.contains('popup')
const main = document.querySelector('main')
const db = await read()
const updates = new Map()
const failures = new Map()
let dialogs, query = ''
function go(action) {
  if (popup) return chrome.tabs.create({url:chrome.runtime.getURL('library.html#' + action)})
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
  const before = structuredClone({groups:db.groups,scripts:db.scripts,onOpen:db.onOpen})
  showError(error)
  apply()
  render()
  try { await commit() }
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
  button('Import repository',() => repoDialog(db,save),'','folder-git-2'),
  button('New group',() => go('group'),'','folder-plus'),
  button('New script',() => go('script'),'primary','plus'))
const toolbar = el('div','','line toolbar')
const auto = el('label','','line')
auto.title = 'Check GitHub scripts each time the popup opens'
auto.append(toggle('open',db.onOpen,'Check when popup opens','',on => { db.onOpen = on }),'Check on open')
const checkButton = button('Check updates',() => check(),'','refresh-cw')
toolbar.append(checkButton)
if (!popup && db.groups.length) toolbar.append(button('Injection order',() => go('order'),'','list-ordered'))
const foldAll = iconButton('',() => setView({collapsed:view.collapsed.length ? [] : db.groups.map(g => g.id)}),'chevrons-down-up')
const showDetails = iconButton('',() => setView({details:!view.details,flipped:[]}),'list-collapse')
function paintTools() {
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
toolbar.append(auto,el('div','','spacer'),foldAll,showDetails)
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
function empty(symbol,title,text,action) {
  const card = el('section','','empty')
  card.append(icon(symbol),el('h2',title),el('p',text))
  if (action) card.append(action)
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
    card.append(icon('folder-git-2'),info,button('Add files',() => repoDialog(db,save,first),'','plus'),update)
    list.append(card)
  }
  list.append(el('h2','Groups'))
}
function facts(group,s) {
  const box = el('div')
  const meta = metadata(s.code)
  if (s.description) box.append(el('p',s.description))
  const version = s.version ? 'v' + s.version.replace(/^v/i,'') : ''
  const about = [version,meta.author || meta.creator,meta.released || meta.date].filter(Boolean).join(' · ')
  if (about) box.append(el('p',about))
  if (s.repo) box.append(el('p',s.repo.name + ' / ' + s.repo.path))
  if (!usesOwn(group,s)) box.append(tag('Group URLs','layers'))
  else for (const match of targets(group,s)) box.append(tag(match,'globe'))
  const {runAt,injectInto} = runSettings(s)
  box.append(tag(runAt,'clock'))
  if (injectInto === 'content') box.append(tag('Isolated','box'))
  if (github(s.url)) box.append(tag(s.ignore ? 'Updates ignored' : 'GitHub','git-branch'))
  return box
}
function scriptRow(group,s) {
  const open = detailed(s)
  const item = el('div','','row script' + (s.enabled ? '' : ' off'))
  const details = el('div','','grow')
  details.append(el('strong',s.name))
  if (s.custom) details.append(tag('Customized','pencil','custom'))
  if (!targets(group,s).length) details.append(tag('No URL patterns. Edit to add one','triangle-alert','custom'))
  if (open) details.append(facts(group,s))
  if (failures.has(s.id)) details.append(el('p',failures.get(s.id),'danger'))
  item.append(fold(s.id,'details for ' + s.name,open,() => ({flipped:flip(view.flipped,s.id)})),
    toggle(s.id,s.enabled,'Enable ' + s.name,'',on => switchScript(db,s,on)),details)
  if (updates.has(s.id)) item.append(button('Review ' + updates.get(s.id),() => go('update/' + s.id),'update','circle-arrow-up'))
  if (open && github(s.url) && !s.ignore) {
    const run = () => check(s)
    const one = popup ? iconButton('Check ' + s.name + ' for updates',run,'refresh-cw','ghost') : button('Check',run,'ghost','refresh-cw')
    one.disabled = checking
    one.title = 'Check ' + s.name + ' for updates'
    item.append(one)
  }
  const edit = () => go('edit/' + s.id)
  if (popup) item.append(iconButton('Edit ' + s.name,edit,'pencil','ghost'))
  else item.append(button('Edit',edit,'ghost','pencil'),
    button('Versions (' + (s.history?.length || 0) + ')',() => go('versions/' + s.id),'ghost','history'))
  return item
}
async function reloadTabs(group) {
  const compiled = db.scripts.filter(s => s.group === group.id).map(s => rules(targets(group,s)))
  const tabs = (await chrome.tabs.query({})).filter(tab => tab.url && compiled.some(c => accepts(c,new URL(tab.url))))
  await Promise.all(tabs.map(tab => chrome.tabs.reload(tab.id)))
  status.textContent = tabs.length ? tabs.length + (tabs.length === 1 ? ' tab' : ' tabs') + ' reloaded' : 'No open tabs match ' + group.name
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
function groupMenu(group,scripts) {
  const i = db.groups.indexOf(group)
  const run = task => () => task().catch(e => showError(error,e.message))
  return menuButton('More actions for ' + group.name,() => [
    {text:'Check for updates',icon:'refresh-cw',disabled:checking || !scripts.some(s => github(s.url) && !s.ignore),run:() => check(null,scripts,false)},
    {text:'Reload matching tabs',icon:'rotate-ccw',disabled:!scripts.length,run:run(() => reloadTabs(group))},
    {text:'Move group up',icon:'arrow-up',disabled:i === 0,run:() => change(() => moveGroup(db,group,-1))},
    {text:'Move group down',icon:'arrow-down',disabled:i === db.groups.length-1,run:() => change(() => moveGroup(db,group,1))},
    {text:'Move scripts to…',icon:'folder-input',disabled:!scripts.length || db.groups.length < 2,run:run(() => moveScripts(group,scripts))},
    {text:'Delete group',icon:'trash-2',danger:true,run:run(async () => {
      if (await ask('Delete ' + group.name + '?',scripts.length ? 'This also deletes its scripts (' + scripts.length + ') and all their backups. This cannot be undone.' :
        'The group is empty.','Delete group',true)) change(() => removeGroup(db,group))
    })}
  ])
}
function groupCard(group) {
  const all = db.scripts.filter(s => s.group === group.id)
  const scripts = groupFound(group) ? all : all.filter(scriptFound)
  if (!scripts.length && !groupFound(group)) return
  const shut = collapsed(group)
  const card = el('section','',group.enabled ? '' : 'paused')
  const row = el('div','','row group')
  const info = el('div','','grow')
  const on = group.enabled ? all.filter(s => s.enabled).length : 0
  info.append(el('strong',group.name),el('small',all.length ? on + ' of ' + all.length + ' on' : 'Empty','count'))
  const ready = all.filter(s => updates.has(s.id)).length
  if (shut && ready) info.append(tag(ready + (ready === 1 ? ' update' : ' updates'),'circle-arrow-up','shared'))
  if (!shut) {
    if (group.description) info.append(el('p',group.description))
    info.append(el('p',sharesPatterns(group) ? group.matches.join(' · ') : 'Each script uses its own URL patterns'))
  }
  const edit = () => go('group/' + group.id), add = () => go('script/' + group.id)
  row.append(fold(group.id,group.name,!shut,() => ({collapsed:flip(view.collapsed,group.id)})),
    toggle(group.id,group.enabled,'Enable ' + group.name,'Turn every script in this group on or off',value => switchGroup(db,group,value)),info)
  if (popup) row.append(iconButton('Edit ' + group.name,edit,'pencil','ghost'),iconButton('Add script to ' + group.name,add,'plus','ghost'))
  else row.append(button('Edit',edit,'ghost','pencil'),button('Add script',add,'','plus'))
  row.append(groupMenu(group,all))
  card.append(row)
  if (!shut) {
    card.append(...scripts.map(s => scriptRow(group,s)))
    if (!all.length) card.append(el('p','No scripts yet. Add one to run it on these sites.','row hint'))
  }
  list.append(card)
}
function render() {
  const focused = document.activeElement?.id
  paintTools()
  draw()
  if (/^(on|fold)-/.test(focused) && document.activeElement === document.body) document.getElementById(focused)?.focus()
}
function draw() {
  list.replaceChildren()
  if (!db.groups.length) return empty('layers','Create your first group','A group holds scripts and the sites where they run.',
    button('New group',() => go('group'),'primary','folder-plus'))
  if (!popup) repositories()
  const before = list.childElementCount
  db.groups.forEach(groupCard)
  if (query && list.childElementCount === before) {
    list.replaceChildren()
    empty('search','No matches','Try a different script name, group or site.')
  }
}
// Repository cards install what they find. Everything else waits for a review.
async function check(single,scripts,install = !!scripts) {
  if (checking) return
  checking = true
  const eligible = (scripts || (single ? [single] : db.scripts)).filter(s => github(s.url) && !s.ignore)
  for (const s of eligible) { updates.delete(s.id); failures.delete(s.id) }
  const replacements = new Map()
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
        if (!signal.aborted && available(s,next)) {
          updates.set(s.id,next.version || 'changes')
          if (install) replacements.set(s.id,installUpdate(s,next,usesOwn(groupOf(s),s)))
        }
      } catch(e) {
        if (!signal.aborted) failures.set(s.id,e.message)
      }
      if (!signal.aborted) status.textContent = 'Checked ' + (++progress.value) + ' of ' + eligible.length
    })
    if (replacements.size) {
      checkButton.disabled = true
      const failed = eligible.filter(s => failures.has(s.id)).map(s => s.name + ' — ' + failures.get(s.id))
      const message = [replacements.size + ' updated. Reload matching tabs.',...failed].join(' · ')
      await writes
      await save({...db,scripts:db.scripts.map(s =>
        replacements.has(s.id) ? {...replacements.get(s.id),enabled:s.enabled} : s)},message)
    }
  } catch(e) {
    if (!signal.aborted) showError(error,e.message)
  } finally {
    checking = false
    checkButton.disabled = false
  }
  progress.hidden = true
  const ready = eligible.filter(s => updates.has(s.id)).length
  const failed = eligible.filter(s => failures.has(s.id)).length
  status.textContent = signal.aborted ? 'Cancelled · checked ' + progress.value + ' of ' + eligible.length :
    eligible.length ? (single ? single.name + ' · ' : '') + ready + (ready === 1 ? ' update · ' : ' updates · ') + failed + ' failed' : 'No GitHub scripts to check'
  setLabel(checkButton,'Check updates')
  checkButton.classList.remove('busy')
  checkButton.onclick = () => check()
  render()
}

if (!popup) dialogs = (await import('./dialogs.js')).setup(db,save,message => showError(error,message))
render()
const result = await chrome.runtime.sendMessage({})
if (result.error) showError(error,result.error)
if (db.scripts.some(s => s.token)) showError(error,'Older GitHub tokens are unencrypted. Open Settings to protect or remove them.')
if (popup && db.onOpen) check()
if (!popup && location.hash) go(location.hash.slice(1))
