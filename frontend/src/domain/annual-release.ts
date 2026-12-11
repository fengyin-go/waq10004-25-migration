/**
 * 年度汇总「新版发布 / 旧版兼容 / 回滚续办」的纯状态逻辑。
 *
 * 关键约束：
 * - 旧年报原编号（如 C1）是跨版本唯一的业务键，任何阶段都不能被改号或无故还原成草稿；
 * - 旧端已经办成的同年报采用，不允许被迁移中的资料覆盖；
 * - 碳库核销「一件只出一张正式回执」，迁移班与碳库两条路径共用同一幂等键。
 */

export type ReleasePhase = 'legacy' | 'migrating' | 'ready' | 'current' | 'rolledback'

export type ConfirmationSource = 'legacy' | 'carbon'
export type SignatureSource = 'migration' | 'carbon'

export type Confirmation = {
  originalId: string
  operator: string
  at: string
  version: string
  source: ConfirmationSource
  status: string
  note: string
}

export type Adoption = {
  originalId: string
  credential: string
  operator: string
  at: string
  version: string
  preservedLegacy: boolean
  note: string
}

export type Signature = {
  originalId: string
  signatureNo: string
  operator: string
  at: string
  source: SignatureSource
}

export type ReviewTask = {
  originalId: string
  taskNo: string
  assignee: string
  createdAt: string
  status: '待复核' | '已复核' | '已出账' | '已转碳库'
  deferredUntilSwitch: boolean
  note: string
}

export type WriteOffRequest = {
  requestId: string
  originalId: string
  operator: string
  at: string
  status: '待切换就绪' | '待入账' | '已入账'
  receiptNo: string
  attempts: number
  note: string
}

export type CarbonReceipt = {
  receiptNo: string
  originalId: string
  operator: string
  at: string
  source: SignatureSource
  version: string
  kind: '碳库正式入账'
  signatureNo: string
}

export type ReleaseEvent = {
  at: string
  type: string
  message: string
}

export type Override = {
  status?: string
  actualVersion?: string
  preservedLegacy?: boolean
}

export type ReleaseState = {
  schema: 1
  phase: ReleasePhase
  activeVersion: string
  legacyVersion: string
  newVersion: string
  oldAddress: string
  newAddress: string
  startedAt: string
  readyAt: string
  switchedAt: string
  rolledBackAt: string
  drillAt: string
  overrides: Record<string, Override>
  confirmations: Record<string, Confirmation>
  adoptions: Record<string, Adoption>
  signatures: Record<string, Signature>
  tasks: Record<string, ReviewTask>
  requests: Record<string, WriteOffRequest>
  receipts: Record<string, CarbonReceipt>
  reconciliations: Record<string, { at: string; consistent: boolean; verdict: string; summary: string }>
  switchConflicts: string[]
  events: ReleaseEvent[]
}

export type ReleaseResult = {
  ok: boolean
  message: string
  messageKey?: string
  receipt?: CarbonReceipt
  request?: WriteOffRequest
  adoption?: Adoption
  confirmation?: Confirmation
}

export const LEGACY_VERSION = 'v1.0.0'
export const NEW_VERSION = 'v2.0.0'
/** 旧书签直达的原年报地址（升级前就在用，切换/回滚后仍可用）。 */
export const OLD_ADDRESS = '/summary'
/** 新版年度汇总地址（独立入口，便于旧页与新版分两页打开）。 */
export const NEW_ADDRESS = '/summary-v2'

export function makeInitialRelease(): ReleaseState {
  return {
    schema: 1,
    phase: 'legacy',
    activeVersion: LEGACY_VERSION,
    legacyVersion: LEGACY_VERSION,
    newVersion: NEW_VERSION,
    oldAddress: OLD_ADDRESS,
    newAddress: NEW_ADDRESS,
    startedAt: '',
    readyAt: '',
    switchedAt: '',
    rolledBackAt: '',
    drillAt: '',
    overrides: {},
    confirmations: {},
    adoptions: {},
    signatures: {},
    tasks: {},
    requests: {},
    receipts: {},
    reconciliations: {},
    switchConflicts: [],
    events: [{ at: new Date().toISOString(), type: 'release', message: '旧发布 v1.0.0 在用，新版 v2.0.0 尚未开始升级' }],
  }
}

export function nowIso(): string {
  return new Date().toISOString()
}

