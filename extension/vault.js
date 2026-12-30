const encoder = new TextEncoder()
const bytes = n => crypto.getRandomValues(new Uint8Array(n))
const encode = data => btoa(String.fromCharCode(...new Uint8Array(data)))
const decode = str => Uint8Array.from(atob(str), c => c.charCodeAt(0))
const sessionName = 'injectorVault'

async function derive(pass, salt) {
  const base = await crypto.subtle.importKey('raw',encoder.encode(pass),'PBKDF2',false,['deriveBits'])
  return encode(await crypto.subtle.deriveBits({
    name:'PBKDF2',salt:decode(salt),hash:'SHA-256',iterations:600000
  },base,256))
}

async function aes(secret) {
  return crypto.subtle.importKey('raw',decode(secret),'AES-GCM',false,['encrypt','decrypt'])
}
// Keep the v1 authentication prefix stable so existing vaults still open.
function params(iv,id) {
  return {name:'AES-GCM',iv:decode(iv),additionalData:encoder.encode('injector-lite/v1/' + id)}
}
async function seal(key,id,text) {
  const iv = encode(bytes(12))
  const data = encode(await crypto.subtle.encrypt(params(iv,id),key,encoder.encode(text)))
  return {iv,data}
}
async function unseal(key,id,entry) {
  const raw = await crypto.subtle.decrypt(params(entry.iv,id),key,decode(entry.data))
  return new TextDecoder().decode(raw)
}
export async function create(pass) {
  if (pass.trim().length < 12) throw Error('Use a passphrase of at least 12 characters.')
  const salt = encode(bytes(16))
  const secret = await derive(pass,salt)
  const check = await seal(await aes(secret),'check','InjexJs')
  return {vault:{salt,check,keys:[]},secret}
}
export async function remember(vault,secret) {
  await chrome.storage.session.set({[sessionName]:{salt:vault.salt,secret}})
}
export async function unlock(vault,pass) {
  const secret = await derive(pass,vault.salt)
  try { await unseal(await aes(secret),'check',vault.check) }
  catch { throw Error('Incorrect passphrase or damaged vault.') }
  await remember(vault,secret)
}
export const lock = () => chrome.storage.session.remove(sessionName)
export async function session(vault) {
  const saved = (await chrome.storage.session.get(sessionName))[sessionName]
  return saved && saved.salt === vault?.salt ? saved.secret : null
}
async function keyFor(vault,secret) {
  const current = secret || await session(vault)
  if (!current) throw Error('Unlock GitHub keys in Settings first.')
  return aes(current)
}
export async function storeKey(vault,name,token,id = crypto.randomUUID(),secret) {
  name = name.trim()
  token = token.trim()
  if (!name || !token || /\s/.test(token)) throw Error('Provide a name and a valid token.')
  if (name.includes(token)) throw Error('Use a label that does not contain the token.')
  if (vault.keys.some(k => k.id !== id && k.name.toLowerCase() === name.toLowerCase()))
    throw Error('Choose a different key name.')
  const encrypted = await seal(await keyFor(vault,secret),id,token)
  vault.keys = [...vault.keys.filter(k => k.id !== id),{id,name,...encrypted}]
  return id
}
export async function tokenFor(vault,id) {
  if (!id) return ''
  const entry = vault?.keys.find(k => k.id === id)
  if (!entry) throw Error('Select an existing GitHub key.')
  return unseal(await keyFor(vault),id,entry)
}
export async function migrate(db,pass) {
  const {vault,secret} = await create(pass)
  const ids = new Map()
  for (const s of db.scripts) {
    if (s.token) {
      if (!ids.has(s.token)) {
        const id = await storeKey(vault,'Imported key ' + (ids.size + 1),s.token,undefined,secret)
        ids.set(s.token,id)
      }
      s.keyId = ids.get(s.token)
    }
    delete s.token
  }
  db.vault = vault
  return secret
}
