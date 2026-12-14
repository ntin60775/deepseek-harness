import { describe, expect, it } from 'vitest'
import type { SessionFormatArtifact, SessionFormatEvent, SessionFormatHeader } from '@deepseek-ai/dsh-session-format'
import {
  assertReleasedV5Relationships,
  releasedV5Origin,
  restoreReleasedV5Artifact,
} from '../src/index.ts'

const header: SessionFormatHeader = { version: 5, id: 'parent', createdAt: 1, isSeeded: false, delegationDepth: 0 }
const types = new Set(['subagent/catalog', 'feedback/record', 'session-log-deepseek/delivery-accepted', 'session/end-seed'])
const fact: SessionFormatEvent = { type: 'feedback/record', seq: 0, time: 1, data: { text: 'retained' } }
const delivery = (version: number | undefined, sessionId = header.id, seq = 1): SessionFormatEvent => ({
  type: 'session-log-deepseek/delivery-accepted', seq, time: 2,
  data: { sessionId, throughSeq: 0, ...(version === undefined ? {} : { sessionFormatVersion: version }) },
})

function artifact(
  events: readonly SessionFormatEvent[],
  sourceHeader: SessionFormatHeader = { ...header, origin: 'mission' },
  inheritedEventCount = 0,
): SessionFormatArtifact {
  return { header: sourceHeader, events, inheritedEventCount }
}

describe('restoreReleasedV5Artifact', () => {
  it('accepts a mission Session and preserves its events', () => {
    const valid = artifact([fact])
    expect(restoreReleasedV5Artifact(valid, types)).toBe(valid)
    expect(releasedV5Origin('mission')).toBe('mission')
    expect(releasedV5Origin(undefined)).toBeUndefined()
    expect(() => releasedV5Origin('operator')).toThrow('format v5 header origin must be "subagent", "side", "rewind", or "mission"')
    expect(() => releasedV5Origin(4)).toThrow('format v5 header origin must be "subagent", "side", "rewind", or "mission"')
  })

  it('keeps the V4 body rules after header admission', () => {
    expect(() => restoreReleasedV5Artifact(artifact([fact, fact]), types)).toThrow('is not dense')
    expect(() => restoreReleasedV5Artifact(artifact([{ ...fact, type: 'external/required' }]), types))
      .toThrow('unknown event type "external/required"')
    expect(() => restoreReleasedV5Artifact(artifact([], { ...header, origin: 'mission', isSeeded: true }, 0), types))
      .toThrow('seeded header disagrees with its last inherited end-seed marker')
    expect(() => restoreReleasedV5Artifact(artifact([], { ...header, version: 4, origin: 'mission' }), types))
      .toThrow('expected format v5 header')
  })
})

describe('assertReleasedV5Relationships', () => {
  it('owns delivery watermarks of the V5 generation only', () => {
    expect(() => { assertReleasedV5Relationships(artifact([delivery(5)]), types) }).not.toThrow()
    expect(() => { assertReleasedV5Relationships(artifact([delivery(5, 'other')]), types) })
      .toThrow('current-generation delivery marker names the wrong Session')
    // A V4 marker is historical in V5: its recorded foreign identity is retained, not activated.
    expect(() => { assertReleasedV5Relationships(artifact([delivery(4, 'other')]), types) }).not.toThrow()
    expect(() => { assertReleasedV5Relationships(artifact([delivery(undefined, 'other')]), types) }).not.toThrow()
    const late = { ...delivery(5), data: { sessionId: header.id, throughSeq: 5, sessionFormatVersion: 5 } }
    expect(() => { assertReleasedV5Relationships(artifact([late]), types) }).toThrow('must precede')
  })
})
