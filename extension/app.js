import {read, github, metadata} from './core.js'
import {repoKey,fetchScript,available,installUpdate,parallel} from './repositories.js'
import {repoDialog} from './repo-dialog.js'
import {el,icon,button,iconButton,setLabel,showError,themePicker} from './ui.js'
import {tokenFor} from './vault.js'
const popup = document.body.classList.contains('popup')
const main = document.querySelector('main')
const db = await read()
const updates = new Map()
const failures = new Map()
let dialogs, query = ''
function open(action) {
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
function toggle(item,field,label,changed) {
  const input = el('input','','switch')
  input.type = 'checkbox'
  input.setAttribute('role','switch')
  input.checked = item[field]
  input.title = label
  input.setAttribute('aria-label',label)
  input.onchange = async () => {
    input.disabled = true
    showError(error)
    item[field] = input.checked
    changed?.()
    try { await commit() }
    catch(e) {
      item[field] = input.checked = !input.checked
      changed?.()
      showError(error,e.message)
    }
    input.disabled = false
    if (document.activeElement === document.body) input.focus()
  }
  return input
}
const error = el('div')
error.id = 'error'
error.setAttribute('role','alert')
const header = el('header')
const logo = el('img','','logo')
logo.src = 'icons/icon128.png'
logo.alt = ''
header.append(logo,el('h1','InjexJs'),el('div','','spacer'),themePicker())
if (popup) header.append(
  iconButton('Settings',() => chrome.tabs.create({url:chrome.runtime.getURL('settings.html')}),'settings'),
  button('Library',() => open(''),'','arrow-up-right'))
else header.append(
  iconButton('Settings',() => location.assign('settings.html'),'settings'),
  button('Import repository',() => repoDialog(db,save),'','folder-git-2'),
  button('New group',() => open('group'),'','folder-plus'),
  button('New script',() => open('script'),'primary','plus'))
const toolbar = el('div','','line toolbar')
const auto = el('label','','line')
auto.title = 'Check GitHub scripts each time the popup opens'
auto.append(toggle(db,'onOpen','Check when popup opens'),'Check on open')
const checkButton = button('Check updates',() => check(),'','refresh-cw')
toolbar.append(checkButton)
if (!popup && db.groups.length) toolbar.append(button('Injection order',() => open('order'),'','list-ordered'))
toolbar.append(auto,el('div','','spacer'))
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
const found = (...text) => text.join('\n').toLowerCase().includes(query)
const scriptFound = s => found(s.name,s.description,s.repo?.path,s.inherit ? '' : s.matches.join('\n'))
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
function scriptRow(s) {
  const item = el('div','','row')
  const paint = () => item.classList.toggle('off',!s.enabled)
  paint()
  const details = el('div','','grow')
  const meta = metadata(s.code)
  details.append(el('strong',s.name))
  if (s.description) details.append(el('p',s.description))
  const version = s.version ? 'v' + s.version.replace(/^v/i,'') : ''
  const facts = [version,meta.author || meta.creator,meta.released || meta.date].filter(Boolean).join(' · ')
  if (facts) details.append(el('p',facts))
  if (!popup && s.repo) details.append(el('p',s.repo.name + ' / ' + s.repo.path))
  details.append(s.inherit ? tag('Group URLs','layers') : tag(s.matches.join(' · '),'globe'))
  if (s.custom) details.append(tag('Customized','pencil','custom'))
  if (github(s.url)) details.append(tag(s.ignore ? 'Updates ignored' : 'GitHub','git-branch'))
  if (failures.has(s.id)) details.append(el('p',failures.get(s.id),'danger'))
  item.append(toggle(s,'enabled','Enable ' + s.name,paint),details)
  if (updates.has(s.id)) item.append(button('Review ' + updates.get(s.id),() => open('update/' + s.id),'update','circle-arrow-up'))
  if (github(s.url) && !s.ignore) {
    const run = () => check(s)
    const one = popup ? iconButton('Check ' + s.name + ' for updates',run,'refresh-cw','ghost') : button('Check',run,'ghost','refresh-cw')
    one.disabled = checking
    one.title = 'Check ' + s.name + ' for updates'
    item.append(one)
  }
  const edit = () => open('edit/' + s.id)
  if (popup) item.append(iconButton('Edit ' + s.name,edit,'pencil','ghost'))
  else item.append(button('Edit',edit,'ghost','pencil'),
    button('Versions (' + (s.history?.length || 0) + ')',() => open('versions/' + s.id),'ghost','history'))
  return item
}
function groupCard(group) {
  const all = db.scripts.filter(s => s.group === group.id)
  const scripts = groupFound(group) ? all : all.filter(scriptFound)
  if (!scripts.length && !groupFound(group)) return
  const card = el('section')
  const paint = () => card.classList.toggle('paused',!group.enabled)
  paint()
  const row = el('div','','row group')
  const info = el('div','','grow')
  info.append(el('strong',group.name),el('small',all.length + (all.length === 1 ? ' script' : ' scripts'),'count'))
  if (group.description) info.append(el('p',group.description))
  info.append(el('p',group.matches.join(' · ')))
  const edit = () => open('group/' + group.id), add = () => open('script/' + group.id)
  row.append(toggle(group,'enabled','Enable ' + group.name,paint),info)
  if (popup) row.append(iconButton('Edit ' + group.name,edit,'pencil','ghost'),iconButton('Add script to ' + group.name,add,'plus','ghost'))
  else row.append(button('Edit',edit,'ghost','pencil'),button('Add script',add,'','plus'))
  card.append(row,...scripts.map(scriptRow))
  if (!all.length) card.append(el('p','No scripts yet. Add one to run it on these sites.','row hint'))
  list.append(card)
}
function render() {
  list.replaceChildren()
  if (!db.groups.length) return empty('layers','Create your first group','A group holds scripts and the sites where they run.',
    button('New group',() => open('group'),'primary','folder-plus'))
  if (!popup) repositories()
  const before = list.childElementCount
  db.groups.forEach(groupCard)
  if (query && list.childElementCount === before) {
    list.replaceChildren()
    empty('search','No matches','Try a different script name, group or site.')
  }
}
async function check(single,repoScripts) {
  if (checking) return
  checking = true
  const eligible = (repoScripts || (single ? [single] : db.scripts)).filter(s => github(s.url) && !s.ignore)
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
          if (repoScripts) replacements.set(s.id,installUpdate(s,next))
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
if (!popup && location.hash) open(location.hash.slice(1))
