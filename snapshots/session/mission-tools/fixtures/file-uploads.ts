/**
 * Scenario fixture: the headless profile mounts no Connection runtime, so the
 * Session controller's `fileUploads` injection is satisfied here. The scenario
 * submits no prompt through the controller and uploads nothing; only the
 * resolver registration the controller performs at activation is exercised.
 */
import type { Context } from '@deepseek-ai/cordis'

/** Loader fixture identity. */
export const name = 'mission-tools-file-uploads'

/**
 * Provide the upload service the Session controller injects.
 * @param ctx - fixture lifetime.
 */
export function apply(ctx: Context): void {
  ctx.provide('fileUploads', {
    registerAgentResolver: () => () => {},
    resolve: () => undefined,
    bindPrompt: () => ({ commit: () => {}, [Symbol.dispose]: () => {} }),
    retirePrompt: () => {},
  } as never)
}
