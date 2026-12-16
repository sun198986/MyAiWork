import type { CoverTemplate } from './cover'

export type ArticleImageAnchorType = 'heading' | 'paragraph'

export interface ArticleImage {
  path: string
  url: string
  /** 发布时在正文中定位插入点的文本 */
  anchor: string
  anchorType: ArticleImageAnchorType
  heading: string
  summary: string
  caption: string
  /** 底图来源：AI 写实底图 / 本地 SVG 插画 / 模板装饰 */
  imageSource?: 'ai' | 'svg' | 'template'
  index: number
  template: string
  width: number
  height: number
}

export interface ArticleImagesResult {
  template: string
  images: ArticleImage[]
}

export interface ArticleImagesInput {
  title: string
  content: string
  template?: CoverTemplate
  city?: string
  style?: string
}

export async function generateArticleImages(input: ArticleImagesInput): Promise<ArticleImagesResult> {
  const resp = await fetch('/api/article-images/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const data = await resp.json().catch(() => ({}))
  if (!resp.ok) throw new Error((data as any)?.error || `配图生成失败（HTTP ${resp.status}）`)
  return data as ArticleImagesResult
}