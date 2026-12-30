import {read} from './core.js'
import {session,remember,unlock,lock,migrate,storeKey} from './vault.js'

const db = await read()
const vault = db.vault
const legacy = db.scripts.some(s => s.token)
const active = !!await session(vault)
const el = id => document.getElementById(id)
const add = el('addKey')
const access = el('access')
let editing

function action(fn) {
  return async event => {
    event.preventDefault()
    const control = event.currentTarget
    if (control.inert) return
    control.inert = true
    el('error').textContent = ''
    try { await fn() }
    catch(e) { el('error').textContent = e.message }
    finally { control.inert = false }
  }
}
async function save(library) {
  const response = await chrome.runtime.sendMessage({library})
  if (!response?.ok) throw Error(response?.error || 'Unable to save settings.')
}
el('back').onclick = () => location.assign('library.html')
el('gate').hidden = active
el('manager').hidden = el('lock').hidden = !active
el('reset').hidden = !vault && !legacy
el('heading').textContent = vault ? 'Unlock saved keys' : 'Protect your GitHub tokens'
el('explain').textContent = (legacy ? 'Older scripts contain unencrypted tokens. Create a vault to encrypt them or remove all saved keys below. ' : '') +
  (vault ? 'Unlock for this browser session. Public imports work while locked.' :
    'Use a unique passphrase of at least 12 characters. You need it after restarting Chrome. A forgotten passphrase cannot be recovered.')
el('repeat').hidden = !!vault
el('enter').textContent = vault ? 'Unlock' : 'Create vault'
if (!vault) access.elements.pass.autocomplete = 'new-password'
access.onsubmit = action(async () => {
  const {pass,again} = access.elements
  if (vault) await unlock(vault,pass.value)
  else {
    if (pass.value !== again.value) throw Error('Passphrases must match.')
    const next = structuredClone(db)
    const secret = await migrate(next,pass.value)
    await save(next)
    await remember(next.vault,secret)
  }
  access.reset()
  location.reload()
})
el('lock').onclick = action(async () => { await lock(); location.reload() })
el('reset').onclick = action(async () => {
  if (!confirm('Permanently delete all saved GitHub keys and unlink them from every script? This cannot be undone.')) return
  const next = structuredClone(db)
  delete next.vault
  for (const s of next.scripts) { delete s.token; delete s.keyId }
  await save(next)
  await lock()
  location.reload()
})
if (active) {
  for (const key of vault.keys) {
    const row = document.createElement('div')
    row.className = 'row'
    const label = document.createElement('span')
    const count = db.scripts.filter(s => s.keyId === key.id).length
    label.textContent = key.name + ' · ' + count + ' linked'
    const edit = document.createElement('button')
    edit.textContent = 'Replace'
    edit.onclick = () => {
      add.reset()
      editing = key.id
      el('keyHeading').textContent = 'Replace GitHub key'
      add.elements.label.value = key.name
      add.elements.token.focus()
    }
    const remove = document.createElement('button')
    remove.className = 'danger'
    remove.textContent = 'Delete'
    remove.onclick = action(async () => {
      if (!confirm('Delete this key and unlink it from ' + count + ' scripts?')) return
      const next = structuredClone(db)
      next.vault.keys = vault.keys.filter(k => k.id !== key.id)
      for (const s of next.scripts) if (s.keyId === key.id) delete s.keyId
      await save(next)
      location.reload()
    })
    row.append(label,edit,remove)
    el('keys').append(row)
  }
  el('keys').hidden = !vault.keys.length
  add.onreset = () => {
    editing = undefined
    el('keyHeading').textContent = 'Add a GitHub key'
  }
  add.onsubmit = action(async () => {
    const next = structuredClone(db)
    await storeKey(next.vault,add.elements.label.value,add.elements.token.value,editing)
    await save(next)
    add.reset()
    location.reload()
  })
}
