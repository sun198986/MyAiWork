export interface WechatCoverImage {
  path: string
  url: string
  width: number
  height: number
}

export interface WechatCoverResult {
  wide: WechatCoverImage
  square: WechatCoverImage
  template: string
}

export interface WechatCoverInput {
  title: string
  digest?: string
  profileName?: string
  column?: string
  template?: string
}

export async function generateWechatCover(input: WechatCoverInput): Promise<WechatCoverResult> {
  const resp = await fetch('/api/wechat-cover/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const data = await resp.json().catch(() => ({}))
  if (!resp.ok) throw new Error((data as any)?.error || `公众号封面上生成失败（HTTP ${resp.status}）`)
  return data as WechatCoverResult
}