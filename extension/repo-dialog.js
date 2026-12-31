import {metadata,patterns,headerMatches,sharesPatterns,wakeGroup} from './core.js'
import {tokenFor,session,create,remember,unlock,storeKey} from './vault.js'
import {setLabel} from './ui.js'
import {scan,fetchScript,fileURL,fileKey,parallel,mergeImport} from './repositories.js'

// Build tools and tests rarely belong on a web page. List them unselected.
const tooling = path => /(^|\/)(node_modules|vendor|tests?|__tests__|_?dev|dist|build|\.github)\/|\.(test|spec|config|min)\.js$/i.test(path)

export function repoDialog(db,save,send,previous) {
  const byId = id => document.getElementById(id)
  const dialog = byId('repoDialog'), form = byId('repoForm'), f = form.elements
  const files = byId('repoFiles'), status = byId('repoStatus')
  const submit = byId('repoImport'), search = byId('repoScan'), back = byId('repoBack')
  const controller = new AbortController(), {signal} = controller
  let choices = [], busy = false, commit
  form.reset()
  f.source.value = previous?.repo.name || ''
  f.branch.value = previous?.repo.branch || ''
  f.private.checked = !!previous?.keyId
  let step = 1
  function show(next) {
    step = next
    for (const part of form.querySelectorAll('[data-step]')) part.hidden = +part.dataset.step !== step
    form.querySelectorAll('.steps li').forEach((li,i) => li.ariaCurrent = i+1 === step ? 'step' : null)
    search.hidden = step !== 1
    submit.hidden = back.hidden = step !== 2
    dialog.scrollTop = 0
  }
  function say(text,bad = false) {
    status.textContent = text
    status.classList.toggle('danger',bad)
  }
  // Create, unlock or extend the key vault without leaving the import.
  function keyList(selected) {
    f.key.replaceChildren(...(db.vault?.keys || []).map(k => new Option(k.name,k.id)),new Option('Add a new key…',''))
    f.key.value = selected ?? db.vault?.keys[0]?.id ?? ''
  }
  async function paintKey() {
    const active = !!await session(db.vault), locked = !!db.vault && !active
    byId('keyBox').hidden = !f.private.checked
    byId('keyPick').hidden = !active || !db.vault.keys.length
    byId('keyNew').hidden = locked || !!f.key.value
    byId('keyPass').hidden = byId('passHint').hidden = active
    byId('keyPass').querySelector('span').textContent = locked ? 'Your InjexJs passphrase' : 'Choose a passphrase · at least 12 characters'
    byId('passHint').textContent = locked ? 'Your saved keys are locked. This is the passphrase you chose when you saved your first key.' :
      'It encrypts your keys on this computer. Chrome asks for it after a restart. It cannot be recovered, so keep it in a password manager.'
    byId('keySave').hidden = active && !!f.key.value
    setLabel(byId('keySave'),locked ? 'Unlock' : 'Save key')
    const owner = f.source.value.trim().replace(/^https:\/\/github\.com\//i,'').split('/')[0]
    byId('tokenLink').href = 'https://github.com/settings/personal-access-tokens/new?name=InjexJs&contents=read' +
      (/^[\w-]+$/.test(owner) ? '&target_name=' + owner : '')
  }
  byId('keySave').onclick = async () => {
    byId('keySave').disabled = true
    say('')
    try {
      if (db.vault && !await session(db.vault)) {
        await unlock(db.vault,f.pass.value)
        keyList()
      } else {
        const next = structuredClone(db)
        let secret
        if (!next.vault) ({vault:next.vault,secret} = await create(f.pass.value))
        const id = await storeKey(next.vault,f.keyName.value.trim() || 'My GitHub',f.token.value,undefined,secret)
        await send(next)
        if (secret) await remember(next.vault,secret)
        db.vault = next.vault
        db.revision++
        keyList(id)
        say('Key saved. Select Find scripts to continue.')
      }
      f.pass.value = f.token.value = ''
      await paintKey()
    } catch(e) { say(e.message,true) }
    finally { byId('keySave').disabled = false }
  }
  keyList(previous?.keyId)
  f.private.onchange = paintKey
  paintKey()
  show(1)
  f.group.replaceChildren(...db.groups.map(g => new Option(g.name,g.id)),new Option('A new group',''))
  f.group.value = previous?.group || ''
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
    say('')
    count()
  }
  function lock(value) {
    busy = value
    search.disabled = value
    for (const field of [f.source,f.branch,f.private,f.key,f.group,f.urls,f.sites,f.runNew,f.link,f.all]) field.disabled = value
    files.inert = value
    count()
  }
  reset()
  lock(false)
  for (const field of [f.source,f.branch,f.key]) field.oninput = () => { reset(); paintKey() }
  f.all.onchange = () => {
    for (const {box} of choices) if (!box.disabled) box.checked = f.all.checked
    count()
  }
  dialog.onclose = () => controller.abort()
  byId('repoCancel').onclick = () => dialog.close()
  back.onclick = () => { reset(); show(1) }
  const keyId = () => f.private.checked ? f.key.value : ''
  async function find() {
    reset()
    if (f.private.checked && !f.key.value) return say('Finish the key first, then select Find scripts.',true)
    lock(true)
    say('Looking for scripts…')
    try {
      const {files:list,sha} = await scan(f.source.value,f.branch.value,await tokenFor(db.vault,keyId()),signal)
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
        box.checked = !box.disabled && !tooling(repo.path)
        box.onchange = count
        const linked = db.scripts.some(s => !s.repo && s.url === fileURL(repo))
        label.append(box,repo.path + (box.disabled ? ' · imported' : linked ? ' · already in your library' : tooling(repo.path) ? ' · looks like a tool or test' : ''))
        files.append(label)
        return {repo,box}
      })
      show(2)
      say(list.length + (list.length === 1 ? ' script found.' : ' scripts found.') + ' Clear any you do not want, then import.')
    } catch(e) { if (!signal.aborted) say(e.message + (f.private.checked || !/HTTP 40/.test(e.message) ? '' : ' If the repository is private, select "This repository is private".'),true) }
    finally { if (!signal.aborted) lock(false) }
  }
  form.onsubmit = async e => {
    e.preventDefault()
    if (busy) return
    if (step === 1) return find()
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
      const key = keyId(), token = await tokenFor(db.vault,key)
      const selected = choices.filter(c => c.box.checked)
      let done = 0
      const loading = () => { say('Downloading ' + done + ' of ' + selected.length) }
      loading()
      const items = await parallel(selected,signal,async ({repo}) => {
        try {
          const data = await fetchScript({repo},token,signal,commit)
          const meta = metadata(data.code)
          const {matches} = headerMatches(data.code)
          const inherit = f.urls.value === 'group' || !matches.length
          done++
          loading()
          return {repo,url:fileURL(repo),keyId:key,...data,id:crypto.randomUUID(),group,inherit,matches,
            enabled:f.runNew.checked,ignore:false,custom:false,
            name:meta.name || repo.path.split('/').pop(),description:meta.description || ''}
        } catch(e) { throw Error(repo.path + ' — ' + e.message) }
      })
      const lost = canInherit ? [] : items.filter(item => item.inherit).map(item => item.repo.path)
      if (lost.length) throw Error((f.urls.value === 'group' ? 'Enter the sites for the new group.' :
        'These scripts do not say where to run: ' + lost.join(', ') + '. ' + (f.group.value ? 'Add sites to the group' : 'Enter the sites for the new group') + ', or clear them from the list.'))
      if (f.runNew.checked) wakeGroup(next,target)
      mergeImport(next,items,f.link.checked)
      signal.throwIfAborted()
      say('Saving scripts…')
      // The library shows what to do next after it reloads.
      const urls = new Set(items.map(item => item.url))
      sessionStorage.setItem('imported',JSON.stringify(next.scripts.filter(s => urls.has(s.url)).map(s => s.id)))
      await save(next)
    } catch(e) {
      sessionStorage.removeItem('imported')
      if (!signal.aborted) say(e.message,true)
    }
    finally { if (!signal.aborted) lock(false) }
  }
  dialog.showModal()
  if (previous) find()
}
