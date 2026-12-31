export const template = `// ==UserScript==
// @name         New script
// @version      1.0.0
// @released     ${new Date().toISOString().slice(0,10)}
// @author       
// @homepageURL  
// @description  
// @match        https://example.com/*
// @run-at       document-idle
// @inject-into  page
// ==/UserScript==

console.log('Hello from InjexJs')
`

// Start a new script with the group's sites, one @match per line.
export const starter = matches => !matches?.length ? template :
  template.replace(/^\/\/ @match .*$/m,() => matches.map(m => '// @match        ' + m).join('\n'))

export function metadata(code) {
  const header = code.match(/^\s*\/\/\s*==UserScript==([^\0]*?)\/\/\s*==\/UserScript==/i)
  const data = {matches: []}
  for (const line of header?.[1].split(/\r?\n/) || []) {
    const field = line.match(/^\s*\/\/\s*@([\w-]+)\s+(.+?)\s*$/)
    if (!field) continue
    const key = field[1].toLowerCase()
    const value = field[2].trim()
    if (key === 'match' || key === 'include') data.matches.push(value)
    else if (key === 'run-at') data.runAt = value.toLowerCase().replaceAll('_','-')
    else if (key === 'inject-into') data.injectInto = value.toLowerCase()
    else if (key === 'storage') data.storage = value
    else if (key === 'depends') (data.depends ??= []).push(...value.split(/[,\s]+/).filter(Boolean))
    else if (key === 'id') data.id = value
    else if (['version','name','description','author','creator','released','date','homepageurl','license','changelog'].includes(key)) data[key] = value
  }
  return data
}

const understood = new Set(['match','include','run-at','inject-into','storage','depends','id','version','name','description',
  'author','creator','released','date','homepageurl','license','changelog',
  // Informational in other managers.
  'namespace','homepage','website','source','icon','iconurl','icon64','icon64url','supporturl','updateurl','downloadurl',
  'copyright','noframes','antifeature','tag','compatible','incompatible'])
