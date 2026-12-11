import { describe, it, expect } from 'vitest'

import { buildAnnualArchive, PREVIOUS_YEAR } from '@/data/annual-archive'
import {
  adoptFromNew,
  carbonCanPost,
  completeSwitch,
  confirmFromLegacy,
  createReviewTask,
  describeArchivedRow,
  legacyAccepts,
  makeInitialRelease,
  markNewReady,
  mergeMigrationBatch,
  phaseLabel,
  postFromCarbon,
  postFromTask,
  reconcile,
  requestWriteOff,
  rollback,
  runDeployDrill,
  startMigration,
  verifyCarbonSignature,
  type ReleaseState,
} from '@/domain/annual-release'

function toReady(): ReleaseState {
  const state = makeInitialRelease()
  startMigration(state, '发布值班员')
  markNewReady(state, '发布值班员')
  return state
}

function toCurrent(): ReleaseState {
  const state = toReady()
  completeSwitch(state, '发布值班员')
  return state
}

describe('年度档案样例', () => {
  it('上一年度 3 条 + 既有档案共 1300 条，原编号保持 C0 起', () => {
    const archive = buildAnnualArchive()
    expect(archive.records).toHaveLength(1300)
    const previous = archive.records.filter((row) => row.汇总年份 === String(PREVIOUS_YEAR))
    expect(previous).toHaveLength(3)
    expect(previous.map((row) => row.原编号)).toEqual(['C0', 'C1', 'C2'])
    expect(archive.records[0].原编号).toBe('C0')
  })

  it('首次打开旧书签保留旧格式原编号与有效状态', () => {
    const archive = buildAnnualArchive()
    const state = makeInitialRelease()
    const c0 = describeArchivedRow(archive.records[0], state)
    expect(c0.原编号).toBe('C0')
    expect(c0.status).toBe('草稿')
    const c1 = describeArchivedRow(archive.records[1], state)
    expect(c1.原编号).toBe('C1')
    expect(c1.status).toBe('待确认')
    const c2 = describeArchivedRow(archive.records[2], state)
    expect(c2.status).toBe('已确认')
  })
})

describe('迁移期间旧端继续受理', () => {
  it('迁移中旧端仍可确认，新版未显示可接手', () => {
    const state = makeInitialRelease()
    startMigration(state, '发布值班员')
    expect(legacyAccepts(state.phase)).toBe(true)
    const result = confirmFromLegacy(state, 'C1', '现场员', '待确认')
    expect(result.ok).toBe(true)
    expect(state.confirmations.C1.status).toBe('已确认')
    expect(state.overrides.C1.status).toBe('已确认')
  })

  it('新版显示可接手后旧页转只读，但原编号状态仍保留', () => {
    const state = toReady()
    expect(legacyAccepts(state.phase)).toBe(false)
    const result = confirmFromLegacy(state, 'C1', '现场员', '待确认')
    expect(result.ok).toBe(false)
    expect(state.overrides.C1).toBeUndefined()
  })

  it('新版可接手前旧页确认 C1，回滚后仍能查到已办回执', () => {
    const state = makeInitialRelease()
    startMigration(state, '发布值班员')
    confirmFromLegacy(state, 'C1', '现场员', '待确认')
    rollback(state, '发布值班员')
    expect(state.phase).toBe('rolledback')
    expect(state.confirmations.C1.status).toBe('已确认')
    expect(state.activeVersion).toBe(state.legacyVersion)
    // 回滚后再正式升级，仍能查看
    startMigration(state, '发布值班员')
    expect(state.confirmations.C1).toBeDefined()
  })
})