function log(state: ReleaseState, type: string, message: string): void {
  state.events = [...state.events, { at: nowIso(), type, message }]
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export function phaseLabel(phase: ReleasePhase): string {
  switch (phase) {
    case 'legacy':
      return '旧发布在用（新版准备中）'
    case 'migrating':
      return '迁移中（旧端仍受理）'
    case 'ready':
      return '新版可接手（切换未完成）'
    case 'current':
      return '新版已接手（切换完成）'
    case 'rolledback':
      return '已回滚到旧发布'
  }
}

/** 旧入口在哪些阶段仍可受理。新版显示「可接手」之后旧页只读。 */
export function legacyAccepts(phase: ReleasePhase): boolean {
  return phase === 'legacy' || phase === 'migrating' || phase === 'rolledback'
}

export function newAccepts(phase: ReleasePhase): boolean {
  return phase === 'ready' || phase === 'current'
}

/**
 * 新版页面的可办理范围：迁移期间即可办理迁移采用凭据，切换完成前后续核销按各自规则校验。
 * 旧发布/回滚阶段新版只读。
 */
export function newOperable(phase: ReleasePhase): boolean {
  return phase === 'migrating' || phase === 'ready' || phase === 'current'
}

/**
 * 碳库在两版交叠（新版可接手但切换未完成）即可从原编号核真并当班正式入账；
 * 迁移民班的具名复核任务则要等切换完成（current）才出账。
 */
export function carbonCanPost(phase: ReleasePhase): boolean {
  return phase === 'ready' || phase === 'current'
}

export function migrationTaskCanPost(phase: ReleasePhase): boolean {
  return phase === 'current'
}

export function startMigration(state: ReleaseState, operator: string): ReleaseResult {
  if (state.phase !== 'legacy' && state.phase !== 'rolledback') {
    return { ok: false, message: `当前阶段「${phaseLabel(state.phase)}」不能再次开始升级` }
  }
  state.phase = 'migrating'
  state.startedAt = nowIso()
  state.readyAt = ''
  state.switchedAt = ''
  state.rolledBackAt = ''
  log(state, 'upgrade', `${operator} 开始升级：旧发布 ${state.legacyVersion} → 新版 ${state.newVersion}，旧入口继续受理`)
  return { ok: true, message: `已开始升级，旧入口 ${state.oldAddress} 保留并继续受理` }
}

export function markNewReady(state: ReleaseState, operator: string): ReleaseResult {
  if (state.phase !== 'migrating') {
    return { ok: false, message: `只有迁移中才能标记新版可接手，当前「${phaseLabel(state.phase)}」` }
  }
  state.phase = 'ready'
  state.readyAt = nowIso()
  state.activeVersion = state.newVersion
  log(state, 'ready', `${operator} 标记新版可接手；切换尚未完成，旧入口转为只读，碳库暂不出迁移采用回执`)
  return { ok: true, message: '新版已显示可接手；切换尚未完成，碳库核销暂时只能挂具名复核任务' }
}

export function completeSwitch(state: ReleaseState, operator: string): ReleaseResult {
  if (state.phase !== 'ready' && state.phase !== 'migrating') {
    return { ok: false, message: `当前「${phaseLabel(state.phase)}」不能完成切换` }
  }
  state.phase = 'current'
  state.switchedAt = nowIso()
  state.activeVersion = state.newVersion
  const conflicts: string[] = []
  for (const originalId of Object.keys(state.confirmations)) {
    const adoption = state.adoptions[originalId]
    const confirmation = state.confirmations[originalId]
    if (adoption && confirmation && confirmation.at > adoption.at && !adoption.preservedLegacy) {
      conflicts.push(originalId)
    }
  }
  state.switchConflicts = [...new Set([...state.switchConflicts, ...conflicts])]
  log(
    state,
    'switch',
    `${operator} 完成发布切换，新版 ${state.newVersion} 接手${conflicts.length ? `；${conflicts.join('、')} 需在碳库对账核对原回执` : ''}`,
  )
  return {
    ok: true,
    message: conflicts.length
      ? `切换完成；${conflicts.join('、')} 的旧端确认与新记录存在交叠，请到碳库对账核对原回执`
      : '切换完成，新版已正式接手',
  }
}

export function rollback(state: ReleaseState, operator: string): ReleaseResult {
  if (state.phase === 'legacy') {
    return { ok: false, message: '仍在旧发布，无需回滚' }
  }
  state.phase = 'rolledback'
  state.rolledBackAt = nowIso()
  state.activeVersion = state.legacyVersion
  log(state, 'rollback', `${operator} 回滚到旧发布 ${state.legacyVersion}；保留迁移采用凭据、签收与已办回执`)
  return {
    ok: true,
    message: `已回滚到旧发布 ${state.legacyVersion}，旧地址 ${state.oldAddress} 可继续按原编号查阅与续办`,
  }
}

export function runDeployDrill(state: ReleaseState, operator: string, archiveCount: number): ReleaseResult {
  state.drillAt = nowIso()
  log(
    state,
    'drill',
    `${operator} 部署演练：使用既有年度档案 ${archiveCount} 条，保留升级前旧环境地址 ${state.oldAddress}`,
  )
  return {
    ok: true,
    message: `部署演练完成：既有年度档案 ${archiveCount} 条可读，升级前旧环境地址 ${state.oldAddress} 保留`,
  }
}

/**
 * 旧书签确认：保留旧格式原编号与有效状态；首次打开不会被迁移资料改回草稿。
 */
export function confirmFromLegacy(
  state: ReleaseState,
  originalId: string,
  operator: string,
  baseStatus: string,
): ReleaseResult {
  if (!legacyAccepts(state.phase)) {
    return {
      ok: false,
      message: `新版已显示可接手（${phaseLabel(state.phase)}），旧页只读；原编号 ${originalId} 的状态已保留`,
    }
  }
  const existing = state.confirmations[originalId]
  if (existing && existing.status === '已确认') {
    return {
      ok: true,
      message: `确认成功：原编号 ${originalId} 已于旧端确认，无需重复办理（保留 ${existing.version} 记录）`,
      confirmation: existing,
    }
  }
  const confirmation: Confirmation = {
    originalId,
    operator,
    at: nowIso(),
    version: state.legacyVersion,
    source: 'legacy',
    status: '已确认',
    note: baseStatus === '已确认' ? '旧格式已确认记录，首次打开保持原状态' : '旧页确认成功',
  }
  state.confirmations[originalId] = confirmation
  const override = state.overrides[originalId] ?? {}
  state.overrides[originalId] = {
    ...override,
    status: '已确认',
    actualVersion: override.actualVersion ?? state.legacyVersion,
    preservedLegacy: true,
  }
  // 新版已经先办过采用凭据、而旧端此刻才确认：两边记录交叠，切换时交碳库对账核对。
  if (state.adoptions[originalId] && !state.adoptions[originalId].preservedLegacy) {
    state.switchConflicts = [...new Set([...state.switchConflicts, originalId])]
  }
  log(state, 'legacy-confirm', `${operator} 在旧页确认原编号 ${originalId}（${state.legacyVersion}）`)
  return {
    ok: true,
    message: `确认成功：年度汇总已确认，原编号 ${originalId}，状态「已确认」`,
    confirmation,
  }
}

/**
 * 新版按原编号办理迁移采用凭据。同一原编号幂等；旧端已办成的同年报只沿用、不覆盖。
 */
export function adoptFromNew(
  state: ReleaseState,
  originalId: string,
  operator: string,
  year: string,
  baseStatus = '',
): ReleaseResult {
  if (state.phase === 'legacy' || state.phase === 'rolledback') {
    return { ok: false, message: '新版尚未接手，不能办理迁移采用凭据；请先在旧入口续办' }
  }
  const existing = state.adoptions[originalId]
  if (existing) {
    return {
      ok: true,
      message: `原编号 ${originalId} 已办理迁移采用凭据 ${existing.credential}${existing.preservedLegacy ? '（沿用旧端已确认记录）' : ''}`,
      adoption: existing,
    }
  }
  const confirmation = state.confirmations[originalId]
  // 旧端已办成包括两种：迁移期显式确认，以及旧格式本来就已确认的归档件。
  const preservedLegacy = Boolean(
    (confirmation && confirmation.status === '已确认') || baseStatus === '已确认',
  )
  const preservedVersion = confirmation?.version ?? state.legacyVersion
  const adoption: Adoption = {
    originalId,
    credential: `MIG-${originalId}-${state.newVersion}`,
    operator,
    at: nowIso(),
    version: state.newVersion,
    preservedLegacy,
    note: preservedLegacy
      ? `旧端已办成（${preservedVersion}），迁移采用沿用原状态，不覆盖`
      : `按原编号 ${originalId}（${year}）办理迁移采用`,
  }
  state.adoptions[originalId] = adoption
  const override = state.overrides[originalId] ?? {}
  state.overrides[originalId] = {
    ...override,
    // 旧端办成的同年报，采用过程只补凭据，不把状态写回草稿或待确认。
    status: preservedLegacy ? (override.status ?? '已确认') : override.status,
    actualVersion: preservedLegacy ? (override.actualVersion ?? preservedVersion) : state.newVersion,
    preservedLegacy: preservedLegacy || override.preservedLegacy,
  }
  log(
    state,
    'adoption',
    `${operator} 办理迁移采用凭据 ${adoption.credential}${preservedLegacy ? '，沿用旧端已确认记录未被覆盖' : ''}`,
  )
  return {
    ok: true,
    message: preservedLegacy
      ? `迁移采用凭据 ${adoption.credential} 已出具；沿用旧端已确认记录，未被迁移资料覆盖`
      : `迁移采用凭据 ${adoption.credential} 已出具（原编号 ${originalId}）`,
    adoption,
  }
}

export function verifyCarbonSignature(
  state: ReleaseState,
  originalId: string,
  signatureNo: string,
  operator: string,
  source: SignatureSource,
): ReleaseResult {
  if (state.phase === 'legacy' || state.phase === 'rolledback') {
    return { ok: false, message: `当前「${phaseLabel(state.phase)}」不能在新版核对碳库原签收` }
  }
  const existing = state.signatures[originalId]
  if (existing) {
    return { ok: true, message: `原编号 ${originalId} 已核对纸质签收 ${existing.signatureNo}，无需重复核对` }
  }
  const signature: Signature = {
    originalId,
    signatureNo: signatureNo.trim() || `QS-${originalId}`,
    operator,
    at: nowIso(),
    source,
  }
  state.signatures[originalId] = signature
  const task = state.tasks[originalId]
  if (task) {
    task.status = '已复核'
    task.deferredUntilSwitch = true
    task.note = `已核对碳库纸质原签收 ${signature.signatureNo}，C1 延后至切换就绪再出账`
  }
  log(state, 'signature', `${operator}（${source === 'migration' ? '迁移班' : '碳库'}）核对原编号 ${originalId} 纸质签收 ${signature.signatureNo}`)
  return { ok: true, message: `已核对原编号 ${originalId} 的碳库纸质原签收 ${signature.signatureNo}` }
}

export function createReviewTask(
  state: ReleaseState,
  originalId: string,
  assignee: string,
): ReleaseResult {
  if (state.phase === 'legacy' || state.phase === 'rolledback') {
    return { ok: false, message: `当前「${phaseLabel(state.phase)}」不能建立迁移复核任务` }
  }
  if (state.receipts[originalId]) {
    return { ok: false, message: `原编号 ${originalId} 已正式入账，不得再建复核任务或重发回执`, receipt: state.receipts[originalId] }
  }
  const existing = state.tasks[originalId]
  if (existing) {
    return { ok: true, message: `原编号 ${originalId} 已有具名复核任务 ${existing.taskNo}（${existing.status}）` }
  }
  const task: ReviewTask = {
    originalId,
    taskNo: `FH-${originalId}-${String(Object.keys(state.tasks).length + 1).padStart(2, '0')}`,
    assignee: assignee.trim() || '迁移班-值班主任',
    createdAt: nowIso(),
    status: '待复核',
    deferredUntilSwitch: true,
    note: '切换未完成，只能从具名复核任务补齐，暂不出迁移采用回执',
  }
  state.tasks[originalId] = task
  log(state, 'task', `迁移班 ${task.assignee} 为原编号 ${originalId} 建立具名复核任务 ${task.taskNo}`)
  return { ok: true, message: `已建立具名复核任务 ${task.taskNo}，切换就绪后可出账` }
}

/** 碳库按原编号请求核销；切换完成前只受理、不出迁移采用回执。刷新重办保持同一请求。 */
export function requestWriteOff(
  state: ReleaseState,
  originalId: string,
  operator: string,
): ReleaseResult {
  if (state.phase === 'legacy' || state.phase === 'rolledback') {
    return { ok: false, message: `当前「${phaseLabel(state.phase)}」不能在新版发起碳库核销` }
  }
  const receipt = state.receipts[originalId]
  if (receipt) {
    return {
      ok: false,
      message: `原编号 ${originalId} 已正式入账（回执 ${receipt.receiptNo}），不得重复核销`,
      receipt,
      messageKey: 'already-posted',
    }
  }
  const existing = state.requests[originalId]
  if (existing) {
    existing.attempts += 1
    existing.note = `刷新后按原编号重办同一件，沿用请求 ${existing.requestId}，未重复受理`
    log(state, 'writeoff-retry', `${operator} 刷新后重办原编号 ${originalId}，沿用请求 ${existing.requestId}`)
    return {
      ok: true,
      message:
        state.phase === 'current'
          ? `沿用原核销请求 ${existing.requestId}；可当班正式入账`
          : `沿用原核销请求 ${existing.requestId}；切换未完成，暂无迁移采用回执`,
      request: existing,
    }
  }
  const request: WriteOffRequest = {
    requestId: `KXQ-${originalId}-${String(Object.keys(state.requests).length + 1).padStart(2, '0')}`,
    originalId,
    operator,
    at: nowIso(),
    status: state.phase === 'current' ? '待入账' : '待切换就绪',
    receiptNo: '',
    attempts: 1,
    note:
      state.phase === 'current'
        ? '切换完成，可按原编号当班正式入账'
        : '切换未完成，只受理核销请求，暂不出迁移采用回执',
  }
  state.requests[originalId] = request
  log(state, 'writeoff', `${operator} 按原编号 ${originalId} 请求碳库核销（${request.requestId}）`)
  return {
    ok: true,
    message:
      state.phase === 'current'
        ? `已受理核销请求 ${request.requestId}，可当班正式入账`
        : `已受理核销请求 ${request.requestId}；新版切换未完成，终端暂未取得迁移采用回执；刷新后重办同一件不会重复`,
    request,
  }
}

function makeReceipt(
  state: ReleaseState,
  originalId: string,
  operator: string,
  source: SignatureSource,
  signatureNo: string,
): CarbonReceipt {
  const receipt: CarbonReceipt = {
    receiptNo: `KX-${originalId}-${String(Object.keys(state.receipts).length + 1).padStart(4, '0')}`,
    originalId,
    operator,
    at: nowIso(),
    source,
    version: state.newVersion,
    kind: '碳库正式入账',
    signatureNo,
  }
  state.receipts[originalId] = receipt
  const request = state.requests[originalId]
  if (request) {
    request.status = '已入账'
    request.receiptNo = receipt.receiptNo
    request.note = `已正式入账，回执 ${receipt.receiptNo}`
  }
  const task = state.tasks[originalId]
  if (task) {
    task.status = '已出账'
    task.note = `已出正式回执 ${receipt.receiptNo}`
  }
  log(
    state,
    'receipt',
    `${operator}（${source === 'migration' ? '迁移班' : '碳库'}）为原编号 ${originalId} 出具正式入账回执 ${receipt.receiptNo}`,
  )
  return receipt
}

/** 原生 carbonCanPost 在 ready/current 都为真；旧发布/迁移中/回滚不可入账。 */

/**
 * 旧端在迁移期间又办成一件（首次打开旧书签后继续确认）：
 * 同一原编号的旧端记录优先，新版迁移资料不得覆盖，切换时就交碳库对账。
 */
export function noteLegacyCompletion(
  state: ReleaseState,
  originalId: string,
  operator: string,
  version: string,
): ReleaseResult {
  const adoption = state.adoptions[originalId]
  if (adoption && !adoption.preservedLegacy) {
    adoption.preservedLegacy = true
    adoption.note = `迁移期间旧端（${version}）又办成此件，采用凭据沿用旧端记录，未被覆盖`
    state.switchConflicts = [...new Set([...state.switchConflicts, originalId])]
  }
  const override = state.overrides[originalId] ?? {}
  state.overrides[originalId] = {
    ...override,
    status: '已确认',
    actualVersion: version,
    preservedLegacy: true,
  }
  log(state, 'legacy-complete', `${operator} 旧端办成原编号 ${originalId}（${version}），迁移资料不得覆盖`)
  return { ok: true, message: `已记录旧端办成原编号 ${originalId}，版本 ${version}` }
}

/** 迁移批处理：按原编号合并，旧端已办成（含旧格式本来就已确认）的一律保留，迁移中的草稿资料跳过。 */
export function mergeMigrationBatch(
  state: ReleaseState,
  batch: { originalId: string; status: string; version: string; baseStatus?: string }[],
  operator: string,
): { applied: number; skipped: number; preserved: string[] } {
  let applied = 0
  let skipped = 0
  const preserved: string[] = []
  const overrides = { ...state.overrides }
  for (const item of batch) {
    const existing = overrides[item.originalId]
    const legacyConfirmed =
      state.confirmations[item.originalId]?.status === '已确认' ||
      existing?.preservedLegacy ||
      item.baseStatus === '已确认'
    if (legacyConfirmed) {
      preserved.push(item.originalId)
      skipped += 1
      if (!existing) {
        overrides[item.originalId] = {
          status: '已确认',
          actualVersion: state.legacyVersion,
          preservedLegacy: true,
        }
      }
      continue
    }
    overrides[item.originalId] = {
      ...existing,
      status: item.status,
      actualVersion: existing?.actualVersion ?? state.legacyVersion,
      preservedLegacy: false,
    }
    applied += 1
  }
  state.overrides = overrides
  log(
    state,
    'merge',
    `${operator} 执行迁移批处理：应用 ${applied} 条，跳过旧端已办成 ${skipped} 条${preserved.length ? `（${preserved.join('、')}）` : ''}`,
  )
  return { applied, skipped, preserved }
}

export function postFromCarbon(
  state: ReleaseState,
  originalId: string,
  operator: string,
  signatureNo: string,
): ReleaseResult {
  if (!carbonCanPost(state.phase)) {
    return {
      ok: false,
      message:
        state.phase === 'ready' || state.phase === 'migrating'
          ? '新版切换尚未完成，碳库只能挂具名复核任务，暂不能出具正式入账回执'
          : `当前「${phaseLabel(state.phase)}」不能在新版正式入账`,
    }
  }
  const existing = state.receipts[originalId]
  if (existing) {
    return {
      ok: false,
      message: `原编号 ${originalId} 已入账（${existing.receiptNo}），不得再办或重发`,
      receipt: existing,
      messageKey: 'already-posted',
    }
  }
  if (!state.signatures[originalId]) {
    const verified = verifyCarbonSignature(state, originalId, signatureNo, operator, 'carbon')
    if (!verified.ok) return verified
  }
  const signature = state.signatures[originalId]
  const receipt = makeReceipt(state, originalId, operator, 'carbon', signature?.signatureNo ?? `QS-${originalId}`)
  return {
    ok: true,
    message: `原编号 ${originalId} 已由碳库当班正式入账，回执 ${receipt.receiptNo}`,
    receipt,
  }
}

/** 迁移班在切换完成后从具名复核任务出账；与碳库共用幂等回执，绝不重发。 */
export function postFromTask(
  state: ReleaseState,
  originalId: string,
  operator: string,
): ReleaseResult {
  const task = state.tasks[originalId]
  if (!task) {
    return { ok: false, message: `原编号 ${originalId} 没有具名复核任务` }
  }
  if (!migrationTaskCanPost(state.phase)) {
    return { ok: false, message: '切换尚未完成，C1 需延后至切换就绪再出账' }
  }
  const existing = state.receipts[originalId]
  if (existing) {
    return {
      ok: false,
      message: `原编号 ${originalId} 已由${existing.source === 'carbon' ? '碳库' : '迁移班'}入账（${existing.receiptNo}），迁移班不得重发`,
      receipt: existing,
      messageKey: 'already-posted',
    }
  }
  if (!state.signatures[originalId]) {
    return { ok: false, message: '尚未核对碳库纸质原签收，不能出账' }
  }
  const signature = state.signatures[originalId]
  const receipt = makeReceipt(state, originalId, operator, 'migration', signature?.signatureNo ?? `QS-${originalId}`)
  task.status = '已出账'
  return { ok: true, message: `具名复核任务 ${task.taskNo} 已出账，回执 ${receipt.receiptNo}`, receipt }
}

export type Reconciliation = {
  originalId: string
  phase: ReleasePhase
  legacyEvidence: Confirmation | null
  adoption: Adoption | null
  signature: Signature | null
  request: WriteOffRequest | null
  receipt: CarbonReceipt | null
  newStatus: string
  newVersion: string
  consistent: boolean
  verdict: '一致' | '冲突' | '待办' | '未办理'
  summary: string
}

export function reconcile(
  state: ReleaseState,
  originalId: string,
  baseStatus: string,
  baseVersion: string,
): Reconciliation {
  const confirmation = state.confirmations[originalId] ?? null
  const adoption = state.adoptions[originalId] ?? null
  const signature = state.signatures[originalId] ?? null
  const request = state.requests[originalId] ?? null
  const receipt = state.receipts[originalId] ?? null
  const override = state.overrides[originalId]
  const newStatus = override?.status ?? baseStatus
  const newVersion = override?.actualVersion ?? baseVersion

  // 旧端原据：显式确认记录，或旧格式本来就已确认的档案。
  const legacyEvidence: Confirmation | null =
    confirmation ??
    (baseStatus === '已确认'
      ? {
          originalId,
          operator: '旧发布归档',
          at: '升级前',
          version: state.legacyVersion,
          source: 'legacy',
          status: baseStatus,
          note: '旧格式已确认，首次打开保持原状态',
        }
      : null)

  let verdict: Reconciliation['verdict'] = '待办'
  let consistent = true
  let summary = ''
  if (!legacyEvidence && !adoption && !receipt) {
    verdict = '未办理'
    summary = `原编号 ${originalId} 在旧端与新版本都没有办理记录`
  } else if (legacyEvidence && receipt) {
    const sameStatus = receipt.originalId === originalId && newStatus === '已确认'
    consistent = sameStatus
    verdict = sameStatus ? '一致' : '冲突'
    summary = sameStatus
      ? `旧端原据（${legacyEvidence.version}）与新版正式回执 ${receipt.receiptNo} 指向同一原编号 ${originalId}，状态一致`
      : `回执 ${receipt.receiptNo} 存在，但新版状态为「${newStatus}」，与旧端确认不一致`
  } else if (legacyEvidence && adoption) {
    const preserved = adoption.preservedLegacy || override?.preservedLegacy
    consistent = Boolean(preserved) && newStatus === '已确认'
    verdict = consistent ? '一致' : '冲突'
    summary = consistent
      ? `迁移采用凭据 ${adoption.credential} 沿用旧端 ${legacyEvidence.version} 确认原据，未被覆盖`
      : `采用凭据与旧端确认存在交叠，需核对原回执与新版记录`
  } else if (legacyEvidence) {
    verdict = '待办'
    summary = `旧端已确认（${legacyEvidence.version}），新版尚未出具迁移采用凭据或正式回执`
  } else if (adoption) {
    verdict = '待办'
    summary = `新版已办采用凭据 ${adoption.credential}，但查不到旧端原回执，需补原据`
  } else if (receipt) {
    verdict = '待办'
    summary = `已有正式回执 ${receipt.receiptNo}，但查不到旧端确认原据`
  }

  if (verdict === '一致' || verdict === '未办理') {
    state.switchConflicts = state.switchConflicts.filter((id) => id !== originalId)
  }
  state.reconciliations[originalId] = { at: nowIso(), consistent, verdict, summary }
  log(state, 'reconcile', `碳库对账核对原编号 ${originalId}：${verdict}，${summary}`)

  return {
    originalId,
    phase: state.phase,
    legacyEvidence,
    adoption,
    signature,
    request,
    receipt,
    newStatus,
    newVersion,
    consistent,
    verdict,
    summary,
  }
}

export function snapshot(state: ReleaseState): ReleaseState {
  return clone(state)
}

export type ArchivedRow = {
  id: number
  status: string
  pending: boolean
  abnormal: boolean
  [field: string]: string | number | boolean
}

/**
 * 旧书签/新版共用的行视图：把旧档案与迁移期/回滚期的显式改动合并成一条记录。
 * 没有显式改动时严格保留旧格式原编号与有效状态；任何阶段都不会把原编号改号。
 */
export function describeArchivedRow(row: ArchivedRow, state: ReleaseState): ArchivedRow {
  const originalId = String(row.原编号 ?? `C${row.id}`)
  const override = state.overrides[originalId]
  if (!override) return { ...row }
  const status = override.status ?? String(row.status)
  return {
    ...row,
    原编号: originalId,
    status,
    pending: status !== '已确认' && status !== '已撤回',
    abnormal: status === '已撤回',
    生效版本: override.actualVersion ?? String(row.生效版本 ?? state.legacyVersion),
  }
}
