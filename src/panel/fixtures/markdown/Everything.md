---
title: Everything
tags:
  - sample
  - markdown
aliases:
  - Every construct
rating: 4
published: true
reviewed: false
created: 2026-02-04
updated: 2026-02-04T09:30:00
related: "[[Garden target]]"
sources:
  - "[[Garden target]]"
  - https://example.com/source
---

# Everything

An invented note for the captures of the panel: one small example of every construct of
Markdown a note may hold, each under a heading that names it. Nothing here is real.

## Paragraphs

A first paragraph whose text is wrapped
across two lines of the file.

A second paragraph, after a blank line.

## Emphasis

Text in *asterisk emphasis*, in _underscore emphasis_, in **strong**, in __underscore strong__,
in ***both***, in ~~strikethrough~~, in ==highlight== and in `inline code`, and ``a code span with a ` backtick inside``.

## Hard line break

A line that ends in two spaces  
and goes on below it, and one that ends in a backslash\
and goes on again.

## Bulleted lists (dash, star and plus markers, each its own list)

- First item
- Second item
- Third item

* A list with star markers
* Second star item

+ A list with plus markers
+ Second plus item

## Numbered list

1. First step
2. Second step
3. Third step

7) A list that starts at seven
8) And goes on

## Nested list

- Fruit
    - Apple
        - Green apple
    - Pear
- Vegetables
    1. Carrot
    2. Leek

## List with paragraphs

- An item with a paragraph.

  A second paragraph of the same item.

- Another item.

      An indented block of code inside the item.

- An item with a fenced block:

  ```ts
  const inside = 'a list item'
  ```

## Tasks

- [ ] An open task
- [x] A done task
- [-] A task with the cancelled mark of the Tasks plugin
- [ ] A task due 📅 2026-02-05
    - [ ] A nested task

## Block quotes

> A quote of one line.

> A quote of two paragraphs.
>
> The second one.
>
> > A quote inside the quote.
> > > And one more inside.

## Fenced code with a language

```ts
function greet(name: string): string {
  return `Hello, ${name}`
}
```

## Fenced code with tildes

~~~python
print("a tilde fence")
~~~

## Fenced code without a language

```
plain text in a fence
    keeps its spaces
