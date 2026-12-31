import {read} from './core.js'
import {el as node,icon,button,ask,setLabel,showError,themePicker,openGuide} from './ui.js'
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
    showError(el('error'))
    try { await fn() }
    catch(e) { showError(el('error'),e.message) }
    finally { control.inert = false }
  }
}
async function save(library) {
  const response = await chrome.runtime.sendMessage({library})
  if (!response?.ok) throw Error(response?.error || 'Unable to save settings.')
}
el('theme').append(themePicker(true))
el('guide').onclick = () => openGuide('private')
el('back').onclick = () => location.assign('library.html')
el('gate').hidden = active
el('manager').hidden = el('lock').hidden = !active
el('reset').hidden = !vault && !legacy
el('heading').textContent = vault ? 'Unlock saved keys' : 'Protect your GitHub tokens'
el('explain').textContent = (legacy ? 'Older scripts contain unencrypted tokens. Create a vault to encrypt them or remove all saved keys below. ' : '') +
  (vault ? 'Unlock for this browser session. Public imports work while locked.' :
    'Use a unique passphrase of at least 12 characters. You need it after restarting Chrome. A forgotten passphrase cannot be recovered.')
el('repeat').hidden = !!vault
setLabel(el('enter'),vault ? 'Unlock' : 'Create vault')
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
el('reset').querySelector('button').onclick = action(async () => {
  if (!await ask('Remove all saved keys?','This permanently deletes every saved GitHub key and unlinks it from your scripts. This cannot be undone.','Remove all keys',true)) return
  const next = structuredClone(db)
  delete next.vault
  for (const s of next.scripts) { delete s.token; delete s.keyId }
  await save(next)
  await lock()
  location.reload()
})
if (active) {
  for (const key of vault.keys) {
    const row = node('div','','row')
    const info = node('div','','grow')
    const count = db.scripts.filter(s => s.keyId === key.id).length
    info.append(node('strong',key.name),node('p',count + (count === 1 ? ' linked script' : ' linked scripts')))
    const edit = button('Replace',() => {
      add.reset()
      editing = key.id
      el('keyHeading').textContent = 'Replace GitHub key'
      add.elements.label.value = key.name
      add.elements.token.focus()
    },'ghost','refresh-cw')
    const remove = button('Delete',action(async () => {
      if (!await ask('Delete ' + key.name + '?','It will be unlinked from ' + count + ' scripts. Revoke the token on GitHub separately.','Delete key',true)) return
      const next = structuredClone(db)
      next.vault.keys = vault.keys.filter(k => k.id !== key.id)
      for (const s of next.scripts) if (s.keyId === key.id) delete s.keyId
      await save(next)
      location.reload()
    }),'ghost danger','trash-2')
    row.append(icon('key-round'),info,edit,remove)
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
