/**
 * New sidebar and panel copy covers every shipped dictionary.
 * spec: docs/plans/workspace-groups.md (К1.6)
 */
import { describe, expect, it } from 'vitest'
import { de, en, es, fr, ja, pt, ru, zh } from '../src/client/locales.ts'

const dictionaries = { zh, en, ja, es, fr, de, ru, pt }
const NEW_KEYS = [
  'group.noGroup', 'group.loose', 'group.new', 'group.newNumbered', 'group.nameField', 'group.delete',
  'group.drag', 'group.empty', 'group.ungroupedEmpty', 'group.activeSessions', 'group.renameHint',
  'group.moveTo', 'panel.aria', 'panel.close', 'panel.empty', 'panel.noMatches',
] as const

describe('workspace group and panel dictionaries', () => {
  it('has every new key in all eight dictionaries with non-empty localized copy', () => {
    for (const [language, dictionary] of Object.entries(dictionaries)) {
      for (const key of NEW_KEYS) {
        expect(dictionary[key], `${language} ${key}`).toBeTruthy()
      }
    }
  })

  it('keeps the two synthetic group labels distinct in every dictionary', () => {
    for (const [language, dictionary] of Object.entries(dictionaries)) {
      expect(dictionary['group.noGroup'], language).not.toBe(dictionary['group.loose'])
      expect(dictionary['group.new']).not.toBe(dictionary['group.noGroup'])
    }
  })
})