```

## Indented code

A paragraph before it.

    indented code line one
    indented code line two

## Table

| Left | Center | Right |
| :--- | :----: | ----: |
| one | **two** | `three` |
| *four* | [five](https://example.com) | 6 |

## Horizontal rule

Above the rules.

---

Between.

***

Between.

___

Below the rules.

## Headings of every level

# Heading level one

## Heading level two

### Heading level three

#### Heading level four

##### Heading level five

###### Heading level six

### A heading with *emphasis*, a [link](https://example.com) and a #sample tag

### A heading with a link to a note [[Garden target]] and `code`

# A level one heading with a link to a note [[Garden target]]

#### A ==highlighted==, ~~struck~~ and **strong** deep heading

## Setext headings

A setext heading of level one
=============================

A setext heading of level two
-----------------------------

## Web links

A [web link](https://example.com), a bare address https://example.com/page, an autolink
<https://example.com/auto>, a mail link [write](mailto:someone@example.com), an address
<someone@example.com>, a [link with a title](https://example.com "A title"), and a
[reference-style link][ref], [another one][] and a shortcut one [shortcut]. A bare www.example.com
address and an angle one <www.example.com> too.

[ref]: https://example.com/reference "Reference title"
[another one]: https://example.com/another
[shortcut]: https://example.com/shortcut

## Links to notes

A link to a file that is not a note [[Pictures/readme.txt]] and [a text file](Pictures/readme.txt). A link to a note [[Garden target]], with an alias [[Garden target|the target]], to a heading
[[Garden target#Tools]], to a note that is not there [[No such note]], and a Markdown link to a
note [the target](Garden%20target.md).

## Images

An image of the vault: ![An invented swatch](Pictures/swatch.png)

An image with a size: ![[Pictures/swatch.png|120]]

An image with a Markdown size: ![An invented swatch|60](Pictures/swatch.png)

An embed of an image: ![[Pictures/swatch.png]]

An image of a file that is not in the vault: ![A missing picture](Pictures/none.png)

An image of a web address: ![A web picture](https://example.com/picture.png)

A linked image: [![A linked swatch](Pictures/swatch.png)](https://example.com/linked)

A badge: [![Example](https://img.shields.io/badge/Example-7C3AED?style=for-the-badge)](https://example.com/badge)

## README HTML

<p align="center">
  <img src="Pictures/swatch.png" width="120" alt="An invented swatch">
</p>

<p align="center">A centered paragraph of HTML.</p>

<img src="Pictures/swatch.png" width="60" align="right" alt="A small swatch">

## Callouts

> [!note] A note
> The body of a note callout.

> [!tip] A tip
> The body of a tip callout.

> [!info]
> An info callout with no title.

> [!warning] A warning
> The body of a warning callout.

> [!danger] A danger
> The body of a danger callout.

> [!question] A question
> The body of a question callout.

> [!success] A success
> The body of a success callout.

> [!example] An example
> The body of an example callout.

> [!quote] A quote
> The body of a quote callout.

> [!bug] A bug
> The body of a bug callout.

> [!abstract]- A folded callout
> The body of a callout folded by default.

> [!abstract]+ A callout folded open
> The body of a callout that starts open.

> [!note] A callout with a callout inside
> The outer body.
>
> > [!tip] The inner callout
> > The inner body.

> [!note] A callout with a list and a table
> - A list item in the callout
> - Another one
>
> | Key | Value |
> | --- | ----- |
> | a | 1 |
> | b | 2 |

## Footnote

A sentence with a footnote.[^1] And a second one.[^second] And an inline one.^[The text of an inline footnote.]

[^1]: The text of the first footnote.
[^second]: The text of the second footnote,
    on two lines.

## Math

Inline math $e^{i\pi} + 1 = 0$ inside a sentence.

$$
\int_0^1 x^2 \, dx = \frac{1}{3}
$$

## Inline HTML

Press <kbd>Ctrl</kbd> + <kbd>K</kbd>, break<br>the line, H<sub>2</sub>O, x<sup>2</sup>,
<mark>marked</mark>, <b>bold</b>, <i>italic</i> and <span style="color: red">a styled span</span>.

## Block HTML

<details>
<summary>A details block</summary>

The hidden text of the block.

</details>

<div align="center">

A centered block of Markdown inside a div.

</div>

<table>
  <tr><th>Head</th><th>Other</th></tr>
  <tr><td>cell</td><td>cell</td></tr>
</table>

## Comments

Before an HTML comment. <!-- a comment of HTML, not shown --> After it.

<!--
A block comment of HTML
on several lines.
-->

Before an Obsidian comment. %%a comment of Obsidian, not shown%% After it.

%%
A block comment of Obsidian
on several lines.
%%

## Tags

A line with a tag #sample and a nested tag #sample/nested in the text.

## Escaped characters

\*not emphasis\*

\# not a heading

\[not a link\]

1\. not a list

\- not a list either

A backslash \\ and an escaped bar \| inside a sentence.

## Entities

Fish &amp; chips, 5 &lt; 6 &gt; 4, a &copy; sign, a numeric one &#169; and a hex one &#x1F331; and a non-breaking&nbsp;space.

## Emoji

A plain emoji 🌱 and a short code :smile: and another :seedling: in a sentence (short codes are plain text in CommonMark; some renderers turn them into emoji).

## Mermaid

A flowchart, which the plugin draws:

```mermaid
flowchart TD
  A[Start] --> B{Ready?}
  B -->|yes| C[Go]
  B -->|no| D[Wait]
  D --> B
```

A sequence diagram, which the plugin leaves as code:

```mermaid
sequenceDiagram
  Client->>Server: Hello
  Server-->>Client: Hi
```

## Block reference

A paragraph that can be linked to. ^sample-block

A link to that block [[Everything#^sample-block]] and to a block of another note [[Garden target#^target-block]].

## Embeds

![[Garden target]]

![[Garden target#Tools]]

A block embed: ![[Garden target#^target-block]]

A sized embed of a note: ![[Garden target|200]]

## Definition list (an extension of some renderers; not CommonMark, GFM or Obsidian)

Term one
: The definition of the first term.

Term two
: The definition of the second term,
: and a second definition.

## Very long line

Averyveryverylonglinewithnospacesatallaverylongsequenceofcharactersthatdoesnotbreakanywhereandkeepsgoingpastanywidthasidebarcouldhaveabcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnopqrstuvwxyz0123456789

The end.
