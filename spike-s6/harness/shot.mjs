/** `node harness/shot.mjs <scenario> [press text]`: a PNG per theme at 380 px, into shots/. @module */
import { fileURLToPath } from 'node:url'
import { launch } from './browser.mjs'
import { makeHost } from './standin.mjs'
import { scenarios } from './scenarios.mjs'

const [name, press] = process.argv.slice(2)
const PAGE = fileURLToPath(new URL('../panel/index.html', import.meta.url))
const out = (theme) => fileURLToPath(new URL(`../shots/${name}${press ? '-' + press.toLowerCase().replace(/\W+/g, '-') : ''}-${theme}.png`, import.meta.url))
const browser = await launch()
for (const theme of ['light', 'dark']) {
  const view = await browser.page(PAGE, { host: makeHost(scenarios[name]), theme })
  if (press) await view.press(press)
  console.log(await view.screenshot(out(theme)), view.issues.length ? view.issues : '')
  await view.close()
}
await browser.close()
