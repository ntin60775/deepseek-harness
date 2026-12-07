import { describe, expect, it } from 'vitest'
import { CONTENT_INSPECTION_CODE, contentInspectionSide } from '../src/content-inspection.ts'
import { RETRY_CODE_CHOICES } from '../src/error.ts'

describe('contentInspectionSide', () => {
  it.each([
    ['output wording', 'Output data may contain inappropriate content.', 'output'],
    ['input wording', 'Input data may contain inappropriate content.', 'input'],
    ['input text wording', 'Input text data may contain inappropriate content.', 'input'],
    ['structured body', '400 {"error":{"code":"data_inspection_failed","message":"Output data may contain inappropriate content."}}', 'output'],
  ] as const)('names the blocked side in %s', (_label, detail, side) => {
    expect(contentInspectionSide(detail)).toBe(side)
  })

  it.each([
    ['ambiguous both-sides wording', 'Input or output data may contain inappropriate content.'],
    ['code without side wording', 'data_inspection_failed'],
    ['unrelated failure', 'boom'],
  ])('leaves %s unguessed', (_label, detail) => {
    expect(contentInspectionSide(detail)).toBeUndefined()
  })

  it('publishes CONTENT_INSPECTION as a retry-policy choice', () => {
    expect(RETRY_CODE_CHOICES).toContain(CONTENT_INSPECTION_CODE)
  })
})
