export type DocumentKind =
  | 'scripts'
  | 'articles'
  | 'wechat'
  | 'micro-posts'
  | 'comments'
  | 'video-plans'

export interface ArchiveDocumentInput {
  kind: DocumentKind
  id?: string
  title: string
  content: string
  ext?: 'md' | 'txt' | 'json' | 'html' | 'csv'
  meta?: Record<string, string | number | boolean | null | undefined>
}

export interface ArchiveDocumentResult {
  ok: boolean
  path?: string
  error?: string
}

/**
 * 把文档写入仓库内的 workspace/documents/。
 * 归档失败只记录日志，不阻断创作流程；下次编辑会再次尝试。
 */
export async function archiveDocument(input: ArchiveDocumentInput): Promise<ArchiveDocumentResult> {
  if (!input.content.trim()) return { ok: false, error: '文档内容为空' }
  try {
    const resp = await fetch('/api/documents/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    const text = await resp.text()
    let data: any = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      // 非 JSON 时下面统一报错
    }
    if (!resp.ok) {
      throw new Error(data?.error?.message || data?.error || `归档失败（HTTP ${resp.status}）`)
    }
    return { ok: true, path: data?.path }
  } catch (err) {
    const error = (err as any)?.message || '归档失败'
    console.warn('[文档归档]', error)
    return { ok: false, error }
  }
}