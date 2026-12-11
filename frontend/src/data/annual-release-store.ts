import {
  buildAnnualArchive,
  previousYearRecords,
  type ArchiveRecord,
  type ArchiveState,
} from './annual-archive'
import { describeArchivedRow, makeInitialRelease, type ReleaseState } from '@/domain/annual-release'
import type { PageResult } from './types'

const ARCHIVE_KEY = 'eco-monitor:annual-archive'
const RELEASE_KEY = 'eco-monitor:annual-release'

export function storageKeys() {
  return { archive: ARCHIVE_KEY, release: RELEASE_KEY }
}

function readJson<T>(key: string): T | null {
  if (typeof window === 'undefined' || !window.localStorage) return null
  const raw = window.localStorage.getItem(key)
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

function writeJson(key: string, value: unknown): void {
  if (typeof window === 'undefined' || !window.localStorage) return
  window.localStorage.setItem(key, JSON.stringify(value))
  // 同一个标签页不会收到原生 storage 事件，这里手动广播一次，供多视图/多标签同步。
  window.dispatchEvent(new CustomEvent('eco-monitor:annual-changed', { detail: { key } }))
}

let archiveCache: ArchiveState | null = null
let releaseCache: ReleaseState | null = null

export function annualArchive(): ArchiveState {
  if (archiveCache === null) {
    const stored = readJson<ArchiveState>(ARCHIVE_KEY)
    if (stored && Array.isArray(stored.records) && stored.records.length) {
      archiveCache = stored
    } else {
      archiveCache = buildAnnualArchive()
      writeJson(ARCHIVE_KEY, archiveCache)
    }
  }
  return archiveCache
}

export function releaseState(): ReleaseState {
  if (releaseCache === null) {
    releaseCache = readJson<ReleaseState>(RELEASE_KEY) ?? makeInitialRelease()
  }
  return releaseCache
}

export function saveReleaseState(next: ReleaseState): ReleaseState {
  releaseCache = next
  writeJson(RELEASE_KEY, next)
  return releaseCache
}

/** 其他页面（如碳库对账标签页）改了同一份本地状态后，从 localStorage 重新载入。 */
export function reloadReleaseState(): ReleaseState {
  releaseCache = readJson<ReleaseState>(RELEASE_KEY) ?? makeInitialRelease()
  return releaseCache
}

export function reloadArchive(): ArchiveState {
  archiveCache = null
  return annualArchive()
}

export function saveArchive(next: ArchiveState): ArchiveState {
  archiveCache = next
  writeJson(ARCHIVE_KEY, next)
  return archiveCache
}

export function resetAnnual(): void {
  archiveCache = buildAnnualArchive()
  releaseCache = makeInitialRelease()
  writeJson(ARCHIVE_KEY, archiveCache)
  writeJson(RELEASE_KEY, releaseCache)
}

/** 旧入口：只认可上一年度的三条年报，按原编号办理。 */
export function legacySummaryRows(): PageResult {
  const state = releaseState()
  const archive = annualArchive()
  const rows = previousYearRecords(archive).map((row) => describeArchivedRow(row, state))
  return { items: rows, total: rows.length, page: 1, size: rows.length }
}

/** 新版：上一年度 + 全部既有档案，按原编号或年份检索。 */
export function newSummaryRows(filters: Record<string, string> = {}): PageResult {
  const state = releaseState()
  const archive = annualArchive()
  const pairs = Object.entries(filters).filter(([, value]) => value.trim() !== '')
  const rows = archive.records
    .map((row) => describeArchivedRow(row, state))
    .filter((row) => pairs.every(([field, value]) => String(row[field] ?? '').includes(value.trim())))
  return { items: rows, total: rows.length, page: 1, size: rows.length }
}

/** 新版若要覆盖摘要数据，走这里；旧端已办成的年报不会被迁移资料覆盖。 */
export function findByOriginalId(originalId: string): ArchiveRecord | undefined {
  return annualArchive().records.find((row) => row.原编号 === originalId)
}
