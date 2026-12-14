import { assert, test } from 'orca/testing'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { splitTitle } from './sections'
import { allSegments, noteSegments, renumberable, taskOnLine, taskParts, taskTickable, tickable } from './segments'
import type { Segment, Task } from './types'

test('turns an Obsidian callout into its own segment', () => {
  const segments = noteSegments('Intro\n\n> [!warning] One client\n> Only one at a time.\n> Really.\n\nAfter')
  assert.deepEqual(segments, [
    { kind: 'markdown', text: 'Intro\n' },
    { kind: 'callout', tone: 'warning', title: 'One client', text: 'Only one at a time. Really.' },
    { kind: 'markdown', text: '\nAfter' }
  ])
})

test('an embed of a note is a link wherever a link to a note is: a button in a paragraph, a list and a numbered item, bold text in a callout, a task and a heading', () => {
  const segments = noteSegments(
    ['Own line:', '', '![[Garden target#Tools]]', '', '- item ![[Garden target|the target]]', '', '> [!note] T', '> in a callout ![[Garden target]]', '', '- [ ] a task ![[Garden target]]', '', '## Head ![[Garden target]]', '', '1. numbered ![[Garden target]]', '2. [ ] numbered task ![[Garden target]]'].join('\n'),
    'Doc.md'
  )
  const embed = (text: string, target = 'Garden target') => ({ kind: 'note', text, target, embed: true })
  assert.deepEqual(segments[0], { kind: 'markdown', text: 'Own line:\n' })
  assert.deepEqual(segments[1], { kind: 'rich', runs: [embed('Garden target#Tools')] })
  assert.deepEqual(segments[2], { kind: 'list', items: [{ level: 0, marker: '•', runs: [{ kind: 'text', text: 'item ' }, embed('the target')] }] })
  const callout = segments[3]
  assert.equal(callout.kind === 'callout' && callout.text, 'in a callout **Garden target**')
  const task = segments[4]
  assert.equal(task.kind === 'tasks' && task.items[0].text, 'a task **Garden target**')
  const heading = segments[5]
  assert.equal(heading.kind === 'heading' && heading.text, 'Head Garden target')
  const numbered = segments[6]
  assert.deepEqual(numbered.kind === 'tasks' && numbered.items.map((item) => item.runs ?? item.text), [[{ kind: 'text', text: 'numbered ' }, embed('Garden target')], 'numbered task **Garden target**'])
})

test('names an untitled callout after its type and maps unknown types to neutral', () => {
  const [callout] = noteSegments('> [!TIP]\n> Short')
  assert.deepEqual(callout, { kind: 'callout', tone: 'success', title: 'Tip', text: 'Short' })
  const [other] = noteSegments('> [!custom] Mine\n> Body')
  assert.equal(other.kind === 'callout' && other.tone, 'neutral')
})

test('makes each heading its own segment, levels past 4 drawn as 4, inline marks dropped', () => {
  const segments = noteSegments('# TODO\n\n## Tickets **en** curso\nText\n###### Deep `code`\n```\n# not a heading\n```')
  assert.deepEqual(segments, [
    { kind: 'heading', level: 1, text: 'TODO', markdown: '# TODO' },
    { kind: 'heading', level: 2, text: 'Tickets en curso', markdown: '## Tickets **en** curso', runs: [{ kind: 'text', text: 'Tickets ' }, { kind: 'text', text: 'en', bold: true }, { kind: 'text', text: ' curso' }] },
    { kind: 'markdown', text: 'Text' },
    { kind: 'heading', level: 4, text: 'Deep code', markdown: '#### Deep `code`', runs: [{ kind: 'text', text: 'Deep ' }, { kind: 'text', text: 'code', code: true }] },
    { kind: 'markdown', text: '```\n# not a heading\n```' }
  ])
})

test('leaves a callout-looking line inside a code fence alone', () => {
  const segments = noteSegments('```\n> [!warning] not a callout\n```')
  assert.equal(segments.length, 1)
  assert.equal(segments[0].kind, 'markdown')
})

test('draws a paragraph that links to notes as runs, its links to press; code and web links stay', () => {
  const segments = noteSegments('[[A]] and [b](B.md) and [web](https://x.y) and `[[code]]` **bold [[C|see]]**.\n```\n[[fenced]]\n```', 'Docs/TODO.md')
  assert.deepEqual(segments, [
    {
      kind: 'rich',
      runs: [
        { kind: 'note', text: 'A', target: 'A' },
        { kind: 'text', text: ' and ' },
        { kind: 'note', text: 'b', target: 'Docs/B.md' },
        { kind: 'text', text: ' and ' },
        { kind: 'link', text: 'web', href: 'https://x.y' },
        { kind: 'text', text: ' and ' },
        { kind: 'text', text: '[[code]]', code: true },
        { kind: 'text', text: ' ' },
        { kind: 'text', text: 'bold ', bold: true },
        { kind: 'note', text: 'see', target: 'C' },
        { kind: 'text', text: '.' }
      ]
    },
    { kind: 'markdown', text: '```\n[[fenced]]\n```' }
  ])
})

