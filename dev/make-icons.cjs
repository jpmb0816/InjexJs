// Draws extension/icons/*.png. Run: node dev/make-icons.cjs
const {chromium} = require('playwright-core')
const path = require('node:path')
const out = path.resolve(__dirname,'../extension/icons')

function svg(size) {
  // Thin parts disappear at toolbar size, so small icons use a larger, simpler syringe.
  const small = size < 32
  const syringe = small ?
    `<rect x="47" y="34" width="34" height="50" rx="7" fill="#fff"/><path d="M47 60H81V77a7 7 0 0 1-7 7H54a7 7 0 0 1-7-7Z" fill="#67e8f9"/>
     <path d="M64 86V118M64 32V14M48 12H80M38 34H90" stroke="#fff" stroke-width="11" stroke-linecap="round"/>` :
    `<rect x="49" y="35" width="30" height="50" rx="6" fill="#fff"/><path d="M49 59H79V79a6 6 0 0 1-6 6H55a6 6 0 0 1-6-6Z" fill="#67e8f9"/>
     <path d="M64 87V116M64 33V17M51 15H77M41 35H87" stroke="#fff" stroke-width="8" stroke-linecap="round"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 128 128">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#6366f1"/><stop offset="1" stop-color="#4338ca"/></linearGradient></defs>
    <rect width="128" height="128" rx="${small ? 26 : 30}" fill="url(#g)"/><g transform="rotate(45 64 64)">${syringe}</g></svg>`
}
async function run() {
  const browser = await chromium.launch({channel:'chromium'})
  try {
    const page = await browser.newPage()
    for (const size of [16,32,48,128]) {
      await page.setViewportSize({width:size,height:size})
      await page.setContent('<style>body{margin:0}svg{display:block}</style>'+svg(size))
      await page.screenshot({path:path.join(out,'icon'+size+'.png'),omitBackground:true})
    }
    if (process.env.SHOTS) {
      // Preview each size on light and dark toolbars, plus an enlarged view.
      const row = [16,32,48,128].map(s => svg(s).replaceAll('"g"','"g'+s+'"').replace('#g)','#g'+s+')')).join('')
      const zoom = [16,32].map(s => svg(s).replace(/width="\d+" height="\d+"/,'width="128" height="128"').replaceAll('"g"','"z'+s+'"').replace('#g)','#z'+s+')')).join('')
      await page.setViewportSize({width:640,height:340})
      await page.setContent('<style>body{margin:0}div{display:flex;gap:20px;align-items:center;padding:20px}</style><div style="background:#fff">'+row+zoom+'</div><div style="background:#202124">'+row+zoom+'</div>')
      await page.screenshot({path:path.join(process.env.SHOTS,'icons.png')})
    }
  } finally { await browser.close() }
}
run().catch(e => {console.error(e); process.exitCode=1})
