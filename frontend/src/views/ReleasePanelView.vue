<template>
  <section class="page annual-page" data-testid="release-panel">
    <header class="page-head">
      <div>
        <p class="annual-eyebrow">发布与迁移</p>
        <h2>年度汇总新版发布</h2>
        <p class="page-desc">
          在旧发布、迁移、新版接手与回滚之间切换。任一步都可回到旧入口按原编号续办；
          旧端已办成的记录不会被迁移资料覆盖，回滚后仍能查到实际签收与已办回执。
        </p>
      </div>
      <div class="page-actions">
        <RouterLink class="btn" :to="state.oldAddress" data-testid="panel-old-entry">旧入口</RouterLink>
        <RouterLink class="btn" :to="state.newAddress" data-testid="panel-new-entry">新版年度汇总</RouterLink>
        <RouterLink class="btn" to="/carbon-reconcile" data-testid="panel-reconcile">碳库对账</RouterLink>
      </div>
    </header>

    <ReleaseBanner :state="state" />

    <p v-if="message" class="action-message" :class="{ 'action-message--error': !lastOk }" data-testid="release-message">
      {{ message }}
    </p>

    <div class="step-grid">
      <article class="step-card" data-step="drill">
        <h3>1. 部署演练</h3>
        <p>用已有年度档案演练，保留升级前旧环境地址 {{ state.oldAddress }}。</p>
        <button class="btn" type="button" data-testid="run-drill" @click="drill">跑部署演练</button>
        <p class="step-result" data-testid="drill-result">{{ state.drillAt ? `演练时间 ${state.drillAt}` : '尚未演练' }}</p>
      </article>

      <article class="step-card" data-step="upgrade">
        <h3>2. 开始升级</h3>
        <p>旧发布 {{ state.legacyVersion }} 继续受理，新版 {{ state.newVersion }} 进入迁移。</p>
        <button class="btn primary" type="button" data-testid="start-migration" :disabled="!canStart" @click="start">
          开始升级（旧端继续受理）
        </button>
      </article>

      <article class="step-card" data-step="ready">
        <h3>3. 标记新版可接手</h3>
        <p>新版显示可接手，但切换尚未完成；旧页转只读，碳库暂不出迁移采用回执。</p>
        <button class="btn" type="button" data-testid="mark-ready" :disabled="state.phase !== 'migrating'" @click="ready">
          标记新版可接手
        </button>
      </article>

      <article class="step-card" data-step="switch">
        <h3>4. 完成切换</h3>
        <p>新版正式接手；交叠件交碳库对账核对原回执。</p>
        <button class="btn" type="button" data-testid="complete-switch" :disabled="state.phase !== 'ready' && state.phase !== 'migrating'" @click="complete">
          完成发布切换
        </button>
      </article>

      <article class="step-card" data-step="rollback">
        <h3>5. 部署回滚</h3>
        <p>回滚到兼容旧发布，旧地址按原书签打开，已办回执与签收仍可查。</p>
        <button class="btn" type="button" data-testid="rollback" :disabled="state.phase === 'legacy'" @click="rollbackNow">
          回滚到旧发布
        </button>
      </article>

      <article class="step-card" data-step="merge">
        <h3>迁移批处理</h3>
        <p>按原编号合并迁移资料；旧端已办成的一律保留，迁移草稿不覆盖。</p>
        <button class="btn" type="button" data-testid="merge-batch" :disabled="state.phase === 'legacy' || state.phase === 'rolledback'" @click="merge">
          执行迁移批处理
        </button>
      </article>
    </div>

    <section class="panel-block">
      <h3>状态与版本</h3>
      <dl class="kv-grid" data-testid="release-kv">
        <div><dt>阶段</dt><dd data-testid="kv-phase">{{ phase }}</dd></div>
        <div><dt>当前在办版本</dt><dd data-testid="kv-active">{{ state.activeVersion }}</dd></div>
        <div><dt>旧环境地址</dt><dd data-testid="kv-old-address">{{ state.oldAddress }}</dd></div>
        <div><dt>新版地址</dt><dd data-testid="kv-new-address">{{ state.newAddress }}</dd></div>
        <div><dt>开始升级</dt><dd>{{ state.startedAt || '—' }}</dd></div>
        <div><dt>切换完成</dt><dd>{{ state.switchedAt || '—' }}</dd></div>
        <div><dt>回滚时间</dt><dd data-testid="kv-rolledback">{{ state.rolledBackAt || '—' }}</dd></div>
        <div><dt>迁移采用 / 正式回执</dt><dd>{{ adoptionCount }} / {{ receiptCount }}</dd></div>
      </dl>
    </section>

    <section class="panel-block">
      <h3>操作记录</h3>
      <ol class="event-log" data-testid="release-events">
        <li v-for="(event, index) in [...state.events].reverse()" :key="index">
          <span class="event-time">{{ event.at }}</span>
          <span class="event-type">{{ event.type }}</span>
          <span>{{ event.message }}</span>
        </li>
      </ol>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'

import ReleaseBanner from '@/components/ReleaseBanner.vue'
import { useAnnualRelease } from '@/composables/useAnnualRelease'
import {
  completeSwitch,
  mergeMigrationBatch,
  phaseLabel,
  rollback,
  runDeployDrill,
  snapshot,
  startMigration,
  markNewReady,
} from '@/domain/annual-release'

const { state, archive, commit } = useAnnualRelease()
const message = ref('')
const lastOk = ref(true)

const phase = computed(() => phaseLabel(state.value.phase))
const canStart = computed(() => state.value.phase === 'legacy' || state.value.phase === 'rolledback')
const adoptionCount = computed(() => Object.keys(state.value.adoptions).length)
const receiptCount = computed(() => Object.keys(state.value.receipts).length)

function apply(run: (next: ReturnType<typeof snapshot>) => { ok: boolean; message: string }) {
  const next = snapshot(state.value)
  const result = run(next)
  lastOk.value = result.ok
  message.value = result.message
  commit(next)
}

function start() {
  apply((next) => startMigration(next, '发布值班员'))
}
function ready() {
  apply((next) => markNewReady(next, '发布值班员'))
}
function complete() {
  apply((next) => completeSwitch(next, '发布值班员'))
}
function rollbackNow() {
  apply((next) => rollback(next, '发布值班员'))
}
function drill() {
  apply((next) => runDeployDrill(next, '发布值班员', archive.value.records.length))
}
function merge() {
  const next = snapshot(state.value)
  const batch = archive.value.records
    .filter((row) => row.汇总年份 === String(archive.value.previousYear))
    .map((row) => ({ originalId: row.原编号, status: '待确认', version: next.newVersion, baseStatus: String(row.status) }))
  const summary = mergeMigrationBatch(next, batch, '迁移班-值班主任')
  lastOk.value = true
  message.value = `迁移批处理完成：应用 ${summary.applied} 条，跳过旧端已办成 ${summary.skipped} 条${
    summary.preserved.length ? `（${summary.preserved.join('、')} 保留旧端记录）` : ''
  }`
  commit(next)
}
</script>
