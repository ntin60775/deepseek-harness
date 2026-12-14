/** Native V5 header admission: the mission origin joins the V4 origin literals. */

import { SessionFormatError } from '@deepseek-ai/dsh-session-format'
import type { SessionFormatArtifact } from '@deepseek-ai/dsh-session-format'
import {
  assertReleasedArtifactRelationships,
  assertReleasedHeader,
  headerOriginRequirement,
  restoreReleasedArtifactBody,
} from '@deepseek-ai/dsh-session-format-v3-to-v4'

/** Origin literals a V5 header admits, in rejection-message order. */
export const RELEASED_V5_ORIGINS = ['subagent', 'side', 'rewind', 'mission'] as const

/** One origin literal a V5 header admits. */
export type ReleasedV5Origin = typeof RELEASED_V5_ORIGINS[number]

/**
 * Validate the exact native V5 logical header.
 * Every field keeps its V4 rule; V5 adds the mission origin to the V4 vocabulary.
 * @param header - decoded or otherwise untrusted V5 Session header candidate.
 */
export function assertReleasedV5Header(header: unknown): void {
  assertReleasedHeader(header, 5, RELEASED_V5_ORIGINS)
}

/**
 * Narrow one untrusted header origin to the V5 vocabulary.
 * @param value - origin read from a physical or logical header.
 * @returns the admitted origin, or undefined when the header carries none.
 * @throws SessionFormatError when the header carries another origin.
 */
export function releasedV5Origin(value: unknown): ReleasedV5Origin | undefined {
  if (value === undefined) return undefined
  if (typeof value === 'string') {
    const admitted = RELEASED_V5_ORIGINS.find(origin => origin === value)
    if (admitted !== undefined) return admitted
  }
  throw new SessionFormatError(headerOriginRequirement(5, RELEASED_V5_ORIGINS))
}

/**
 * Validate V5 inheritance, vocabulary, native message admission, and every
 * lifecycle relationship the V4 edge owns, with V5 delivery markers active.
 * @param artifact - complete detached V5 artifact.
 * @param knownEventTypes - event types understood by the installed Session package.
 * @returns the same validated artifact and event objects.
 */
export function restoreReleasedV5Artifact(
  artifact: SessionFormatArtifact,
  knownEventTypes: ReadonlySet<string>,
): SessionFormatArtifact {
  assertReleasedV5Header(artifact.header)
  return restoreReleasedArtifactBody(artifact, knownEventTypes, 5)
}

/**
 * Validate V5 relationship ownership with the V5 delivery generation active.
 * @param artifact - decoded artifact with its final inherited cut.
 * @param knownEventTypes - installed event types whose payloads this reader interprets.
 */
export function assertReleasedV5Relationships(
  artifact: SessionFormatArtifact,
  knownEventTypes: ReadonlySet<string>,
): void {
  assertReleasedArtifactRelationships(artifact, knownEventTypes, 5)
}
