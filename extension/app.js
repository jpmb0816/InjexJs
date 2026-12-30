import {read, github, metadata, download, newer} from './core.js'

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
async function save(next) {
  const result = await chrome.runtime.sendMessage({library:next})
  if (!result?.ok) throw Error(result?.error || 'Could not save library.')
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
else header.append(button('+ Group',() => open('group')),button('+ Script',() => open('script'),'primary'))
const toolbar = el('div','','line toolbar')
const auto = el('label','','line')
auto.append(toggle(db,'onOpen','Check when popup opens'),'Check on open')
const checkButton = button('Check updates',check)
const status = el('div')
status.id = 'status'
toolbar.append(checkButton,auto,el('span'),status)
if (!popup && db.groups.length) toolbar.append(button('Injection order',() => open('order')))
const progress = el('progress')
progress.hidden = true
const error = el('div')
error.id = 'error'
const list = el('div')
main.append(header,toolbar,progress,error,list)
function render() {
  list.replaceChildren()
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
      if (failures.has(s.id)) details.append(el('p',failures.get(s.id),'danger'))
      item.append(toggle(s,'enabled','Enable ' + s.name,'switch'),details)
      if (updates.has(s.id)) item.append(button('Review ' + updates.get(s.id),() => open('update/' + s.id),'update'))
      item.append(button('Edit',() => open('edit/' + s.id)))
      if (!popup) item.append(button('Versions (' + (s.history?.length || 0) + ')',() => open('versions/' + s.id)))
      card.append(item)
    }
    list.append(card)
  }
}
async function check() {
  const eligible = db.scripts.filter(s => github(s.url) && !s.ignore)
  updates.clear()
  failures.clear()
  const controller = new AbortController()
  const signal = controller.signal
  checkButton.textContent = 'Cancel check'
  checkButton.onclick = () => controller.abort()
  progress.max = eligible.length || 1
  progress.value = 0
  progress.hidden = false
  status.textContent = 'Checking 0 of ' + eligible.length
  render()
  let cursor = 0
  async function run() {
    while (!signal.aborted && cursor < eligible.length) {
      const s = eligible[cursor++]
      try {
        if (s.token) throw Error('Encrypt legacy keys in Settings.')
        const next = metadata(await download(s.url,await tokenFor(db.vault,s.keyId),signal)).version
        if (!signal.aborted && newer(next,s.version)) updates.set(s.id,next)
      } catch(e) {
        if (!signal.aborted) failures.set(s.id,e.message)
      }
      if (!signal.aborted) status.textContent = 'Checked ' + (++progress.value) + ' of ' + eligible.length
    }
  }
  await Promise.all(Array.from({length:Math.min(4,eligible.length)},run))
  progress.hidden = true
  status.textContent = signal.aborted ? 'Cancelled · checked ' + progress.value + ' of ' + eligible.length :
    eligible.length ? updates.size + ' updates · ' + failures.size + ' failed' : 'No GitHub scripts to check'
  checkButton.textContent = 'Check updates'
  checkButton.onclick = check
  render()
}

if (!popup) dialogs = (await import('./dialogs.js')).setup(db,save)
render()
const result = await chrome.runtime.sendMessage({})
if (result.error) error.textContent = result.error
if (db.scripts.some(s => s.token)) error.textContent = 'Older GitHub tokens are unencrypted. Open Settings to protect or remove them.'
if (popup && db.onOpen) check()
if (!popup && location.hash) open(location.hash.slice(1))