test('leaves to Orca the text with no link to the vault, and draws a whole list when one item has one', () => {
  assert.deepEqual(noteSegments('Plain *text* and [web](https://x.y).\n\n- One\n- Two\n\n1. See [[A]]\n   - nested https://x.y/z.\n2. Last'), [
    { kind: 'markdown', text: 'Plain *text* and [web](https://x.y).\n\n- One\n- Two\n' },
    {
      kind: 'list',
      items: [
        { level: 0, marker: '1.', runs: [{ kind: 'text', text: 'See ' }, { kind: 'note', text: 'A', target: 'A' }] },
        { level: 1, marker: '•', runs: [{ kind: 'text', text: 'nested ' }, { kind: 'link', text: 'https://x.y/z', href: 'https://x.y/z' }, { kind: 'text', text: '.' }] },
        { level: 0, marker: '2.', runs: [{ kind: 'text', text: 'Last' }] }
      ]
    }
  ])
})

test('keeps a callout title plain text, its links included', () => {
  const [callout] = noteSegments('> [!note] See [[Other]]\n> Body')
  assert.equal(callout.kind === 'callout' && callout.title, 'See Other')
})

test('makes an image on a line of its own a segment, by name or by its path from the note', () => {
  const segments = noteSegments('Before\n![[pic.png|300]]\n![The plan](../img/plan%201.jpg)\nInline ![[pic.png]] stays\n\n![web](https://x.y/a.png)', 'Docs/TODO.md')
  assert.deepEqual(segments, [
    { kind: 'markdown', text: 'Before' },
    { kind: 'image', target: 'pic.png', alt: 'pic.png', width: 300 },
    { kind: 'image', target: 'img/plan 1.jpg', alt: 'The plan' },
    { kind: 'markdown', text: 'Inline ![pic.png](<pic.png>) stays\n', images: [{ src: 'pic.png', alt: 'pic.png', target: 'Docs/pic.png' }] },
    { kind: 'badges', items: [{ alt: 'web', url: 'https://x.y/a.png' }] }
  ])
})

test('reads a README HTML block like the rest of the note, each piece lined up as the block says', () => {
  const readme = [
    '<div align="center">',
    '',
    '# <img src="assets/icon.png" alt="" width="40"> Vault',
    '',
    '**Tagline**',
    '',
    '[![Obsidian](https://img.shields.io/badge/Obsidian-7C3AED)](https://obsidian.md/)',
    '<a href="https://git-scm.com/"><img src="https://img.shields.io/badge/Git-F05032" alt="Git"></a>',
    '',
    '<img src="assets/cover.png" alt="The cover" width="820">',
    '',
    '</div>',
    '',
    '## After',
    '<p align="right"><img src="assets/cover.png" alt="Again" width="40"></p>',
    'Plain'
  ].join('\n')
  assert.deepEqual(noteSegments(readme, 'Docs/README.md'), [
    { kind: 'heading', level: 1, text: 'Vault', markdown: '# Vault', icon: 'Docs/assets/icon.png', align: 'center' },
    { kind: 'markdown', text: '\n**Tagline**\n', align: 'center' },
    {
      kind: 'badges',
      items: [
        { alt: 'Obsidian', url: 'https://img.shields.io/badge/Obsidian-7C3AED' },
        { alt: 'Git', url: 'https://img.shields.io/badge/Git-F05032' }
      ],
      align: 'center'
    },
    { kind: 'image', target: 'Docs/assets/cover.png', alt: 'The cover', width: 820, align: 'center' },
    { kind: 'heading', level: 2, text: 'After', markdown: '## After' },
    { kind: 'image', target: 'Docs/assets/cover.png', alt: 'Again', width: 40, align: 'right' },
    { kind: 'markdown', text: 'Plain' }
  ])
  assert.deepEqual(splitTitle(noteSegments(readme, 'Docs/README.md'), 'README').align, 'center')
})

test('takes a vault icon before a heading text, outside an HTML block, and drops the tag', () => {
  const segments = noteSegments('# <img src="icon.png" width="32"> Name\nText', 'README.md')
  assert.deepEqual(segments[0], { kind: 'heading', level: 1, text: 'Name', markdown: '# Name', icon: 'icon.png' })
  assert.equal(splitTitle(segments, 'README').icon, 'icon.png')
})

