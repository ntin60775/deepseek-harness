/**
 * Workspace, open-tabs, and panel copy covers every shipped dictionary.
 * spec: docs/plans/session-tabs.md (Г3, Г4)
 */
import { describe, expect, it } from 'vitest'
import { de, en, es, fr, ja, pt, ru, zh } from '../src/client/locales.ts'

const dictionaries = { zh, en, ja, es, fr, de, ru, pt }
const NEW_KEYS = [
  'group.noGroup', 'group.loose', 'group.new', 'group.newNumbered', 'group.nameField', 'group.delete',
  'group.drag', 'group.empty', 'group.ungroupedEmpty', 'group.activeSessions', 'group.sessionCount', 'group.renameHint',
  'group.moveTo', 'panel.aria', 'panel.close', 'panel.empty', 'panel.noMatches', 'toast.groupFailed',
  'status.waitingInput', 'tab.aria', 'tab.updated', 'tab.empty', 'tab.close',
  'tab.menu', 'tab.new', 'tab.scrollLeft', 'tab.scrollRight', 'toast.archiveFailed',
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
  // spec: docs/plans/session-tabs-management.md (Г7)
  it('has every new key in all eight dictionaries with non-empty localized copy', () => {
    for (const [language, dictionary] of Object.entries(dictionaries)) {
      for (const key of NEW_KEYS) {
        expect(dictionary[key], `${language} ${key}`).toBeTruthy()
      }
    }
  })

  // spec: docs/plans/session-tabs-management.md (Г7)
  it('keeps the same key set in every dictionary as English', () => {
    const englishKeys = Object.keys(en).sort()
    for (const [language, dictionary] of Object.entries(dictionaries)) {
      expect(Object.keys(dictionary).sort(), language).toEqual(englishKeys)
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

  it('ships open-strip empty, close, and strip aria strings in all eight dictionaries using session wording', () => {
    const expectedEmpty = {
      zh: '没有打开的会话',
      en: 'No open sessions',
      ja: '開いているセッションはありません',
      es: 'No hay sesiones abiertas',
      fr: 'Aucune session ouverte',
      de: 'Keine geöffneten Sitzungen',
      ru: 'Нет открытых сессий',
      pt: 'Nenhuma sessão aberta',
    } as const
    const expectedAria = {
      zh: '打开的会话标签',
      en: 'Open session tabs',
      ja: '開いているセッションのタブ',
      es: 'Pestañas de sesiones abiertas',
      fr: 'Onglets des sessions ouvertes',
      de: 'Tabs geöffneter Sitzungen',
      ru: 'Вкладки открытых сессий',
      pt: 'Abas de sessões abertas',
    } as const

    const oldAria = {
      zh: '活动会话', en: 'Active sessions', ja: 'アクティブなセッション', es: 'Sesiones activas',
      fr: 'Séances actives', de: 'Aktive Sitzungen', ru: 'Активные сессии', pt: 'Sessões ativas',
    } as const
    for (const [language, dictionary] of Object.entries(dictionaries)) {
      const key = language as keyof typeof expectedEmpty
      expect(dictionary['tab.empty'], language).toBe(expectedEmpty[key])
      expect(dictionary['tab.aria'], language).toBe(expectedAria[key])
      expect(dictionary['tab.aria'], language).not.toBe(oldAria[key])
      expect(dictionary['tab.close'], language).toContain('{title}')
    }

    for (const localeKey of ['tab.aria', 'tab.empty', 'tab.close'] as const) {
      expect(ru[localeKey]).toMatch(/сесси/)
      expect(ru[localeKey]).not.toMatch(/сеанс/i)
      expect(en[localeKey]).toMatch(/session/i)
    }
  })

  // spec: docs/plans/session-tabs-management.md (Г3, Г7)
  it('ships the overflow controls, new-session button, and archive-failure notice in all eight dictionaries', () => {
    for (const [language, dictionary] of Object.entries(dictionaries)) {
      for (const key of ['tab.menu', 'tab.new', 'tab.scrollLeft', 'tab.scrollRight', 'toast.archiveFailed'] as const) {
        expect(dictionary[key], `${language} ${key}`).toBeTruthy()
      }
    }
    expect(en['tab.menu']).toBe('All open tabs')
    expect(en['tab.new']).toBe('New session')
    expect(en['tab.scrollLeft']).toBe('Scroll tabs left')
    expect(en['tab.scrollRight']).toBe('Scroll tabs right')
    expect(en['toast.archiveFailed']).toBe('Archive failed. Try again later.')
    for (const key of ['toast.archiveFailed', 'tab.new'] as const) {
      expect(ru[key]).toMatch(/сесси/)
      expect(ru[key]).not.toMatch(/сеанс/i)
    }
  })

  it('preserves the existing session panel status strings unchanged', () => {
    expect({
      running: ru['status.running'],
      idle: ru['status.idle'],
      waitingInput: ru['status.waitingInput'],
      waitingApproval: ru['status.waitingApproval'],
      planReview: ru['status.planReview'],
      waitingAnswer: ru['status.waitingAnswer'],
    }).toEqual({
      running: 'Бег',
      idle: 'Простой',
      waitingInput: 'Ждёт ввода',
      waitingApproval: 'Ожидание одобрения',
      planReview: 'План ожидает рассмотрения',
      waitingAnswer: 'Ожидание ответа',
    })
    expect(en['status.running']).toBe('Running')
    expect(en['status.idle']).toBe('Idle')
    expect(en['status.waitingInput']).toBe('Waiting for input')
  })

  // spec: docs/plans/session-tabs-management.md (Г5, Г7)
  it('ships the twelve tab shortcut labels, aliases, and missing-tab notice in all eight dictionaries', () => {
    const keys = [
      'shortcut.tabMissing',
      ...Array.from({ length: 9 }, (_, index) => [`shortcut.tab${index + 1}`, `shortcut.tab${index + 1}.alias`]).flat(),
      'shortcut.nextTab', 'shortcut.nextTab.alias',
      'shortcut.prevTab', 'shortcut.prevTab.alias',
      'shortcut.closeTab', 'shortcut.closeTab.alias',
    ] as const
    const textOf = (dictionary: object, key: string): string => {
      const value: unknown = Reflect.get(dictionary, key)
      return typeof value === 'string' ? value : ''
    }
    for (const [language, dictionary] of Object.entries(dictionaries)) {
      for (const key of keys) expect(textOf(dictionary, key), `${language} ${key}`).toBeTruthy()
    }
    expect(textOf(en, 'shortcut.tab1')).toBe('Go to tab 1')
    expect(textOf(en, 'shortcut.tab9')).toBe('Go to tab 9')
    expect(textOf(en, 'shortcut.nextTab')).toBe('Next tab')
    expect(textOf(en, 'shortcut.prevTab')).toBe('Previous tab')
    expect(textOf(en, 'shortcut.closeTab')).toBe('Close tab')
    expect(textOf(en, 'shortcut.tabMissing')).toBe('Session tab not found')
    for (const key of keys) {
      expect(textOf(ru, key), key).toMatch(/сесси/)
      expect(textOf(ru, key), key).not.toMatch(/сеанс/i)
    }
  })
})
