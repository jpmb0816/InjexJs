import {el as node,button,iconButton,ask} from './ui.js'
import {accepts,rules,targets,usesOwn,sharesPatterns,phase,runSettings,ordered,snapshot,restore} from './core.js'

const dialog = document.getElementById('manage')
function start(title,help) {
  const head = node('div','','head')
  head.append(node('h2',title),iconButton('Close',null,'x','close'))
  dialog.replaceChildren(head,node('p',help))
  dialog.showModal()
}
function finish(db,save,label) {
  const bar = node('footer')
  const status = node('div','','grow')
  status.setAttribute('role','status')
  const cancel = button('Cancel',() => dialog.close())
  const commit = button(label,async () => {
    commit.disabled = cancel.disabled = true
    status.textContent = 'Saving…'
    try { await save(db) }
    catch(e) {
      status.textContent = e.message
      commit.disabled = cancel.disabled = false
    }
  },'primary','save')
  bar.append(status,cancel,commit)
  dialog.append(bar)
  return commit
}

export function orderDialog(db,save) {
  const draft = structuredClone(db)
  start('Injection order','Groups run from top to bottom. Within each group, matching scripts start in the order shown. Earlier @run-at stages always start first. Each script runs once per page load.')
  const label = node('label','Preview a page URL')
  const url = node('input')
  url.type = 'url'
  url.placeholder = 'https://example.com/shop/cart'
  label.append(url)
  const preview = node('div','','plan')
  preview.setAttribute('aria-live','polite')
  const list = node('div')
  dialog.append(label,preview,list)
  const commit = finish(draft,save,'Save order')
  commit.disabled = true
  function plan() {
    if (!url.value.trim()) {
      preview.textContent = 'Enter a URL to see the sequence for that page. Paused scripts are excluded.'
      return
    }
    let page
    try {
      page = new URL(url.value)
      if (!['http:','https:'].includes(page.protocol)) throw Error()
    } catch {
      preview.textContent = 'Enter a complete HTTP or HTTPS URL.'
      return
    }
    const sequence = ordered(draft).filter(entry => accepts(rules(entry.matches),page))
      .sort((a,b) => phase(a.script)-phase(b.script))
    preview.textContent = sequence.map(({script,group},i) =>
      (i+1) + '. ' + group.name + ' / ' + script.name + ' (' + runSettings(script).runAt + ')').join(' → ') || 'No enabled scripts match.'
  }
  url.oninput = plan
  function arrows(row,items,local,i) {
    for (const direction of [-1,1]) {
      const entry = local[i]
      const other = local[i+direction]
      const name = 'Move ' + entry.name + (direction === -1 ? ' up' : ' down')
      const btn = iconButton(name,() => {
        const a = items.indexOf(entry), b = items.indexOf(other)
        ;[items[a],items[b]] = [items[b],items[a]]
        commit.disabled = false
        render()
        document.getElementById('move-' + entry.id)?.focus({preventScroll:true})
      },direction === -1 ? 'chevron-up' : 'chevron-down')
      btn.disabled = !other
      row.append(btn)
    }
  }
  function render() {
    list.replaceChildren()
    draft.groups.forEach((group,index) => {
      const card = node('section')
      const title = node('div','','row group')
      title.id = 'move-' + group.id
      title.tabIndex = -1
      const info = node('div','','grow')
      info.append(node('strong',(index+1) + '. ' + group.name + (group.enabled ? '' : ' · Paused')),node('p',sharesPatterns(group) ? group.matches.join(' · ') : 'Each script uses its own URL patterns'))
      title.append(info)
      arrows(title,draft.groups,draft.groups,index)
      card.append(title)
      const members = draft.scripts.filter(s => s.group === group.id)
      const counts = new Map()
      for (const s of members) for (const match of targets(group,s)) counts.set(match,(counts.get(match)||0)+1)
      members.forEach((s,i) => {
        const row = node('div','','row')
        row.id = 'move-' + s.id
        row.tabIndex = -1
        const detail = node('div','','grow')
        detail.append(node('strong',s.name + (s.enabled ? '' : ' · Paused')),node('p',(usesOwn(group,s) ? 'Own URLs' : 'Group URLs') + ' · ' + runSettings(s).runAt))
        for (const match of targets(group,s)) {
          const count = counts.get(match)
          detail.append(node('small',match + (count > 1 ? ' · shared by ' + count : ''),count > 1 ? 'tag shared' : 'tag'))
        }
        row.append(node('div',String(i+1),'position'),detail)
        arrows(row,draft.scripts,members,i)
        card.append(row)
      })
      list.append(card)
    })
    plan()
  }
  render()
}

export function versionsDialog(db,id,save) {
  const draft = structuredClone(db)
  let script = draft.scripts.find(s => s.id === id)
  if (!script) return
  const index = draft.scripts.indexOf(script)
  script.history ||= []
  start('Versions · ' + script.name,'Each edit, update or restore backs up the previous code. URL rules, keys and switches stay as they are. Apply changes to keep them.')
  const label = node('label','Backup name')
  const name = node('input')
  name.placeholder = 'Optional, e.g. Before testing'
  name.maxLength = 80
  label.append(name)
  const add = button('Back up current',() => {
    script.history.unshift(snapshot(script,name.value.trim() || 'Manual backup'))
    name.value = ''
    changed()
  },'','archive')
  const list = node('section')
  const view = node('pre')
  view.hidden = true
  dialog.append(label,add,list,view)
  const apply = finish(draft,save,'Apply changes')
  apply.disabled = true
  function changed() {
    apply.disabled = false
    view.hidden = true
    render()
  }
  function render() {
    list.replaceChildren()
    for (const record of [script,...script.history]) {
      const current = record === script
      const row = node('div','','row')
      const detail = node('div','','grow')
      const version = record.version ? 'v' + record.version.replace(/^v/i,'') : 'Unversioned'
      detail.append(node('strong',current ? 'Active' : record.label),
        node('p',[version,record.custom && 'Customized',!current && new Date(record.savedAt).toLocaleString()].filter(Boolean).join(' · ')))
      row.append(detail,button('View',() => {
        view.textContent = record.code
        view.hidden = false
        view.scrollIntoView({block:'nearest'})
      },'ghost','eye'),button('Download',() => {
        const a = node('a')
        a.href = URL.createObjectURL(new Blob([record.code],{type:'text/javascript'}))
        a.download = script.name + '-' + (record.savedAt || 'active') + '.js'
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href),1000)
      },'ghost','download'))
      if (!current) {
        row.append(button('Restore',async () => {
          if (!await ask('Restore this version?','The current code is backed up first.','Restore')) return
          script = draft.scripts[index] = restore(script,record)
          changed()
        },'ghost','rotate-ccw'),button('Delete',async () => {
          if (!await ask('Delete this backup?','It is removed when you apply changes.','Delete backup',true)) return
          script.history = script.history.filter(entry => entry.id !== record.id)
          changed()
        },'ghost danger','trash-2'))
      }
      list.append(row)
    }
  }
  render()
}
