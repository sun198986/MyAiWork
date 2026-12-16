import type { ModelChoice } from '../types'
import { MODEL_MAP } from './generator'

export interface CommentDraft {
  id: string
  text: string
}

export interface ExtractedPost {
  id: string
  author: string
  time: number
  content: string
  url: string
  /** 详情页的评论数、点赞数和热度；读取失败时为 0 */
  commentCount?: number
  likeCount?: number
  heat?: number
  /** 是否像一条提问，以及没有热度时的提问质量分 */
  isQuestion?: boolean
  questionScore?: number
}

export interface ExtractedArticle {
  title: string
  content: string
  url: string
  /** 话题聚合页（如「你问我答」）里的单条帖子，供用户选择 */
  posts?: ExtractedPost[]
}

export type CheckLevel = 'ok' | 'info' | 'warn' | 'block'

export interface CommentCheck {
  id: string
  label: string
  level: CheckLevel
  detail: string
}

export interface RelevanceResult {
  status: 'ok' | 'warn' | 'skip'
  reason: string
}

export interface PrepareResult {
  ok: boolean
  postId: string
  url: string
  message: string
  checks: CommentCheck[]
  /** 头条「评论」按钮是否已变亮；false 表示登录/账号权限可能有问题 */
  submitEnabled?: boolean | null
}

const LLM_ENDPOINT = '/api/llm/chat/completions'
const MAX_ARTICLE_CHARS = 6000

const SYSTEM_PROMPT = `你帮用户写今日头条文章评论。用户的口吻是大白话、实在话，像普通人看完文章随口说两句，不端着，不喊口号，也不说空话。

必须做到：
1. 先抓住文章里一个具体的东西：一个细节、一个变化、一个数字、一个场景、一句原话。评论要让人看出来确实读了这篇文章。
2. 每条 40-120 字，1-3 句，短句，口语。可以有一点个人判断或感受，但不要编造自己或家人朋友的经历；不要写“我妈/我爸/我朋友/我同事/我邻居”这种具体人物故事，也不要冒充当事人。要举例就用“很多老人”“不少人”“身边确实有这种情况”这类泛化说法。
3. 三条角度要不一样：一条说自己的感受，一条说文章里提到的现实问题，一条提一个具体的疑问或补充。不要三条一个意思。
4. 不要用这些词：综上所述、不得不说、值得深思、引人深思、令人感慨、时代缩影、折射出、彰显、赋能、底层逻辑、闭环、赛道、格局、情怀、岁月静好、正能量、yyds、绝绝子、家人们、谁懂啊。
5. 不要上价值、不要喊口号、不要结尾强行升华；不要写“希望”“呼吁”“让我们”。
6. 不要每句都“我觉得”；可以直接说事。
7. 只根据文章内容写，不编造新闻、数据、人物、机构。

输出严格 JSON 数组，不要代码块、不要解释：
[{"text":"第一条"},{"text":"第二条"},{"text":"第三条"}]`

function parseDrafts(raw: string): CommentDraft[] {
  const text = String(raw || '').trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/i, '')
    .trim()

  const start = text.indexOf('[')
  const end = text.lastIndexOf(']')
  if (start >= 0 && end > start) {
    try {
      const list = JSON.parse(text.slice(start, end + 1))
      if (Array.isArray(list)) {
        const drafts = list
          .map(item => String(typeof item === 'string' ? item : item?.text || '').trim())
          .filter(Boolean)
          .slice(0, 3)
          .map((value, index) => ({
            id: `comment-${Date.now()}-${index}`,
            text: value,
          }))
        if (drafts.length) return drafts
      }
    } catch {
      // 模型偶尔会在 JSON 前后加话，解析失败后再按行兜底
    }
  }

  return text
    .split('\n')
    .map(line => line.replace(/^\s*(?:[-*]|\d+[.、)])\s*/, '').replace(/^"|"$/g, '').trim())
    .filter(line => line.length >= 15)
    .slice(0, 3)
    .map((value, index) => ({
      id: `comment-${Date.now()}-${index}`,
      text: value,
    }))
}

export async function getLastCommentUrl(): Promise<string> {
  try {
    const resp = await fetch('/api/comment/last')
    const data = await resp.json().catch(() => ({}))
    return resp.ok ? String((data as any)?.url || '') : ''
  } catch {
    return ''
  }
}

export async function extractArticle(url: string): Promise<ExtractedArticle> {
  const resp = await fetch('/api/comment/extract', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  })
  const data = await resp.json().catch(() => ({}))
  if (!resp.ok) throw new Error((data as any)?.error || `读取文章失败（HTTP ${resp.status}）`)
  return data as ExtractedArticle
}