test('joins the lines a paragraph or list item wraps over, and leaves code and tables', () => {
  const text = 'One\ntwo.\n\n- Item\n  goes on.\n- Next\n\n```\na\nb\n```\n| a |\n| b |\nHard  \nbreak'
  assert.deepEqual(noteSegments(text), [
    { kind: 'markdown', text: 'One two.\n\n- Item goes on.\n- Next\n\n```\na\nb\n```\n| a |\n| b |\nHard  \nbreak' }
  ])
})

test('reads a task line: its level, status and text', () => {
  assert.deepEqual(taskOnLine('- [ ] Buy'), { level: 0, status: 'todo', text: 'Buy' })
  assert.deepEqual(taskOnLine('\t* [x] Done'), { level: 1, status: 'done', text: 'Done' })
  assert.deepEqual(taskOnLine('    - [-] Dropped'), { level: 2, status: 'cancelled', text: 'Dropped' })
  assert.deepEqual(taskOnLine('- [?] Odd'), { level: 0, status: 'todo', text: 'Odd' })
  assert.equal(taskOnLine('- plain'), null)
})

test('makes tasks in a row one segment, apart from the prose, their links as bold text', () => {
  assert.deepEqual(noteSegments('Intro\n- [ ] One [[A]]\n\n- [/] Two\nAfter'), [
    { kind: 'markdown', text: 'Intro' },
    { kind: 'tasks', items: [{ level: 0, status: 'todo', text: 'One **A**', line: 2, raw: '- [ ] One [[A]]' }, { level: 0, status: 'doing', text: 'Two', line: 4, raw: '- [/] Two' }] },
    { kind: 'markdown', text: 'After' }
  ])
})

test('draws lines of file links alone where they are, one segment for lines in a row', () => {
  assert.deepEqual(noteSegments('Templates\n![[[V] Hours.json]]\n- [[plan.pdf|The plan]], [sheet](a.xlsx)\nSee [[x.pdf]] here', 'Docs/TODO.md'), [
    { kind: 'markdown', text: 'Templates' },
    {
      kind: 'files',
      items: [
        { label: '[V] Hours.json', target: '[V] Hours.json' },
        { label: 'The plan', target: 'plan.pdf' },
        { label: 'sheet', target: 'Docs/a.xlsx' }
      ]
    },
    { kind: 'rich', runs: [{ kind: 'text', text: 'See ' }, { kind: 'file', text: 'x.pdf', target: 'x.pdf' }, { kind: 'text', text: ' here' }] }
  ])
})

test('makes a mermaid block a diagram segment, keeping the block to show when it cannot be drawn', () => {
  assert.deepEqual(noteSegments('Before\n```mermaid\ngraph TD\nA --> B\n```\nAfter'), [
    { kind: 'markdown', text: 'Before' },
    { kind: 'diagram', code: 'graph TD\nA --> B', markdown: '```mermaid\ngraph TD\nA --> B\n```' },
    { kind: 'markdown', text: 'After' }
  ])
})

test('gives a task the number of its line in the file and that line as the file has it', () => {
  const tasks = (text: string) => noteSegments(text).flatMap((segment) => (segment.kind === 'tasks' ? segment.items : [])).map((task) => [task.line, task.raw])
  // Front matter, and comments over several lines or inside a line, are counted although they are left out.
  assert.deepEqual(tasks('---\ntags: [a]\n---\n# T\n%%\nhidden\n%%\n- [ ] One %%x%% 🔼\n\n  - [x] Two'), [
    [8, '- [ ] One %%x%% 🔼'],
    [10, '  - [x] Two']
  ])
  // CRLF ends are not part of the line.
  assert.deepEqual(tasks('# T\r\n- [ ] One\r\n- [ ] Two'), [[2, '- [ ] One'], [3, '- [ ] Two']])
  // A CRLF note that ends in a comment, with or without a final line end, or has one in the middle, reads the same.
  for (const end of ['', '\r\n']) {
    for (const comment of ['%% c %%', '<!-- c -->', '%%\r\nc\r\n%%']) {
      assert.deepEqual(tasks(`# T\r\n- [ ] One\r\n- [ ] Two\r\n${comment}${end}`), [[2, '- [ ] One'], [3, '- [ ] Two']], JSON.stringify(comment + end))
    }
  }
  assert.deepEqual(tasks('# T\r\n- [ ] One\r\n%% c %%\r\n- [ ] Two\r\n'), [[2, '- [ ] One'], [4, '- [ ] Two']])
  // A lone CR at the very end of the file is no line end: the line is plain Markdown, as it was, not a task that could never be ticked.
  assert.deepEqual(tasks('# T\r\n- [ ] One\r'), [])
  // A CRLF code block with a comment mark inside keeps its content, and the task after it its line and its bytes.
  assert.deepEqual(tasks('```\r\n%%\r\n```\r\n- [ ] After\r\n'), [[4, '- [ ] After']])
  for (const lf of ['```\n%%\n```\n- [ ] After\n', 'A\n```js\n%% x %%\n```\n%% c %%\n- [ ] After\n%% d %%', '%% a\n```\n```\n%%\n- [ ] After\n```\n%%\n```']) {
    const crlf = lf.replace(/\n/g, '\r\n')
    assert.deepEqual(tasks(crlf), tasks(lf), JSON.stringify(lf))
    assert.deepEqual(noteSegments(crlf), noteSegments(lf), JSON.stringify(lf))
  }
  // A task in code is no task; one in an HTML block on a whole line of the file has that line.
  assert.deepEqual(tasks('```\n- [ ] Code\n```\n<div align="center">\n\n- [ ] Inside\n\n</div>\n- [ ] After'), [[6, '- [ ] Inside'], [9, '- [ ] After']])
})

