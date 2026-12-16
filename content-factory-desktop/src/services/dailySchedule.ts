import type { DailyKind } from './dailyPlan'

export interface DailyScheduleTimes {
  change: string
  experience: string
  micro: string
}

export interface DailySchedule {
  enabled: boolean
  times: DailyScheduleTimes
}

const KEY = 'cf_daily_schedule_v2'

export const DEFAULT_DAILY_TIMES: DailyScheduleTimes = {
  change: '20:00',
  experience: '21:00',
  micro: '22:00',
}

const DEFAULT_SCHEDULE: DailySchedule = {
  enabled: false,
  times: { ...DEFAULT_DAILY_TIMES },
}

function validTime(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}

export function readDailySchedule(): DailySchedule {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...DEFAULT_SCHEDULE, times: { ...DEFAULT_DAILY_TIMES } }
    const parsed = JSON.parse(raw) as Partial<DailySchedule>
    const times: Partial<DailyScheduleTimes> = parsed.times || {}
    return {
      enabled: parsed.enabled === true,
      times: {
        change: validTime(times.change) ? times.change : DEFAULT_DAILY_TIMES.change,
        experience: validTime(times.experience) ? times.experience : DEFAULT_DAILY_TIMES.experience,
        micro: validTime(times.micro) ? times.micro : DEFAULT_DAILY_TIMES.micro,
      },
    }
  } catch {
    return { ...DEFAULT_SCHEDULE, times: { ...DEFAULT_DAILY_TIMES } }
  }
}

export function saveDailySchedule(schedule: DailySchedule) {
  try {
    localStorage.setItem(KEY, JSON.stringify(schedule))
  } catch {}
}

/** 到点后当天任意时间都算 due，用于「错过当天补发」 */
export function isDailyKindDue(schedule: DailySchedule, kind: DailyKind, now = new Date()): boolean {
  if (!schedule.enabled) return false
  const time = schedule.times[kind]
  if (!validTime(time)) return false
  const [hour, minute] = time.split(':').map(Number)
  const due = new Date(now)
  due.setHours(hour, minute, 0, 0)
  return now.getTime() >= due.getTime()
}