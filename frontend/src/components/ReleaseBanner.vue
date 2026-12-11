<template>
  <section class="release-banner" :data-phase="state.phase" data-testid="release-banner">
    <div class="release-banner__head">
      <span class="release-badge" :class="`release-badge--${state.phase}`" data-testid="release-phase">
        {{ label }}
      </span>
      <span class="release-meta">
        旧发布 <strong data-testid="release-legacy-version">{{ state.legacyVersion }}</strong>
        ·
        新版 <strong data-testid="release-new-version">{{ state.newVersion }}</strong>
        ·
        当前在办 <strong data-testid="release-active-version">{{ state.activeVersion }}</strong>
      </span>
    </div>
    <p class="release-links">
      <span>旧环境地址：<a :href="state.oldAddress" data-testid="release-old-address">{{ state.oldAddress }}</a></span>
      <span>新版地址：<a :href="state.newAddress" data-testid="release-new-address">{{ state.newAddress }}</a></span>
      <span class="release-entry-hint">{{ hint }}</span>
    </p>
    <p v-if="state.switchConflicts.length" class="release-conflict" data-testid="release-conflicts">
      交叠待对账：{{ state.switchConflicts.join('、') }} —— 请到
      <RouterLink to="/carbon-reconcile">碳库对账</RouterLink>
      核对原回执与新版记录的对应关系。
    </p>
    <slot />
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'

import { phaseLabel, type ReleaseState } from '@/domain/annual-release'

const props = defineProps<{ state: ReleaseState }>()

const label = computed(() => phaseLabel(props.state.phase))
const hint = computed(() => {
  switch (props.state.phase) {
    case 'legacy':
      return '新版尚在准备发布，旧端正常受理'
    case 'migrating':
      return '迁移进行中，旧端继续受理；新版暂不受理'
    case 'ready':
      return '新版显示可接手，切换尚未完成；旧页转为只读'
    case 'current':
      return '新版已正式接手，旧端只读'
    case 'rolledback':
      return '已回滚到兼容旧发布，旧端按原编号续办'
  }
})
</script>
