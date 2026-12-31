import {session,storeKey,tokenFor} from './vault.js'
import {orderDialog,versionsDialog} from './manage.js'
import {withHistory,read,template, patterns, sourceURL, github, metadata, download} from './core.js'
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
editor.on('change',() => {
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
    show(groupForm,old ? 'Edit group' : 'New group',old && (async () => {
      if (db.scripts.some(s => s.group === old.id)) throw Error('Move or delete this group’s scripts first.')
      if (await ask('Delete group?',old.name + ' will be removed from your library.','Delete group',true))
        await save({...db,groups:db.groups.filter(i => i !== old)})
    }),() => {
      const item = {id:old?.id || crypto.randomUUID(),enabled:old?.enabled ?? true,
        name:required(g.title.value),description:g.about.value.trim(),matches:patterns(g.sites.value)}
      return save({...db,groups:replace(db.groups,item)})
    })
  }

  function script(old,selected,update) {
    const incoming = update?.code
    if (!db.groups.length) return group()
    scriptForm.reset()
    f.group.replaceChildren(...db.groups.map(i => new Option(i.name,i.id)))
    f.group.value = old?.group || selected?.id || db.groups[0].id
    f.inherit.checked = old?.inherit ?? true
    f.enabled.checked = old?.enabled ?? false
    f.ignore.checked = old?.ignore ?? false
    f.sites.value = old?.matches.join('\n') || ''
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
          && JSON.stringify(current.groups) === JSON.stringify(db.groups) && current.onOpen === db.onOpen) {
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
    }
    byId('warning').hidden = !(incoming && old.custom)
    byId('warning').textContent = 'This script has local edits. Installing will save a backup in Versions before replacing the active code.'
    byId('loading').hidden = true
    let baseline = incoming ?? old?.code ?? template
    let imported = false
    const previous = metadata(old?.code || '')
    const refresh = () => {
      f.sites.hidden = f.inherit.checked
      byId('targets').textContent = f.inherit.checked ? groupById(f.group.value).matches.join(' · ') : ''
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
      if (!old) f.sites.value = m.matches.join('\n')
      editor.setValue(baseline,-1)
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
      const matches = inherit ? f.sites.value.split('\n').filter(Boolean) : patterns(f.sites.value)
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
        group:f.group.value,inherit,matches,url,keyId,code,enabled:f.enabled.checked,ignore:f.ignore.checked,
        version:github(url) ? installed || '' : metadata(code).version || '',
        custom:!!(old?.custom && !incoming) || (!!old || imported) && code !== baseline
      }
      if (incoming && old.custom && !await ask('Replace your customized code?','Your edits will be backed up first. You can restore them from Versions.','Back up and install')) return
      const saved = withHistory(old,item,incoming ? 'Before GitHub update' : 'Before edit')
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
    const old = scriptById(id)
    if (type === 'edit' && old) script(old)
    if (type === 'update' && old && github(old.url) && !old.ignore) {
      const progress = byId('reviewProgress')
      const controller = new AbortController()
      progress.querySelector('button').onclick = () => controller.abort()
      progress.oncancel = () => controller.abort()
      progress.showModal()
      try {
        if (old.token) throw Error('Encrypt legacy keys in Settings.')
        const next = await fetchScript(old,await tokenFor(db.vault,old.keyId),controller.signal)
        if (controller.signal.aborted) return
        progress.close()
        if (!available(old,next)) throw Error('No newer version available.')
        if (!document.querySelector('dialog[open]')) script(old,null,next)
      } catch(e) { if (!controller.signal.aborted) notify(e.message) }
      finally { progress.close() }
    }
  }}
}
