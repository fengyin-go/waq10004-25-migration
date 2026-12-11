<template>
  <section class="page annual-page" data-testid="carbon-reconcile-page">
    <header class="page-head">
      <div>
        <p class="annual-eyebrow">碳库对账 · 另一入口</p>
        <h2>碳库对账</h2>
        <p class="page-desc">
          发布切换与旧端确认冲突时，在这里核对原回执与新版记录的对应关系。
          对账只读，不重发回执、不重复入账。
        </p>
      </div>
      <div class="page-actions">
        <RouterLink class="btn" :to="state.newAddress" data-testid="reconcile-to-new">新版年度汇总</RouterLink>
        <RouterLink class="btn" :to="state.oldAddress" data-testid="reconcile-to-legacy">旧入口</RouterLink>
        <RouterLink class="btn" to="/release" data-testid="reconcile-to-release">发布与迁移面板</RouterLink>
      </div>
    </header>

    <ReleaseBanner :state="state" />

    <form class="filter-bar" @submit.prevent="run">
      <label class="filter-item">
        <span>按原编号核对</span>
        <input v-model="originalId" data-testid="reconcile-input" placeholder="例如 C1" />
      </label>
      <button class="btn primary" type="submit" data-testid="reconcile-run">核对原回执</button>
    </form>

    <div v-if="state.switchConflicts.length" class="panel-block">
      <h3>交叠待对账</h3>
      <ul class="conflict-list" data-testid="reconcile-conflicts">
        <li v-for="id in state.switchConflicts" :key="id">
          <button class="link" type="button" :data-testid="`reconcile-jump-${id}`" @click="check(id)">{{ id }}</button>
        </li>
      </ul>
    </div>

    <section v-if="current" class="panel-block" data-testid="reconcile-result">
      <h3>原编号 {{ current.originalId }} · <span :data-verdict="current.verdict" :data-testid="`reconcile-verdict-${current.originalId}`">{{ current.verdict }}</span></h3>
      <dl class="kv-grid">
        <div><dt>旧端确认原据</dt><dd :data-testid="`reconcile-legacy-${current.originalId}`">{{ evidenceText(current.legacyEvidence) }}</dd></div>
        <div><dt>迁移采用凭据</dt><dd :data-testid="`reconcile-adoption-${current.originalId}`">{{ current.adoption ? `${current.adoption.credential}（${current.adoption.version}）` : '—' }}</dd></div>
        <div><dt>碳库原签收</dt><dd :data-testid="`reconcile-signature-${current.originalId}`">{{ current.signature ? `${current.signature.signatureNo}（${current.signature.source === 'carbon' ? '碳库' : '迁移班'}）` : '—' }}</dd></div>
        <div><dt>正式入账回执</dt><dd :data-testid="`reconcile-receipt-${current.originalId}`">{{ current.receipt ? `${current.receipt.receiptNo}（原编号 ${current.receipt.originalId}）` : '—' }}</dd></div>
        <div><dt>新版状态 / 版本</dt><dd :data-testid="`reconcile-new-state-${current.originalId}`">{{ current.newStatus }} / {{ current.newVersion }}</dd></div>
        <div><dt>结论</dt><dd :data-testid="`reconcile-summary-${current.originalId}`">{{ current.summary }}</dd></div>
      </dl>
    </section>

    <p v-else class="empty-state">输入原编号核对，或点上方的交叠原编号。</p>

    <section class="panel-block">
      <h3>最近对账</h3>
      <ul class="conflict-list" data-testid="reconcile-history">
        <li v-for="item in history" :key="item.id">{{ item.id }}：{{ item.verdict }}（{{ item.at }}）</li>
        <li v-if="!history.length" class="empty-state">尚无对账记录</li>
      </ul>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'

import ReleaseBanner from '@/components/ReleaseBanner.vue'
import { useAnnualRelease } from '@/composables/useAnnualRelease'
import { reconcile, snapshot, type Confirmation, type Reconciliation } from '@/domain/annual-release'

const { state, archive, commit } = useAnnualRelease()
const originalId = ref('C1')
const current = ref<Reconciliation | null>(null)

const history = computed(() =>
  Object.entries(state.value.reconciliations)
    .map(([id, value]) => ({ id, ...value }))
    .sort((a, b) => (a.at < b.at ? 1 : -1))
    .slice(0, 8),
)

function evidenceText(confirmation: Confirmation | null): string {
  if (!confirmation) return '—'
  return `${confirmation.version} / ${confirmation.operator} / ${confirmation.at}（${confirmation.status}）`
}

function run() {
  if (!originalId.value.trim()) return
  check(originalId.value.trim())
}

function check(id: string) {
  originalId.value = id
  const record = archive.value.records.find((row) => row.原编号 === id)
  if (!record) {
    current.value = null
    return
  }
  const next = snapshot(state.value)
  current.value = reconcile(next, id, String(record.status), String(record.生效版本))
  commit(next)
}
</script>
