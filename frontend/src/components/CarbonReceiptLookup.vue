<template>
  <section class="panel-block carbon-lookup" data-testid="carbon-receipt-lookup">
    <h3>年度核销回执（按旧年报原编号）</h3>
    <p class="lookup-hint">
      碳库在另一入口按原编号查真：可核对纸质原签收、查看已办成的正式入账回执；
      已入账的原编号不会重发第二张回执。
    </p>
    <form class="annual-search" @submit.prevent="lookup">
      <label>
        <span>原编号</span>
        <input v-model="originalId" data-testid="carbon-lookup-input" placeholder="例如 C1" />
      </label>
      <button class="btn" type="submit" data-testid="carbon-lookup-run">查核销回执</button>
      <button
        class="btn"
        type="button"
        data-testid="carbon-lookup-sign"
        :disabled="!found"
        @click="confirmSignature"
      >
        确认纸质原签收
      </button>
      <button
        class="btn primary"
        type="button"
        data-testid="carbon-lookup-post"
        :disabled="!found || Boolean(found?.receipt)"
        @click="post"
      >
        碳库当班入账
      </button>
    </form>
    <p v-if="message" class="action-message" :class="{ 'action-message--error': !lastOk }" data-testid="carbon-lookup-message">
      {{ message }}
    </p>
    <dl v-if="found" class="kv-grid" data-testid="carbon-lookup-result">
      <div><dt>原编号</dt><dd data-testid="carbon-lookup-id">{{ found.originalId }}</dd></div>
      <div><dt>新版状态</dt><dd data-testid="carbon-lookup-status">{{ found.view.status }}</dd></div>
      <div><dt>纸质原签收</dt><dd data-testid="carbon-lookup-signature">{{ found.signature ? found.signature.signatureNo : '—' }}</dd></div>
      <div><dt>正式入账回执</dt><dd data-testid="carbon-lookup-receipt">{{ found.receipt ? `${found.receipt.receiptNo}（${found.receipt.operator} / ${found.receipt.at}）` : '—' }}</dd></div>
      <div><dt>旧端确认</dt><dd>{{ found.confirmation ? `${found.confirmation.version} / ${found.confirmation.operator}` : '—' }}</dd></div>
    </dl>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'

import { buildAnnualRows } from '@/composables/annualRows'
import { useAnnualRelease } from '@/composables/useAnnualRelease'
import { postFromCarbon, snapshot, verifyCarbonSignature } from '@/domain/annual-release'

const { state, archive, commit } = useAnnualRelease()
const originalId = ref('C1')
const message = ref('')
const lastOk = ref(true)

const found = computed(() => {
  const id = originalId.value.trim()
  if (!id) return null
  return buildAnnualRows(archive.value.records, state.value).find((row) => row.originalId === id) ?? null
})

function lookup() {
  message.value = found.value ? `已查到原编号 ${originalId.value.trim()} 的核销记录` : `没有找到原编号 ${originalId.value.trim()}`
  lastOk.value = Boolean(found.value)
}

function confirmSignature() {
  if (!found.value) return
  const next = snapshot(state.value)
  const result = verifyCarbonSignature(next, found.value.originalId, `QS-${found.value.originalId}`, '碳库经办人', 'carbon')
  lastOk.value = result.ok
  message.value = result.message
  commit(next)
}

function post() {
  if (!found.value) return
  const next = snapshot(state.value)
  const result = postFromCarbon(next, found.value.originalId, '碳库经办人', `QS-${found.value.originalId}`)
  lastOk.value = result.ok
  message.value = result.message
  commit(next)
}
</script>
