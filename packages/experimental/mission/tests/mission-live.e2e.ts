/**
 * With-key proof of the Mission mode spawn: creating a Mission starts a real
 * architect Session, the production Agent loop runs one model turn on the
 * deployed `deepseek-official` route, and the model's own `mission_preflight`
 * call lands as the Mission's recorded verdict. Every other Mission suite keeps
 * the keyless fixture; this file self-skips without `DEEPSEEK_API_KEY`.
 */
import { describe, expect, it } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId, SessionEvent } from '@deepseek-ai/dsh-session'
import { missionHarness } from './harness.ts'

const ROUTE = { provider: 'deepseek-official', model: 'deepseek-flash' }
const key = process.env.DEEPSEEK_API_KEY

/**
 * Whether one `mission_preflight` call settled without an error. A live model
 * may retry a rejected call, so the proof is a settled call, not the first one.
 * @param events - durable events of the architect Session.
 * @returns whether some preflight call has a successful result.
 */
function settledPreflight(events: readonly SessionEvent[]): boolean {
  const callIds = new Set(events
    .filter(event => event.type === 'tool/call' && event.data.name === 'mission_preflight')
    .map(event => event.type === 'tool/call' && 'callId' in event.data ? String(event.data.callId) : ''))
  return events.some(event => event.type === 'tool/result'
    && callIds.has(String(event.data.message.toolCallId))
    && !event.data.message.isError)
}

describe.skipIf(key === undefined || key === '')('Mission live spawn', () => {
  it('records the verdict a real architect model turn writes through mission_preflight', {
    timeout: 240_000,
    retry: 0,
  }, async () => {
    const harness = await missionHarness({
      liveModel: true,
      presets: ['standard'],
      configure: base => ({
        repository: base.repository,
        applications: base.applications,
        roles: { architect: ROUTE, lead: ROUTE, executor: ROUTE },
        executor: base.executor,
        validationPool: base.validationPool,
      }),
    })
    try {
      const summary = await harness.service.remoteCreate({
        title: 'Live spawn',
        task: 'Add the split-surface glyph to the Missions sidebar entry.',
      })
      const architect = harness.readRecord(summary.id).sessions.architect
      if (architect === undefined) throw new Error('the Mission stored no architect Session')

      // The verdict is the model's own tool call, not a fixture write: poll the
      // durable record until the live turn settles it.
      await expect.poll(async () => (await harness.service.remoteDetail(summary.id)).preflight, {
        timeout: 200_000,
        interval: 2_000,
      }).toBeDefined()

      // The verdict lands before the tool result is appended, so the log is read
      // until it carries both halves of the call.
      await expect.poll(async () => settledPreflight(await harness.sessionEvents(brandString<SessionId>(architect))), {
        timeout: 60_000,
        interval: 1_000,
      }).toBe(true)

      const detail = await harness.service.remoteDetail(summary.id)
      expect(detail.phase).toBe('design')
      expect(detail.architectRoute).toEqual(ROUTE)
      expect(['applicable', 'not_applicable']).toContain(detail.preflight?.verdict)

      const events = await harness.sessionEvents(brandString<SessionId>(architect))
      // The turn that called the tool came from the deployed provider, so the
      // route pin is proven on the Session log rather than on the request.
      const assistant = events.find(event => event.type === 'assistant/message')
      expect(assistant?.type === 'assistant/message' ? assistant.data.message.source : undefined)
        .toMatchObject({ kind: 'model', provider: ROUTE.provider, model: ROUTE.model })
    } finally {
      await harness.dispose()
    }
  })
})