test('a task inside a details block or another HTML block keeps its line and that line when it is a whole line of the file', () => {
  const tasks = (text: string) => allSegments(noteSegments(text)).flatMap((segment) => (segment.kind === 'tasks' ? segment.items : [])).map((task) => [task.text, task.line, task.raw])
  // In a fold, a div, a fold inside a fold and a fold inside a div, with front matter, a comment and CRLF before.
  const note = '---\ntags: [a]\n---\n%% c\nd %%\n<details>\n<summary>S</summary>\n\n- [ ] In fold %%x%%\n\n<details><summary>T</summary>\n\n  - [x] Deeper\n\n</details>\n</details>\n\n<div align="center">\n\n- [ ] In div\n\n<details>\n<summary>U</summary>\n\n- [ ] Fold in div\n\n</details>\n\n</div>'
  const expected = [
    ['In fold', 9, '- [ ] In fold %%x%%'],
    ['Deeper', 13, '  - [x] Deeper'],
    ['In div', 20, '- [ ] In div'],
    ['Fold in div', 25, '- [ ] Fold in div']
  ]
  assert.deepEqual(tasks(note), expected)
  assert.deepEqual(tasks(note.replace(/\n/g, '\r\n')), expected)
  // A summary without a blank line after it: the line after it is the block's whole, but one indented loses its indentation.
  assert.deepEqual(tasks('<details><summary>S</summary>\n- [ ] Whole\n</details>'), [['Whole', 2, '- [ ] Whole']])
  assert.deepEqual(tasks('<details><summary>S</summary>\n  - [ ] Cut\n</details>'), [['Cut', undefined, undefined]])
  // A line cut out of a longer one keeps neither: after an opening tag, before a closing one, after a summary, or on a
  // line a details block opens in the middle of.
  assert.deepEqual(tasks('<div>- [ ] Cut\n\n</div>'), [['Cut', undefined, undefined]])
  assert.deepEqual(tasks('<div>\n\n- [ ] Cut</div>'), [['Cut', undefined, undefined]])
  assert.deepEqual(tasks('<details><summary>S</summary>- [ ] Cut\n\n</details>'), [['Cut', undefined, undefined]])
  assert.deepEqual(tasks('Text <details><summary>S</summary>\n\n- [ ] Whole\n\n</details> - [ ] After'), [['Whole', 3, '- [ ] Whole']])
  // What follows a block's closing tag on its line is read again, as no whole line.
  assert.deepEqual(tasks('<p>a</p><div>- [ ] Cut</div>\n- [ ] Top'), [['Cut', undefined, undefined], ['Top', 2, '- [ ] Top']])
  // A block that never closes holds the rest of the note, whose lines are whole; a table handed on whole holds no task.
  assert.deepEqual(tasks('<div>\n\n- [ ] Held'), [['Held', 3, '- [ ] Held']])
  assert.deepEqual(tasks('<table>\n<tr><td>\n\n- [ ] In a cell\n\n</td></tr>\n</table>'), [])
})

test('a numbered task that recurs inside a block renumbers only a list of whole lines of the block, as the worker reads the file', () => {
  const numbered = (text: string) => allSegments(noteSegments(text)).flatMap((segment) => (segment.kind === 'tasks' ? segment.items : [])).filter((task) => !task.plain).map((task) => [task.line, task.renumber, taskTickable(task)])
  // Its list ends at a blank line inside the fold: it can be renumbered.
  assert.deepEqual(numbered('<details><summary>S</summary>\n\n1. [ ] Wash 🔁 every week\n2. [ ] Dry\n\n</details>'), [[3, true, true], [4, true, true]])
  // The closing tag on the line after the list is a shape not held, in the file as here.
  assert.deepEqual(numbered('<details><summary>S</summary>\n\n1. [ ] Wash 🔁 every week\n2. [ ] Dry\n</details>'), [[3, false, false], [4, false, true]])
  // The file's list runs onto a line the block cuts: not the block's lines, so not renumbered here.
  assert.deepEqual(numbered('<div>\n\n1. [ ] Wash 🔁 every week\n2. Dry</div>'), [[3, false, false]])
})