export async function checkCommentLocal(input: { url: string; text: string }): Promise<{
  postId: string
  postUrl: string
  checks: CommentCheck[]
}> {
  const resp = await fetch('/api/comment/check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const data = await resp.json().catch(() => ({}))
  if (!resp.ok) throw new Error((data as any)?.error || '检查失败')
  return data as { postId: string; postUrl: string; checks: CommentCheck[] }
}

export async function prepareComment(input: {
  url: string
  text: string
  title?: string
}): Promise<PrepareResult> {
  const resp = await fetch('/api/comment/prepare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...input, confirm: true }),
  })
  const data = await resp.json().catch(() => ({}))
  if (!resp.ok) {
    const err = new Error((data as any)?.error || '填入失败') as Error & {
      checks?: CommentCheck[]
      blocked?: boolean
      needConfirm?: boolean
    }
    err.checks = Array.isArray((data as any)?.checks) ? (data as any).checks : []
    err.blocked = Boolean((data as any)?.blocked)
    err.needConfirm = Boolean((data as any)?.needConfirm)
    throw err
  }
  return data as PrepareResult
}

const RELEVANCE_PROMPT = `你是评论审核助手。根据文章标题和正文，判断用户准备发的评论是否合适。

只判断两件事：
1. 评论是否和文章内容相关，有没有跑题。
2. 评论是不是纯空话套话，或者像广告、导流、拉人进群。

不要评价观点对错，不要改评论，不要额外解释。

输出严格 JSON，不要代码块：
{"level":"ok","reason":"不超过 30 字的说明"}
或
{"level":"warn","reason":"不超过 30 字的说明"}`

export async function checkCommentRelevance(
  input: { title?: string; content: string; text: string },
  model: ModelChoice,
  apiKey: string,
): Promise<RelevanceResult> {
  const content = String(input.content || '').trim()
  const text = String(input.text || '').trim()
  if (!apiKey || !content || !text) {
    return { status: 'skip', reason: '正文、评论或网关 Token 不全，跳过语义检查' }
  }

  const prompt = `文章标题：${input.title?.trim() || '（未提供）'}

文章正文：
${content.slice(0, 3000)}

用户准备发的评论：
${text}`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 20000)
  try {
    const response = await fetch(LLM_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: MODEL_MAP[model],
        messages: [
          { role: 'system', content: RELEVANCE_PROMPT },
          { role: 'user', content: prompt },
        ],
        max_tokens: 200,
        temperature: 0.2,
      }),
      signal: controller.signal,
    })
    if (!response.ok) return { status: 'skip', reason: `语义检查没跑成（HTTP ${response.status}）` }
    const data = await response.json()
    const raw: string = data.choices?.[0]?.message?.content || ''
    const start = raw.indexOf('{')
    const end = raw.lastIndexOf('}')
    if (start < 0 || end <= start) return { status: 'skip', reason: '语义检查返回格式异常，已跳过' }
    const parsed = JSON.parse(raw.slice(start, end + 1))
    const level = String(parsed?.level || '').toLowerCase()
    return {
      status: level === 'warn' ? 'warn' : 'ok',
      reason: String(parsed?.reason || (level === 'warn' ? '可能跑题或像空话' : '和正文相关')).slice(0, 60),
    }
  } catch {
    return { status: 'skip', reason: '语义检查没跑成，已跳过' }
  } finally {
    clearTimeout(timer)
  }
}

export async function generateCommentDrafts(
  input: { title?: string; content: string },
  model: ModelChoice,
  apiKey: string,
): Promise<{ drafts: CommentDraft[]; error?: string }> {
  if (!apiKey) return { drafts: [], error: '请先在设置里填写网关 Token' }
  const content = String(input.content || '').trim()
  if (!content) return { drafts: [], error: '请先粘贴文章正文' }

  const prompt = `文章标题：${input.title?.trim() || '（未提供）'}

文章正文：
${content.slice(0, MAX_ARTICLE_CHARS)}

请写 3 条评论草稿。`

  try {
    const response = await fetch(LLM_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: MODEL_MAP[model],
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: prompt },
        ],
        max_tokens: 1200,
        temperature: 0.85,
      }),
    })

    if (!response.ok) {
      const err = await response.json().catch(() => ({}))
      throw new Error((err as any).error?.message || `HTTP ${response.status}`)
    }

    const data = await response.json()
    const raw: string = data.choices?.[0]?.message?.content || ''
    const drafts = parseDrafts(raw)
    if (!drafts.length) throw new Error('AI 返回格式异常，请重试')
    return { drafts }
  } catch (err: any) {
    return { drafts: [], error: err?.message || '生成失败，请检查网关和网络' }
  }
}