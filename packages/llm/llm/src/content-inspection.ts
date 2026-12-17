/**
 * Platform content-moderation recognition shared by provider adapters.
 *
 * Exposed as the `@deepseek-ai/dsh-llm/content-inspection` subpath, not the
 * plugin entry: the entry exports only what the Loader loads.
 *
 * @module @deepseek-ai/dsh-llm/content-inspection
 */

import type { BuiltinLlmFailureCode } from './error.ts'

/**
 * Canonical code for a platform content-moderation block of generated output
 * (Alibaba Model Studio / Qwen platform `data_inspection_failed` output wording).
 * The filter scans each fresh generation, so a repeated request may pass and the
 * default retry policy retries it. Input-side moderation rejects the same request
 * deterministically and stays `INVALID_REQUEST` at the adapters.
 */
export const CONTENT_INSPECTION_CODE = 'CONTENT_INSPECTION' satisfies BuiltinLlmFailureCode

/** Platform content-moderation wording that names the blocked input side. */
const INSPECTION_INPUT = /\binput\b[^.\n]{0,40}\binappropriate content\b/i
/** Platform content-moderation wording that names the blocked output side. */
const INSPECTION_OUTPUT = /\boutput\b[^.\n]{0,40}\binappropriate content\b/i

/**
 * Recognize platform content-moderation rejections (Alibaba Model Studio / Qwen
 * platform `data_inspection_failed`) and name the blocked side.
 * @param detail - provider error code/type/message text joined into one string.
 * @returns the side the moderation wording names; undefined when neither side is
 *   named or both are named, so callers never guess which side failed.
 */
export function contentInspectionSide(detail: string): 'input' | 'output' | undefined {
  const input = INSPECTION_INPUT.test(detail)
  const output = INSPECTION_OUTPUT.test(detail)
  if (input === output) return undefined
  if (input) return 'input'
  return 'output'
}
