import type { ModelChoice } from '../types'
import type { VideoPlan } from './video'

export interface ScriptVersion {
  id: string
  title: string
  content: string
  note: string
  createdAt: string
}

export interface ScriptProject {
  id: string
  title: string
  topic: string
  genre: string
  duration: string
  content: string
  createdAt: string
  updatedAt: string
  versions: ScriptVersion[]
}

export interface ScriptDraftResult {
  title: string
  content: string
  notes: string[]
}

export interface ScriptPolishResult {
  title: string
  content: string
  changes: string[]
}

const SCRIPTS_KEY = 'cf_scripts_v1'
const ACTIVE_KEY = 'cf_script_active'
const CURRENT_KEY = 'cf_script_current'

async function readJson(resp: Response) {
  const text = await resp.text()
  let data: any = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    // ignore non-JSON body
  }
  if (!resp.ok) {
    throw new Error(data?.error?.message || data?.error || `请求失败（HTTP ${resp.status}）`)
  }
  if (!data) throw new Error('接口没有返回数据')
  return data
}

export function loadScriptProjects(): ScriptProject[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SCRIPTS_KEY) || '[]')
    if (!Array.isArray(raw)) return []
    return raw.filter(item => item && typeof item.id === 'string' && typeof item.content === 'string')
  } catch {
    return []
  }
}

export function saveScriptProjects(projects: ScriptProject[]) {
  const list = projects.slice(0, 50).map(item => ({
    ...item,
    versions: (item.versions || []).slice(0, 12),
  }))
  try {
    localStorage.setItem(SCRIPTS_KEY, JSON.stringify(list))
  } catch {
    // 剧本正文和历史版本可能撑爆 localStorage；先保留当前项目，清掉旧项目的版本再试
    try {
      localStorage.setItem(SCRIPTS_KEY, JSON.stringify(list.map((item, index) => ({
        ...item,
        versions: index === 0 ? item.versions.slice(0, 2) : [],
      }))))
    } catch {
      console.warn('[剧本] 本机存储空间不足，草稿没有完整保存')
    }
  }
}

export function loadActiveScriptId(): string {
  return localStorage.getItem(ACTIVE_KEY) || ''
}

export function saveActiveScriptId(id: string) {
  if (id) localStorage.setItem(ACTIVE_KEY, id)
  else localStorage.removeItem(ACTIVE_KEY)
}

/** 视频页读取的“当前剧本”，只存一份，跟随最近编辑 */
export function saveCurrentScript(script: { title: string; content: string } | null) {
  try {
    if (!script || !script.content.trim()) {
      localStorage.removeItem(CURRENT_KEY)
      return
    }
    localStorage.setItem(CURRENT_KEY, JSON.stringify({
      title: script.title,
      content: script.content,
      updatedAt: new Date().toISOString(),
    }))
  } catch {
    console.warn('[剧本] 当前剧本写入本机存储失败')
  }
}

export function readCurrentScript(): { title: string; content: string } | null {
  try {
    const raw = JSON.parse(localStorage.getItem(CURRENT_KEY) || 'null')
    if (!raw || typeof raw.content !== 'string' || !raw.content.trim()) return null
    return { title: String(raw.title || ''), content: raw.content }
  } catch {
    return null
  }
}

export async function draftScript(input: {
  topic: string
  genre: string
  duration: string
  model: ModelChoice
  apiKey: string
}): Promise<ScriptDraftResult> {
  const resp = await fetch('/api/script/draft', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  return readJson(resp)
}

export async function polishScript(input: {
  title: string
  content: string
  suggestion: string
  model: ModelChoice
  apiKey: string
}): Promise<ScriptPolishResult> {
  const resp = await fetch('/api/script/polish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  return readJson(resp)
}

export async function planVideoFromScript(input: {
  title: string
  script: string
  sceneCount: number
  model: ModelChoice
  apiKey: string
  characterId?: string
}): Promise<VideoPlan> {
  const resp = await fetch('/api/video/plan-from-script', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  return readJson(resp)
}