/** Exact-match lookup of provider/model routes hidden from the model pickers. */
import type { HiddenModelRoute } from '../config.ts'

/**
 * Key one provider/model route for the hidden-route set.
 * @param provider - provider route id.
 * @param model - provider-owned model id.
 * @returns the pair's exact-match key.
 */
export function hiddenModelKey(provider: string, model: string): string {
  return JSON.stringify([provider, model])
}

/**
 * Build the hidden-route key set; an absent Host value hides nothing.
 * @param routes - configured hidden routes, or undefined when the Host sent none.
 * @returns keys of the routes omitted from the pickers.
 */
export function hiddenModelKeys(routes: readonly HiddenModelRoute[] | undefined): ReadonlySet<string> {
  return new Set((routes ?? []).map(route => hiddenModelKey(route.provider, route.model)))
}
