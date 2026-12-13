export type CoverTemplate = 'auto' | 'news' | 'tech' | 'life' | 'ent'
export type ResolvedCoverTemplate = Exclude<CoverTemplate, 'auto'>

export interface CoverResult {
  path: string
  url: string
  template: ResolvedCoverTemplate
  width: number
  height: number
}

export interface CoverInput {
  title: string
  template?: CoverTemplate
  city?: string
  style?: string
  kicker?: string
  tag?: string
}

export async function generateCover(input: CoverInput): Promise<CoverResult> {
  const resp = await fetch('/api/cover/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const data = await resp.json().catch(() => ({}))
  if (!resp.ok) throw new Error((data as any)?.error || `封面生成失败（HTTP ${resp.status}）`)
  return data as CoverResult
}