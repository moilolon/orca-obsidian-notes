import { assert, test } from 'orca/testing'
import { headingText, plainSnippet } from './plain'

test('shows a search hit as plain text, half a link at its end included', () => {
  assert.equal(plainSnippet('…the builds. ### Inspector de **pedidos** Ticket: [GLCG-16694](https://guess.atlassian.net…'), '…the builds. Inspector de pedidos Ticket: GLCG-16694')
  assert.equal(plainSnippet('- [ ] See [[Release|the release]] and `code`'), 'See the release and code')
})

test('a heading as plain text keeps an escaped bracket as text, but in code, whose backslashes stay', () => {
  assert.equal(headingText('a \\[[Note]] and \\[b\\] **c**'), 'a [[Note]] and [b] c')
  // Code is as before: its marks dropped, its backslashes kept.
  assert.equal(headingText('a `\\[y\\]` and `\\[[x]]` code'), 'a \\y\\ and \\x code')
})
