// Only forward storage operations. Never forward a page-supplied runtime message.
window.addEventListener('message', async event => {
  if (event.source !== window || event.origin !== location.origin || !event.data?.injexStorage) return
  const {injexStorage:id,request,op,key,value} = event.data
  if (typeof id !== 'string' || typeof request !== 'string') return
  let reply
  try {
    reply = await chrome.runtime.sendMessage({type:'script-data',id,op,key,value})
    if (!reply) throw Error('Reload the tab to reconnect to InjexJs.')
  } catch (error) { reply = {error:error.message} }
  window.postMessage({injexReply:id,request,...reply},location.origin)
})

chrome.runtime.onMessage.addListener(message => {
  if (message.type === 'script-change' && message.origin === location.origin) {
    window.postMessage({injexReply:message.id,changed:message.keys},location.origin)
  }
})
