import {el,icon} from './ui.js'

const byId = id => document.getElementById(id)
const query = byId('query'), list = byId('topics'), found = byId('found')
query.before(icon('search'))
const topics = [...document.querySelectorAll('.topic')]
const headings = [...list.querySelectorAll('h2')]
const original = [...list.children]
let kind = ''

// Different words people use for the same thing.
const same = [
  ['repo','repository','repositories','git','github'],['import','add','download','bring','get','clone','load'],
  ['key','token','pat','password','passphrase','credential','login'],
  ['run','work','working','start','execute','launch','inject','fire'],['not','broken','fail','failed','failing','error','wrong','stopped','nothing','cannot','cant','wont','doesnt','isnt'],
  ['update','upgrade','newer','latest'],['undo','restore','revert','rollback','previous','back'],
  ['site','website','url','domain','page','address','match','pattern'],['off','disable','stop','pause'],['on','enable','activate','allow'],
  ['delete','remove','uninstall'],['order','sequence','first','priority','before'],['collapse','hide','fold','minimize'],['expand','show','unfold'],
  ['write','create','make','new','code'],['group','folder','category'],['save','keep','store','backup']
]
const filler = new Set(('a an and are as at be but by can could do does for from had has have how i if in into is it its me my of or our please so than that the then there these this to was we what when where which who why will with would you your '+
  'want need help').split(' '))
