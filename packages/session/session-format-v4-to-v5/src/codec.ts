/** V5 framing: the released V4 rows with the mission origin admitted in the header. */

import { SessionFormatError, isSessionFormatJsonObject } from '@deepseek-ai/dsh-session-format'
import type {
  SessionFormatCodec,
  SessionFormatCurrentEncoder,
  SessionFormatEvent,
  SessionFormatHeader,
  SessionFormatJsonObject,
  SessionFormatJsonValue,
} from '@deepseek-ai/dsh-session-format'
import { releasedV4SessionFormatCodec } from '@deepseek-ai/dsh-session-format-v3-to-v4'
import { assertReleasedV5Header, releasedV5Origin } from './validation.ts'
import type { ReleasedV5Origin } from './validation.ts'

/** One V5 physical header split into the released framing input and its origin. */
interface V5PhysicalHeader {
  /** V4-shaped record the released physical framing decodes and encodes. */
  readonly row: SessionFormatJsonValue
  /** Admitted origin the released framing vocabulary cannot carry. */
  readonly origin: ReleasedV5Origin | undefined
}

/**
 * Split one V5 physical header for the released V4 framing, whose physical
 * codec predates the mission origin while admitting `side` and `rewind`.
 * @param value - parsed physical header record.
 * @returns the V4-shaped record and its validated origin.
 */
function physicalV5(value: unknown): V5PhysicalHeader {
  if (!isSessionFormatJsonObject(value) || value['version'] !== 5) {
    throw new SessionFormatError('expected format v5 physical header')
  }
  const { origin, ...row } = value
  const admitted = releasedV5Origin(origin)
  const mission = admitted === 'mission'
  let physical: SessionFormatJsonObject = { ...row, version: 4 }
  if (!mission && admitted !== undefined) physical = { ...physical, origin: admitted }
  return {
    row: physical,
    origin: admitted,
  }
}

/** Restore the V5 logical header over one framed record. */
function logicalV5(header: SessionFormatHeader, origin: ReleasedV5Origin | undefined): SessionFormatHeader {
  return { ...header, version: 5, ...(origin === undefined ? {} : { origin }) }
}

/**
 * V5 physical encoder and decoder reuse released V4 row admission; they differ
 * only in the header origin vocabulary they admit.
 */
export const releasedV5SessionFormatCodec = Object.freeze({
  version: 5,
  decodeHeader(value: unknown) {
    const { row, origin } = physicalV5(value)
    return logicalV5(releasedV4SessionFormatCodec.decodeHeader(row), origin)
  },
  createDecoder(value, recovery) {
    const { row, origin } = physicalV5(value)
    const decoder = releasedV4SessionFormatCodec.createDecoder(row, recovery)
    const header = logicalV5(decoder.header, origin)
    assertReleasedV5Header(header)
    return { ...decoder, header }
  },
  encodeHeader(header, inheritedEventCount) {
    assertReleasedV5Header(header)
    const { origin, ...framed } = header
    const v4Header = origin === 'mission' || origin === undefined
      ? { ...framed, version: 4 }
      : { ...header, version: 4 }
    return {
      ...releasedV4SessionFormatCodec.encodeHeader(v4Header, inheritedEventCount),
      version: 5,
      ...(origin === undefined ? {} : { origin }),
    }
  },
  encodeEvent(event: SessionFormatEvent) {
    return releasedV4SessionFormatCodec.encodeEvent(event)
  },
} satisfies SessionFormatCodec & SessionFormatCurrentEncoder)
