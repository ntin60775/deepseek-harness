/** Catalog metadata supports embedding callers without deployment normalization. */
import { expect, it } from 'vitest'
import { resolveAdapterOptions } from '../src/config.ts'
import { catalogModelInfo, modelInfo } from '../src/model-info.ts'

it('advertises a minimal model declaration as text input with its ID as the label', () => {
  expect(catalogModelInfo('deepseek-official', { id: 'embedded-model' })).toEqual({
    provider: 'deepseek-official', id: 'embedded-model', name: 'embedded-model', inputModalities: ['text'],
  })
})

it('advertises a listed badge beside the catalog entry', () => {
  const badge = { text: '1017', tone: 'info' } as const
  expect(catalogModelInfo('deepseek-official', { id: 'deepseek-flash', name: 'DeepSeek-V4.1-Flash' }, badge)).toEqual({
    provider: 'deepseek-official', id: 'deepseek-flash', name: 'DeepSeek-V4.1-Flash', inputModalities: ['text'], badge,
  })
})

it('narrows the offered levels to the declared set in escalation order', () => {
  const connection = resolveAdapterOptions({ models: [{ id: 'm', reasoningLevels: ['max', 'high'] }] })
  const reasoning = modelInfo(connection, 'deepseek-official', 'm').reasoning
  expect(reasoning?.efforts.map(level => level.name)).toEqual(['High', 'Max'])
  expect(reasoning?.defaultEffort).toBe('high')
})

it('defaults a narrowed model to the lowest offered level outside the route default', () => {
  const connection = resolveAdapterOptions({ reasoningEffort: 'low', models: [{ id: 'm', reasoningLevels: ['high', 'max'] }] })
  expect(modelInfo(connection, 'deepseek-official', 'm').reasoning?.defaultEffort).toBe('high')
  const onlyMax = resolveAdapterOptions({ reasoningEffort: 'low', models: [{ id: 'm', reasoningLevels: ['max'] }] })
  expect(modelInfo(onlyMax, 'deepseek-official', 'm').reasoning?.defaultEffort).toBe('max')
})

it('offers all four levels when the entry declares no reasoningLevels', () => {
  const connection = resolveAdapterOptions({ models: [{ id: 'm' }] })
  expect(modelInfo(connection, 'deepseek-official', 'm').reasoning?.efforts.map(level => level.id))
    .toEqual(['off', 'low', 'high', 'max'])
})
