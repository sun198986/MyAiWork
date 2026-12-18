import { dateKey } from './dailyPlan'

export type DailyTimelineTone = 'info' | 'success' | 'warning' | 'error'

export interface DailyTimelineEvent {
  id: string
  at: string
  dateKey: string
  tone: DailyTimelineTone
  title: string
  detail?: string
}

const KEY = 'cf_daily_timeline_v1'
const MAX_EVENTS = 100

export function readDailyTimeline(date = new Date()): DailyTimelineEvent[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const today = dateKey(date)
    return parsed
      .filter((item): item is DailyTimelineEvent => Boolean(
        item &&
        typeof item.id === 'string' &&
        typeof item.at === 'string' &&
        item.dateKey === today &&
        typeof item.title === 'string' &&
        (item.tone === 'info' || item.tone === 'success' || item.tone === 'warning' || item.tone === 'error'),
      ))
      .sort((a, b) => a.at.localeCompare(b.at))
      .slice(-MAX_EVENTS)
  } catch {
    return []
  }
}

export function saveDailyTimeline(events: DailyTimelineEvent[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(events.slice(-MAX_EVENTS)))
  } catch {
    // 时间线是辅助信息，localStorage 写满时不影响主流程
  }
}