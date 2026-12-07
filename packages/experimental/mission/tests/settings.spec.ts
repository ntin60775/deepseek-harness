/**
 * The Mission row's settings namespace: the five declared volatile groups and
 * the entry's replacement of the generated settings page.
 *
 * spec: tickets/mission-mode/12-plugin-card.md#К12.3 — the row's Configure
 * page reads the five groups the Host declares volatile.
 * spec: docs/plans/mission-mode.md#Г18 — the host half declares the five
 * groups volatile in its own settings namespace.
 */
import { describe, expect, it } from 'vitest'
import { Config } from '../src/config.ts'
import { missionHarness } from './harness.ts'

/** Groups the Mission configuration exposes to the Plugins page. */
const GROUPS = ['repository', 'applications', 'roles', 'executor', 'validationPool'] as const

describe('Mission settings namespace', () => {
  it('declares exactly the five configuration groups volatile', () => {
    const dict = Config.dict ?? {}
    expect(Object.keys(dict).sort()).toEqual([...GROUPS].sort())
    for (const group of GROUPS) expect(dict[group]?.meta.volatile).toBe(true)
  })

  it('replaces the generated settings page for the mission entry', async () => {
    const harness = await missionHarness()
    try {
      expect(harness.settings.calls.length).toBeGreaterThan(0)
      for (const call of harness.settings.calls) expect(call[0]).toEqual({ auto: false })
    } finally {
      await harness.dispose()
    }
  })
})
