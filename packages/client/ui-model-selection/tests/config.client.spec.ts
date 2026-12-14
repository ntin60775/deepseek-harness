import { describe, expect, it } from 'vitest'
import * as host from '../src/index.ts'

describe('ui-model-selection Host Config', () => {
  it('defaults to no hidden routes and validates provider/model pairs', () => {
    const defaults = host.Config({})
    expect(defaults.hiddenModels.get()).toEqual([])
    host.apply(undefined as never, defaults)
    expect(host.Config({ hiddenModels: [{ provider: 'deepseek-account', model: 'deepseek-v4-pro' }] })
      .hiddenModels.get()).toEqual([{ provider: 'deepseek-account', model: 'deepseek-v4-pro' }])
    expect(host.Config['~standard'].validate({ hiddenModels: [{ provider: 1, model: 'm' }] }))
      .toHaveProperty('issues')
  })
})