describe('迁移采用不覆盖旧端已办成记录', () => {
  it('旧端已确认的 C1，新版的迁移采用沿用原状态而不是草稿', () => {
    const state = makeInitialRelease()
    startMigration(state, '发布值班员')
    confirmFromLegacy(state, 'C1', '现场员', '待确认')
    markNewReady(state, '发布值班员')
    const record = buildAnnualArchive().records[0]
    const result = adoptFromNew(state, 'C1', '迁移班', String(record.汇总年份), record.status)
    expect(result.ok).toBe(true)
    expect(result.adoption?.preservedLegacy).toBe(true)
    expect(state.overrides.C1.status).toBe('已确认')
    expect(state.overrides.C1.actualVersion).toBe(state.legacyVersion)
  })

  it('旧格式本来就已确认的 C2，采用后不无故变回草稿', () => {
    const state = makeInitialRelease()
    startMigration(state, '发布值班员')
    const record = buildAnnualArchive().records[2]
    adoptFromNew(state, 'C2', '迁移班', String(record.汇总年份), record.status)
    expect(state.overrides.C2.status).toBe('已确认')
    expect(state.overrides.C2.preservedLegacy).toBe(true)
  })

  it('旧端在迁移期又办成一件，迁移批处理会跳过并保留', () => {
    const state = makeInitialRelease()
    startMigration(state, '发布值班员')
    confirmFromLegacy(state, 'C1', '现场员', '待确认')
    const summary = mergeMigrationBatch(
      state,
      [
        { originalId: 'C1', status: '待确认', version: state.newVersion, baseStatus: '待确认' },
        { originalId: 'C3', status: '待确认', version: state.newVersion, baseStatus: '草稿' },
      ],
      '迁移班',
    )
    expect(summary.preserved).toContain('C1')
    expect(summary.skipped).toBe(1)
    expect(state.overrides.C1.status).toBe('已确认')
    expect(state.overrides.C3.status).toBe('待确认')
  })

  it('迁移批处理不会把旧格式已确认的 C2 覆盖成草稿/待确认', () => {
    const state = makeInitialRelease()
    startMigration(state, '发布值班员')
    mergeMigrationBatch(
      state,
      [{ originalId: 'C2', status: '待确认', version: state.newVersion, baseStatus: '已确认' }],
      '迁移班',
    )
    expect(state.overrides.C2.status).toBe('已确认')
    expect(state.overrides.C2.preservedLegacy).toBe(true)
  })
})

describe('碳库核销与回执幂等', () => {
  it('切换未完成时碳库请求只受理、无迁移采用回执；刷新重办沿用同一请求', () => {
    const state = toReady()
    const first = requestWriteOff(state, 'C1', '碳库经办人')
    expect(first.ok).toBe(true)
    expect(first.request?.status).toBe('待切换就绪')
    expect(state.receipts.C1).toBeUndefined()
    const retry = requestWriteOff(state, 'C1', '碳库经办人')
    expect(retry.ok).toBe(true)
    expect(retry.request?.requestId).toBe(first.request?.requestId)
    expect(retry.request?.attempts).toBe(2)
    expect(Object.keys(state.requests)).toHaveLength(1)
  })

  it('新版接手但切换未完成时，迁移班只能建具名复核任务，不能出账', () => {
    const state = toReady()
    verifyCarbonSignature(state, 'C1', 'QS-C1', '迁移班', 'migration')
    createReviewTask(state, 'C1', '迁移班-值班主任')
    const post = postFromTask(state, 'C1', '迁移班-值班主任')
    expect(post.ok).toBe(false)
    expect(state.receipts.C1).toBeUndefined()
    expect(state.tasks.C1.status).toBe('待复核')
  })

  it('碳库可在两版交叠中从 C1 原号核真并当班正式入账，只出一张回执', () => {
    const state = toReady()
    const post = postFromCarbon(state, 'C1', '碳库经办人', 'QS-C1')
    expect(post.ok).toBe(true)
    expect(post.receipt?.kind).toBe('碳库正式入账')
    expect(Object.keys(state.receipts)).toHaveLength(1)
    const again = postFromCarbon(state, 'C1', '碳库经办人', 'QS-C1')
    expect(again.ok).toBe(false)
    expect(again.messageKey).toBe('already-posted')
    expect(Object.keys(state.receipts)).toHaveLength(1)
  })

  it('迁移班在碳库入账后试领同件不得再发回执', () => {
    const state = toCurrent()
    verifyCarbonSignature(state, 'C1', 'QS-C1', '迁移班', 'migration')
    createReviewTask(state, 'C1', '迁移班-值班主任')
    postFromCarbon(state, 'C1', '碳库经办人', 'QS-C1')
    const taskPost = postFromTask(state, 'C1', '迁移班-值班主任')
    expect(taskPost.ok).toBe(false)
    expect(Object.keys(state.receipts)).toHaveLength(1)
  })

  it('切换完成后碳库可按原编号当班入账，回执可回查', () => {
    const state = toCurrent()
    expect(carbonCanPost(state.phase)).toBe(true)
    const result = postFromCarbon(state, 'C1', '碳库经办人', 'QS-C1')
    expect(result.receipt?.originalId).toBe('C1')
    rollback(state, '发布值班员')
    expect(state.receipts.C1.receiptNo).toBe(result.receipt?.receiptNo)
    expect(state.signatures.C1.signatureNo).toBe('QS-C1')
  })

  it('已在旧端办成的 C1 不得再办（碳库入账后重开只回执）', () => {
    const state = toCurrent()
    postFromCarbon(state, 'C1', '碳库经办人', 'QS-C1')
    const tasks = createReviewTask(state, 'C1', '迁移班-值班主任')
    expect(tasks.ok).toBe(false)
    expect(tasks.receipt?.originalId).toBe('C1')
  })
})

