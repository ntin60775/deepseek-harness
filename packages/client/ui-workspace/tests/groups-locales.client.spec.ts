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
  'group.moveTo', 'panel.aria', 'panel.close', 'panel.empty', 'panel.noMatches', 'toast.groupFailed',
  'status.waitingInput', 'tab.aria', 'tab.updated',
  'search.error',
] as const

/** Synthetic group names required by the spec in each shipped locale. */
const SYNTHETIC_NAMES = {
  zh: { noGroup: '无分组', loose: '未分组' },
  en: { noGroup: 'No group', loose: 'Ungrouped' },
  ja: { noGroup: 'グループなし', loose: '未グループ' },
  es: { noGroup: 'Sin grupo', loose: 'Desagrupados' },
  fr: { noGroup: 'Sans groupe', loose: 'Non groupé' },
  de: { noGroup: 'Ohne Gruppe', loose: 'Nicht gruppiert' },
  ru: { noGroup: 'Без группы', loose: 'Разгруппированные' },
  pt: { noGroup: 'Sem grupo', loose: 'Desagrupados' },
} as const

describe('workspace group and panel dictionaries', () => {
  it('has every new key in all eight dictionaries with non-empty localized copy', () => {
    for (const [language, dictionary] of Object.entries(dictionaries)) {
      for (const key of NEW_KEYS) {
        expect(dictionary[key], `${language} ${key}`).toBeTruthy()
      }
    }
  })

  it('keeps the reserved synthetic group names required by the spec in every dictionary', () => {
    for (const [language, dictionary] of Object.entries(dictionaries)) {
      const expected = SYNTHETIC_NAMES[language as keyof typeof SYNTHETIC_NAMES]
      expect(dictionary['group.noGroup'], language).toBe(expected.noGroup)
      expect(dictionary['group.loose'], language).toBe(expected.loose)
      expect(dictionary['group.noGroup'], language).not.toBe(dictionary['group.loose'])
      expect(dictionary['group.new']).not.toBe(dictionary['group.noGroup'])
    }
  })

  it('names the aggregated pending tab status in all eight dictionaries', () => {
    for (const [language, dictionary] of Object.entries(dictionaries)) {
      expect(dictionary['status.waitingInput'], `${language} status.waitingInput`).toBeTruthy()
    }
    expect(ru['status.waitingInput']).toBe('Ждёт ввода')
  })
})
