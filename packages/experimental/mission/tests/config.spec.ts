/** Load-time Mission configuration checks: filesystem rules, pool cardinality, and service startup. */
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  MissionConfigError, resolveMissionConfig, type MissionApplicationConfig, type MissionConfigErrorCode,
  type MissionExecutorConfig, type MissionRoles, type MissionRoute,
} from '../src/config.ts'
import { missionHarness, type MissionHarness } from './harness.ts'

/** Structural stand-in for the package `Config` type: spreading the exported type name resolves the
 * schemastery schema value of the same name in type-aware lint, which reads as a class spread. */
type TestConfig = {
  repository: string
  applications: MissionApplicationConfig[]
  roles: MissionRoles
  executor: MissionExecutorConfig
  validationPool: MissionRoute[]
}

let harness: MissionHarness
let base: TestConfig
let outside: string
let filePath: string

beforeAll(async () => {
  harness = await missionHarness()
  base = harness.config
  outside = await realpath(await mkdtemp(join(tmpdir(), 'dsh-mission-outside-')))
  filePath = join(harness.repository, 'not-a-directory')
  await writeFile(filePath, 'a file, not an application root\n')
})

afterAll(async () => {
  await harness.dispose()
  await rm(outside, { recursive: true, force: true })
})

/** Run configuration resolution and return its rejection. */
function rejectionOf(config: TestConfig): MissionConfigError {
  try {
    resolveMissionConfig(config)
  } catch (error) {
    if (error instanceof MissionConfigError) return error
    throw error
  }
  throw new Error('expected resolveMissionConfig to reject the configuration')
}

/** Boot the service with the given configuration and return its rejection. */
async function constructorRejection(config: TestConfig): Promise<MissionConfigError> {
  try {
    await missionHarness({ configure: () => config })
  } catch (error) {
    if (error instanceof MissionConfigError) return error
    throw error
  }
  throw new Error('expected the service constructor to reject the configuration')
}

interface RejectionCase {
  readonly name: string
  readonly code: MissionConfigErrorCode
  readonly value: (base: TestConfig) => string
  readonly config: (base: TestConfig) => TestConfig
}

const rejections: readonly RejectionCase[] = [
  {
    name: 'an application path that does not exist',
    code: 'mission/config/application-path-missing',
    value: () => 'ghost',
    config: base => ({ ...base, applications: [{ name: 'ghost', path: 'ghost' }] }),
  },
  {
    name: 'an application path outside the repository',
    code: 'mission/config/application-outside-repository',
    value: () => outside,
    config: base => ({ ...base, applications: [{ name: 'outside', path: outside }] }),
  },
  {
    name: 'an application path that is a file',
    code: 'mission/config/application-path-missing',
    value: () => filePath,
    config: base => ({ ...base, applications: [{ name: 'file-app', path: 'not-a-directory' }] }),
  },
  {
    name: 'a validation pool of two routes',
    code: 'mission/config/validation-pool-size',
    value: () => 'got 2',
    config: base => ({ ...base, validationPool: base.validationPool.slice(0, 2) }),
  },
  {
    name: 'a validation pool of four routes',
    code: 'mission/config/validation-pool-size',
    value: () => 'got 4',
    config: base => ({ ...base, validationPool: [...base.validationPool, ...base.validationPool.slice(0, 1)] }),
  },
  {
    name: 'duplicate validation pool routes',
    code: 'mission/config/validation-pool-duplicate',
    value: () => 'validation-1',
    config: base => ({
      ...base,
      validationPool: [...base.validationPool.slice(0, 2), ...base.validationPool.slice(0, 1)],
    }),
  },
  {
    name: 'duplicate validation pool routes without a reasoning effort',
    code: 'mission/config/validation-pool-duplicate',
    value: () => 'same/same#',
    config: base => ({
      ...base,
      validationPool: [
        { provider: 'same', model: 'same' },
        { provider: 'same', model: 'same' },
        { provider: 'other', model: 'other' },
      ],
    }),
  },
  {
    name: 'a relative repository',
    code: 'mission/config/repository-not-absolute',
    value: () => 'relative-repository',
    config: base => ({ ...base, repository: 'relative-repository' }),
  },
  {
    name: 'a repository that does not exist',
    code: 'mission/config/repository-missing',
    value: base => join(base.repository, 'missing'),
    config: base => ({ ...base, repository: join(base.repository, 'missing') }),
  },
  {
    name: 'a repository that is a file',
    code: 'mission/config/repository-missing',
    value: () => filePath,
    config: () => ({ ...base, repository: filePath }),
  },
  {
    name: 'duplicate application names',
    code: 'mission/config/application-duplicate',
    value: () => '"alpha"',
    config: base => ({
      ...base,
      applications: [
        { name: 'alpha', path: 'alpha' },
        { name: 'alpha', path: 'beta' },
      ],
    }),
  },
]

describe('resolveMissionConfig', () => {
  it('resolves application paths to absolute paths against the repository', () => {
    const resolved = resolveMissionConfig(base)

    expect(resolved).not.toBe(base)
    expect(resolved.repository).toBe(base.repository)
    // The fixture created these directories itself; the resolved paths must land on
    // exactly those roots rather than on a path the resolution logic recomputed.
    expect(resolved.applications).toEqual([
      { name: 'alpha', path: harness.applicationRoots['alpha'] },
      { name: 'beta', path: harness.applicationRoots['beta'], preset: 'ship' },
    ])
    expect(resolved.applications.every(application => isAbsolute(application.path))).toBe(true)
  })

  it('accepts a route that omits the reasoning effort', () => {
    const resolved = resolveMissionConfig({
      ...base,
      roles: {
        ...base.roles,
        architect: { provider: 'test-provider', model: 'architect' },
      },
    })

    expect(resolved.roles.architect).toEqual({ provider: 'test-provider', model: 'architect' })
    expect(Object.hasOwn(resolved.roles.architect, 'reasoningEffort')).toBe(false)
  })

  it('accepts the repository itself as an application root', async () => {
    const nested = await missionHarness({ applications: [{ name: 'root', path: '.' }] })
    try {
      expect(nested.config.applications).toEqual([{ name: 'root', path: nested.repository }])
    } finally {
      await nested.dispose()
    }
  })

  for (const rejection of rejections) {
    it(`rejects ${rejection.name}`, async () => {
      const config = rejection.config(base)
      const resolved = rejectionOf(config)
      expect(resolved).toBeInstanceOf(MissionConfigError)
      expect(resolved.code).toBe(rejection.code)
      expect(resolved.message).toContain(rejection.value(base))

      const constructed = await constructorRejection(config)
      expect(constructed.code).toBe(resolved.code)
      expect(constructed.message).toBe(resolved.message)
    })
  }
})
