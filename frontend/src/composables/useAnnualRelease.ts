import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import {
  annualArchive,
  reloadArchive,
  reloadReleaseState,
  releaseState,
  saveReleaseState,
} from '@/data/annual-release-store'
import {
  describeArchivedRow,
  snapshot,
  type ArchivedRow,
  type ReleaseState,
} from '@/domain/annual-release'

/**
 * 把年度汇总/发布状态包装成响应式：动作函数返回下一份状态，写回 localStorage 后
 * 本页与其它标签页（storage 事件）都会刷新。
 */
export function useAnnualRelease() {
  const state = ref<ReleaseState>(snapshot(releaseState()))
  const archive = ref(annualArchive())

  function refresh() {
    state.value = snapshot(reloadReleaseState())
    archive.value = reloadArchive()
  }

  function commit(next: ReleaseState) {
    state.value = snapshot(saveReleaseState(next))
    archive.value = reloadArchive()
  }

  function onStorage(event: StorageEvent) {
    if (event.key === null || event.key.startsWith('eco-monitor:annual')) {
      refresh()
    }
  }

  function onLocalChange(event: Event) {
    const detail = (event as CustomEvent<{ key?: string }>).detail
    if (!detail?.key || detail.key.startsWith('eco-monitor:annual')) {
      state.value = snapshot(reloadReleaseState())
    }
  }

  onMounted(() => {
    window.addEventListener('storage', onStorage)
    window.addEventListener('eco-monitor:annual-changed', onLocalChange)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener('eco-monitor:annual-changed', onLocalChange)
  })

  const rows = computed<ArchivedRow[]>(() =>
    archive.value.records.map((row) => describeArchivedRow(row, state.value)),
  )

  return { state, archive, rows, refresh, commit }
}
