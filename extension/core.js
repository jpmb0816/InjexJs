export const template = `// ==UserScript==
// @name         New script
// @version      1.0.0
// @released     ${new Date().toISOString().slice(0,10)}
// @author       
// @homepageURL  
// @description  
// @match        https://example.com/*
// ==/UserScript==

console.log('Hello from InjexJs')
`

export function metadata(code) {
  const header = code.match(/^\s*\/\/\s*==UserScript==([^\0]*?)\/\/\s*==\/UserScript==/i)
  const data = {matches: []}
  for (const line of header?.[1].split(/\r?\n/) || []) {
    const field = line.match(/^\s*\/\/\s*@([\w-]+)\s+(.+?)\s*$/)
    if (!field) continue
    const key = field[1].toLowerCase()
    const value = field[2].trim()
    if (key === 'match') data.matches.push(value)
    else if (key === 'storage') data.storage = value
    else if (key === 'depends') (data.depends ??= []).push(...value.split(/[,\s]+/).filter(Boolean))
    else if (key === 'id') data.id = value
    else if (['version','name','description','author','creator','released','date','homepageurl','license','changelog'].includes(key)) data[key] = value
  }
  return data
}

export function version(value) {
  if (!/^v?\d+(\.\d+)*$/i.test(value || '')) throw Error('Use a numeric @version such as 2 or 1.2.0.')
  return value.replace(/^v/i,'').split('.').map(BigInt)
}

export function newer(next, current) {
  const a = version(next), b = version(current)
  for (let i = 0; i < Math.max(a.length,b.length); i++) {
    const delta = (a[i] ?? 0n) - (b[i] ?? 0n)
    if (delta) return delta > 0n
  }
  return false
}

export function sourceURL(input) {
  const url = new URL(input)
  if (url.protocol !== 'https:' || url.username || url.password || url.port)
    throw Error('Use an HTTPS script link without embedded credentials.')
  url.hash = ''
  if (github(url.href)) url.search = ''
  if (['github.com','www.github.com'].includes(url.hostname)) {
    const [,owner,repo,type,...path] = url.pathname.split('/')
    if (!owner || !repo || !['blob','raw'].includes(type) || path.length < 2)
      throw Error('Open the script file on GitHub and copy its link.')
    return 'https://raw.githubusercontent.com/' + [owner,repo,...path].join('/')
  }
  return url.href
}

export const github = url => !!url && new URL(url).hostname === 'raw.githubusercontent.com'

function contentsURL(raw) {
  const [,owner,repo,...parts] = new URL(raw).pathname.split('/')
  if (parts[0] === 'refs' && ['heads','tags'].includes(parts[1])) parts.splice(0,2)
  const ref = parts.shift()
  if (!owner || !repo || !ref || !parts.length || parts.includes(''))
    throw Error('Use a GitHub file link including the branch and file path.')
  const api = new URL('https://api.github.com')
  api.pathname = '/repos/' + owner + '/' + repo + '/contents/' + parts.join('/')
  api.searchParams.set('ref',decodeURIComponent(ref))
  return api.href
}

