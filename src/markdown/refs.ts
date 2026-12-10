/**
 * The issues and pull requests a line of text refers to, as a short name and a web address.
 *
 * Nothing is fetched: the address is built from the text alone, so it holds no title and no
 * state. No imports but the files beside it: the panel loads it, and panels cannot reach Node.
 *
 * @module
 */

/** A reference: its short name (`acme/widgets#12`) and the web address it opens. */
export type Ref = { label: string; href: string }

/** `owner/repo#123` after a space or an opening bracket, or at the start: not inside a word or a path. */
const SHORT_REF = /(^|[\s([{*])([A-Za-z0-9][A-Za-z0-9-]*)\/([\w.-]*[\w-])#(\d+)(?![\w/#-])/g

/** A GitHub issue or pull request address, with at most a query or an anchor after it. */
const GITHUB_ADDRESS = /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9][A-Za-z0-9-]*)\/([\w.-]+)\/(?:issues|pull)\/(\d+)\/?(?:[?#]\S*)?$/i

/** A GitLab issue or merge request address, in a group or a subgroup. */
const GITLAB_ADDRESS = /^https?:\/\/(?:www\.)?gitlab\.com\/((?:[\w.-]+\/)+[\w.-]+)\/-\/(issues|merge_requests)\/(\d+)\/?(?:[?#]\S*)?$/i

/**
 * The short name of a web address that is a GitHub or GitLab issue, pull request or merge request,
 * or null. A GitHub one reads `owner/repo#123`; a GitLab issue `group/repo#123` and a merge
 * request `group/repo!123`, as GitLab writes them.
 */
export function refOfAddress(address: string): Ref | null {
  const github = GITHUB_ADDRESS.exec(address)
  if (github) return { label: `${github[1]}/${github[2]}#${github[3]}`, href: address }
  const gitlab = GITLAB_ADDRESS.exec(address)
  if (gitlab) return { label: `${gitlab[1]}${gitlab[2] === 'issues' ? '#' : '!'}${gitlab[3]}`, href: address }
  return null
}

/**
 * Text cut into plain text and the `owner/repo#123` references in it, each a GitHub issue address
 * (GitHub sends an issue number that is a pull request to the pull request). `start` says whether
 * the text begins a line, so a reference may open it; after a link it may not.
 */
export function splitRefs(text: string, start: boolean = true): (string | Ref)[] {
  const parts: (string | Ref)[] = []
  let at = 0
  for (const match of text.matchAll(SHORT_REF)) {
    const lead = match[1]
    if (!lead && !(start && match.index === 0)) continue
    const from = (match.index || 0) + lead.length
    if (from > at) parts.push(text.slice(at, from))
    const label = `${match[2]}/${match[3]}#${match[4]}`
    parts.push({ label, href: `https://github.com/${match[2]}/${match[3]}/issues/${match[4]}` })
    at = (match.index || 0) + match[0].length
  }
  if (at < text.length) parts.push(text.slice(at))
  return parts
}
