import type { Adoption, CarbonReceipt, Confirmation, ReleaseState, ReviewTask, Signature, WriteOffRequest, ArchivedRow } from '@/domain/annual-release'
import type { ArchiveRecord } from '@/data/annual-archive'

export type AnnualRowView = {
  originalId: string
  view: ArchivedRow
  confirmation: Confirmation | null
  adoption: Adoption | null
  signature: Signature | null
  task: ReviewTask | null
  request: WriteOffRequest | null
  receipt: CarbonReceipt | null
}

export function buildAnnualRows(
  records: ArchiveRecord[],
  state: ReleaseState,
): AnnualRowView[] {
  return records.map((record) => {
    const originalId = record.原编号
    const override = state.overrides[originalId]
    const status = override?.status ?? record.status
    const view: ArchivedRow = {
      ...record,
      status,
      pending: status !== '已确认' && status !== '已撤回',
      abnormal: status === '已撤回',
      生效版本: override?.actualVersion ?? record.生效版本,
    }
    return {
      originalId,
      view,
      confirmation: state.confirmations[originalId] ?? null,
      adoption: state.adoptions[originalId] ?? null,
      signature: state.signatures[originalId] ?? null,
      task: state.tasks[originalId] ?? null,
      request: state.requests[originalId] ?? null,
      receipt: state.receipts[originalId] ?? null,
    }
  })
}
