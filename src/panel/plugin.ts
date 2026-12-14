/**
 * The worker as the panel's code calls it: requests and posts, typed by the protocol.
 *
 * It adds names and types to `host.ts` and nothing else, so no module of the state or the actions
 * imports the runtime that draws the panel.
 *
 * @module
 */
import type { PanelEvents, RequestArgs, RequestName, RequestOutput } from '../protocol'
import { on, request, type Disposable } from './host'

export const plugin = {
  /** Asks the worker, which answers as `src/protocol.ts` says. */
  request<K extends RequestName>(name: K, ...args: RequestArgs<K>): Promise<RequestOutput<K>> {
    return request(name, ...args) as Promise<RequestOutput<K>>
  },
  /** What the worker posts to an open panel. */
  on<K extends keyof PanelEvents>(event: K, handler: (payload: PanelEvents[K]) => void): Disposable {
    return on(event, handler as (payload: unknown) => void)
  }
}
