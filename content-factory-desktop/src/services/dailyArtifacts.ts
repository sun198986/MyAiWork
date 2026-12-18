import { dateKey } from './dailyPlan'
import type { DailyKind } from './dailyPlan'

export interface DailyArtifact {
  dateKey: string
  kind: DailyKind
  title: string
  content: string
  format: 'markdown' | 'plain'
}

const KEY = 'cf_daily_artifacts_v1'
const KINDS: DailyKind[] = ['change', 'experience', 'micro']

export function readDailyArtifacts(date = new Date()): Partial<Record<DailyKind, DailyArtifact>> {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return {}
    const today = dateKey(date)
    const result: Partial<Record<DailyKind, DailyArtifact>> = {}
    KINDS.forEach(kind => {
      const item = parsed[kind] as DailyArtifact | undefined
      if (
        item &&
        item.dateKey === today &&
        item.kind === kind &&
        typeof item.title === 'string' &&
        typeof item.content === 'string'
      ) {
        result[kind] = {
          dateKey: item.dateKey,
          kind,
          title: item.title,
          content: item.content,
          format: item.format === 'markdown' ? 'markdown' : 'plain',
        }
      }
    })
    return result
  } catch {
    return {}
  }
}

export function saveDailyArtifacts(items: Partial<Record<DailyKind, DailyArtifact>>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items))
  } catch {
    // 正文预览是增强功能，localStorage 写满时不影响主流程
  }
}