describe('发布切换与回滚', () => {
  it('回滚后再升级仍记得实际版本', () => {
    const state = toCurrent()
    confirmFromLegacy(state, 'C1', '现场员', '待确认')
    adoptFromNew(state, 'C1', '迁移班', '2025', '待确认')
    const adoptedVersion = state.overrides.C1.actualVersion
    rollback(state, '发布值班员')
    expect(state.activeVersion).toBe(state.legacyVersion)
    startMigration(state, '发布值班员')
    expect(state.overrides.C1.actualVersion).toBe(adoptedVersion)
  })

  it('切换时旧端确认晚于采用凭据会记入交叠待对账', () => {
    const state = makeInitialRelease()
    startMigration(state, '发布值班员')
    markNewReady(state, '发布值班员')
    adoptFromNew(state, 'C1', '迁移班', '2025', '待确认')
    // 强行模拟旧端在采用之后才确认（ready 阶段旧页其实只读，这里直接调纯函数验证冲突记录逻辑）
    state.phase = 'migrating'
    confirmFromLegacy(state, 'C1', '现场员', '待确认')
    state.phase = 'ready'
    completeSwitch(state, '发布值班员')
    expect(state.switchConflicts).toContain('C1')
  })

  it('碳库对账核对原回执与新版记录的对应关系', () => {
    const state = makeInitialRelease()
    startMigration(state, '发布值班员')
    confirmFromLegacy(state, 'C1', '现场员', '待确认')
    markNewReady(state, '发布值班员')
    const receipt = postFromCarbon(state, 'C1', '碳库经办人', 'QS-C1')
    expect(receipt.receipt).toBeTruthy()
    const result = reconcile(state, 'C1', '待确认', state.legacyVersion)
    expect(result.verdict).toBe('一致')
    expect(result.receipt?.receiptNo).toBe(receipt.receipt?.receiptNo)
    expect(result.legacyEvidence?.version).toBe(state.legacyVersion)
  })

  it('部署演练使用既有档案并保留升级前旧地址', () => {
    const state = makeInitialRelease()
    const result = runDeployDrill(state, '发布值班员', 1300)
    expect(result.ok).toBe(true)
    expect(state.drillAt).not.toBe('')
    expect(state.oldAddress).toBe('/summary')
    expect(phaseLabel(state.phase)).toBe('旧发布在用（新版准备中）')
  })
})
