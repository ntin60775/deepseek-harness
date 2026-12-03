/**
 * Browser-stored Mission view state: the open mission tabs, the active tab,
 * and the phase and context tab of each Mission. The Mission phase itself stays
 * domain data; this store keeps only where the operator looked.
 *
 * One key per Mission holds its phase and context tab, so deleting a Mission
 * removes exactly that key; the tab strip and its active entry live under
 * `dsh.missions.tabs` and `dsh.missions.active`. A missing, unreadable, or
 * malformed value reads as no saved view instead of failing the page.
 */

import type { MissionId, MissionPhase } from '@deepseek-ai/dsh-mission/types'

/** Right-context tab of one Mission: the lead, its executors, or the architect. */
export type MissionContextTab = 'lead' | 'executors' | 'architect'

/** The lead tab of the right context. */
export const LEAD_TAB: MissionContextTab = 'lead'

/** The executors tab of the right context. */
export const EXECUTORS_TAB: MissionContextTab = 'executors'

/** The architect tab of the right context. */
export const ARCHITECT_TAB: MissionContextTab = 'architect'

/** Where the operator last looked inside one Mission. */
export interface MissionView {
  /** Phase tab the Mission showed. */
  readonly phase: MissionPhase
  /** Right-context tab the Mission showed. */
  readonly context: MissionContextTab
}

/** The browser-storage operations this store needs. */
export interface MissionViewStorage {
  /** @param key - storage key. @returns the stored text, or null when absent. */
  getItem(key: string): string | null
  /** @param key - storage key. @param value - text to store. */
  setItem(key: string, value: string): void
  /** @param key - storage key to drop. */
  removeItem(key: string): void
}

/** Storage prefix; every key the Missions page owns starts with it. */
const PREFIX = 'dsh.missions.'

/** Key of the open mission tabs. */
const TABS_KEY = `${PREFIX}tabs`

/** Key of the active mission tab. */
const ACTIVE_KEY = `${PREFIX}active`

/** Phases a stored view may name, in workflow order. */
export const PHASE_ORDER: readonly MissionPhase[] = ['design', 'gates', 'slicing', 'execution', 'merge', 'closed']

/** Context tabs the right panel renders, in tab order. */
export const CONTEXT_ORDER: readonly MissionContextTab[] = [LEAD_TAB, EXECUTORS_TAB, ARCHITECT_TAB]

/**
 * Parse one stored value.
 * @param raw - stored text, or null when the key is absent.
 * @returns the parsed value, or undefined when the text is not JSON.
 */
function parsed(raw: string | null): unknown {
  if (raw === null) return undefined
  try {
    return JSON.parse(raw)
  } catch (_invalidJson) {
    // A value this store did not write carries no view; the page starts fresh.
    return undefined
  }
}

/**
 * Narrow one stored value to the open tab list.
 * @param value - parsed value.
 * @returns the mission ids it names, without duplicates.
 */
function tabList(value: unknown): MissionId[] {
  if (!Array.isArray(value)) return []
  const ids: MissionId[] = []
  for (const entry of value) {
    if (typeof entry !== 'string' || entry === '' || ids.includes(entry as MissionId)) continue
    ids.push(entry as MissionId)
  }
  return ids
}

/**
 * Narrow one stored value to a Mission view.
 * @param value - parsed value.
 * @returns the view, or undefined for a value this store did not write.
 */
function missionView(value: unknown): MissionView | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const { phase, context } = value as { phase?: unknown; context?: unknown }
  if (typeof phase !== 'string' || !(PHASE_ORDER as readonly string[]).includes(phase)) return undefined
  if (typeof context !== 'string' || !(CONTEXT_ORDER as readonly string[]).includes(context)) return undefined
  return { phase: phase as MissionPhase, context: context as MissionContextTab }
}

/**
 * Browser-stored view state of the Missions page.
 *
 * The window copy is authoritative for this window's reads and writes, so a
 * browser whose storage rejects writes still keeps the tabs usable.
 */
export class MissionViewStore {
  private readonly memory = new Map<string, string>()

  /**
   * @param storage - storage to persist into; the default reads `localStorage`
   *   on each call, because accessing it can itself throw.
   */
  constructor(private readonly storage?: MissionViewStorage) {}

  /**
   * Read the open mission tabs.
   * @returns mission ids in tab order.
   */
  readTabs(): MissionId[] {
    return tabList(parsed(this.read(TABS_KEY)))
  }

  /**
   * Store the open mission tabs.
   * @param ids - mission ids in tab order.
   */
  writeTabs(ids: readonly MissionId[]): void {
    this.write(TABS_KEY, JSON.stringify(ids))
  }

  /**
   * Read the active mission tab.
   * @returns the active mission, or undefined for the list view.
   */
  readActive(): MissionId | undefined {
    const value = parsed(this.read(ACTIVE_KEY))
    return typeof value === 'string' && value !== '' ? value as MissionId : undefined
  }

  /**
   * Store the active mission tab.
   * @param id - active mission, or undefined for the list view.
   */
  writeActive(id: MissionId | undefined): void {
    if (id === undefined) {
      this.drop(ACTIVE_KEY)
      return
    }
    this.write(ACTIVE_KEY, JSON.stringify(id))
  }

  /**
   * Read where the operator last looked inside one Mission.
   * @param id - stored Mission identity.
   * @returns the stored view, or undefined when the Mission has none.
   */
  readView(id: MissionId): MissionView | undefined {
    return missionView(parsed(this.read(this.viewKey(id))))
  }

  /**
   * Store where the operator last looked inside one Mission.
   * @param id - stored Mission identity.
   * @param view - phase and context tab to remember.
   */
  writeView(id: MissionId, view: MissionView): void {
    this.write(this.viewKey(id), JSON.stringify(view))
  }

  /**
   * Drop every stored trace of one deleted Mission.
   * @param id - deleted Mission identity.
   */
  forget(id: MissionId): void {
    this.drop(this.viewKey(id))
  }

  /**
   * Key holding one Mission's view.
   * @param id - stored Mission identity.
   * @returns the storage key.
   */
  private viewKey(id: MissionId): string {
    return `${PREFIX}${id}`
  }

  /**
   * Read one key through the window copy, then storage.
   * @param key - storage key.
   * @returns the stored text, or undefined when absent.
   */
  private read(key: string): string | null {
    const stored = this.memory.get(key)
    if (stored !== undefined) return stored
    try {
      return this.target()?.getItem(key) ?? null
    } catch (_storageUnavailable) {
      // A storage that refuses reads carries no view; the page starts fresh.
      return null
    }
  }

  /**
   * Store one key in the window copy and, when it accepts writes, in storage.
   * @param key - storage key.
   * @param value - text to store.
   */
  private write(key: string, value: string): void {
    this.memory.set(key, value)
    try {
      this.target()?.setItem(key, value)
    } catch (_storageUnavailable) {
      // The window copy keeps the tabs usable; persistence is best effort.
    }
  }

  /**
   * Drop one key from the window copy and storage.
   * @param key - storage key to drop.
   */
  private drop(key: string): void {
    this.memory.delete(key)
    try {
      this.target()?.removeItem(key)
    } catch (_storageUnavailable) {
      // The window copy already dropped it; a rejected removal changes nothing.
    }
  }

  /**
   * Browser storage this store persists into.
   * @returns the injected storage, `localStorage`, or undefined when neither is available.
   */
  private target(): MissionViewStorage | undefined {
    if (this.storage !== undefined) return this.storage
    try {
      return globalThis.localStorage
    } catch (_storageUnavailable) {
      // Accessing `localStorage` throws for a document that denies storage.
      return undefined
    }
  }
}
