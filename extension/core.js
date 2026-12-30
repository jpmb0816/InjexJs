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

export async function download(url,token = '') {
  const source = sourceURL(url)
  const authenticated = github(source) && !!token
  const response = await fetch(authenticated ? contentsURL(source) : source, {
    headers:authenticated ? {Authorization:'Bearer ' + token, Accept:'application/vnd.github.raw+json'} : {},
    credentials:'omit', cache:'no-store', redirect:'error', signal:AbortSignal.timeout(15000)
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

export function registrations(db) {
  const items = []
  for (const script of db.scripts) {
    const group = db.groups.find(g => g.id === script.group)
    if (!group || !script.enabled || !group.enabled) continue
    items.push({
      id:script.id, matches:script.inherit ? group.matches : script.matches,
      js:[{code:'(function(){\n' + script.code + '\n}).call(window)'}],
      runAt:'document_idle', world:'MAIN'
    })
  }
  return items
}

export async function read() {
  return (await chrome.storage.local.get('library')).library ??
    {groups:[], scripts:[], revision:0, onOpen:true}
}