// Header fields that would change behavior elsewhere but do nothing here.
export function ignoredHeaders(code) {
  const header = code.match(/^\s*\/\/\s*==UserScript==([^\0]*?)\/\/\s*==\/UserScript==/i)?.[1] || ''
  const found = new Set()
  for (const [,key,value] of header.matchAll(/^[ \t]*\/\/[ \t]*@([\w-]+)[ \t]*(.*?)\s*$/gm)) {
    const name = key.toLowerCase()
    if (!understood.has(name) && !(name === 'grant' && value === 'none')) found.add('@' + name)
  }
  return [...found]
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

const anySite = '*://*/*'

// Split /source/flags. The g and y flags only affect repeated searches, so drop them.
function regexParts(pattern) {
  const parts = pattern.match(/^\/(.+)\/([a-z]*)$/i)
  return parts && {source:parts[1],flags:parts[2].replace(/[dgy]/g,'')}
}

// Find the site a regex starts with, so Chrome only injects there.
// Anything ambiguous is checked on every site instead of being missed.
function regexScope(source) {
  let depth = 0, inClass = false
  for (let i = 0; i < source.length; i++) {
    const c = source[i]
    if (c === '\\') i++
    else if (inClass) inClass = c !== ']'
    else if (c === '[') inClass = true
    else if (c === '(') depth++
    else if (c === ')') depth--
    else if (c === '|' && !depth) return anySite
  }
  const start = source.match(/^\^http(s\??)?:(?:\\?\/){2}(\((?:\?:)?[^()|]*\\\.\)[?*+]?|\.[*+]\\\.|\[\^\\?\/\][*+]\\\.|\\w\+\\\.)?((?:[a-z0-9-]|\\[.-]|\.(?![*+?{]))+)(?:\\?\/|:)/i)
  const host = start?.[3].replaceAll('\\','').toLowerCase()
  if (!host || !/^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(host)) return anySite
  return (start[1] === 's' ? 'https' : start[1] ? '*' : 'http') + '://' + (start[2] ? '*.' : '') + host + '/*'
}

function normalize(input) {
  let line = input.trim()
  if (line.startsWith('/')) {
    const regex = regexParts(line)
    if (!regex) throw Error('Invalid regex ' + line + '. Write it between slashes, such as /^https:\\/\\/example\\.com\\/item\\/\\d+/')
    try { new RegExp(regex.source,regex.flags) }
    catch(e) { throw Error('Invalid regex ' + line + '. ' + e.message) }
    return '/' + regex.source + '/' + regex.flags
  }
  if (line === '<all_urls>') return anySite
  line = line.replace(/^http\*:/i,'*:')
  if (!line.includes('://')) line = '*://' + line
  const parsed = line.match(/^(\*|https?):\/\/([^/]+)(\/[^\s#]*)?$/i)
  const host = parsed?.[2].toLowerCase()
  if (!host || !(host === '*' || /^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(host)))
    throw Error('Invalid site pattern ' + input.trim() + '. Put one pattern on each line, such as *.example.com or https://example.com/path/*')
  return parsed[1].toLowerCase() + '://' + host + (parsed[3] || '/*')
}

// Sort lines into usable patterns and rejected text without throwing.
export function usable(lines) {
  const matches = new Set(), invalid = []
  for (const line of lines) if (line.trim()) {
    try { matches.add(normalize(line)) } catch { invalid.push(line.trim()) }
  }
  return {matches:[...matches],invalid}
}

export function patterns(text) {
  const result = new Set(text.split(/\r?\n/).filter(x => x.trim()).map(normalize))
  if (!result.size) throw Error('Enter at least one URL pattern.')
  return [...result]
}

export const headerMatches = code => usable(metadata(code).matches)
const same = (a,b) => a.join('\n') === b.join('\n')

// The script's own list. Fall back to @match for entries saved without one.
export function ownMatches(script) {
  const {matches} = usable(script.matches || [])
  return matches.length ? matches : headerMatches(script.code || '').matches
}
// True until someone replaces the @match list by hand.
export const followsHeader = script => same(ownMatches(script),headerMatches(script.code || '').matches)

// A group can switch its shared patterns off, so every member uses its own list.
export const sharesPatterns = group => group.shared !== false
export const usesOwn = (group,script) => !script.inherit || !sharesPatterns(group)
export function targets(group,script) {
  return usesOwn(group,script) ? ownMatches(script) : group.matches
}

const members = (db,group) => db.scripts.filter(s => s.group === group.id)
// The group switch controls every member.
export function switchGroup(db,group,on) {
  group.enabled = on
  for (const s of members(db,group)) s.enabled = on
}
// Turn a paused group on without starting members that were not running.
export function wakeGroup(db,group) {
  if (group.enabled) return
  switchGroup(db,group,false)
  group.enabled = true
}
export function switchScript(db,script,on) {
  const group = db.groups.find(g => g.id === script.group)
  if (on) wakeGroup(db,group)
  script.enabled = on
  if (!on && !members(db,group).some(s => s.enabled)) group.enabled = false
}
// Swap a group with its neighbor in the injection order.
export function moveGroup(db,group,step) {
  const i = db.groups.indexOf(group), other = db.groups[i+step]
  if (other) [db.groups[i],db.groups[i+step]] = [other,group]
}
export function removeGroup(db,group) {
  db.scripts = db.scripts.filter(s => s.group !== group.id)
  db.groups = db.groups.filter(g => g !== group)
}

export const runTimes = ['document-start','document-body','document-end','document-idle']
export const worlds = ['page','content','auto']
// A choice saved in the editor wins over the header. Unknown values use the default.
export function runSettings(script) {
  const meta = metadata(script.code || '')
  const pick = (allowed,fallback,...values) => values.find(v => allowed.includes(v)) || fallback
  return {
    runAt:pick(runTimes,'document-idle',script.runAt,meta.runAt),
    injectInto:pick(worlds,'page',script.injectInto,meta.injectInto)
  }
}

// Compile patterns once for both preview and injection. Paths include the query, never the fragment.
export function rules(matches) {
  return matches.map(pattern => {
    const regex = pattern.startsWith('/') && regexParts(pattern)
    const [,scheme,host,path] = (regex ? regexScope(regex.source) : pattern).match(/^([^:]+):\/\/([^/]+)(\/.*)$/)
    const wildcard = host.startsWith('*.')
    const rule = [scheme,wildcard ? host.slice(2) : host,wildcard,path]
    return regex ? [...rule,regex.source,regex.flags] : rule
  })
}

// Serialized into the MAIN world. Use primitive comparisons so page code cannot
// change the outcome by replacing Array.some or String methods. A regex rule needs
// RegExp, so its site is still checked with primitives first.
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
    if (rule[4] !== undefined) {
      if (new RegExp(rule[4],rule[5]).exec(protocol + '//' + location.host + value) !== null) return true
      continue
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
    .map(script => ({script,group,matches:targets(group,script)}))
    .filter(entry => entry.matches.length))
}

export const phase = script => runTimes.indexOf(runSettings(script).runAt)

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

// Serialized for document-body. Chrome has no matching stage of its own.
function whenBody(run) {
  if (document.body) return run()
  const observer = new MutationObserver(() => {
    if (!document.body) return
    observer.disconnect()
    run()
  })
  observer.observe(document,{childList:true,subtree:true})
}

export function registrations(db) {
  // Chrome needs one registration per stage and world. Each keeps the library order.
  const batches = new Map()
  for (const {script,matches} of ordered(db)) {
    const {runAt,injectInto} = runSettings(script)
    const stage = runAt === 'document-body' ? 'document_start' : runAt.replace('-','_')
    const world = injectInto === 'content' ? 'USER_SCRIPT' : 'MAIN'
    const id = 'injex-' + stage + '-' + world.toLowerCase()
    if (!batches.has(id)) batches.set(id,{id,matches:new Set(),js:[],runAt:stage,world})
    const batch = batches.get(id)
    const compiled = rules(matches)
    for (const [scheme,host,wildcard,path,regex] of compiled)
      batch.matches.add(scheme + '://' + (wildcard ? '*.' : '') + host + (regex === undefined ? path : '/*'))
    const run = metadata(script.code).storage === 'local'
      ? '(function(injector){\n' + script.code + '\n}).call(window,(' + localInjector + ')(' + JSON.stringify(script.id) + '));'
      : '(function(){\n' + script.code + '\n}).call(window);'
    batch.js.push({code:'if ((' + accepts.toString() + ')(' + JSON.stringify(compiled) + ',window.location)) {\n' +
      (runAt === 'document-body' ? '(' + whenBody + ')(function(){\n' + run + '\n});' : run) + '\n}'})
  }
  return [...batches.values()].map(batch => ({...batch,matches:[...batch.matches]}))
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
