import { dateKey } from './dailyPlan'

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
  title: string
  status: PublishRecordStatus
  source: PublishRecordSource
  note?: string
}

export interface NewPublishRecord {
  platform: PublishPlatform
  kind: '文章' | '微头条'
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
): boolean {
  const today = dateKey(date)
  const records = readPublishRecords()
  const index = records.findIndex(item =>
    item.dateKey === today &&
    (item.source === '今日' || item.source === '定时') &&
    item.status === '待确认',
  )
  if (index < 0) return false
  records[index] = { ...records[index], status, note }
  writePublishRecords(records)
  return true
}

/** 今天是否已经有今日任务填入发布页或发布成功，用于定时任务防重复 */
export function hasDailyRecordToday(date = new Date()): boolean {
  const today = dateKey(date)
  return readPublishRecords().some(item =>
    item.dateKey === today &&
    (item.source === '今日' || item.source === '定时') &&
    (item.status === '待确认' || item.status === '已发布'),
  )
}