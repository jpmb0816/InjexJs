import {read, github, metadata} from './core.js'
import {repoKey,fetchScript,available,installUpdate,parallel} from './repositories.js'
import {repoDialog} from './repo-dialog.js'

import {tokenFor} from './vault.js'
const popup = document.body.classList.contains('popup')
const main = document.querySelector('main')
const db = await read()
const updates = new Map()
const failures = new Map()
let dialogs
function el(tag, text = '', cls = '') {
  const node = document.createElement(tag)
  node.className = cls
  node.textContent = text
  return node
}
function button(label, action, cls) {
  const btn = el('button',label,cls)
  btn.onclick = action
  return btn
}
function open(action) {
  if (popup) return chrome.tabs.create({url:chrome.runtime.getURL('library.html#' + action)})
  dialogs.open(action)
}
async function save(next,message) {
  const result = await chrome.runtime.sendMessage({library:next})
  if (!result?.ok) throw Error(result?.error || 'Could not save library.')
  if (message) sessionStorage.setItem('result',message)
  history.replaceState(null,'',location.pathname)
  location.reload()
}
function toggle(item, field, label, cls = '') {
  const input = el('input','',cls)
  input.type = 'checkbox'
  input.checked = item[field]
  input.title = label
  input.setAttribute('aria-label',label)
  input.onchange = async () => {
    input.disabled = true
    item[field] = input.checked
    try { await save(db) }
    catch(e) {
      item[field] = input.checked = !input.checked
      input.disabled = false
      error.textContent = e.message
    }
  }
  return input
}
const header = el('header')
header.append(el('div','</>','logo'),el('h1','InjexJs'),el('span'))
header.append(button('Settings',() => {
  if (popup) chrome.tabs.create({url:chrome.runtime.getURL('settings.html')})
  else location.assign('settings.html')
}))
if (popup) header.append(button('Library ↗',() => open('')))
else header.append(button('Import repository',() => repoDialog(db,save)),button('+ Group',() => open('group')),button('+ Script',() => open('script'),'primary'))
const toolbar = el('div','','line toolbar')
const auto = el('label','','line')
auto.append(toggle(db,'onOpen','Check when popup opens'),'Check on open')
const checkButton = button('Check updates',() => check())
const status = el('div')
status.id = 'status'
status.textContent = sessionStorage.getItem('result') || ''
sessionStorage.removeItem('result')
toolbar.append(checkButton,auto,el('span'),status)
if (!popup && db.groups.length) toolbar.append(button('Injection order',() => open('order')))
const progress = el('progress')
progress.hidden = true
const error = el('div')
error.id = 'error'
const list = el('div')
main.append(header,toolbar,progress,error,list)
let checking = false
function render() {
  list.replaceChildren()
  if (!popup) {
    const repos = new Map()
    for (const s of db.scripts) if (s.repo) {
      const key = repoKey(s.repo)
      if (!repos.has(key)) repos.set(key,[])
      repos.get(key).push(s)
    }
    for (const scripts of repos.values()) {
      const first = scripts[0], repo = first.repo
      const card = el('section','','row repository')
      const info = el('div','','grow')
      info.append(el('strong',repo.name),el('p',repo.branch + ' · ' + scripts.length + ' imported · Previous versions backed up'))
      const update = button('Check & update',() => check(null,scripts),'primary')
      update.disabled = checking
      card.append(info,button('Add files',() => repoDialog(db,save,first)),update)
      list.append(card)
    }
  }
  if (!db.groups.length) {
    const empty = el('section','','empty')
    empty.append(el('h2','Create your first group'),el('p','Choose the sites where your scripts can run.'),
      button('+ New group',() => open('group'),'primary'))
    list.append(empty)
  }
  for (const group of db.groups) {
    const card = el('section')
    const row = el('div','','row group')
    const info = el('div','','grow')
    info.append(el('strong',group.name),el('p',group.description),el('p',group.matches.join(' · ')))
    row.append(toggle(group,'enabled','Enable ' + group.name,'switch'),info,
      button('Edit',() => open('group/' + group.id)),button('+ Script',() => open('script/' + group.id)))
    card.append(row)
    for (const s of db.scripts.filter(x => x.group === group.id)) {
      const item = el('div','','row')
      const details = el('div','','grow')
      const meta = metadata(s.code)
      details.append(el('strong',s.name),el('p',s.description))
      const version = s.version ? 'v' + s.version.replace(/^v/i,'') : ''
      details.append(el('p',[version,meta.author || meta.creator,meta.released || meta.date].filter(Boolean).join(' · ')))
      details.append(el('small',s.inherit ? 'Group URLs' : s.matches.join(' · '),'tag'))
      if (s.custom) details.append(el('small','Customized','tag custom'))
      if (github(s.url)) details.append(el('small',s.ignore ? 'Updates ignored' : 'GitHub','tag'))
      if (!popup && s.repo) details.append(el('p',s.repo.name + ' / ' + s.repo.path))
      if (failures.has(s.id)) details.append(el('p',failures.get(s.id),'danger'))
      item.append(toggle(s,'enabled','Enable ' + s.name,'switch'),details)
      if (github(s.url) && !s.ignore) {
        const one = button('Check',() => check(s))
        one.disabled = checking
        one.title = 'Check ' + s.name + ' for updates'
        item.append(one)
      }
      if (updates.has(s.id)) item.append(button('Review ' + updates.get(s.id),() => open('update/' + s.id),'update'))
      item.append(button('Edit',() => open('edit/' + s.id)))
      if (!popup) item.append(button('Versions (' + (s.history?.length || 0) + ')',() => open('versions/' + s.id)))
      card.append(item)
    }
    list.append(card)
  }
}
async function check(single,repoScripts) {
  if (checking) return
  checking = true
  const eligible = (repoScripts || (single ? [single] : db.scripts)).filter(s => github(s.url) && !s.ignore)
  for (const s of eligible) { updates.delete(s.id); failures.delete(s.id) }
  const replacements = new Map()
  error.textContent = ''
  const controller = new AbortController()
  const signal = controller.signal
  checkButton.textContent = 'Cancel check'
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
      await save({...db,scripts:db.scripts.map(s => replacements.get(s.id) || s)},message)
    }
  } catch(e) {
    if (!signal.aborted) error.textContent = e.message
  } finally {
    checking = false
    checkButton.disabled = false
  }
  progress.hidden = true
  const found = eligible.filter(s => updates.has(s.id)).length
  const failed = eligible.filter(s => failures.has(s.id)).length
  status.textContent = signal.aborted ? 'Cancelled · checked ' + progress.value + ' of ' + eligible.length :
    eligible.length ? (single ? single.name + ' · ' : '') + found + ' updates · ' + failed + ' failed' : 'No GitHub scripts to check'
  checkButton.textContent = 'Check updates'
  checkButton.onclick = () => check()
  render()
}

if (!popup) dialogs = (await import('./dialogs.js')).setup(db,save)
render()
const result = await chrome.runtime.sendMessage({})
if (result.error) error.textContent = result.error
if (db.scripts.some(s => s.token)) error.textContent = 'Older GitHub tokens are unencrypted. Open Settings to protect or remove them.'
if (popup && db.onOpen) check()
if (!popup && location.hash) open(location.hash.slice(1))
