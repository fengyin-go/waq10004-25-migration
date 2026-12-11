<template>
  <div class="annual-table">
    <div class="annual-search">
      <label>
        <span>按原编号 / 年份检索</span>
        <input
          v-model="query"
          data-testid="annual-search"
          placeholder="例如 C1 或 2025"
          @keyup.enter="emitSearch"
        />
      </label>
      <button class="btn" type="button" data-testid="annual-search-submit" @click="emitSearch">查询</button>
      <span class="annual-count" data-testid="annual-count">匹配 {{ filtered.length }} / 共 {{ rows.length }} 条</span>
    </div>

    <div class="table-scroll">
      <table class="data-table">
        <thead>
          <tr>
            <th>原编号</th>
            <th>汇总年份</th>
            <th>监测指标</th>
            <th>汇总人员</th>
            <th>生效版本</th>
            <th>当前状态</th>
            <th>办理凭据</th>
            <th>可执行动作</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in visibleRows"
            :key="row.originalId"
            :data-testid="`annual-row-${row.originalId}`"
            :data-original-id="row.originalId"
            :data-status="row.view.status"
          >
            <td class="original-id" :data-testid="`annual-id-${row.originalId}`">{{ row.originalId }}</td>
            <td>{{ row.view.汇总年份 }}</td>
            <td>{{ row.view.监测指标 }}</td>
            <td>{{ row.view.汇总人员 }}</td>
            <td :data-testid="`annual-version-${row.originalId}`">{{ row.view.生效版本 }}</td>
            <td>
              <span class="status-pill" :data-status="row.view.status" :data-testid="`annual-status-${row.originalId}`">
                {{ row.view.status }}
              </span>
              <span v-if="row.receipt" class="badge badge--receipt" :data-testid="`annual-receipt-${row.originalId}`">
                正式回执 {{ row.receipt.receiptNo }}
              </span>
              <span v-if="row.adoption" class="badge badge--adoption" :data-testid="`annual-adoption-${row.originalId}`">
                迁移采用 {{ row.adoption.credential }}
              </span>
            </td>
            <td class="evidence-cell" :data-testid="`annual-evidence-${row.originalId}`">
              <span v-if="row.confirmation">旧端确认 {{ row.confirmation.version }}</span>
              <span v-if="row.signature">签收 {{ row.signature.signatureNo }}</span>
              <span v-if="row.task">复核 {{ row.task.taskNo }}</span>
              <span v-if="row.request && !row.receipt">核销请求 {{ row.request.requestId }}</span>
              <span v-if="!row.confirmation && !row.signature && !row.task && !row.request && !row.receipt">—</span>
            </td>
            <td class="actions-cell">
              <div class="row-actions">
                <template v-if="mode === 'legacy'">
                  <button
                    class="link"
                    type="button"
                    :data-testid="`legacy-confirm-${row.originalId}`"
                    :disabled="!legacyEnabled"
                    @click="$emit('legacy-confirm', row.originalId)"
                  >
                    确认记录
                  </button>
                </template>
                <template v-else>
                  <button
                    v-for="action in newActions(row)"
                    :key="action.key"
                    class="link"
                    type="button"
                    :data-testid="`new-${action.key}-${row.originalId}`"
                    :disabled="!newEnabled"
                    @click="$emit('new-action', { key: action.key, originalId: row.originalId })"
                  >
                    {{ action.label }}
                  </button>
                </template>
              </div>
            </td>
          </tr>
          <tr v-if="!visibleRows.length">
            <td colspan="8" class="empty-state">没有匹配的原编号，请按原编号或年份重试</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="filtered.length > limit" class="annual-count" data-testid="annual-truncated">
      仅显示前 {{ limit }} 条，请用原编号检索精确查看。
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'

import type { AnnualRowView } from '@/composables/annualRows'
import type { ReleasePhase } from '@/domain/annual-release'

const props = withDefaults(
  defineProps<{
    rows: AnnualRowView[]
    mode: 'legacy' | 'new'
    phase: ReleasePhase
    legacyEnabled?: boolean
    newEnabled?: boolean
    limit?: number
  }>(),
  { legacyEnabled: false, newEnabled: false, limit: 200 },
)

const emit = defineEmits<{
  (event: 'legacy-confirm', originalId: string): void
  (event: 'new-action', payload: { key: string; originalId: string }): void
  (event: 'search', query: string): void
}>()

const query = ref('')

function emitSearch() {
  emit('search', query.value.trim())
}

const filtered = computed(() => {
  const q = query.value.trim()
  if (!q) return props.rows
  return props.rows.filter(
    (row) =>
      row.originalId.toLowerCase().includes(q.toLowerCase()) ||
      String(row.view.汇总年份 ?? '').includes(q),
  )
})

const visibleRows = computed(() =>
  props.limit > 0 ? filtered.value.slice(0, props.limit) : filtered.value,
)

function newActions(row: AnnualRowView): { key: string; label: string }[] {
  if (props.mode !== 'new') return []
  const actions: { key: string; label: string }[] = [{ key: 'adopt', label: '办理迁移采用' }]
  if (row.receipt) return actions
  actions.push({ key: 'request', label: '碳库核销请求' })
  actions.push({ key: 'signature', label: '核对碳库原签收' })
  if (!row.task) actions.push({ key: 'task', label: '建具名复核任务' })
  if (row.task && row.task.status !== '已出账') actions.push({ key: 'post-task', label: '复核任务出账' })
  if (!row.receipt) actions.push({ key: 'post-carbon', label: '碳库当班入账' })
  return actions
}
</script>