const plain = text => text.toLowerCase().replace(/[’']/g,'').replace(/run[ -]at/g,'run-at').replace(/inject[ -]into/g,'inject-into')
const stem = w => w.length > 4 ? w.replace(/(?:ies)$/,'y').replace(/(?:ing|ed|es|s)$/,'') : w
const words = text => (plain(text).match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) || []).map(stem)
const groups = same.map(set => new Set(set.map(stem)))

// One wrong, missing, extra or swapped letter still counts for longer words.
function close(a,b) {
  if (a.length < 5 || Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  return a.slice(i+1) === b.slice(i+1) || a.slice(i) === b.slice(i+1) || a.slice(i+1) === b.slice(i) ||
    a[i] === b[i+1] && a[i+1] === b[i] && a.slice(i+2) === b.slice(i+2)
}
const index = topics.map(node => {
  const title = node.querySelector('summary').textContent, body = node.querySelector('.body')
  return {node,body,title:words(title),keys:words(node.dataset.keys),text:new Set(words(body.textContent))}
})
function strength(word,entry) {
  const hit = w => w === word || word.length > 2 && w.startsWith(word)
  if (entry.title.some(hit)) return 6
  if (entry.keys.some(hit)) return 5
  const set = groups.find(g => g.has(word))
  if (set && entry.title.some(w => set.has(w))) return 4
  if (set && entry.keys.some(w => set.has(w))) return 3
  if ([...entry.title,...entry.keys].some(w => close(word,w))) return 3
  if (entry.text.has(word)) return 1.5
  return set && [...entry.text].some(w => set.has(w)) ? .5 : 0
}
function rank(text) {
  const all = [...new Set(words(text))]
  const wanted = all.filter(w => !filler.has(w))
  const terms = wanted.length ? wanted : all
  // Longer questions and pasted errors may contain words the guide never uses.
  const scored = index.map(entry => {
    const points = terms.map(t => strength(t,entry))
    return {entry,score:points.reduce((a,b) => a+b,0) / terms.length,share:points.filter(Boolean).length / terms.length}
  }).filter(r => r.share >= (terms.length > 2 ? .5 : 1) && r.score >= 1)
  const top = Math.max(0,...scored.map(r => r.score))
  return {terms,results:scored.filter(r => r.score >= top*.45).sort((a,b) => b.score-a.score)}
}
function snippet(entry,terms) {
  const lines = [...entry.body.querySelectorAll('p,li,tr')].filter(n => !n.querySelector('.button,li'))
  const score = n => { const has = new Set(words(n.textContent)); return terms.filter(t => has.has(t)).length }
  const best = lines.reduce((a,b) => !a || score(b) > score(a) ? b : a,null)
  const text = best?.tagName === 'TR' ? [...best.cells].map(c => c.textContent).join(': ') : best?.textContent
  return text ? text.trim().slice(0,170) + (text.trim().length > 170 ? '…' : '') : ''
}
function mark(nodes,terms) {
  if (!globalThis.Highlight) return
  const ranges = []
  for (const node of nodes) {
    const walk = document.createTreeWalker(node,NodeFilter.SHOW_TEXT)
    while (walk.nextNode()) for (const m of walk.currentNode.data.matchAll(/[a-z0-9]+(?:-[a-z0-9]+)*/gi)) {
      if (!terms.includes(stem(m[0].toLowerCase()))) continue
      const range = new Range()
      range.setStart(walk.currentNode,m.index)
      range.setEnd(walk.currentNode,m.index + m[0].length)
      ranges.push(range)
    }
  }
  CSS.highlights.set('found',new Highlight(...ranges))
}
function show() {
  const text = query.value.trim()
  document.querySelectorAll('.snippet').forEach(n => n.remove())
  globalThis.CSS?.highlights?.clear()
  list.append(...original)
  for (const button of byId('kinds').children) button.setAttribute('aria-pressed',button.dataset.kind === kind)
  byId('tasks').hidden = !!(text || kind)
  const fits = node => !kind || node.dataset.kind === kind
  let shown = topics.filter(fits)
  if (text) {
    const {terms,results} = rank(text)
    const hits = results.filter(r => fits(r.entry.node))
    shown = hits.map(r => r.entry.node)
    topics.forEach(node => { node.open = false })
    for (const {entry} of hits) {
      const line = snippet(entry,terms)
      if (line) entry.node.querySelector('summary').append(el('small',line,'snippet'))
      list.append(entry.node)
    }
    if (hits.length) hits[0].entry.node.open = true
    mark(shown,terms)
    const elsewhere = !hits.length && results.length
    found.textContent = hits.length ? (hits.length === 1 ? '1 answer' : hits.length + ' answers') + '. Best match first.' :
      elsewhere ? 'Nothing in this topic. ' + results.length + ' in other topics. Choose Everything to see them.' : ''
  } else found.textContent = ''
  for (const node of topics) node.hidden = !shown.includes(node)
  headings.forEach(h => { h.hidden = !!text || !topics.some(t => shown.includes(t) && (t.dataset.kind === 'problem') === (h.dataset.for === 'problem')) })
  byId('nothing').hidden = shown.length > 0
  const url = new URL(location)
  url.search = text ? '?q=' + encodeURIComponent(text) : ''
  history.replaceState(null,'',url)
}
function reveal() {
  const node = location.hash && byId(decodeURIComponent(location.hash.slice(1)))
  if (!node?.closest?.('.topic')) return
  query.value = kind = ''
  show()
  node.closest('.topic').open = true
  node.scrollIntoView()
}
query.oninput = show
query.onkeydown = e => {
  if (e.key === 'Escape') { query.value = ''; show() }
  if (e.key === 'Enter') topics.find(t => t.open && !t.hidden)?.querySelector('summary').focus()
}
// Press / anywhere to search.
document.addEventListener('keydown',e => {
  if (e.key === '/' && !e.ctrlKey && !e.metaKey && document.activeElement !== query) { e.preventDefault(); query.focus(); query.select() }
})
byId('kinds').onclick = e => {
  const button = e.target.closest('button')
  if (!button) return
  kind = button.dataset.kind
  show()
}
byId('tips').onclick = e => {
  if (e.target.tagName !== 'BUTTON') return
  query.value = e.target.textContent
  kind = ''
  show()
}
byId('clear').onclick = () => { query.value = kind = ''; show(); query.focus() }
// Also works when the same link is selected twice.
document.addEventListener('click',e => {
  const link = e.target.closest('a[href^="#"]')
  if (link && link.hash === location.hash) { e.preventDefault(); reveal() }
})
window.addEventListener('hashchange',reveal)
query.value = new URLSearchParams(location.search).get('q') || ''
show()
if (location.hash) reveal()
else query.focus()
