<template>
  <section class="page annual-page" data-testid="new-annual-page">
    <header class="page-head">
      <div>
        <p class="annual-eyebrow">新版 · {{ state.newVersion }}</p>
        <h2>年度汇总</h2>
        <p class="page-desc">
          新版按旧年报原编号办理迁移采用与碳库核销。迁移期间旧入口继续受理；
          同一原编号的新版办理结果不会覆盖旧端已办成的记录。
        </p>
      </div>
      <div class="page-actions">
        <RouterLink class="btn" :to="state.oldAddress" data-testid="goto-legacy-summary">回到旧发布</RouterLink>
        <RouterLink class="btn" to="/release" data-testid="goto-release-panel">发布与迁移面板</RouterLink>
        <RouterLink class="btn" to="/carbon-reconcile" data-testid="goto-carbon-reconcile">碳库对账</RouterLink>
      </div>
    </header>

    <ReleaseBanner :state="state">
      <p class="release-note" data-testid="new-mode-note">
        {{ newEnabled ? '新版迁移/接手进行中：可按原编号办理迁移采用；核销按切换状态受理' : '新版尚在准备发布或已回滚，本页只读；请走旧入口续办' }}
      </p>
    </ReleaseBanner>

    <div class="stat-row">
      <article v-for="item in stats" :key="item.label" class="stat-card">
        <span class="stat-label">{{ item.label }}</span>
        <strong class="stat-value">{{ item.value }}</strong>
      </article>
    </div>

    <p v-if="message" class="action-message" :class="{ 'action-message--error': !lastOk }" data-testid="new-message">
      {{ message }}
    </p>
    <p v-if="lastReceipt" class="receipt-box" data-testid="new-receipt">
      <strong>{{ lastReceipt.kind }}</strong>
      回执 {{ lastReceipt.receiptNo }} · 原编号 {{ lastReceipt.originalId }} · 经办 {{ lastReceipt.operator }} ·
      {{ lastReceipt.at }} · {{ lastReceipt.version }}{{ lastReceipt.signatureNo ? ` · 签收 ${lastReceipt.signatureNo}` : '' }}
    </p>

    <AnnualSummaryTable
      :rows="rows"
      mode="new"
      :phase="state.phase"
      :new-enabled="newEnabled"
      :limit="200"
      @new-action="handleAction"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'

import AnnualSummaryTable from '@/components/AnnualSummaryTable.vue'
import ReleaseBanner from '@/components/ReleaseBanner.vue'
import { buildAnnualRows } from '@/composables/annualRows'
import { useAnnualRelease } from '@/composables/useAnnualRelease'
import {
  adoptFromNew,
  createReviewTask,
  newOperable,
  postFromCarbon,
  postFromTask,
  requestWriteOff,
  snapshot,
  verifyCarbonSignature,
  type CarbonReceipt,
  type ReleaseResult,
} from '@/domain/annual-release'

const { state, archive, commit } = useAnnualRelease()
const message = ref('')
const lastOk = ref(true)
const lastReceipt = ref<CarbonReceipt | null>(null)

const newEnabled = computed(() => newOperable(state.value.phase))
const rows = computed(() => buildAnnualRows(archive.value.records, state.value))
const stats = computed(() => [
  { label: '新版档案总数', value: rows.value.length },
  { label: '已确认', value: rows.value.filter((row) => row.view.status === '已确认').length },
  { label: '已出正式回执', value: rows.value.filter((row) => row.receipt).length },
])

function handleAction(payload: { key: string; originalId: string }) {
  const record = archive.value.records.find((item) => item.原编号 === payload.originalId)
  const baseStatus = record?.status ?? ''
  const year = String(record?.汇总年份 ?? '')
  const next = snapshot(state.value)
  let result: ReleaseResult
  switch (payload.key) {
    case 'adopt':
      result = adoptFromNew(next, payload.originalId, '迁移班-值班主任', year, baseStatus)
      break
    case 'request':
      result = requestWriteOff(next, payload.originalId, '碳库经办人')
      break
    case 'signature':
      result = verifyCarbonSignature(next, payload.originalId, `QS-${payload.originalId}`, '迁移班-值班主任', 'migration')
      break
    case 'task':
      result = createReviewTask(next, payload.originalId, '迁移班-值班主任')
      break
    case 'post-task':
      result = postFromTask(next, payload.originalId, '迁移班-值班主任')
      break
    case 'post-carbon':
      result = postFromCarbon(next, payload.originalId, '碳库经办人', `QS-${payload.originalId}`)
      break
    default:
      return
  }
  lastOk.value = result.ok
  message.value = result.message
  lastReceipt.value = result.receipt ?? null
  commit(next)
}
</script>