test('says which task lines can be pressed: [ ], [x] and [X], and, when they recur, only with a rule that is read', () => {
  assert.equal(taskParts('  - [x] Done 📅 2026-03-04')?.mark, 'x')
  assert.equal(taskParts('- plain'), null)
  for (const raw of ['- [ ] A', '* [x] B', '\t+ [X] C 📅 2026-03-04 #t']) assert.equal(tickable(raw), true, raw)
  for (const raw of ['- [/] A', '- [-] B', '- [>] C', '- [!] D', '- [?] E', '- [ ] Again 🔁 every month on the 2nd Tuesday', '- [x] Again ✅ 2026-03-01 🔁 every other day', '- [ ] Again 🔁 every week 🆔 abc', '- [ ] Again 🔁 every week ➕ 2026-03-01', '- plain', '']) assert.equal(tickable(raw), false, raw)
  // A rule that is read can be pressed; one that is not, and a rule that lands on a day the month lacks, cannot.
  for (const raw of ['- [ ] Again 🔁 every week', '- [x] Again ✅ 2026-03-01 🔁 every day 📅 2026-03-01']) assert.equal(tickable(raw), true, raw)
  assert.equal(tickable('- [ ] Again 🔁 every 2 months 📅 2026-12-31'), false)
  // A 🔁 the reader does not take as the rule, wherever it is, is not pressable: the series would end silently.
  for (const raw of ['- [ ] Say 🔁 is a sign: not a rule', '- [ ] T 🔁 every week until 2027-01-01 📅 2026-12-14', '- [ ] T 🔁 every 1.5 weeks 📅 2026-12-14', '- [ ] T 🔁 every -1 weeks 📅 2026-12-14', '- [ ] T 🔁 every week 📅 2026-12-14 [[Other]]', '- [ ] T 🔁 every week 📅 2026-12-14 %%c%%', '- [ ] T 🔁 every week %%c%% 📅 2026-12-14']) assert.equal(tickable(raw), false, raw)
  // Several rules, a day twice and a day off the calendar on a task that recurs.
  for (const raw of ['- [ ] T 🔁 every week 🔁 every day 📅 2026-12-14', '- [ ] T 🔁 every week 📅 2026-12-01 📅 2026-12-14', '- [ ] T 🔁 every week 📅 2026-02-30', '- [ ] T 🔁 every year 📅 0099-01-01', '- [ ] T 🔁 every year 📅 0999-01-01', '- [ ] T 🔁 every day 📅 9999-12-31']) assert.equal(tickable(raw), false, raw)
  // A task that does not recur keeps its days as they are.
  assert.equal(tickable('- [ ] T 📅 2026-12-01 📅 2026-12-14'), true)
})

// Phase 10: numbered tasks.

test('reads a numbered task as a task: its marker as written, its level, its status and its fields', () => {
  assert.deepEqual(taskOnLine('1. [ ] One 📅 2026-12-14'), { level: 0, status: 'todo', text: 'One', due: '2026-12-14', marker: '1.' })
  assert.deepEqual(taskOnLine('    12) [x] Two'), { level: 2, status: 'done', text: 'Two', marker: '12)' })
  assert.deepEqual(taskParts('3. [x] Three'), { head: '3. [', mark: 'x', gap: '] ', content: 'Three' })
  // A bullet task has no marker, and a number with no box, or a box with no space, is no task.
  assert.equal(taskOnLine('- [ ] One')?.marker, undefined)
  for (const line of ['1. One', '1.[ ] One', '1 [ ] One', '1.. [ ] One', 'a. [ ] One', '1234567890. [ ] One']) assert.equal(taskOnLine(line), null, line)
  assert.equal(tickable('1. [ ] One'), true)
  assert.equal(tickable('2) [x] Two'), true)
  assert.equal(tickable('1. [/] One'), false)
})

test('a numbered task that does not recur can be pressed wherever it is; one that recurs only in a list that can be renumbered', () => {
  const task = (text: string, at = 0): Task => noteSegments(text).flatMap((segment) => (segment.kind === 'tasks' ? segment.items : []))[at]
  assert.equal(taskTickable(task('1. [ ] One\nstray\n3. [ ] Three')), true)
  assert.equal(taskTickable(task('1. [ ] One 🔁 every week\n2. Two')), true)
  assert.equal(taskTickable(task('1. [ ] One 🔁 every week\nstray')), false)
  // A recurring one already ticked can be unticked, whatever follows it.
  assert.equal(taskTickable(task('1. [x] One 🔁 every week ✅ 2026-12-10\nstray')), true)
  // A rule that is not read is not pressable, in any list.
  assert.equal(taskTickable(task('1. [ ] One 🔁 every month on the 2nd Tuesday\n')), false)
  assert.equal(renumberable(['1. [ ] One 🔁 every week', '2. Two'], 0), true)
  assert.equal(renumberable(['- [ ] One 🔁 every week'], 0), false)
  assert.equal(renumberable(['1. One'], 0), false)
})

