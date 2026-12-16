import { dateKey } from './dailyPlan'

export interface DailySchedule {
  enabled: boolean
  /** 本地时间 HH:mm */
  time: string
  /** 最近一次「定时任务」尝试的本地日期，防止同一天重复触发 */
  lastAttemptDate: string
}

const KEY = 'cf_daily_schedule_v1'
const DEFAULT_SCHEDULE: DailySchedule = {
  enabled: false,
  time: '20:00',
  lastAttemptDate: '',
}

function validTime(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}

export function readDailySchedule(): DailySchedule {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...DEFAULT_SCHEDULE }
    const parsed = JSON.parse(raw) as Partial<DailySchedule>
    return {
      enabled: parsed.enabled === true,
      time: validTime(parsed.time) ? parsed.time : DEFAULT_SCHEDULE.time,
      lastAttemptDate: typeof parsed.lastAttemptDate === 'string' ? parsed.lastAttemptDate : '',
    }
  } catch {
    return { ...DEFAULT_SCHEDULE }
  }
}

export function saveDailySchedule(schedule: DailySchedule) {
  try {
    localStorage.setItem(KEY, JSON.stringify(schedule))
  } catch {}
}

/** 到点后当天任意时间都算 due，用于「错过当天补发」 */
export function isDailyScheduleDue(
  schedule: DailySchedule,
  now = new Date(),
  autoPublish = false,
): boolean {
  if (!schedule.enabled || !autoPublish) return false
  if (schedule.lastAttemptDate === dateKey(now)) return false
  if (!validTime(schedule.time)) return false
  const [hour, minute] = schedule.time.split(':').map(Number)
  const due = new Date(now)
  due.setHours(hour, minute, 0, 0)
  return now.getTime() >= due.getTime()
}