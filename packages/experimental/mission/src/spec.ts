/**
 * Durable Mission domain declaration: one record per Mission holding indexes
 * and edges while ticket and spec content stays in the unit files.
 * @module @deepseek-ai/dsh-mission/src/spec
 */

import { z } from 'zod'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import {
  MISSION_EXECUTOR_STATUSES, MISSION_MERGE_STEP_STATES, MISSION_PHASES, MISSION_TICKET_STATUSES,
} from './phases.ts'
import type { MissionId } from './types.ts'

const missionApplicationSchema = z.object({
  name: z.string().min(1),
  path: z.string().min(1),
  preset: z.string().min(1).optional(),
})

const missionTicketIndexSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  application: z.string().min(1),
  demoPath: z.string().min(1),
  accepted: z.boolean(),
  status: z.enum([...MISSION_TICKET_STATUSES]),
  blockers: z.array(z.string().min(1)),
})

const missionSessionIdsSchema = z.object({
  architect: z.string().min(1).optional(),
  lead: z.string().min(1).optional(),
})

const missionExecutorSchema = z.object({
  application: z.string().min(1),
  session: z.string().min(1),
  branch: z.string().min(1),
  worktree: z.string().min(1),
  baseCommit: z.string().min(1),
  startedAt: z.number(),
  status: z.enum([...MISSION_EXECUTOR_STATUSES]),
})

const missionEntryPointSchema = z.object({
  application: z.string().min(1),
  entryPoints: z.array(z.string().min(1)).min(1),
  result: z.string().min(1),
})

const missionPreflightSchema = z.discriminatedUnion('verdict', [
  z.object({ verdict: z.literal('applicable'), applications: z.array(missionEntryPointSchema).min(1) }),
  z.object({ verdict: z.literal('not_applicable'), reason: z.string().min(1) }),
])

const missionRoleRouteSchema = z.object({
  provider: z.string().min(1),
  model: z.string().min(1),
  reasoningEffort: z.string().min(1).optional(),
})

const missionReturnMarkSchema = z.object({
  application: z.string().min(1).optional(),
  ticket: z.string().min(1).optional(),
  reason: z.string().min(1).optional(),
})

const missionPassSchema = z.object({
  application: z.string().min(1),
  tickets: z.array(z.string().min(1)),
  tests: z.array(z.string().min(1)).min(1),
  diff: z.string().min(1),
  readyAt: z.number(),
})

const missionPassReviewSchema = z.object({
  application: z.string().min(1),
  decision: z.enum(['accepted', 'returned']),
  remark: z.string().min(1).optional(),
  at: z.number(),
})

const missionMergeStepSchema = z.object({
  step: z.number().int().min(1),
  application: z.string().min(1),
  branch: z.string().min(1),
  state: z.enum([...MISSION_MERGE_STEP_STATES]),
  commit: z.string().min(1).optional(),
  reason: z.string().min(1).optional(),
})

/** Stored Mission value; every write is validated against this schema at the durable boundary. */
export const missionRecordSchema = z.object({
  title: z.string().min(1),
  task: z.string().min(1),
  phase: z.enum([...MISSION_PHASES]),
  applications: z.array(missionApplicationSchema),
  tickets: z.array(missionTicketIndexSchema),
  sessions: missionSessionIdsSchema,
  executors: z.array(missionExecutorSchema).optional(),
  passes: z.array(missionPassSchema).optional(),
  reviews: z.array(missionPassReviewSchema).optional(),
  mergeSteps: z.array(missionMergeStepSchema).optional(),
  architectRoute: missionRoleRouteSchema.optional(),
  leadRoute: missionRoleRouteSchema.optional(),
  criticDecision: z.string().min(1).optional(),
  preflight: missionPreflightSchema.optional(),
  specPath: z.string().min(1).optional(),
  branch: z.string().min(1).optional(),
  applicationBranches: z.record(z.string(), z.string()),
  marks: missionReturnMarkSchema,
  createdAt: z.number(),
  updatedAt: z.number(),
})

/** Stored Mission value, derived from its schema. */
export type MissionRecord = z.infer<typeof missionRecordSchema>

/** The Mission domain: one `missions` table keyed by the Host-generated Mission identity. */
export const missionDomain = defineDomain({
  name: 'mission',
  version: 3,
  compatibleVersions: [1, 2],
  tables: { missions: domainTable<MissionId, MissionRecord>(missionRecordSchema) },
})
