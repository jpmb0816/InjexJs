import {session,storeKey,tokenFor} from './vault.js'
import {orderDialog,versionsDialog} from './manage.js'
import {withHistory,read,starter,headerMatches,ownMatches,usable,ignoredHeaders,runSettings,runTimes,worlds,sharesPatterns,
  removeGroup,wakeGroup,accepts,rules,patterns, sourceURL, github, metadata, download} from './core.js'
import {loadUpdates,editUpdates,current} from './updates.js'
import {ask,setLabel,showError} from './ui.js'
import {fetchScript,available} from './repositories.js'

const byId = id => document.getElementById(id)
const groupForm = byId('groupForm')
const scriptForm = byId('scriptForm')
const g = groupForm.elements, f = scriptForm.elements
const editor = ace.edit('editor')
editor.setOptions({
  useWorker:false, mode:'ace/mode/javascript',
  enableBasicAutocompletion:true, enableLiveAutocompletion:true,
  tabSize:2, useSoftTabs:true, showPrintMargin:false, fontSize:14
})
// Suggestions must live inside the modal dialog to appear above it.
ace.require('ace/autocomplete').Autocomplete.for(editor).parentNode = byId('scriptDialog')
function editorTheme() {
  editor.setTheme('ace/theme/' + (document.documentElement.dataset.theme === 'dark' ? 'tomorrow_night' : 'github_light_default'))
}
window.addEventListener('themechange',editorTheme)
editorTheme()
let onCode = () => {}
editor.on('change',() => {
  onCode()
  const m = metadata(editor.getValue())
  byId('details').textContent = [m.version,m.released || m.date,m.author || m.creator,
    m.homepageurl,m.license,m.changelog].filter(Boolean).join(' · ')
})

function fail(form,message) {
  const box = form.querySelector('.error')
  showError(box,message)
  if (message) box.scrollIntoView({block:'nearest'})
}

function show(form,title,remove,submit) {
  const dialog = form.closest('dialog')
  form.querySelector('h2').textContent = title
  const del = form.querySelector('.danger')
  del.hidden = !remove
  del.onclick = async () => {
    fail(form)
    try { await remove() } catch(e) { fail(form,e.message) }
  }
  fail(form)
  form.querySelector('.cancel').onclick = () => dialog.close()
  form.onsubmit = async event => {
    event.preventDefault()
    const button = form.querySelector('.primary')
    if (button.disabled) return
    const text = button.textContent
    fail(form)
    button.disabled = true
    setLabel(button,'Saving…')
    try { await submit() } catch(e) { fail(form,e.message) }
    finally { button.disabled = false; setLabel(button,text) }
  }
  dialog.showModal()
  dialog.scrollTop = 0
}

// Tell people whether an address matches before they save.
function probe(form,lines) {
  const input = form.elements.probe, note = input.nextElementSibling
  const paint = () => {
    note.className = ''
    let page = input.value.trim()
    if (!page) return note.textContent = ''
    try { page = new URL(page.includes('://') ? page : 'https://' + page) } catch { return note.textContent = 'Paste a full address, such as https://example.com/page' }
    const {matches,invalid} = usable(lines())
    const hit = matches.find(m => accepts(rules([m]),page))
    note.className = hit ? 'yes' : 'no'
    note.textContent = (hit ? 'Yes, it runs there. Matched by ' + hit : 'No, it does not run there. For the whole site, add ' + page.hostname) +
      (invalid.length ? '. Fix this line: ' + invalid[0] : '')
  }
  input.value = ''
  input.oninput = paint
  paint()
  return paint
}

function replace(items,item) {
  return items.some(i => i.id === item.id) ? items.map(i => i.id === item.id ? item : i) : [...items,item]
}
function required(value) {
  if (!value.trim()) throw Error('Please enter a name.')
  return value.trim()
}

