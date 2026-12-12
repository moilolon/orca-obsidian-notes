import { assert, test } from 'orca/testing'
import { replaceNoteLinks, replaceWikilinks } from './links'
import { fileLinks, noteLinks } from './segments'

test('shows wikilinks and embeds of notes as bold text, embeds of files in italics', () => {
  assert.equal(replaceWikilinks('[[A]] [[B|bee]] [[C#Part]] ![[pic.png]]'), '**A** **bee** **C#Part** *(pic.png)*')
  // Changed on purpose: an embed of a note, a heading or a block was `*(name)*` and is now a link, as `[[…]]` is.
  assert.equal(replaceWikilinks('![[A]] ![[B|bee]] ![[C#Part]] ![[D#^block]] ![[E|200]]'), '**A** **bee** **C#Part** **D#^block** **E**')
  assert.equal(replaceNoteLinks('![the plan](Plans/Q1.md) ![pic](a.png)'), '**the plan** ![pic](a.png)')
})

test('lists each linked note once, Markdown links by their vault path, embeds of notes included, embeds of files and code left out', () => {
  const text = [
    'See [[Release (ABC-123)]], [[Docs/TODO|the todo]] and [[Release (ABC-123)#Scope]]. ![[diagram.png]]',
    'Also [the plan](../Plans/Q1%20plan.md#Goals), [web](https://example.com/x.md) and [pic](a.png).',
    '![[Release (ABC-123)#^block]] ![[Embedded|the caption]] ![Plan](Plans/Q2.md) ![[Embedded]] `![[In code]]`',
    '`[[In code]]` %% [[In a comment]] %%',
    '```',
    '[[In a fence]]',
    '```'
  ].join('\n')
  assert.deepEqual(noteLinks(text, 'Docs/TODO.md'), [
    { label: 'Release (ABC-123)', target: 'Release (ABC-123)' },
    { label: 'Docs/TODO', target: 'Docs/TODO' },
    { label: 'the plan', target: 'Plans/Q1 plan.md' },
    { label: 'Embedded', target: 'Embedded' },
    { label: 'Plan', target: 'Docs/Plans/Q2.md' }
  ])
})

test('reads a wikilink whose target holds a bracket, and lists only notes among the links', () => {
  assert.equal(replaceWikilinks('[[[V] Hours.json]]'), '**[V] Hours.json**')
  assert.deepEqual(noteLinks('[[[V] Hours.json]] [[Plan]] [[v1.2]]', 'x.md'), [
    { label: 'Plan', target: 'Plan' },
    { label: 'v1.2', target: 'v1.2' }
  ])
})

test('lists the files the text mentions, but not its drawn images, its notes or the lines of files alone', () => {
  const text = '![[[V] Hours.json]]\nSee [[plan.pdf|The plan]] [[Note]] ![[pic.png]]\n[sheet](../files/a%20b.xlsx) and [web](https://x.y/c.pdf)\n`[[code.json]]`'
  assert.deepEqual(fileLinks(text, 'Docs/TODO.md'), [
    { label: 'The plan', target: 'plan.pdf' },
    { label: 'sheet', target: 'files/a b.xlsx' }
  ])
})

test('reads reference links and embeds of notes as the panel does: each is listed once, a web or missing definition is none', () => {
  const text = [
    '[x][r] [Note][] [Other] ![i][r2] ![Pic][] ![Third]',
    '[web][w] [lost][none] [Nothing]',
    '',
    '[r]: Docs/Target.md',
    '[note]: <Docs/With space.md> "A title"',
    '[other]: Docs/Other.md#Part',
    '[r2]: Embedded.md',
    '[pic]: Embedded.md',
    '[third]: Docs/Third.md',
    '[w]: https://example.com/page.md'
  ].join('\n')
  assert.deepEqual(noteLinks(text, 'Note.md'), [
    { label: 'x', target: 'Docs/Target.md' },
    { label: 'Note', target: 'Docs/With space.md' },
    { label: 'Other', target: 'Docs/Other.md' },
    { label: 'i', target: 'Embedded.md' },
    { label: 'Third', target: 'Docs/Third.md' }
  ])
  // A reference to a file is a file link, as a Markdown link is.
  assert.deepEqual(fileLinks('Read [the plan][p] now.\n\n[p]: files/plan.pdf', 'Docs/N.md'), [{ label: 'the plan', target: 'Docs/files/plan.pdf' }])
  // A task's box is no reference.
  assert.deepEqual(noteLinks('- [x] done\n\n[x]: X.md', 'N.md'), [])
})

test('counts no link in code: a fenced or an indented block, a quote\'s or a list item\'s included', () => {
  const text = [
    'Before',
    '',
    '    [[Indented]] and [a](Indented.md)',
    '',
    '> ```',
    '> [[Quoted fence]]',
    '> ```',
    '',
    '- item',
    '',
    '      [[In an item]]',
    '',
    '```',
    '[[Fenced]] ![[plan.pdf]]',
    '```',
    '',
    '[c][ref]',
    '',
    '    [ref]: Indented.md',
    '',
    '[[Real]]'
  ].join('\n')
  assert.deepEqual(noteLinks(text, 'N.md'), [{ label: 'Real', target: 'Real' }])
  assert.deepEqual(fileLinks(text, 'N.md'), [])
  // Prose after a wrapped paragraph line is no code, however it is indented.
  assert.deepEqual(noteLinks('A paragraph\n    [[Goes on]]', 'N.md'), [{ label: 'Goes on', target: 'Goes on' }])
})

test('an escaped bracket is text, no link, as in Obsidian; an escaped backslash is not an escape', () => {
  assert.deepEqual(noteLinks('\\[[Note]] and \\![[Other]] and \\\\[[Third]]', 'N.md'), [
    { label: 'Other', target: 'Other' },
    { label: 'Third', target: 'Third' }
  ])
})
