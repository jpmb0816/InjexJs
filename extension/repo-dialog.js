import {metadata,patterns,headerMatches,sharesPatterns,wakeGroup} from './core.js'
import {tokenFor} from './vault.js'
import {scan,fetchScript,fileURL,fileKey,parallel,mergeImport} from './repositories.js'

export function repoDialog(db,save,previous) {
  const byId = id => document.getElementById(id)
  const dialog = byId('repoDialog'), form = byId('repoForm'), f = form.elements
  const files = byId('repoFiles'), status = byId('repoStatus')
  const submit = form.querySelector('.primary'), search = byId('repoScan')
  const controller = new AbortController(), {signal} = controller
  let choices = [], busy = false, commit
  form.reset()
  f.source.value = previous?.repo.name || ''
  f.branch.value = previous?.repo.branch || ''
  f.key.replaceChildren(new Option('Public / no key',''),...(db.vault?.keys || []).map(k => new Option(k.name,k.id)))
  f.key.value = previous?.keyId || ''
  f.group.replaceChildren(...db.groups.map(g => new Option(g.name,g.id)),new Option('Create group from repository',''))
  if (previous) f.group.value = previous.group
  f.group.onchange = () => {
    byId('repoSites').hidden = !!f.group.value
    const group = db.groups.find(g => g.id === f.group.value)
    const off = !!group && !sharesPatterns(group)
    f.urls.options[1].disabled = off
    if (off) f.urls.value = 'own'
  }
  f.group.onchange()
  function count() {
    const total = choices.filter(c => c.box.checked).length
    const available = choices.filter(c => !c.box.disabled).length
    f.all.checked = !!total && total === available
    f.all.indeterminate = !!total && total < available
    byId('repoCount').textContent = total + ' selected · ' + (choices.length-available) + ' already imported'
    submit.disabled = busy || !total
  }
  function reset() {
    choices = []
    files.replaceChildren()
    byId('repoPreview').hidden = true
    status.textContent = ''
    count()
  }
  function lock(value) {
    busy = value
    search.disabled = value
    for (const field of [f.source,f.branch,f.key,f.group,f.urls,f.sites,f.runNew,f.link,f.all]) field.disabled = value
    files.inert = value
    count()
  }
  reset()
  lock(false)
  for (const field of [f.source,f.branch,f.key]) field.oninput = reset
  f.all.onchange = () => {
    for (const {box} of choices) if (!box.disabled) box.checked = f.all.checked
    count()
  }
  dialog.onclose = () => controller.abort()
  byId('repoCancel').onclick = () => dialog.close()
  search.onclick = async () => {
    reset()
    lock(true)
    status.textContent = 'Reading the repository…'
    try {
      const {files:list,sha} = await scan(f.source.value,f.branch.value,await tokenFor(db.vault,f.key.value),signal)
      signal.throwIfAborted()
      commit = sha
      f.source.value = list[0].name
      f.branch.value = list[0].branch
      const existing = new Set(db.scripts.filter(s => s.repo).map(s => fileKey(s.repo)))
      choices = list.map(repo => {
        const label = document.createElement('label'), box = document.createElement('input')
        label.className = 'line'
        box.type = 'checkbox'
        box.disabled = existing.has(fileKey(repo))
        box.checked = !box.disabled
        box.onchange = count
        const linked = db.scripts.some(s => !s.repo && s.url === fileURL(repo))
        label.append(box,repo.path + (box.disabled ? ' · imported' : linked ? ' · link existing script' : ''))
        files.append(label)
        return {repo,box}
      })
      status.textContent = list.length + ' JavaScript files found'
      byId('repoPreview').hidden = false
    } catch(e) { if (!signal.aborted) status.textContent = e.message }
    finally { if (!signal.aborted) lock(false) }
  }
  form.onsubmit = async e => {
    e.preventDefault()
    if (submit.disabled) return
    lock(true)
    try {
      const next = structuredClone(db)
      let group = f.group.value
      if (!group) {
        group = crypto.randomUUID()
        next.groups.push({id:group,name:f.source.value,description:'',enabled:true,
          shared:!!f.sites.value.trim(),matches:f.sites.value.trim() ? patterns(f.sites.value) : []})
      }
      const target = next.groups.find(g => g.id === group)
      const canInherit = sharesPatterns(target) && target.matches.length > 0
      const keyId = f.key.value, token = await tokenFor(db.vault,keyId)
      const selected = choices.filter(c => c.box.checked)
      let done = 0
      const loading = () => { status.textContent = 'Downloading ' + done + ' of ' + selected.length }
      loading()
      const items = await parallel(selected,signal,async ({repo}) => {
        try {
          const data = await fetchScript({repo},token,signal,commit)
          const meta = metadata(data.code)
          const {matches} = headerMatches(data.code)
          const inherit = f.urls.value === 'group' || !matches.length
          done++
          loading()
          return {repo,url:fileURL(repo),keyId,...data,id:crypto.randomUUID(),group,inherit,matches,
            enabled:f.runNew.checked,ignore:false,custom:false,
            name:meta.name || repo.path.split('/').pop(),description:meta.description || ''}
        } catch(e) { throw Error(repo.path + ' — ' + e.message) }
      })
      const lost = canInherit ? [] : items.filter(item => item.inherit).map(item => item.repo.path)
      if (lost.length) throw Error((f.urls.value === 'group' ? 'Enter URL patterns for the new group.' :
        'No usable @match in ' + lost.join(', ') + '. ' + (f.group.value ? 'Add group URL patterns' : 'Enter URL patterns for the new group') + ' or deselect these files.'))
      if (f.runNew.checked) wakeGroup(next,target)
      mergeImport(next,items,f.link.checked)
      signal.throwIfAborted()
      status.textContent = 'Saving scripts…'
      await save(next,items.length + ' scripts imported or linked' + (f.runNew.checked ? '. Reload matching tabs.' : '. New scripts are off. Switch on the ones you want.'))
    } catch(e) { if (!signal.aborted) status.textContent = e.message }
    finally { if (!signal.aborted) lock(false) }
  }
  dialog.showModal()
  if (previous) search.click()
}
