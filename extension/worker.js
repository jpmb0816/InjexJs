import {read, registrations} from './core.js'

async function sync(db) {
  let existing
  try { existing = await chrome.userScripts.getScripts() }
  catch { throw Error('Enable Allow User Scripts in extension details, then reopen InjexJs.') }
  const desired = registrations(db)
  const old = new Map(existing.map(s => [s.id,s]))
  const remove = existing.filter(s => !desired.some(d => d.id === s.id)).map(s => s.id)
  const add = desired.filter(s => !old.has(s.id))
  const change = desired.filter(s => {
    const previous = old.get(s.id)
    return previous && (previous.js.length !== s.js.length || previous.js.some((part,i) => part.code !== s.js[i].code) ||
      previous.matches.join('\n') !== s.matches.join('\n') ||
      previous.world !== s.world || previous.runAt !== s.runAt)
  })
  if (remove.length) await chrome.userScripts.unregister({ids:remove})
  if (add.length) await chrome.userScripts.register(add)
  if (change.length) await chrome.userScripts.update(change)
}

async function handle(next) {
  const current = await read()
  if (!next) return sync(current)
  if (next.revision !== current.revision) throw Error('Library changed elsewhere. Reload before saving.')
  if (next.scripts.some(s => s.token)) throw Error('Open Settings to encrypt or remove legacy tokens before saving.')
  for (const s of next.scripts) delete s.token
  next.revision++
  try {
    const unchanged = JSON.stringify(registrations(current)) === JSON.stringify(registrations(next))
    if (!unchanged) await sync(next)
    await chrome.storage.local.setAccessLevel?.({accessLevel:'TRUSTED_CONTEXTS'})
    await chrome.storage.local.set({library:next})
  } catch (error) {
    await sync(current).catch(() => {})
    throw error
  }
}

let queue = Promise.resolve()
function enqueue(next) {
  const job = queue.then(() => handle(next))
  queue = job.catch(() => {})
  return job
}

chrome.runtime.onInstalled.addListener(() => enqueue())
chrome.runtime.onStartup.addListener(() => enqueue())
chrome.runtime.onMessage.addListener(({library}, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return
  enqueue(library).then(() => reply({ok:true}), error => reply({error:error.message}))
  return true
})
