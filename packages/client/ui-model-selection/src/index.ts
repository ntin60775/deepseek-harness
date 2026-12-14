/**
 * Model selection plugin, node half. Pure UI plugin: the empty apply exists
 * so the plugin appears in the host cordis.yml / Loader; the browser half
 * ships via exports["./client"], discovered through the package.json
 * dsh.client declaration.
 */
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type { ModelSelectionConfig } from './config.ts'

export type { HiddenModelRoute, ModelSelectionConfig } from './config.ts'

/** Configuration synced to the browser half. */
export type Config = ModelSelectionConfig

/** Provider/model routes hidden from the composer picker and the /model popup. */
export const Config = z.object({
  hiddenModels: z.array(z.object({
    provider: z.string().required(),
    model: z.string().required(),
  })).default([]).volatile(),
})

/**
 * Host plugin body: the browser half owns the pickers; the Loader validates
 * the entry's Config and the browser face receives its volatile fields.
 * @param _ctx - Host context; unused.
 * @param _config - validated Config; unused on the Host.
 */
export function apply(_ctx: Context, _config: Config): void {}
