/** `node harness/check.mjs`: renders each scenario once in a headless browser; fails when the page throws or shows nothing. @module */
import { fileURLToPath } from 'node:url'
import { launch, findBrowser } from './browser.mjs'
import { makeHost } from './standin.mjs'
import { broken, scenarios } from './scenarios.mjs'

const PAGE = fileURLToPath(new URL('../panel/index.html', import.meta.url))
const all = process.argv.includes('--broken') ? broken : scenarios

console.log(`browser: ${findBrowser()}`)
const browser = await launch()
let failed = 0
for (const [name, scenario] of Object.entries(all)) {
  for (const theme of ['light', 'dark']) {
    const view = await browser.page(PAGE, { host: makeHost(scenario), theme })
    const text = await view.text()
    const problems = [...view.issues, ...(text ? [] : ['the page shows nothing']), ...(scenario.expect && !text.includes(scenario.expect) ? [`expected "${scenario.expect}"`] : [])]
    console.log(`${problems.length ? 'FAIL' : 'ok  '} ${name}/${theme}  "${text.slice(0, 70)}"${problems.map((p) => '\n       ' + p.split('\n')[0]).join('')}`)
    failed += problems.length ? 1 : 0
    await view.close()
  }
}
await browser.close()
process.exit(failed ? 1 : 0)