export async function download(url,token = '',signal) {
  const source = sourceURL(url)
  const authenticated = github(source) && !!token
  const response = await fetch(authenticated ? contentsURL(source) : source, {
    headers:authenticated ? {Authorization:'Bearer ' + token, Accept:'application/vnd.github.raw+json'} : {},
    credentials:'omit', cache:'no-store', redirect:'error', signal:signal ? AbortSignal.any([signal,AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000)
  })
  if (github(source) && [401,403,404].includes(response.status)) {
    if (response.status === 401) throw Error('GitHub rejected the token. Replace it and try again.')
    if (response.status === 403) throw Error('GitHub denied access. Check repository permissions and API rate limits.')
    throw Error('GitHub file unavailable. Check the link and branch. Private files require a token with Contents read access.')
  }
  if (!response.ok) throw Error('Download failed (HTTP ' + response.status + ').')
  const code = await response.text()
  if (!code.trim() || /^\s*</.test(code)) throw Error('Expected JavaScript. Check the file link.')
  if (github(source)) version(metadata(code).version)
  return code
}

export function patterns(text) {
  const result = new Set()
  for (let line of text.split(/\r?\n/).map(x => x.trim()).filter(Boolean)) {
    if (!line.includes('://')) line = '*://' + line
    const parsed = line.match(/^(\*|https?):\/\/([^/]+)(\/[^\s#]*)?$/i)
    const host = parsed?.[2].toLowerCase()
    if (!host || !(host === '*' || /^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(host)))
      throw Error('Invalid site pattern ' + line + '. Try *.example.com or https://example.com/path/*')
    result.add(parsed[1].toLowerCase() + '://' + host + (parsed[3] || '/*'))
  }
  if (!result.size) throw Error('Enter at least one URL pattern.')
  return [...result]
}

export function targets(group,script) {
  return script.inherit ? group.matches : script.matches
}

// Compile patterns once for both preview and injection. Paths include the query, never the fragment.
export function rules(matches) {
  return matches.map(pattern => {
    const [,scheme,host,path] = pattern.match(/^([^:]+):\/\/([^/]+)(\/.*)$/)
    const wildcard = host.startsWith('*.')
    return [scheme,wildcard ? host.slice(2) : host,wildcard,path]
  })
}

// Serialized into the MAIN world. Use primitive comparisons so page code cannot
// change the outcome by replacing Array.some, RegExp or String methods.
export function accepts(compiled, location) {
  const {protocol,hostname,pathname,search} = location
  if (protocol !== 'http:' && protocol !== 'https:') return false
  const value = pathname + search
  for (let i = 0; i < compiled.length; i++) {
    const rule = compiled[i], scheme = rule[0], host = rule[1], path = rule[3]
    if (scheme !== '*' && scheme + ':' !== protocol) continue
    if (host !== '*' && hostname !== host) {
      const start = hostname.length - host.length
      if (!rule[2] || start <= 0 || hostname[start-1] !== '.') continue
      let j = 0
      while (j < host.length && hostname[start+j] === host[j]) j++
      if (j !== host.length) continue
    }
    // Only * is special. Retry from the last star as it consumes more text.
    let p = 0, v = 0, star = -1, consumed = 0
    while (v < value.length) {
      if (path[p] === '*') {
        star = p++
        consumed = v
      } else if (path[p] === value[v]) {
        p++
        v++
      } else if (star !== -1) {
        p = star + 1
        v = ++consumed
      } else break
    }
    while (path[p] === '*') p++
    if (v === value.length && p === path.length) return true
  }
  return false
}

export function ordered(db) {
  return db.groups.flatMap(group => db.scripts
    .filter(script => script.group === group.id && script.enabled && group.enabled)
    .map(script => ({script,group,matches:targets(group,script)})))
}

// Serialized with each opted-in script. MAIN world data is visible to the matched site.
function localInjector(id) {
  const pending = new Map(), listeners = new Set(), batches = new Set()
  window.addEventListener('message', e => {
    const m = e.data
    if (e.source !== window || e.origin !== location.origin || m?.injexReply !== id) return
    if (Array.isArray(m.changed)) {
      for (const fn of batches) fn(m.changed)
      for (const key of m.changed) for (const fn of listeners) fn(key)
    } else pending.get(m.request)?.(m)
  })
  function call(op, key, value) {
    return new Promise((resolve,reject) => {
      const request = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
      const timer = setTimeout(() => {
        pending.delete(request)
        reject(Error('InjexJs storage timed out. Reload the tab.'))
      },30000)
      pending.set(request, m => {
        clearTimeout(timer)
        pending.delete(request)
        if (m.error) reject(Error(m.error))
        else resolve(m.result)
      })
      window.postMessage({injexStorage:id,request,op,key,value}, location.origin)
    })
  }
  return {storage:{
    get:key => call('get',key),
    getAll:keys => call('getAll',keys),
    set:(key,value) => call('set',key,value),
    setMany:values => call('setMany',null,values),
    remove:key => call('remove',key),
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    onChanges(fn) { batches.add(fn); return () => batches.delete(fn) }
  }}
}

export function registrations(db) {
  const entries = ordered(db)
  if (!entries.length) return []
  // A single ordered list avoids relying on registration order across separate Chrome calls.
  const matches = [...new Set(entries.flatMap(entry => entry.matches))]
  const js = entries.map(({script,matches}) => ({
    code:'if ((' + accepts.toString() + ')(' + JSON.stringify(rules(matches)) +
      ',window.location)) {\n' + (metadata(script.code).storage === 'local'
        ? '(function(injector){\n' + script.code + '\n}).call(window,(' + localInjector + ')(' + JSON.stringify(script.id) + '));'
        : '(function(){\n' + script.code + '\n}).call(window);') + '\n}'
  }))
  return [{id:'injex-ordered',matches,js,runAt:'document_idle',world:'MAIN'}]
}

export function snapshot(script,label) {
  return {id:crypto.randomUUID(),savedAt:Date.now(),label,
    code:script.code,version:script.version,custom:!!script.custom,sourceHash:script.sourceHash}
}

export function withHistory(old,item,reason) {
  if (!old) return item
  const history = old.history || []
  const changed = old.code !== item.code || old.version !== item.version || !!old.custom !== !!item.custom
  return {...item,history:changed ? [snapshot(old,reason),...history] : history}
}

export function restore(script,backup) {
  const {code,version,custom,sourceHash} = backup
  return withHistory(script,{...script,code,version,custom,sourceHash},'Before restore')
}

export async function read() {
  return (await chrome.storage.local.get('library')).library ??
    {groups:[], scripts:[], revision:0, onOpen:true}
}
