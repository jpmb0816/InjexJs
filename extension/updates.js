import {metadata,headerMatches,followsHeader} from './core.js'
import {available,installUpdate} from './repositories.js'

// Updates that were found stay here until they are accepted or denied. Each record
// holds the downloaded code, so what gets installed is exactly what was shown.
const key = 'updates'
export const loadUpdates = async () => (await chrome.storage.local.get(key))[key] ?? {}
export function editUpdates(edit) {
  // The popup and library can both be open.
  return navigator.locks.request('injex-updates',async () => {
    const all = await loadUpdates(), before = JSON.stringify(all)
    edit(all)
    if (JSON.stringify(all) !== before) await chrome.storage.local.set({[key]:all})
    return all
  })
}
const same = (a,b) => a.version || b.version ? a.version === b.version : a.sourceHash === b.sourceHash
// Checking again keeps a denied version denied. A newer one asks again.
export function remember(all,id,next) {
  const old = all[id]
  all[id] = {...next,found:old && same(old,next) ? old.found : Date.now(),denied:!!old?.denied && same(old,next)}
}
export function current(script,next) {
  try { return !!next && !!script && !script.ignore && available(script,next) } catch { return false }
}
// Drop records for scripts that were updated, deleted or ignored since.
export function prune(all,scripts) {
  const byId = new Map(scripts.map(s => [s.id,s]))
  for (const id of Object.keys(all)) if (!current(byId.get(id),all[id])) delete all[id]
}
export const versions = (script,next) => script.version || next.version ?
  (script.version || 'No version') + ' → ' + (next.version || 'No version') : 'New content'

// Why an update cannot be accepted without reading it first, or an empty string.
export function needsReview(script,next,own) {
  try { installUpdate(script,next,own); return '' } catch(e) { return e.message }
}
export function details(script,next,own) {
  const meta = metadata(next.code), lines = code => code.trimEnd().split('\n').length
  const sites = headerMatches(next.code).matches, moved = followsHeader(script) && sites.join() !== headerMatches(script.code).matches.join()
  const review = needsReview(script,next,own)
  return [
    ['Installed',script.version || 'No version'],
    ['New',next.version || 'No version'],
    ['What changed',meta.changelog || 'The author did not say. Select Review to see the code.'],
    ['Released',meta.released || meta.date],
    ['Author',meta.author || meta.creator],
    ['Size',lines(script.code) + ' → ' + lines(next.code) + ' lines'],
    ['Runs on',moved && sites.join('\n')],
    ['Your edits',script.custom && 'You edited this script. Accepting replaces your code and keeps a copy in Versions.'],
    ['Needs review',review],
    ['Found',new Date(next.found).toLocaleString()]
  ].filter(row => row[1])
}
