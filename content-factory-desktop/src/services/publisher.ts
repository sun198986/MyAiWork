export type ToutiaoLoginStatus = 'idle' | 'waiting' | 'success' | 'error'

export interface PublishStatus {
  hasSession: boolean
  login: {
    status: ToutiaoLoginStatus
    message: string
  }
  lastPublish: {
    status: string
    message: string
    at: string | null
  }
  publishWindowOpen?: boolean
  sessionPath?: string
}

export interface PublishImage {
  path: string
  anchor: string
  anchorType?: 'heading' | 'paragraph'
  caption?: string
}

export interface PublishResult {
  ok: boolean
  filledTitle: boolean
  filledBody: boolean
  readyToConfirm?: boolean
  coverUploaded?: boolean
  coverError?: string
  imagesRequested?: number
  imagesInserted?: number
  imageErrors?: string[]
  message: string
  url: string
  screenshot?: string
}

export interface ConfirmPublishResult {
  ok: boolean
  published?: boolean
  message?: string
  error?: string
  url?: string
  screenshot?: string
}

export interface MicroPublishResult {
  ok: boolean
  filledBody: boolean
  readyToConfirm?: boolean
  message: string
  url: string
  screenshot?: string
  charCount?: number
}

async function request<T>(path: string, method: 'GET' | 'POST' = 'GET', body?: unknown): Promise<T> {
  const resp = await fetch(`/api/publish/toutiao/${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await resp.json().catch(() => ({}))
  if (!resp.ok) throw new Error((data as any)?.error || `请求失败（HTTP ${resp.status}）`)
  return data as T
}

export function getPublishStatus(): Promise<PublishStatus> {
  return request<PublishStatus>('status')
}

export function startToutiaoLogin(): Promise<PublishStatus> {
  return request<PublishStatus>('login', 'POST')
}

export function logoutToutiao(): Promise<PublishStatus> {
  return request<PublishStatus>('logout', 'POST')
}

export function publishToToutiao(
  title: string,
  content: string,
  coverPath?: string,
  images?: PublishImage[],
  activityTag?: string,
): Promise<PublishResult> {
  return request<PublishResult>('publish', 'POST', { title, content, coverPath, images, activityTag })
}

/** 打开微头条发布页并填入内容（不会点击发布） */
export function publishMicroPost(content: string, activityTag?: string): Promise<MicroPublishResult> {
  return request<MicroPublishResult>('micro', 'POST', { content, activityTag })
}

/** 用户在应用内确认后，代点头条的最终发布按钮（mode 防止文章/微头条窗口混用） */
export function confirmToutiaoPublish(mode: 'article' | 'micro' = 'article'): Promise<ConfirmPublishResult> {
  return request<ConfirmPublishResult>('confirm', 'POST', { mode })
}

/** 关闭头条发布窗口（放弃本次已填入的内容） */
export function closeToutiaoPublishWindow(): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>('close', 'POST')
}

/** 把 Markdown 转成适合粘贴进富文本编辑器的纯文本 */
export function markdownToPlain(markdown: string): string {
  return markdown
    .replace(/^#\s+.+\n?/, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`{1,3}([^`]+)`{1,3}/g, '$1')
    .replace(/^>\s?/gm, '')
    .replace(/^[-*_]{3,}\s*$/gm, '')
    .replace(/^[-*+]\s+/gm, '')
    .replace(/^\d+\.\s+/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}