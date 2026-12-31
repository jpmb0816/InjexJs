// Loaded as a blocking script in <head> so pages never flash the wrong theme.
(() => {
  const choices = ['system','light','dark']
  const dark = matchMedia('(prefers-color-scheme: dark)')
  function get() {
    const saved = localStorage.getItem('theme')
    return choices.includes(saved) ? saved : 'system'
  }
  function apply() {
    const choice = get()
    document.documentElement.dataset.theme = choice === 'system' ? (dark.matches ? 'dark' : 'light') : choice
    window.dispatchEvent(new Event('themechange'))
  }
  window.injexTheme = {
    choices, get,
    set(choice) { localStorage.setItem('theme',choice); apply() }
  }
  dark.addEventListener('change',apply)
  // Fires in the other open InjexJs pages.
  window.addEventListener('storage',event => { if (event.key === 'theme' || event.key === null) apply() })
  apply()
})()
