/**
 * How the segments of a note line up: alignment and the bullet column.
 *
 * @module
 */
import { Row, type Text } from 'orca'
import type { Align } from '../../markdown/types'

/** Lined up as its HTML block says: centred or to the right; as it was when it says nothing. */
export function aligned(align: Align | undefined, node: ReturnType<typeof Text>) {
  if (!align) return node
  return <Row justify={align === 'center' ? 'center' : 'end'}>{node}</Row>
}

/** As wide as the bullet column of Orca's Markdown lists, so a task's text lines up with theirs. */
export const TASK_BOX_WIDTH = 22
