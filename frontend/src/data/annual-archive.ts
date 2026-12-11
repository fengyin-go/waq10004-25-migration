import type { EntryRow } from './types'

/**
 * 年度汇总历史档案（升级前的旧发布产生的本地数据）。
 *
 * 现场样例：上一年度 3 条 + 1297 条既有档案，共 1300 条。
 * 原编号（旧年报编号）是旧书签/旧入口唯一能认出的键，迁移期间必须保持稳定。
 */
export const PREVIOUS_YEAR = 2025
export const CURRENT_YEAR = 2026
export const ARCHIVE_TOTAL = 1300
export const PREVIOUS_YEAR_COUNT = 3

export type ArchiveRecord = EntryRow & {
  /** 旧发布的原编号，迁移后仍作为跨版本主键 */
  原编号: string
  /** 旧发布里是否已经办成（已确认） */
  旧端已确认: boolean
  /** 该年报的受理年份 */
  汇总年份: string
}

export type ArchiveState = {
  version: 1
  previousYear: number
  currentYear: number
  records: ArchiveRecord[]
}

function legacyRow(index: number, year: number): ArchiveRecord {
  const serial = String(index).padStart(4, '0')
  const id = `C${index}`
  // 上一年度三条：首条 C0 为草稿（旧书签首条），C1 原为待确认（现场要从旧页点成已确认），
  // C2 旧格式已确认；其余既有档案（C3 起）绝大多数是已确认的归档件。
  const status = year === PREVIOUS_YEAR
    ? (index === 0 ? '草稿' : index === 1 ? '待确认' : '已确认')
    : index % 97 === 0 ? '待确认' : '已确认'
  return {
    id: index,
    status,
    pending: status !== '已确认',
    abnormal: false,
    原编号: id,
    汇总年份: String(year),
    监测指标: `年度监测指标 ${serial}`,
    汇总人员: index === 1 ? '陈砚舟' : `档案员${serial}`,
    登记编号: `SUMM-${year}-${serial}`,
    负责人: index === 1 ? '陈砚舟' : `档案员${serial}`,
    生效版本: 'v1.0.0',
    附注: year === PREVIOUS_YEAR ? '上一年度结转年报' : '历史归档',
    旧端已确认: status === '已确认',
  }
}

export function buildAnnualArchive(): ArchiveState {
  const records: ArchiveRecord[] = []
  for (let i = 0; i < ARCHIVE_TOTAL; i += 1) {
    records.push(legacyRow(i, i < PREVIOUS_YEAR_COUNT ? PREVIOUS_YEAR : CURRENT_YEAR))
  }
  return { version: 1, previousYear: PREVIOUS_YEAR, currentYear: CURRENT_YEAR, records }
}

/** 旧书签默认只认这三条上一年度年报的入口。 */
export function previousYearRecords(archive: ArchiveState): ArchiveRecord[] {
  return archive.records.filter((row) => row.汇总年份 === String(archive.previousYear))
}
