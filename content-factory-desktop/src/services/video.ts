import type { ModelChoice } from '../types'

export interface VideoScene {
  id: string
  title: string
  narration: string
  caption: string
  visualPrompt: string
  duration: number
  status?: 'pending' | 'audio' | 'video' | 'done' | 'failed'
  progress?: number
  videoUrl?: string | null
  audioUrl?: string | null
  error?: string | null
}

export interface VideoPlan {
  title: string
  summary: string
  tone: string
  scenes: VideoScene[]
}

export interface VideoJob {
  id: string
  title: string
  characterId?: string | null
  characterName?: string
  status: 'queued' | 'running' | 'composing' | 'done' | 'failed' | 'cancelled'
  step: string
  progress: number
  aiLabel: boolean
  scenes: VideoScene[]
  finalUrl: string | null
  error: string | null
  warning: string | null
  createdAt: string
  updatedAt: string
}

async function readJson(resp: Response) {
  const text = await resp.text()
  let data: any = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    // non-JSON error body
  }
  if (!resp.ok) {
    throw new Error(data?.error?.message || data?.error || `请求失败（HTTP ${resp.status}）`)
  }
  if (!data) throw new Error('接口没有返回数据')
  return data
}

export async function planVideo(input: {
  topic: string
  tone: string
  sceneCount: number
  model: ModelChoice
  apiKey: string
  characterId?: string
}): Promise<VideoPlan> {
  const resp = await fetch('/api/video/plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  return readJson(resp)
}

export async function createVideoJob(input: {
  title: string
  scenes: VideoScene[]
  aiLabel?: boolean
  characterId?: string
}): Promise<VideoJob> {
  const resp = await fetch('/api/video/jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  return readJson(resp)
}

export async function listVideoJobs(): Promise<VideoJob[]> {
  const resp = await fetch('/api/video/jobs', { cache: 'no-store' })
  return readJson(resp)
}

export async function getVideoJob(id: string): Promise<VideoJob> {
  const resp = await fetch(`/api/video/jobs/${encodeURIComponent(id)}`, { cache: 'no-store' })
  return readJson(resp)
}

export async function cancelVideoJob(id: string): Promise<VideoJob> {
  const resp = await fetch(`/api/video/jobs/${encodeURIComponent(id)}/cancel`, { method: 'POST' })
  return readJson(resp)
}