test('draws a numbered list that holds a task from its first line to its last, an item that is no task with its own marker and no box', () => {
  const segments = noteSegments('# T\n\n1. Lead in\n2. [ ] One\n3. Two **b** [[A]]\n4) Odd\n\n1. Alone\n2. Plain\n\n- A bullet\n- [ ] Task\n')
  assert.deepEqual(segments, [
    { kind: 'heading', level: 1, text: 'T', markdown: '# T' },
    {
      kind: 'tasks',
      items: [
        { level: 0, status: 'todo', text: 'Lead in', marker: '1.', plain: true },
        { level: 0, status: 'todo', text: 'One', marker: '2.', line: 4, raw: '2. [ ] One', renumber: false },
        {
          level: 0,
          status: 'todo',
          text: 'Two **b** **A**',
          marker: '3.',
          plain: true,
          runs: [{ kind: 'text', text: 'Two ' }, { kind: 'text', text: 'b', bold: true }, { kind: 'text', text: ' ' }, { kind: 'note', text: 'A', target: 'A' }]
        },
        { level: 0, status: 'todo', text: 'Odd', marker: '4)', plain: true }
      ]
    },
    // A numbered list with no task is as it was: Orca's own; a bullet list is split at its task as before.
    { kind: 'markdown', text: '\n1. Alone\n2. Plain\n\n- A bullet' },
    { kind: 'tasks', items: [{ level: 0, status: 'todo', text: 'Task', line: 12, raw: '- [ ] Task' }] }
  ])
})

test('a numbered task keeps the lines under it as a bullet task does: a sub-list and a wrapped line are read as they are', () => {
  const numbered = noteSegments('1. [ ] One\n   wrapped\n   - sub\n2. [ ] Two\n')
  const bullet = noteSegments('- [ ] One\n   wrapped\n   - sub\n- [ ] Two\n')
  const strip = (segments: Segment[]): Segment[] => segments.map((segment) => (segment.kind === 'tasks' ? { ...segment, items: segment.items.map(({ marker: _marker, renumber: _renumber, raw, ...task }) => ({ ...task, raw: raw?.replace(/^(\s*)\d+\./, '$1-') })) } : segment))
  assert.deepEqual(strip(numbered), bullet.map((segment) => (segment.kind === 'tasks' ? { ...segment, items: segment.items.map((task) => ({ ...task })) } : segment)))
  assert.equal(numbered.length, 3)
  assert.deepEqual(numbered[1], { kind: 'markdown', text: '   wrapped\n   - sub' })
  // A numbered task nested in a bullet list and the other way round are tasks of their own level.
  const mixed = noteSegments('- [ ] A\n    1. [ ] B\n    2. [ ] C\n')
  assert.deepEqual(mixed.flatMap((segment) => (segment.kind === 'tasks' ? segment.items.map((task) => [task.level, task.marker, task.renumber]) : [])), [[0, undefined, undefined], [2, '1.', true], [2, '2.', true]])
})

