/** V4-to-V5 identity body conversion with the mission header origin. */

export { releasedV4SessionFormatCodec } from '@deepseek-ai/dsh-session-format-v3-to-v4'
export * from './codec.ts'
export * from './migration.ts'
export {
  assertReleasedV5Header,
  assertReleasedV5Relationships,
  RELEASED_V5_ORIGINS,
  releasedV5Origin,
  restoreReleasedV5Artifact,
} from './validation.ts'
export type { ReleasedV5Origin } from './validation.ts'
