<template>
  <section class="page annual-page" data-testid="legacy-annual-page">
    <header class="page-head">
      <div>
        <p class="annual-eyebrow">旧入口 · 旧书签直达 · {{ state.legacyVersion }}</p>
        <h2>年度汇总（旧发布）</h2>
        <p class="page-desc">
          旧书签打开的是升级前的工作台。这里按旧年报原编号办理，迁移期间与回滚后续办；
          新版显示可接手后，本页转为只读。
        </p>
      </div>
      <div class="page-actions">
        <RouterLink class="btn" :to="state.newAddress" data-testid="goto-new-summary">打开新版年度汇总</RouterLink>
        <RouterLink class="btn" to="/release" data-testid="goto-release-from-legacy">发布与迁移面板</RouterLink>
      </div>
    </header>

    <ReleaseBanner :state="state">
      <p class="release-note" data-testid="legacy-mode-note">
        {{ legacyEnabled ? '旧端受理中：可继续确认原编号' : '新版已显示可接手，旧页只读；原编号与状态仍保留' }}
      </p>
    </ReleaseBanner>

    <div class="stat-row">
      <article v-for="item in stats" :key="item.label" class="stat-card">
        <span class="stat-label">{{ item.label }}</span>
        <strong class="stat-value">{{ item.value }}</strong>
      </article>
    </div>

    <p v-if="message" class="action-message" :class="{ 'action-message--error': !lastOk }" data-testid="legacy-message">
      {{ message }}
    </p>

    <AnnualSummaryTable
      :rows="rows"
      mode="legacy"
      :phase="state.phase"
      :legacy-enabled="legacyEnabled"
      :limit="0"
      @legacy-confirm="confirm"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import AnnualSummaryTable from '@/components/AnnualSummaryTable.vue'
import ReleaseBanner from '@/components/ReleaseBanner.vue'
import { buildAnnualRows } from '@/composables/annualRows'
import { useAnnualRelease } from '@/composables/useAnnualRelease'
import { confirmFromLegacy, legacyAccepts, nowIso, snapshot } from '@/domain/annual-release'

const { state, archive, commit } = useAnnualRelease()
const message = ref('')
const lastOk = ref(true)

const legacyRows = computed(() =>
  archive.value.records.filter((row) => row.汇总年份 === String(archive.value.previousYear)),
)
const rows = computed(() => buildAnnualRows(legacyRows.value, state.value))
const legacyEnabled = computed(() => legacyAccepts(state.value.phase))
const stats = computed(() => [
  { label: '旧入口年报', value: rows.value.length },
  { label: '旧端已确认', value: rows.value.filter((row) => row.view.status === '已确认').length },
  { label: '待确认', value: rows.value.filter((row) => row.view.status === '待确认').length },
])

function confirm(originalId: string) {
  const record = legacyRows.value.find((item) => item.原编号 === originalId)
  const next = snapshot(state.value)
  // 旧格式本来就已确认的记录，首次打开保持原状态，补一条旧端凭据但不改状态。
  if (record?.status === '已确认' && !next.confirmations[originalId]) {
    next.confirmations[originalId] = {
      originalId,
      operator: '现场员',
      at: next.startedAt || nowIso(),
      version: next.legacyVersion,
      source: 'legacy',
      status: '已确认',
      note: '旧格式已确认记录，首次打开保持原状态',
    }
  }
  const result = confirmFromLegacy(next, originalId, '现场员', record?.status ?? '')
  lastOk.value = result.ok
  message.value = result.message
  commit(next)
}

watch(
  () => state.value.phase,
  (phase) => {
    if (!legacyAccepts(phase)) {
      message.value = '新版已显示可接手，旧页只读；已办的原编号与状态仍保留'
      lastOk.value = true
    }
  },
)
</script>