test('a note with numbered tasks and everything else a note holds reads as without them, but for the numbered lists that hold a task', () => {
  const before = [
    '---',
    'tags: [garden]',
    '---',
    '# Plot %% hidden %%',
    '',
    'Intro with [[Release]] and `code`.',
    '',
    '> [!tip] Tip',
    '> Wrapped',
    '> callout.',
    '',
    '- [ ] Bullet task 📅 2026-12-14',
    '    - [x] Nested done ✅ 2026-12-10',
    '- Plain bullet',
    '    1. Numbered under a bullet',
    '',
    '1. First step',
    '2. Second step ([[Release]])',
    '',
    '```',
    '1. [ ] inside a fence',
    '```',
    '',
    '| a | b |',
    '| - | - |',
    '| 1 | 2 |',
    '',
    '![[photo.png]]',
    '',
    '<div align="center">',
    '',
    '- [ ] Inside a block',
    '',
    '</div>',
    '',
    '```mermaid',
    'graph TD',
    '  A --> B',
    '```',
    '',
    '## Tail',
    '- [ ] After 🔁 every week 📅 2026-12-14',
    ''
  ]
  const inserted = ['1. [ ] Rinse 🔁 every week 📅 2026-12-14', '2. Not a task', '3. [x] Done ✅ 2026-12-10', '']
  const at = before.indexOf('## Tail')
  const after = [...before.slice(0, at), ...inserted, ...before.slice(at)]
  const base = noteSegments(before.join('\n'))
  // The block is a segment of its own where it was put; every task below it has its line moved by the lines added.
  const shifted = (segment: Segment): Segment =>
    segment.kind === 'tasks' ? { ...segment, items: segment.items.map((task) => (task.line !== undefined && task.line > at ? { ...task, line: task.line + inserted.length } : task)) } : segment
  const tail = base.findIndex((segment) => segment.kind === 'heading' && segment.text === 'Tail')
  const block: Segment = {
    kind: 'tasks',
    items: [
      { level: 0, status: 'todo', text: 'Rinse', recurrence: 'every week', due: '2026-12-14', marker: '1.', line: at + 1, raw: inserted[0], renumber: true },
      { level: 0, status: 'todo', text: 'Not a task', marker: '2.', plain: true },
      { level: 0, status: 'done', text: 'Done', done: '2026-12-10', marker: '3.', line: at + 3, raw: inserted[2], renumber: true }
    ]
  }
  const read = noteSegments(after.join('\n'))
  assert.deepEqual(read, [...base.slice(0, tail), block, ...base.slice(tail).map(shifted)])
  // The numbered list with no task (one with a link, which the panel draws, and one in a fence) is as it was.
  assert.ok(base.some((segment) => segment.kind === 'list' && segment.items.map((item) => item.marker).join() === '1.,2.'), JSON.stringify(base))
  assert.ok(base.some((segment) => segment.kind === 'markdown' && segment.text.includes('1. [ ] inside a fence')))
  assert.ok(base.some((segment) => segment.kind === 'markdown' && segment.text.includes('    1. Numbered under a bullet')))
})

test('a numbered list that holds a task runs through the lines under its items: a wrapped, lazy or deeper line does not split it', () => {
  const items = (text: string): [string | undefined, string, boolean | undefined][] =>
    noteSegments(text).flatMap((segment) => (segment.kind === 'tasks' ? segment.items.map((task): [string | undefined, string, boolean | undefined] => [task.marker, task.text, task.plain]) : []))
  const markdown = (text: string): string[] => noteSegments(text).flatMap((segment) => (segment.kind === 'markdown' ? [segment.text] : []))
  // A wrapped line after the task: the item after it is the panel's, and only the wrapped line is left to Orca.
  assert.deepEqual(items('1. [ ] task\n   wrapped\n2. plain item\n'), [['1.', 'task', undefined], ['2.', 'plain item', true]])
  assert.deepEqual(markdown('1. [ ] task\n   wrapped\n2. plain item\n'), ['   wrapped'])
  assert.deepEqual(items('1. [ ] task\nlazy continuation\n2. b\n'), [['1.', 'task', undefined], ['2.', 'b', true]])
  // A wrapped line before the task: the item before it is the panel's too.
  assert.deepEqual(items('1. first\n   wrapped\n2. [ ] task\n'), [['1.', 'first', true], ['2.', 'task', undefined]])
  assert.deepEqual(markdown('1. first\n   wrapped\n2. [ ] task\n'), ['   wrapped'])
  // A plain item with a sub-list: the item is the panel's, the sub-list is Orca's, and the next item the panel's again.
  assert.deepEqual(items('1. [ ] a\n2. plain\n    - sub\n    - sub two\n3. plain two\n'), [['1.', 'a', undefined], ['2.', 'plain', true], ['3.', 'plain two', true]])
  assert.deepEqual(markdown('1. [ ] a\n2. plain\n    - sub\n    - sub two\n3. plain two\n'), ['    - sub\n    - sub two'])
  // A blank line, a heading, a rule or a table ends it: what follows is as it was.
  assert.deepEqual(markdown('1. [ ] a\n\n2. b\n'), ['\n2. b\n'])
  assert.deepEqual(markdown('1. [ ] a\n---\n2. b\n'), ['---\n2. b\n'])
})

test('an item of such a list that is no task keeps what a list item had: its links to notes and files as runs, and its images', () => {
  const [tasks] = noteSegments('1. [ ] a\n2. see [[Other]] and **bold**\n3. [[doc.pdf]]\n4. ![](pic.png)\n5. plain\n', 'Docs/N.md')
  assert.equal(tasks.kind, 'tasks')
  if (tasks.kind !== 'tasks') return
  const [, note, file, image, plain] = tasks.items
  assert.deepEqual(note.runs, [{ kind: 'text', text: 'see ' }, { kind: 'note', text: 'Other', target: 'Other' }, { kind: 'text', text: ' and ' }, { kind: 'text', text: 'bold', bold: true }])
  assert.deepEqual(file.runs, [{ kind: 'file', text: 'doc.pdf', target: 'doc.pdf' }])
  assert.equal(image.runs, undefined)
  assert.equal(image.images?.length, 1)
  assert.equal(image.images?.[0].src, 'pic.png')
  assert.equal(plain.runs, undefined)
  assert.equal(plain.images, undefined)
})

