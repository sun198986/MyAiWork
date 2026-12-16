import { dateKey } from './dailyPlan'
import type { DailyKind } from './dailyPlan'

export type PublishPlatform = '头条' | '公众号'
export type PublishRecordStatus = '待确认' | '已发布' | '失败'
export type PublishRecordSource = '今日' | '定时' | '手动'

export interface PublishRecord {
  id: string
  /** ISO 时间 */
  at: string
  /** 本地日期 YYYY-MM-DD */
  dateKey: string
  platform: PublishPlatform
  kind: '文章' | '微头条'
  /** 今日任务的三个固定条目；旧记录可能没有 */
  dailyKind?: DailyKind
  title: string
  status: PublishRecordStatus
  source: PublishRecordSource
  note?: string
}

export interface NewPublishRecord {
  platform: PublishPlatform
  kind: '文章' | '微头条'
  dailyKind?: DailyKind
  title: string
  status: PublishRecordStatus
  source: PublishRecordSource
  note?: string
}

const KEY = 'cf_publish_records_v1'
const MAX_RECORDS = 100

function makeId(now: Date) {
  return `${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`
}

export function readPublishRecords(): PublishRecord[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((item): item is PublishRecord => Boolean(item && item.id && item.at && item.title))
      .sort((a, b) => String(b.at).localeCompare(String(a.at)))
      .slice(0, MAX_RECORDS)
  } catch {
    return []
  }
}

function writePublishRecords(records: PublishRecord[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(records.slice(0, MAX_RECORDS)))
  } catch {}
}

export function addPublishRecord(input: NewPublishRecord): PublishRecord {
  const now = new Date()
  const record: PublishRecord = {
    ...input,
    id: makeId(now),
    at: now.toISOString(),
    dateKey: dateKey(now),
  }
  const records = readPublishRecords()
  records.unshift(record)
  writePublishRecords(records)
  return record
}

export function updatePublishRecord(
  id: string | null,
  patch: Partial<Pick<PublishRecord, 'status' | 'note' | 'title'>>,
): boolean {
  if (!id) return false
  const records = readPublishRecords()
  const index = records.findIndex(item => item.id === id)
  if (index < 0) return false
  records[index] = { ...records[index], ...patch }
  writePublishRecords(records)
  return true
}

/** 找到今天最近一条「今日 / 定时」且为待确认的记录并更新；窗口刷新后也能用 */
export function updateLatestDailyRecord(
  status: PublishRecordStatus,
  note?: string,
  date = new Date(),
  kind?: DailyKind,
): boolean {
  const today = dateKey(date)
  const records = readPublishRecords()
  const index = records.findIndex(item =>
    item.dateKey === today &&
    (item.source === '今日' || item.source === '定时') &&
    item.status === '待确认' &&
    (!kind || item.dailyKind === kind),
  )
  if (index < 0) return false
  records[index] = { ...records[index], status, note }
  writePublishRecords(records)
  return true
}

/** 今天这个条目最近一次记录（已发布 / 待确认 / 失败 / 无） */
export function latestDailyRecordFor(kind: DailyKind, date = new Date()): PublishRecord | null {
  const today = dateKey(date)
  return readPublishRecords().find(item =>
    item.dateKey === today &&
    item.dailyKind === kind &&
    (item.source === '今日' || item.source === '定时'),
  ) || null
}

/** 今天这个条目是否已经尝试过（失败也算），定时任务据此不自动重试 */
export function hasDailyAttemptToday(kind: DailyKind, date = new Date()): boolean {
  return Boolean(latestDailyRecordFor(kind, date))
}

/** 今天的三个条目是否都已发布 */
export function allDailyKindsPublished(date = new Date()): boolean {
  const kinds: DailyKind[] = ['change', 'experience', 'micro']
  return kinds.every(kind => latestDailyRecordFor(kind, date)?.status === '已发布')
}