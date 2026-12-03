/**
 * Unit specification of the Missions page view store (K8.3): the tab strip,
 * the active tab, and the phase and context tab of each Mission are kept in
 * browser storage, a malformed or refused storage reads as no saved view, and
 * deleting one Mission drops exactly its own key.
 */
import { afterEach, describe, expect, it } from 'vitest'
import type { MissionId } from '@deepseek-ai/dsh-mission/types'
import { MissionViewStore, type MissionViewStorage } from '../src/client/mission-view.ts'

/** In-memory storage the cases read through a fresh store instance. */
function fakeStorage(initial: Record<string, string> = {}): MissionViewStorage & { readonly keys: string[] } {
  const values = new Map(Object.entries(initial))
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value) },
    removeItem: (key) => { values.delete(key) },
    get keys() { return [...values.keys()] },
  }
}

/** The one Mission the cases store. */
const ID = 'mission-1' as MissionId

/** Storage whose every operation throws, as a denied browser storage does. */
const denied: MissionViewStorage = {
  getItem: () => { throw new Error('storage denied') },
  setItem: () => { throw new Error('storage denied') },
  removeItem: () => { throw new Error('storage denied') },
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'localStorage')
})

describe('MissionViewStore', () => {
  it('reads no saved view from an empty storage', () => {
    const store = new MissionViewStore(fakeStorage())
    expect(store.readTabs()).toEqual([])
    expect(store.readActive()).toBeUndefined()
    expect(store.readView(ID)).toBeUndefined()
  })

  it('keeps the tabs, the active Mission, and each Mission view across instances', () => {
    const storage = fakeStorage()
    const first = new MissionViewStore(storage)
    first.writeTabs([ID, 'mission-2' as MissionId])
    first.writeActive(ID)
    first.writeView(ID, { phase: 'execution', context: 'executors' })

    const second = new MissionViewStore(storage)
    expect(second.readTabs()).toEqual([ID, 'mission-2'])
    expect(second.readActive()).toBe(ID)
    expect(second.readView(ID)).toEqual({ phase: 'execution', context: 'executors' })
    expect(storage.keys).toEqual(['dsh.missions.tabs', 'dsh.missions.active', `dsh.missions.${ID}`])
  })

  it('drops the active Mission and one deleted Mission view without touching the other keys', () => {
    const storage = fakeStorage()
    const store = new MissionViewStore(storage)
    store.writeTabs([ID, 'mission-2' as MissionId])
    store.writeActive(ID)
    store.writeView(ID, { phase: 'merge', context: 'lead' })
    store.writeView('mission-2' as MissionId, { phase: 'design', context: 'architect' })

    store.writeActive(undefined)
    store.forget(ID)

    expect(store.readActive()).toBeUndefined()
    expect(store.readView(ID)).toBeUndefined()
    expect(store.readTabs()).toEqual([ID, 'mission-2'])
    expect(store.readView('mission-2' as MissionId)).toEqual({ phase: 'design', context: 'architect' })
  })

  it('reads malformed and foreign values as no saved view', () => {
    const store = new MissionViewStore(fakeStorage({
      'dsh.missions.tabs': '{not json',
      'dsh.missions.active': JSON.stringify(7),
      [`dsh.missions.${ID}`]: JSON.stringify({ phase: 'unknown', context: 'lead' }),
    }))
    expect(store.readTabs()).toEqual([])
    expect(store.readActive()).toBeUndefined()
    expect(store.readView(ID)).toBeUndefined()

    const shapes = new MissionViewStore(fakeStorage({
      'dsh.missions.tabs': JSON.stringify(['mission-1', '', 4, 'mission-1', 'mission-2']),
      'dsh.missions.active': JSON.stringify('mission-1'),
      [`dsh.missions.${ID}`]: JSON.stringify({ phase: 'design', context: 'sidebar' }),
    }))
    expect(shapes.readTabs()).toEqual(['mission-1', 'mission-2'])
    expect(shapes.readActive()).toBe(ID)
    expect(shapes.readView(ID)).toBeUndefined()

    const scalar = new MissionViewStore(fakeStorage({
      'dsh.missions.tabs': JSON.stringify('mission-1'),
      'dsh.missions.active': JSON.stringify(''),
      [`dsh.missions.${ID}`]: JSON.stringify([1, 2]),
    }))
    expect(scalar.readTabs()).toEqual([])
    expect(scalar.readActive()).toBeUndefined()
    expect(scalar.readView(ID)).toBeUndefined()
  })

  it('keeps the tabs usable when the browser storage refuses every operation', () => {
    const store = new MissionViewStore(denied)
    expect(store.readTabs()).toEqual([])

    store.writeTabs([ID])
    store.writeActive(ID)
    store.writeView(ID, { phase: 'gates', context: 'lead' })

    expect(store.readTabs()).toEqual([ID])
    expect(store.readActive()).toBe(ID)
    expect(store.readView(ID)).toEqual({ phase: 'gates', context: 'lead' })
    store.forget(ID)
    store.writeActive(undefined)
    expect(store.readView(ID)).toBeUndefined()
  })

  it('falls back to the browser local storage and survives a denied global', () => {
    const values = new Map<string, string>()
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => { values.set(key, value) },
        removeItem: (key: string) => { values.delete(key) },
      },
    })
    const store = new MissionViewStore()
    store.writeTabs([ID])
    expect(new MissionViewStore().readTabs()).toEqual([ID])

    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get: () => { throw new Error('storage denied') },
    })
    const blocked = new MissionViewStore()
    expect(blocked.readTabs()).toEqual([])
    blocked.writeTabs([ID])
    blocked.writeActive(ID)
    blocked.forget(ID)
    expect(blocked.readTabs()).toEqual([ID])
  })
})
