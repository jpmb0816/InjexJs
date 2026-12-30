import {accepts,metadata,ordered,read,rules} from './core.js'

// Keep the original Script Injector record/index layout, scoped to the
// installed script and the actual origin supplied by Chrome.
let grants
export function invalidateGrants() { grants = undefined }

async function authorize(id,sender) {
  if (!sender.tab || sender.frameId !== 0 || typeof id !== 'string' || !/^[\w-]+$/.test(id))
    throw Error('Invalid script data request')
  const url = new URL(sender.url)
  grants ??= read().then(db => new Map(ordered(db)
    .filter(({script}) => metadata(script.code).storage === 'local')
    .map(({script,matches}) => [script.id,rules(matches)])))
  const scope = (await grants).get(id)
  if (!scope || sender.origin !== url.origin || !accepts(scope,url)) throw Error('Script storage unavailable here')
  return {scope,url}
}

function valid(key) {
  if (typeof key !== 'string' || !key || key.length > 1024 || key === '__proto__')
    throw Error('Invalid storage key')
  return key
}

async function notify(sender,id,keys,scope,url) {
  const tabs = await chrome.tabs.query({url:url.protocol + '//' + url.hostname + '/*'})
  for (const tab of tabs) {
    if (tab.id === sender.tab.id || !tab.url) continue
    const target = new URL(tab.url)
    if (target.origin !== url.origin || !accepts(scope,target)) continue
    chrome.tabs.sendMessage(tab.id,{type:'script-change',origin:url.origin,id,keys},{frameId:0}).catch(() => {})
  }
}

export async function scriptData({id,op,key,value},sender) {
  const {scope,url} = await authorize(id,sender)
  const ns = id + ':' + encodeURIComponent(url.origin)
  const prefix = 'sdata:' + ns + ':', indexKey = 'sidx:' + ns
  const local = chrome.storage.local
  if (op === 'get') {
    const name = prefix + valid(key)
    return (await local.get(name))[name] ?? null
  }
  if (op === 'getAll' && Array.isArray(key)) return readKeys(key)
  async function readKeys(keys) {
    const data = await local.get(keys.map(k => prefix + valid(k)))
    return Object.fromEntries(Object.entries(data).map(([k,v]) => [k.slice(prefix.length),v]))
  }
  const index = (await local.get(indexKey))[indexKey] ?? {}
  if (op === 'getAll') return readKeys(Object.keys(index))
  let keys
  if (op === 'remove') {
    await local.remove(prefix + valid(key))
    delete index[key]
    await local.set({[indexKey]:index})
    keys = [key]
  } else {
    if (op !== 'set' && op !== 'setMany') throw Error('Unknown storage operation')
    const records = op === 'set' ? {[valid(key)]:value} : value
    if (!records || typeof records !== 'object' || Array.isArray(records)) throw Error('Expected records')
    keys = Object.keys(records)
    const batch = {[indexKey]:index}
    for (const k of keys) {
      const item = records[k] ?? null
      batch[prefix + valid(k)] = item
      index[k] = {updated:Date.now(),size:JSON.stringify(item).length}
    }
    await local.set(batch)
  }
  notify(sender,id,keys,scope,url).catch(console.warn)
  return true
}
