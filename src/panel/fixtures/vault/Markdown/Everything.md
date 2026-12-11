---
tags:
  - sample
  - markdown
aliases:
  - Every construct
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
in ***both***, in ~~strikethrough~~, in ==highlight== and in `inline code`.

## Hard line break

A line that ends in two spaces  
and goes on below it, and one that ends in a backslash\
and goes on again.

## Bulleted list

- First item
- Second item
* An item with a star
+ An item with a plus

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

## Tasks

- [ ] An open task
- [x] A done task
- [-] A cancelled task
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

Above the rule.

---

Below the rule.

## Headings of every level

# Heading level one

## Heading level two

### Heading level three

#### Heading level four

##### Heading level five

###### Heading level six

## Setext headings

A setext heading of level one
=============================

A setext heading of level two
-----------------------------

## Web links

A [web link](https://example.com), a bare address https://example.com/page, an autolink
<https://example.com/auto>, a mail link [write](mailto:someone@example.com), an address
<someone@example.com>, a [link with a title](https://example.com "A title"), and a
[reference-style link][ref] and [another one][].

[ref]: https://example.com/reference "Reference title"
[another one]: https://example.com/another

## Links to notes

A link to a note [[Garden shed]], with an alias [[Garden shed|the shed]], to a heading
[[Garden shed#Priorities]], to a note that is not there [[No such note]], and a Markdown link to a
note [the shed](../Projects/Garden%20shed.md).

## Images

An image of a file that is not in the vault: ![An invented picture](pictures/none.png)

An image with a size: ![An invented picture|120](pictures/none.png)

An embed of an image: ![[none.png]]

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

> [!note] A callout with a list and a table
> - A list item in the callout
> - Another one
>
> | Key | Value |
> | --- | ----- |
> | a | 1 |
> | b | 2 |

## Footnote

A sentence with a footnote.[^1] And a second one.[^second]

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

\*not emphasis\*, \# not a heading, \[not a link\], 1\. not a list and a backslash \\.

## Entities

Fish &amp; chips, 5 &lt; 6 &gt; 4, a &copy; sign and a non-breaking&nbsp;space.

## Emoji

A plain emoji 🌱 and a short code :smile: and another :seedling: in a sentence.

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
  Alice->>Bob: Hello
  Bob-->>Alice: Hi
```

## Block reference

A paragraph that can be linked to. ^sample-block

A link to that block [[Everything#^sample-block]].

## Embeds

![[Garden shed]]

![[Garden shed#Priorities]]

## Definition list

Term one
: The definition of the first term.

Term two
: The definition of the second term,
: and a second definition.

## Very long line

Averyveryverylonglinewithnospacesatallaverylongsequenceofcharactersthatdoesnotbreakanywhereandkeepsgoingpastanywidthasidebarcouldhaveabcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnopqrstuvwxyz0123456789

The end.