export function setup(db,save,notify) {
  const groupById = id => db.groups.find(i => i.id === id)
  const scriptById = id => db.scripts.find(i => i.id === id)
  function group(old) {
    g.title.value = old?.name || ''
    g.about.value = old?.description || ''
    g.sites.value = old?.matches.join('\n') || ''
    g.shared.checked = !old || sharesPatterns(old)
    g.shared.onchange = () => {
      byId('groupSites').hidden = groupForm.querySelector('.probe').hidden = !g.shared.checked
      byId('groupHint').textContent = g.shared.checked ? 'Scripts in this group run on these sites unless you give one its own patterns.' :
        'Off: every script in this group runs on its own @match or its own list. The group list is kept for later.'
    }
    g.shared.onchange()
    g.sites.oninput = probe(groupForm,() => g.shared.checked ? g.sites.value.split('\n') : [])
    groupForm.querySelector('.probe').hidden = !g.shared.checked
    show(groupForm,old ? 'Edit group' : 'New group',old && (async () => {
      const count = db.scripts.filter(s => s.group === old.id).length
      if (!await ask('Delete ' + old.name + '?',count ? 'This also deletes its scripts (' + count + ') and all their backups. This cannot be undone.' :
        'The group is empty.','Delete group',true)) return
      const next = {...db}
      removeGroup(next,old)
      await save(next)
    }),() => {
      const item = {id:old?.id || crypto.randomUUID(),enabled:old?.enabled ?? true,
        name:required(g.title.value),description:g.about.value.trim(),shared:g.shared.checked,
        matches:g.shared.checked ? patterns(g.sites.value) : usable(g.sites.value.split('\n')).matches}
      return save({...db,groups:replace(db.groups,item)})
    })
  }

  function script(old,selected,update,host) {
    const incoming = update?.code
    // Without a group yet, make one on save instead of asking for it first.
    const fresh = {id:crypto.randomUUID(),name:'My scripts',description:'',enabled:true,shared:false,matches:[]}
    const pool = db.groups.length ? db.groups : [fresh]
    const groupById = id => pool.find(g => g.id === id)
    scriptForm.reset()
    f.group.replaceChildren(...pool.map(i => new Option(i.name,i.id)))
    f.group.value = old?.group || selected?.id || pool[0].id
    f.inherit.checked = old?.inherit ?? !host
    f.enabled.checked = old?.enabled ?? true
    f.ignore.checked = old?.ignore ?? false
    f.sites.value = old ? ownMatches(old).join('\n') : ''
    let header = headerMatches(old?.code || '')
    let lastHeader = header.matches.join('\n')
    let url = old?.url ? sourceURL(old.url) : ''
    function keyOptions(selected) {
      f.keyId.replaceChildren(new Option('Public / no saved key',''),
        ...(db.vault?.keys || []).map(key => new Option(key.name,key.id)),
        new Option('Enter a new token…','new'))
      f.keyId.value = selected || ''
    }
    keyOptions(old?.keyId)
    async function hint() {
      const active = await session(db.vault)
      const fresh = f.keyId.value === 'new'
      byId('direct').hidden = !fresh
      byId('keyLabel').hidden = !fresh || !active
      byId('keyHint').textContent = fresh ? (active ?
        'This token will be encrypted and saved for reuse.' :
        'One-time import only. Create or unlock a vault in Settings to save keys for updates.') :
        f.keyId.value && !active ? 'Unlock your vault in Settings before checking private files.' :
        'Select a key to reuse it for imports and updates.'
    }
    f.keyId.onchange = () => { f.token.value = ''; hint() }
    window.onfocus = async () => {
      if (!byId('scriptDialog').open) return
      const current = await read()
      if (current.revision !== db.revision && JSON.stringify(current.scripts) === JSON.stringify(db.scripts)
          && JSON.stringify(current.groups) === JSON.stringify(db.groups)) {
        db.vault = current.vault
        db.revision = current.revision
        keyOptions(f.keyId.value)
      }
      hint()
    }
    function refreshAuth() {
      let target = url
      if (f.url.value) {
        try { target = sourceURL(f.url.value) } catch { target = '' }
      }
      byId('auth').hidden = !github(target)
      hint()
    }
    f.url.oninput = refreshAuth
    const controller = new AbortController()
    byId('scriptDialog').onclose = () => {
      controller.abort()
      f.token.value = ''
      window.onfocus = null
      onCode = () => {}
    }
    byId('warning').hidden = !(incoming && old.custom)
    byId('warning').textContent = byId('warning').hidden ? '' : 'This script has local edits. Installing will save a backup in Versions before replacing the active code.'
    byId('loading').hidden = true
    let baseline = incoming ?? old?.code ?? starter(host ? ['*://' + host + '/*'] : sharesPatterns(selected || pool[0]) ? (selected || pool[0]).matches : [])
    let imported = false
    const previous = metadata(old?.code || '')
    // While the list still equals the code's @match lines, editing the code updates it.
    function syncHeader() {
      header = headerMatches(editor.getValue())
      const text = header.matches.join('\n')
      if (f.sites.value.trim() === lastHeader || !f.sites.value.trim()) f.sites.value = text
      lastHeader = text
      paintCode()
    }
    const paintProbe = probe(scriptForm,() => f.inherit.disabled || !f.inherit.checked ? f.sites.value.split('\n') : groupById(f.group.value).matches)
    function paintCode() {
      paintProbe()
      const own = f.inherit.disabled || !f.inherit.checked
      const count = header.matches.length, same = f.sites.value.trim() === lastHeader
      const lines = count === 1 ? '1 @match line' : count + ' @match lines'
      const text = [header.invalid.length ? 'Not usable, check the pattern: ' + header.invalid.join(' , ') + '.' : '',
        own ? count && (same ? 'Taken from ' + lines + ' in the code. Edit the code or this list.' : 'Your list replaces the ' + lines + ' in the code.') :
          count && header.matches.join() !== groupById(f.group.value).matches.join() && 'The code has ' + lines + ' that differ from the group. Group patterns are used.'
      ].filter(Boolean).join(' ')
      const box = byId('matchHint')
      box.hidden = !text
      box.querySelector('small').textContent = text
      box.querySelector('button').hidden = !count || own && same
      const code = editor.getValue()
      const auto = runSettings({code})
      for (const field of [f.runAt,f.injectInto]) setLabel(field.options[0],'From code · ' + auto[field.name])
      const skipped = ignoredHeaders(code)
      byId('ignored').hidden = !skipped.length
      byId('ignored').textContent = 'InjexJs does not use ' + skipped.join(', ') + '. Check that the script works without ' + (skipped.length === 1 ? 'it.' : 'them.')
    }
    byId('matchHint').querySelector('button').onclick = () => {
      f.inherit.checked = false
      f.sites.value = lastHeader
      refresh()
    }
    f.sites.oninput = paintCode
    const choices = (field,values,help) => {
      field.replaceChildren(new Option('From code',''),...values.map(v => new Option(v + ' · ' + help[v],v)))
      field.value = values.includes(old?.[field.name]) ? old[field.name] : ''
    }
    choices(f.runAt,runTimes,{'document-start':'before the page loads','document-body':'as soon as the body exists',
      'document-end':'when the HTML is ready','document-idle':'after the page settles'})
    choices(f.injectInto,worlds,{page:'shares the page’s JavaScript',content:'isolated from the page’s JavaScript',auto:'same as page'})
    const refresh = () => {
      const group = groupById(f.group.value), shares = sharesPatterns(group)
      f.inherit.disabled = f.inherit.closest('label').hidden = !shares
      const own = !shares || !f.inherit.checked
      byId('ownSites').hidden = !own
      byId('targets').textContent = group === fresh ? 'This creates a group named My scripts. You can rename it later.' : !shares ? group.name + ' has group URL patterns switched off, so this script uses its own list.' :
        own ? '' : 'Runs on: ' + group.matches.join(' · ')
      paintCode()
      byId('origin').textContent = url
      byId('ignore').hidden = !github(url)
      refreshAuth()
    }
    function populate(code,name) {
      baseline = code.replace(/\r\n?/g,'\n')
      const m = metadata(code)
      f.title.value = old && (!incoming || old.name !== previous.name) ? old.name : m.name || name
      f.about.value = old && (!incoming || old.description !== (previous.description || '')) ?
        old.description : m.description || ''
      onCode = () => {}
      const before = f.sites.value.trim(), followed = before === lastHeader
      editor.setValue(baseline,-1)
      header = headerMatches(baseline)
      lastHeader = header.matches.join('\n')
      if (!old) {
        f.sites.value = lastHeader
        if (imported) f.inherit.checked = !lastHeader
      } else if (incoming && followed && lastHeader && lastHeader !== before) {
        f.sites.value = lastHeader
        if (f.inherit.disabled || !f.inherit.checked) {
          byId('warning').hidden = false
          byId('warning').textContent += ' This update changes where the script runs. Before: ' + (before.replaceAll('\n',' · ') || 'none') + '. After: ' + header.matches.join(' · ') + '.'
        }
      }
      onCode = syncHeader
      editor.session.getUndoManager().reset()
      refresh()
    }
    populate(baseline,old?.name || '')
    f.inherit.onchange = f.group.onchange = refresh
    byId('imports').hidden = !!old
    byId('local').onclick = () => byId('file').click()
    const load = byId('load')
    const currentImport = Symbol()
    scriptForm.importSession = currentImport
    load.disabled = scriptForm.querySelector('.primary').disabled = byId('local').disabled = false
    setLabel(load,'Load URL')
    async function importCode(link,file) {
      const dialog = byId('scriptDialog')
      const submit = scriptForm.querySelector('.primary')
      load.disabled = submit.disabled = byId('local').disabled = true
      fail(scriptForm)
      setLabel(load,'Loading…')
      byId('loading').hidden = false
      try {
        const token = !github(link) ? '' : f.keyId.value === 'new' ?
          required(f.token.value) : await tokenFor(db.vault,f.keyId.value)
        const value = file ? await file.text() : await download(link,token,controller.signal)
        const stale = () => !dialog.open || currentImport !== scriptForm.importSession
        if (stale()) return
        if (editor.getValue() !== baseline &&
            !await ask('Replace the editor contents?','The code you typed will be lost.','Replace code',true)) return
        if (stale()) return
        if (!github(link)) {
          f.token.value = ''
          f.keyId.value = ''
        }
        f.url.value = ''
        url = link
        imported = true
        populate(value,file?.name || new URL(link).pathname.split('/').pop())
      } catch(e) { if (!controller.signal.aborted) fail(scriptForm,e.message) }
      finally {
        if (currentImport === scriptForm.importSession) {
          byId('loading').hidden = true
          load.disabled = submit.disabled = byId('local').disabled = false
          setLabel(load,'Load URL')
        }
      }
    }
    load.onclick = () => {
      try { importCode(sourceURL(f.url.value)) } catch(e) { fail(scriptForm,e.message) }
    }
    byId('file').onchange = event => {
      const file = event.target.files[0]
      if (file) importCode('',file)
      event.target.value = ''
    }
    byId('skipUpdate').hidden = byId('blockUpdate').hidden = !incoming
    const denyUpdate = rule => editUpdates(all => { all[old.id] = {code:update.code,version:update.version,sourceHash:update.sourceHash,found:update.found || Date.now(),denied:true,...(rule && {rule})} })
    byId('skipUpdate').onclick = async () => {
      await denyUpdate(false)
      byId('scriptDialog').close()
    }
    byId('blockUpdate').onclick = async () => {
      try {
        await denyUpdate(true)
        await save({...db,scripts:db.scripts.map(s => s === old ? {...s,ignore:true} : s)},'Updates always denied for ' + old.name)
      } catch(e) { await denyUpdate(false); fail(scriptForm,e.message) }
    }
    setLabel(scriptForm.querySelector('.primary'),incoming ? 'Install update' : 'Save script')
    const heading = incoming ? 'Review update · ' + (old.version || 'Installed') + ' → ' + (metadata(incoming).version || 'Latest') :
      old ? 'Edit script' : 'New script'
    show(scriptForm,heading,old && !incoming && (async () => {
      if (await ask('Delete script?',old.name + (old.history?.length ? ' and its backups (' + old.history.length + ')' : '') + ' will be permanently removed.','Delete script',true))
        await save({...db,scripts:db.scripts.filter(i => i !== old)})
    }),async () => {
      if (f.url.value) throw Error('Click Load URL first, or clear the URL field.')
      const code = editor.getValue()
      if (!code.trim()) throw Error('Enter JavaScript first.')
      const inherit = f.inherit.checked
      const matches = inherit || f.inherit.disabled && !f.sites.value.trim() ? usable(f.sites.value.split('\n')).matches : patterns(f.sites.value)
      if (f.inherit.disabled && !matches.length) throw Error('Add @match to the code or enter a URL pattern. This group does not share its patterns.')
      const installed = old && !incoming ? old.version : metadata(baseline).version
      const next = structuredClone(db)
      let keyId = github(url) ? f.keyId.value : ''
      if (keyId === 'new') {
        if (await session(next.vault)) {
          keyId = await storeKey(next.vault,required(f.keyName.value),f.token.value)
        } else {
          if (old || !imported) throw Error('Unlock the vault in Settings to save a key.')
          if (!await ask('Save without a key?','Private updates will need a key from Settings later.','Save script')) return
          keyId = ''
        }
      }
      const item = {
        ...(old?.repo ? {repo:old.repo,sourceHash:update?.sourceHash ?? old.sourceHash} : {}),
        id:old?.id || crypto.randomUUID(),name:required(f.title.value),description:f.about.value.trim(),
        group:f.group.value,inherit,matches,runAt:f.runAt.value,injectInto:f.injectInto.value,url,keyId,code,enabled:f.enabled.checked,ignore:f.ignore.checked,
        version:github(url) ? installed || '' : metadata(code).version || '',
        custom:!!(old?.custom && !incoming) || (!!old || imported) && code !== baseline
      }
      if (incoming && old.custom && !await ask('Replace your customized code?','Your edits will be backed up first. You can restore them from Versions.','Back up and install')) return
      const saved = withHistory(old,item,incoming ? 'Before GitHub update' : 'Before edit')
      if (item.group === fresh.id) next.groups.push(fresh)
      if (item.enabled && !old?.enabled) wakeGroup(next,next.groups.find(g => g.id === item.group))
      return save({...next,scripts:replace(next.scripts,saved)})
    })
    editor.resize()
  }

  return {async open(action) {
    const [type,id] = action.split('/')
    if (type === 'order') return orderDialog(db,save)
    if (type === 'versions') return versionsDialog(db,id,save)
    if (type === 'group') group(groupById(id))
    if (type === 'script') script(null,groupById(id))
    if (type === 'site') script(null,null,null,id)
    const old = scriptById(id)
    if (type === 'edit' && old) script(old)
    if (type === 'update' && old && github(old.url) && !old.ignore) {
      const progress = byId('reviewProgress')
      const controller = new AbortController()
      progress.querySelector('button').onclick = () => controller.abort()
      progress.oncancel = () => controller.abort()
      progress.showModal()
      try {
        // Show the saved update. Download only if there is none.
        const saved = (await loadUpdates())[id]
        if (!current(old,saved) && old.token) throw Error('Encrypt legacy keys in Settings.')
        const next = current(old,saved) ? saved : await fetchScript(old,await tokenFor(db.vault,old.keyId),controller.signal)
        if (controller.signal.aborted) return
        progress.close()
        if (!available(old,next)) throw Error('No newer version available.')
        if (!document.querySelector('dialog[open]')) script(old,null,next)
      } catch(e) { if (!controller.signal.aborted) notify(e.message) }
      finally { progress.close() }
    }
  }}
}
