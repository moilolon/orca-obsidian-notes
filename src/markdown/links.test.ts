import { assert, test } from 'orca/testing'
import { fileLinks, noteLinks, replaceNoteLinks, replaceWikilinks } from './links'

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
