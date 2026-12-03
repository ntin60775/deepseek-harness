/** Identity V4-to-V5 body conversion: the target widens one header origin literal. */

import {
  defineSessionFormatMigration,
  isSessionFormatJsonObject,
  SessionFormatError,
  sessionFormatCount,
  SessionFormatUnsupportedMigrationError,
} from '@deepseek-ai/dsh-session-format'
import type {
  SessionFormatEvent,
  SessionFormatEventRun,
  SessionFormatMigrationContext,
  SessionFormatMigrationStage,
  SessionFormatMigrationStageInput,
} from '@deepseek-ai/dsh-session-format'
import { assertReleasedV4Header, validateDeliveryAccepted } from '@deepseek-ai/dsh-session-format-v3-to-v4'
import { assertReleasedV5Header } from './validation.ts'

/** Header-only V4-to-V5 migration declaration; the body conversion emits the source events unchanged. */
export const sessionFormatV4ToV5 = defineSessionFormatMigration({
  name: '@deepseek-ai/dsh-session-format-v4-to-v5',
  fromVersion: 4,
  toVersion: 5,
  migrateHeader(header) {
    assertReleasedV4Header(header)
    return { ...header, version: 5 }
  },
  createStage: input => new ReleasedV4ToV5Stage(input),
  validateTargetHeader: assertReleasedV5Header,
})

/**
 * Promote one V4 artifact without rewriting its events. The stage observes the
 * inherited cut so the target artifact keeps the exact prefix a seeded source
 * recorded, and checks the V4 delivery watermark while it is still active;
 * every event, run, and reference coordinate passes through unchanged.
 */
class ReleasedV4ToV5Stage implements SessionFormatMigrationStage {
  readonly headerInheritedEventCount?: number
  private cut: number | undefined
  private foreignDeliverySeq: number | undefined

  constructor(private readonly input: SessionFormatMigrationStageInput) {
    if (input.sourceInheritedEventCount !== undefined) this.headerInheritedEventCount = input.sourceInheritedEventCount
    this.cut = input.sourceHeader.isSeeded ? input.sourceInheritedEventCount : 0
  }

  transformEvent(event: SessionFormatEvent, context: SessionFormatMigrationContext): void {
    if (event.type === 'session-log-deepseek/delivery-accepted') {
      if (claimsTargetGeneration(event)) {
        throw new SessionFormatUnsupportedMigrationError('format v4 delivery marker claims target format v5')
      }
      const deliveryId = validateDeliveryAccepted(event, 4)
      if (deliveryId !== undefined && deliveryId !== this.input.sourceHeader.id) this.foreignDeliverySeq = event.seq
    }
    if (event.type === 'session/end-seed' && isSessionFormatJsonObject(event.data)
      && event.data['inherited'] === true) this.cut = event.seq
    context.emitEvent(event)
  }

  // A compact run carries Assistant stream chunks, never an inherited marker or delivery record.
  transformRun(run: SessionFormatEventRun, context: SessionFormatMigrationContext): void {
    context.emitRun(run)
  }

  finish(): number {
    const cut = sessionFormatCount(this.cut, 'V4 inherited event count')
    if (this.foreignDeliverySeq !== undefined
      && (this.input.sourceHeader.parentSession === undefined || this.foreignDeliverySeq >= cut)) {
      throw new SessionFormatError('current-generation delivery marker names the wrong Session')
    }
    return cut
  }
}

/** Whether one source marker already names the generation this edge writes. */
function claimsTargetGeneration(event: SessionFormatEvent): boolean {
  const data = event.data
  if (!isSessionFormatJsonObject(data)) return false
  return data['sessionFormatVersion'] === 5
}
