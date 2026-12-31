import {icons} from './icons.js'

export function el(tag,text = '',cls = '') {
  const node = document.createElement(tag)
  node.className = cls
  node.textContent = text
  return node
}
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.setAttribute('aria-hidden','true')
  svg.classList.add('icon')
  svg.innerHTML = icons[name]
  return svg
}
export function button(text,action,cls = '',symbol) {
  const btn = el('button','',cls)
  btn.type = 'button'
  if (symbol) btn.append(icon(symbol))
  btn.append(el('span',text,'label'))
  btn.onclick = action
  return btn
}
export function iconButton(name,action,symbol,cls = '') {
  const btn = el('button','','icon-only ' + cls)
  btn.type = 'button'
  btn.append(icon(symbol))
  btn.title = name
  btn.setAttribute('aria-label',name)
  btn.onclick = action
  return btn
}
// Change a button's text without dropping its icon.
export function setLabel(btn,text) {
  (btn.querySelector('.label') || btn).textContent = text
}

export function themePicker(labels = false) {
  const symbols = {system:'monitor',light:'sun',dark:'moon'}
  const group = el('div','','segmented')
  group.setAttribute('role','radiogroup')
  group.setAttribute('aria-label','Theme')
  for (const choice of injexTheme.choices) {
    const name = choice[0].toUpperCase() + choice.slice(1)
    const label = el('label')
    label.title = name + ' theme'
    const input = el('input')
    input.type = 'radio'
    input.name = 'theme'
    input.value = choice
    input.setAttribute('aria-label',name + ' theme')
    input.onchange = () => injexTheme.set(choice)
    label.append(input,icon(symbols[choice]))
    if (labels) label.append(el('span',name))
    group.append(label)
  }
  const sync = () => { for (const input of group.querySelectorAll('input')) input.checked = input.value === injexTheme.get() }
  window.addEventListener('themechange',sync)
  sync()
  return group
}

// Styled replacement for confirm(). Resolves to true only if the action is chosen.
export function ask(title,message,action,danger = false,field,close = 'Cancel') {
  return new Promise(resolve => {
    const dialog = el('dialog','','ask')
    const heading = el('h2',title)
    heading.id = 'askTitle'
    dialog.setAttribute('aria-labelledby',heading.id)
    const cancel = button(close,() => dialog.close())
    const accept = button(action,() => dialog.close('yes'),'accept ' + (danger ? 'destructive' : 'primary'))
    const bar = el('footer')
    bar.append(el('div','','spacer'),cancel,accept)
    dialog.append(heading,el('p',message),...(field ? [field] : []),bar)
    dialog.onclose = () => { dialog.remove(); resolve(dialog.returnValue === 'yes') }
    document.body.append(dialog)
    dialog.showModal()
    ;(field?.querySelector('select') || (danger ? cancel : accept)).focus()
  })
}

function place(node,anchor) {
  const at = anchor.getBoundingClientRect(), {offsetWidth:w,offsetHeight:h} = node
  node.style.left = Math.max(8,Math.min(at.left,innerWidth - w - 8)) + 'px'
  node.style.top = Math.max(8,at.bottom + 6 + h > innerHeight ? at.top - h - 6 : at.bottom + 6) + 'px'
}
// Rich tooltip for hover, keyboard focus and touch. rows() returns [label, text] pairs.
let tips = 0
export function tooltip(node,title,rows) {
  let tip, timer
  const hide = () => { clearTimeout(timer); tip?.remove(); tip = null; node.removeAttribute('aria-describedby') }
  const show = () => {
    clearTimeout(timer)
    if (tip || !node.isConnected) return
    tip = el('div','','tooltip')
    tip.id = 'tip-' + ++tips
    tip.setAttribute('role','tooltip')
    tip.popover = 'manual'
    tip.append(el('strong',title))
    const table = el('dl')
    for (const [name,text] of rows()) table.append(el('dt',name),el('dd',text))
    tip.append(table)
    // Stay open while the pointer moves onto the tooltip.
    tip.onmouseenter = () => clearTimeout(timer)
    tip.onmouseleave = later
    document.body.append(tip)
    tip.showPopover()
    place(tip,node)
    node.setAttribute('aria-describedby',tip.id)
  }
  const later = () => { clearTimeout(timer); timer = setTimeout(hide,150) }
  node.tabIndex = 0
  node.onmouseenter = () => { clearTimeout(timer); timer = setTimeout(show,120) }
  node.onmouseleave = later
  node.onfocus = node.onclick = show
  node.onblur = later
  node.onkeydown = e => { if (e.key === 'Escape' && tip) { e.preventDefault(); hide() } }
  return node
}
// Tooltips live outside the list, so clear them before it is redrawn.
export const clearTooltips = () => document.querySelectorAll('.tooltip').forEach(n => n.remove())

// Button that opens a list of actions. Falsy items are skipped. An item can explain itself with a hint.
export function menuButton(name,items,btn = iconButton(name,null,'ellipsis-vertical','ghost')) {
  btn.onclick = () => {
    const menu = el('div','','menu')
    menu.popover = 'auto'
    menu.setAttribute('role','menu')
    for (const item of items().filter(Boolean)) {
      const entry = button(item.text,() => { menu.hidePopover(); item.run() },'ghost ' + (item.danger ? 'danger' : ''),item.icon)
      entry.setAttribute('role','menuitem')
      if (item.hint) entry.querySelector('.label').append(el('small',item.hint))
      entry.disabled = !!item.disabled
      menu.append(entry)
    }
    menu.onkeydown = e => {
      const step = {ArrowDown:1,ArrowUp:-1}[e.key]
      if (!step) return
      e.preventDefault()
      const entries = [...menu.querySelectorAll('button:enabled')]
      entries.at((entries.indexOf(document.activeElement) + step) % entries.length).focus()
    }
    menu.ontoggle = e => { if (e.newState === 'closed') menu.remove() }
    document.body.append(menu)
    menu.showPopover()
    const at = btn.getBoundingClientRect(), {offsetWidth:w,offsetHeight:h} = menu
    menu.style.left = Math.max(8,at.right - w) + 'px'
    menu.style.top = Math.max(8,at.bottom + 4 + h > innerHeight ? at.top - h - 4 : at.bottom + 4) + 'px'
    menu.querySelector('button:enabled')?.focus()
  }
  btn.setAttribute('aria-haspopup','menu')
  return btn
}
export const openGuide = (section = '') => chrome.tabs.create({url:chrome.runtime.getURL('guide.html' + (section && '#' + section))})

// Show or clear an error inside a role="alert" element.
export function showError(target,message = '') {
  target.replaceChildren()
  if (!message) return
  target.append(icon('circle-alert'),el('p',message,'grow'))
  if (message.includes('Allow User Scripts'))
    target.append(button('Open extension details',() => chrome.tabs.create({url:'chrome://extensions/?id=' + chrome.runtime.id})))
  else if (message.includes('Open Settings') && !document.querySelector('main.settings'))
    target.append(button('Open Settings',() => chrome.tabs.create({url:chrome.runtime.getURL('settings.html')})))
}

// Static markup declares icons with data-icon.
for (const node of document.querySelectorAll('[data-icon]')) {
  if (node.tagName === 'BUTTON' && node.textContent) node.replaceChildren(el('span',node.textContent,'label'))
  node.prepend(icon(node.dataset.icon))
}
document.addEventListener('click',event => event.target.closest('.close')?.closest('dialog').close())
