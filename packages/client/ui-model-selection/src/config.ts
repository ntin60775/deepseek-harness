/** Model-selection plugin configuration shared by the Host and Client faces; types only. */
import type { Volatile } from '@deepseek-ai/cordis'

/** One provider/model route omitted from the model pickers. */
export interface HiddenModelRoute {
  /** Provider route id from the model catalog. */
  provider: string
  /** Provider-owned model id. */
  model: string
}

/** Configuration synced from the Host plugin row to the browser. */
export interface ModelSelectionConfig {
  /** Provider/model routes omitted from the composer picker and the /model popup. */
  hiddenModels: Volatile<HiddenModelRoute[]>
}
