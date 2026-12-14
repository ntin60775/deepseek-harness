import { describe, expect, it } from 'vitest'
import { SessionFormatEventCollector } from '@deepseek-ai/dsh-session-format'
import type { SessionFormatEvent, SessionFormatEventRun, SessionFormatHeader } from '@deepseek-ai/dsh-session-format'
import { sessionFormatV4ToV5 } from '../src/index.ts'

const header: SessionFormatHeader = { version: 4, id: 'identity', createdAt: 1, isSeeded: false, delegationDepth: 0 }
const fact: SessionFormatEvent = { type: 'feedback/record', seq: 0, time: 2, data: { text: 'retained' } }
const seed: SessionFormatEvent = { type: 'session/end-seed', seq: 1, time: 3, data: { inherited: true } }
const delivery = (version: number | undefined, sessionId = header.id, seq = 1): SessionFormatEvent => ({
  type: 'session-log-deepseek/delivery-accepted', seq, time: 3,
  data: { sessionId, throughSeq: 0, ...(version === undefined ? {} : { sessionFormatVersion: version }) },
})

function stage(sourceHeader = header, sourceInheritedEventCount?: number) {
  return sessionFormatV4ToV5.createStage({
    sourceHeader, targetHeader: sessionFormatV4ToV5.migrateHeader(sourceHeader),
    sourceInheritedEventCount, sourceKind: 'decoded',
  })
}

function migrate(events: readonly SessionFormatEvent[], sourceHeader = header, cut?: number) {
  const current = stage(sourceHeader, cut)
  const output = new SessionFormatEventCollector()
  for (const event of events) current.transformEvent(event, output)
  return { events: output.values, cut: current.finish(output) }
}

describe('V4 to V5 header promotion', () => {
  it('advances the version and preserves every other field', () => {
    expect(sessionFormatV4ToV5.migrateHeader(header)).toEqual({ ...header, version: 5 })
    const child = { ...header, origin: 'subagent' as const, parentSession: 'parent', cwd: '/work', agentPreset: 'headless' }
    expect(sessionFormatV4ToV5.migrateHeader(child)).toEqual({ ...child, version: 5 })
  })

  it('refuses a source header that already names the target origin or an unknown one', () => {
    expect(() => sessionFormatV4ToV5.migrateHeader({ ...header, origin: 'mission' }))
      .toThrow('format v4 header origin must be "subagent"')
    expect(() => sessionFormatV4ToV5.migrateHeader({ ...header, origin: 'operator' as 'subagent' }))
      .toThrow('format v4 header origin must be "subagent"')
    expect(() => sessionFormatV4ToV5.migrateHeader({ ...header, version: 5 }))
      .toThrow('expected format v4 header')
  })

  it('admits the mission origin and keeps refusing unknown origins in the target header', () => {
    expect(() => { sessionFormatV4ToV5.validateTargetHeader({ ...header, version: 5, origin: 'mission' }) }).not.toThrow()
    expect(() => { sessionFormatV4ToV5.validateTargetHeader({ ...header, version: 5, origin: 'subagent' }) }).not.toThrow()
    expect(() => { sessionFormatV4ToV5.validateTargetHeader({ ...header, version: 5, origin: 'operator' as 'subagent' }) })
      .toThrow('format v5 header origin must be "subagent", "side", "rewind", or "mission"')
    expect(() => { sessionFormatV4ToV5.validateTargetHeader({ ...header, version: 4 }) })
      .toThrow('expected format v5 header')
  })
})

describe('V4 to V5 body preservation', () => {
  it('emits every source event unchanged', () => {
    const events = [fact, delivery(4, header.id, 1)]
    const result = migrate(events)
    expect(result.events).toEqual(events)
    expect(result.cut).toBe(0)
  })

  it('keeps the exact inherited cut a seeded source recorded', () => {
    const seeded = { ...header, isSeeded: true }
    expect(migrate([fact, seed], seeded).cut).toBe(1)
    expect(stage(seeded, 1).headerInheritedEventCount).toBe(1)
    expect(() => migrate([fact], seeded)).toThrow('V4 inherited event count')
  })

  it('refuses a source delivery marker that already claims the target generation', () => {
    expect(() => migrate([delivery(5, header.id, 0)])).toThrow('format v4 delivery marker claims target format v5')
    expect(migrate([delivery(undefined, header.id, 0)]).events).toEqual([delivery(undefined, header.id, 0)])
    expect(() => migrate([{ ...delivery(4, header.id, 0), data: null }])).toThrow('delivery-accepted data must be an object')
  })

  it('keeps a foreign V4 watermark inside an inherited prefix and refuses it after the cut', () => {
    const seeded = { ...header, isSeeded: true, parentSession: 'ancestor' }
    const inherited = [fact, { ...delivery(4, 'ancestor', 1) }, { ...seed, seq: 2 }]
    expect(migrate(inherited, seeded).cut).toBe(2)
    expect(() => migrate([...inherited, { ...delivery(4, 'ancestor', 3), seq: 3 }], seeded))
      .toThrow('wrong Session')
    // Without a recorded parent the same foreign watermark is never inherited.
    expect(() => migrate([fact, delivery(4, 'ancestor', 1)], header)).toThrow('wrong Session')
  })

  it('forwards compact runs without expanding or rewriting them', () => {
    const run: SessionFormatEventRun = {
      runType: 'test-run', firstSeq: 0, eventCount: 1, *expand() { yield fact },
    }
    const runs: SessionFormatEventRun[] = []
    const events: SessionFormatEvent[] = []
    stage().transformRun(run, {
      emitEvent: (event) => { events.push(event) },
      emitRun: (emitted) => { runs.push(emitted) },
    })
    expect(runs).toEqual([run])
    expect(events).toEqual([])
  })
})