test('reads the invented note that holds every kind of Markdown without throwing', () => {
  const text = readFileSync(fileURLToPath(new URL('../panel/fixtures/markdown/Everything.md', import.meta.url)), 'utf8')
  const segments = noteSegments(text, 'Everything.md')
  assert.ok(segments.some((segment) => segment.kind === 'heading'))
  assert.ok(segments.some((segment) => segment.kind === 'callout'))
  assert.ok(segments.some((segment) => segment.kind === 'tasks'))
})

test('a heading with anything in it carries runs, but a # one only when it links to a note or a file', () => {
  const [plain, styled, linked, deep, file, top, image] = noteSegments(
    '### Plain one\n\n### A *slanted* [link](https://e.com) and #tag\n\n## See [[Garden target]] and `code`\n\n#### ~~Struck~~ ==marked== **strong**\n\n### The [[plan.docx]] file\n\n# Top [[Garden target]] and *this*\n\n## Logo ![logo](assets/icon.png) ![[pic.png]]',
    'Note.md'
  ).filter((segment) => segment.kind === 'heading')
  assert.deepEqual(plain, { kind: 'heading', level: 3, text: 'Plain one', markdown: '### Plain one' })
  assert.equal(styled.kind === 'heading' && styled.text, 'A slanted link and #tag')
  assert.deepEqual(styled.kind === 'heading' && styled.runs, [
    { kind: 'text', text: 'A slanted ' },
    { kind: 'link', text: 'link', href: 'https://e.com' },
    { kind: 'text', text: ' and #tag' }
  ])
  assert.equal(linked.kind === 'heading' && linked.text, 'See Garden target and code')
  assert.deepEqual(linked.kind === 'heading' && linked.runs, [
    { kind: 'text', text: 'See ' },
    { kind: 'note', text: 'Garden target', target: 'Garden target' },
    { kind: 'text', text: ' and ' },
    { kind: 'text', text: 'code', code: true }
  ])
  assert.deepEqual(deep.kind === 'heading' && [deep.text, deep.runs?.map((run) => (run.kind === 'text' ? run.text : ''))], ['Struck marked strong', ['Struck marked ', 'strong']])
  assert.equal(file.kind === 'heading' && file.runs?.some((run) => run.kind === 'file'), true)
  assert.deepEqual(top, {
    kind: 'heading',
    level: 1,
    text: 'Top Garden target and this',
    markdown: '# Top **Garden target** and *this*',
    runs: [{ kind: 'text', text: 'Top ' }, { kind: 'note', text: 'Garden target', target: 'Garden target' }, { kind: 'text', text: ' and this' }]
  })
  // A `#` heading with marks or a web link but no link to a note or a file stays Markdown, with no runs.
  const [web] = noteSegments('# A *slanted* [link](https://e.com) and #tag', 'Note.md')
  assert.equal(web.kind === 'heading' && 'runs' in web, false)
  // An image is its alt text, never a picture: the Markdown of the heading is not what is drawn.
  assert.deepEqual(image.kind === 'heading' && image.runs, [{ kind: 'text', text: 'Logo (logo) (pic.png)' }])
})

test('an embed of a note in a heading is a pressable link there, as a link to the note is', () => {
  const [heading] = noteSegments('## Plan ![[Garden target]]', 'Note.md').filter((segment) => segment.kind === 'heading')
  assert.equal(heading.kind === 'heading' && heading.text, 'Plan Garden target')
  const runs = heading.kind === 'heading' ? heading.runs : undefined
  assert.deepEqual(runs?.map((run) => run.kind), ['text', 'note'])
  assert.equal(runs?.[1].kind === 'note' && runs[1].target, 'Garden target')
})

test('a footnote reference in a heading reads as it did before runs: its brackets go, the text stays plain', () => {
  const [plain, marked] = noteSegments('## Title[^1]\n\n### Title[^note] with **bold**\n\n[^1]: The note.\n[^note]: Another.', 'Note.md').filter((segment) => segment.kind === 'heading')
  assert.deepEqual(plain, { kind: 'heading', level: 2, text: 'Title^1', markdown: '## Title[^1]' })
  assert.equal(marked.kind === 'heading' && marked.text, 'Title^note with bold')
  assert.deepEqual(marked.kind === 'heading' && marked.runs?.map((run) => (run.kind === 'text' ? run.text : '')), ['Title^note with ', 'bold'])
})
