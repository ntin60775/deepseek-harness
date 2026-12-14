import { describe, expect, it } from 'vitest'
import { SessionFormatEventCollector } from '@deepseek-ai/dsh-session-format'
import type { SessionFormatEvent, SessionFormatHeader } from '@deepseek-ai/dsh-session-format'
import { releasedV4SessionFormatCodec } from '@deepseek-ai/dsh-session-format-v3-to-v4'
import { assertReleasedV5Header, releasedV5SessionFormatCodec } from '../src/index.ts'

const header: SessionFormatHeader = { version: 5, id: 'parent', createdAt: 1, isSeeded: false, delegationDepth: 0 }
const mission: SessionFormatHeader = { ...header, origin: 'mission' }
const fact: SessionFormatEvent = { type: 'feedback/record', seq: 0, time: 1, data: { text: 'retained' } }

describe('V5 framing', () => {
  it('round trips headers with every admitted origin', () => {
    for (const value of [header, { ...header, origin: 'subagent' as const }, mission]) {
      const physical = releasedV5SessionFormatCodec.encodeHeader(value, 0)
      expect(physical).toEqual({ type: 'session', ...value })
      expect(releasedV5SessionFormatCodec.decodeHeader(physical)).toEqual(value)
      expect(releasedV5SessionFormatCodec.createDecoder(physical, 'strict').header).toEqual(value)
    }
  })

  it('reuses released V4 row admission unchanged', () => {
    const physical = releasedV5SessionFormatCodec.encodeHeader(mission, 0)
    const decoder = releasedV5SessionFormatCodec.createDecoder(physical, 'strict')
    const output = new SessionFormatEventCollector()
    const row = releasedV5SessionFormatCodec.encodeEvent(fact)
    expect(row).toEqual(releasedV4SessionFormatCodec.encodeEvent(fact))
    decoder.decodeRow(row, output)
    expect(decoder.finish(output)).toBe(0)
    expect(output.values).toEqual([fact])
  })

  it('refuses physical rows from another generation and unknown origins', () => {
    expect(() => releasedV5SessionFormatCodec.decodeHeader({ type: 'session', ...header, version: 4 }))
      .toThrow('expected format v5 physical header')
    expect(() => releasedV5SessionFormatCodec.decodeHeader(null)).toThrow('expected format v5 physical header')
    expect(() => releasedV5SessionFormatCodec.decodeHeader({ type: 'session', ...header, origin: 'operator' }))
      .toThrow('format v5 header origin must be "subagent", "side", "rewind", or "mission"')
    expect(() => releasedV5SessionFormatCodec.createDecoder({ type: 'session', ...header, origin: 'operator' }, 'strict'))
      .toThrow('format v5 header origin must be "subagent", "side", "rewind", or "mission"')
  })

  it('refuses to encode a header this generation does not write', () => {
    expect(() => releasedV5SessionFormatCodec.encodeHeader({ ...header, version: 4 }, 0))
      .toThrow('expected format v5 header')
    expect(() => releasedV5SessionFormatCodec.encodeHeader({ ...header, origin: 'operator' as 'mission' }, 0))
      .toThrow('format v5 header origin must be "subagent", "side", "rewind", or "mission"')
  })
})

describe('assertReleasedV5Header', () => {
  it('admits the mission origin beside every V4 field rule', () => {
    expect(() => { assertReleasedV5Header(mission) }).not.toThrow()
    expect(() => { assertReleasedV5Header({ ...header, cwd: '/work', parentSession: 'parent', agentPreset: 'headless' }) })
      .not.toThrow()
    expect(() => { assertReleasedV5Header({ ...header, version: 4 }) }).toThrow('expected format v5 header')
    expect(() => { assertReleasedV5Header({ ...header, origin: 'operator' }) })
      .toThrow('format v5 header origin must be "subagent", "side", "rewind", or "mission"')
  })
})
