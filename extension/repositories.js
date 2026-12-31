import {metadata,download,newer,withHistory,headerMatches,followsHeader} from './core.js'

export function repoName(input) {
  const name = input.trim().replace(/^https:\/\/github\.com\//i,'').replace(/\/+$/,'').replace(/\.git$/i,'')
  if (!/^[\w-]+\/[\w.-]+$/.test(name) || /^\.+$/.test(name.split('/')[1]))
    throw Error('Enter owner/repository or a GitHub repository URL.')
  return name
}

const encoded = path => path.split('/').map(encodeURIComponent).join('/')
const api = name => 'https://api.github.com/repos/' + repoName(name)
export const repoKey = repo => repo.name.toLowerCase() + '@' + repo.branch
export const fileKey = repo => JSON.stringify([repoKey(repo),repo.path])
export const fileURL = ({name,branch,path}) =>
  'https://raw.githubusercontent.com/' + name + '/' + encoded(branch) + '/' + encoded(path)

async function request(url,token,signal,raw=false) {
  const headers = {Accept:raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json'}
  if (token) {
    if (new URL(url).origin !== 'https://api.github.com') throw Error('Invalid GitHub API address.')
    headers.Authorization = 'Bearer ' + token
  }
  const timeout = AbortSignal.timeout(30000)
  const res = await fetch(url,{headers,credentials:'omit',redirect:'error',cache:'no-store',
    signal:signal ? AbortSignal.any([signal,timeout]) : timeout})
  if (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0')
    throw Error('GitHub rate limit reached. Select a saved key or try later.')
  if ([401,403,404].includes(res.status))
    throw Error('Check repository, branch, file and GitHub key access (HTTP ' + res.status + ').')
  if (!res.ok) throw Error('GitHub request failed (HTTP ' + res.status + ').')
  return raw ? res.text() : res.json()
}

export async function scan(input,ref,token,signal) {
  const name = repoName(input)
  const branch = ref.trim() || (await request(api(name),token,signal)).default_branch
  if (!branch || branch.split('/').some(s => !s || s === '.' || s === '..')) throw Error('Invalid branch.')
  const {sha,commit} = await request(api(name)+'/commits/'+encodeURIComponent(branch),token,signal)
  const tree = await request(api(name)+'/git/trees/'+(commit?.tree?.sha || sha)+'?recursive=1',token,signal)
  if (tree.truncated) throw Error('GitHub returned an incomplete file list. Use a smaller repository.')
  const files = tree.tree.filter(f => f.type === 'blob' && f.mode !== '120000' && /\.js$/i.test(f.path))
    .map(f => ({name,branch,path:f.path}))
  if (!files.length) throw Error('No JavaScript files found on this branch.')
  return {files,sha}
}

async function hash(code) {
  const data = new TextEncoder().encode(code)
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),n => n.toString(16).padStart(2,'0')).join('')
}

export async function fetchScript(script,token,signal,commit) {
  if (script.token) throw Error('Encrypt legacy keys in Settings.')
  if (!script.repo) {
    const code = await download(script.url,token,signal)
    return {code,version:metadata(code).version}
  }
  const {name,path,branch} = script.repo
  const ref = commit || branch
  const url = token || ref.includes('/') ? api(name) + '/contents/' + encoded(path) + '?ref=' + encodeURIComponent(ref)
    : fileURL({name,path,branch:ref})
  const code = (await request(url,token,signal,true)).replace(/\r\n?/g,'\n')
  if (!code.trim() || /^\s*</.test(code)) throw Error('Expected a JavaScript file.')
  const version = metadata(code).version || ''
  return {code,version,sourceHash:await hash(code)}
}

export function available(old,next) {
  if (!old.repo) return newer(next.version,old.version)
  if (/^v?\d+(\.\d+)*$/i.test(old.version)) {
    if (!/^v?\d+(\.\d+)*$/i.test(next.version)) throw Error('Numeric @version is missing.')
    return newer(next.version,old.version)
  }
  return next.sourceHash !== old.sourceHash
}

export function installUpdate(old,next,own = !old.inherit) {
  const before = metadata(old.code), after = metadata(next.code)
  if (before.storage === 'local' && after.storage !== 'local')
    throw Error('Local storage support removed upstream. Review individually.')
  // Follow a changed @match, but never widen where a script runs without a review.
  const {matches} = headerMatches(next.code)
  const moved = followsHeader(old) && matches.length && matches.join('\n') !== headerMatches(old.code).matches.join('\n')
  if (moved && own) throw Error('Its @match lines changed. Use Check, then Review to approve the new sites.')
  return withHistory(old,{...old,...next,custom:false,...(moved ? {matches} : {}),
    name:old.name === before.name && after.name ? after.name : old.name,
    description:old.description === (before.description || '') ? after.description || '' : old.description
  },'Before repository update')
}

// Keep the scan order for unrelated files. Place selected dependencies first.
export function dependencyOrder(scripts) {
  const byId = new Map(), visiting = new Set(), done = new Set(), sorted = []
  for (const s of scripts) {
    const id = metadata(s.code).id
    if (id) byId.set(id,s)
  }
  function visit(s) {
    if (done.has(s)) return
    if (visiting.has(s)) throw Error('Circular @depends in ' + s.name)
    visiting.add(s)
    for (const id of metadata(s.code).depends || []) if (byId.has(id)) visit(byId.get(id))
    visiting.delete(s)
    sorted.push(s)
    done.add(s)
  }
  scripts.forEach(visit)
  return sorted
}

export function mergeImport(db,items,linkLocal) {
  const added = []
  for (const item of dependencyOrder(items)) {
    const id = metadata(item.code).id
    const old = db.scripts.find(s => !s.repo && s.url === item.url) ||
      (linkLocal && id && db.scripts.find(s => s.group === item.group && !s.url && metadata(s.code).id === id))
    if (!old) added.push(item)
    else Object.assign(old,{url:item.url,repo:item.repo,keyId:item.keyId || old.keyId || '',
      sourceHash:item.sourceHash,custom:!!old.custom || old.code !== item.code})
  }
  db.scripts.push(...added)
}

export async function parallel(items,signal,task) {
  let cursor = 0, failure
  const results = []
  async function run() {
    while (!signal.aborted && !failure && cursor < items.length) {
      const i = cursor++
      try { results[i] = await task(items[i]) }
      catch(e) { failure = e }
    }
  }
  await Promise.all(Array.from({length:Math.min(4,items.length)},run))
  signal.throwIfAborted()
  if (failure) throw failure
  return results
}
