import type { ModelChoice } from '../types'
import { MODEL_MAP } from './generator'

const LLM_ENDPOINT = '/api/llm/chat/completions'

export interface WechatProfile {
  /** 公众号名称，会印在封面上 */
  name: string
  /** 账号定位，越具体越好 */
  positioning: string
  /** 目标读者 */
  audience: string
  /** 说话方式 */
  tone: string
  /** 固定栏目，用顿号或逗号分隔 */
  columns: string
  /** 每篇目标字数 */
  wordCount: number
}

export const DEFAULT_WECHAT_PROFILE: WechatProfile = {
  name: '两个人这件事',
  positioning: '情侣相处、吵架复盘、钱和家务、见家长与备婚',
  audience: '恋爱 1-5 年、25-35 岁的普通人，正在面对具体的关系问题',
  tone: '大白话、实在话，不端着，不劝分也不劝忍，不喊口号',
  columns: '吵架复盘、钱和家务、见家长、长期关系',
  wordCount: 1800,
}

export interface WechatTopic {
  id: string
  title: string
  column: string
  format: string
  angle: string
  hook: string
  reason: string
}

export interface WechatArticle {
  title: string
  digest: string
  content: string
  topicTitle: string
  column: string
  createdAt: string
  model: string
  usage?: {
    inputTokens: number
    outputTokens: number
  }
}

interface WechatGenerationResult<T> {
  data?: T
  error?: string
}

const TOPIC_SYSTEM = `你是微信公众号的选题编辑，服务一个个人情感类订阅号。
你的任务不是想“大道理”，而是找出读者生活里真实、具体、有争议但又值得好好说的一件事。

选题要求：
1. 具体到一件事、一个场景、一句话，不要“如何经营感情”“爱情的真谛”这种空题。
2. 标题 12-24 个字，像正常人说话，能让目标读者觉得“这说的就是我”。
3. 不标题党，不用“震惊”“必看”“所有人”“毁掉”这类词；不制造焦虑，不挑动男女对立。
4. 每个选题标明固定栏目、文章类型（故事型/清单型/问答型/复盘型）、一句话角度、开头钩子、为什么值得写。
5. 不编造新闻、数据、人物和机构；不确定的内容不要写进选题。
6. 开头钩子用“很多人”“不少情侣”“你可能也遇到过”这类泛化场景，不要编造具体的第一人称经历、对话、时间地点。
7. 只输出 JSON，不要代码块，不要解释。`

const ARTICLE_SYSTEM = `你是一个微信公众号作者，写情感和关系类长文。你的读者是普通人，不是情感专家。

写作要求：
1. 标题 12-24 个字，具体、有信息量，不标题党。第一行用 "# 标题" 输出。
2. 第二行用 "> 摘要" 输出 40-80 字的公众号摘要，只写这篇在聊什么，不要喊口号。
3. 开头 100 字内进入具体场景或问题，不要从“随着社会发展”这类大背景写起。
4. 正文 3-5 个小标题，每个小标题下 300-500 字；段落短，2-4 行一段。
5. 需要画面感时，写具体细节、动作或泛化对话；但不要编造“我朋友/我同事/我妈/我亲戚”的完整故事，也不要用“我”虚构具体的时间、地点、对话和事件。第一人称只写普遍感受或观察，举例用“很多人”“不少情侣”“后台收到过一类留言”这种泛化说法。
6. 观点要实在：不劝分、不劝忍、不站队；每节最后尽量给一个能马上用的一句话或一个动作。
7. 结尾用一句大白话收住，不喊口号、不强行升华、不写“希望大家都”。
8. 不用表格、代码块、图片占位符、外部链接。
9. 禁止使用这些词：综上所述、不得不说、值得深思、引人深思、令人感慨、时代缩影、折射出、彰显、赋能、底层逻辑、闭环、赛道、格局、情怀、岁月静好、正能量、yyds、绝绝子、家人们、谁懂啊。
10. 只根据给定选题写，不编造新闻、数据、人物、机构。`

const TOPIC_PROMPT = (profile: WechatProfile, reference: string, count: number) => `账号信息：
- 公众号名称：${profile.name || '未命名'}
- 定位：${profile.positioning || '情感与关系'}
- 目标读者：${profile.audience || '普通人'}
- 说话方式：${profile.tone || '大白话、实在话'}
- 固定栏目：${profile.columns || '关系观察'}
- 每篇目标字数：${profile.wordCount || 1800}

${reference.trim() ? `可参考的近期热点或读者问题（只借题，不要硬蹭，不要照搬）：\n${reference.trim()}\n` : ''}
请给出 ${count} 个适合写成公众号长文的选题。按下面的 JSON 输出：
{"topics":[{"title":"标题","column":"栏目","format":"故事型|清单型|问答型|复盘型","angle":"一句话角度","hook":"开头钩子","reason":"为什么值得写"}]}`

const ARTICLE_PROMPT = (topic: WechatTopic, profile: WechatProfile) => `账号信息：
- 公众号名称：${profile.name || '未命名'}
- 定位：${profile.positioning || '情感与关系'}
- 目标读者：${profile.audience || '普通人'}
- 说话方式：${profile.tone || '大白话、实在话'}
- 固定栏目：${profile.columns || '关系观察'}
- 目标字数：${profile.wordCount || 1800}

本次选题：
- 标题方向：${topic.title}
- 栏目：${topic.column || '关系观察'}
- 文章类型：${topic.format || '故事型'}
- 角度：${topic.angle || ''}
- 开头钩子：${topic.hook || ''}

请写一篇完整的公众号文章。标题可以在这个方向上再打磨，但不要跑题。`

function parseJsonObject(raw: string): any {
  const text = String(raw || '').trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/i, '')
    .trim()
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    return JSON.parse(text.slice(start, end + 1))
  } catch {
    return null
  }
}

function text(value: unknown, max = 120): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
}

function normalizeTopics(raw: any): WechatTopic[] {
  const list = Array.isArray(raw?.topics) ? raw.topics : (Array.isArray(raw) ? raw : [])
  const seen = new Set<string>()
  return list
    .map((item: any, index: number) => {
      const title = text(item?.title, 40)
      if (!title || seen.has(title)) return null
      seen.add(title)
      return {
        id: `wechat-topic-${Date.now()}-${index}`,
        title,
        column: text(item?.column, 20) || '关系观察',
        format: text(item?.format, 20) || '故事型',
        angle: text(item?.angle, 100),
        hook: text(item?.hook, 120),
        reason: text(item?.reason, 100),
      }
    })
    .filter(Boolean)
    .slice(0, 8) as WechatTopic[]
}

function normalizeArticle(raw: string, topic: WechatTopic, profile: WechatProfile, model: string): WechatArticle | null {
  let body = String(raw || '').trim()
  if (!body) return null

  let title = topic.title
  const titleMatch = body.match(/^\s*#\s+(.+?)\s*(?:\n|$)/)
  if (titleMatch) {
    title = titleMatch[1].trim()
    body = body.slice(titleMatch[0].length).trim()
  }

  let digest = ''
  const digestMatch = body.match(/^\s*>\s*(.+?)\s*(?:\n|$)/)
  if (digestMatch) {
    digest = digestMatch[1].replace(/^摘要[:：]\s*/, '').trim()
    body = body.slice(digestMatch[0].length).trim()
  }

  // 模型偶尔会把标题重复写进正文开头，去掉
  if (body.startsWith(`# ${title}`)) {
    body = body.slice(`# ${title}`.length).trim()
  }

  if (body.length < 200) return null
  if (!digest) {
    const plain = body.replace(/[#>*_`\-]/g, '').replace(/\s+/g, ' ').trim()
    digest = plain.slice(0, 70)
  }

  return {
    title: title.slice(0, 64),
    digest: digest.slice(0, 120),
    content: body,
    topicTitle: topic.title,
    column: topic.column || profile.columns.split(/[、,，]/)[0]?.trim() || '关系观察',
    createdAt: new Date().toISOString(),
    model,
  }
}

async function callModel(
  messages: Array<{ role: string; content: string }>,
  model: ModelChoice,
  apiKey: string,
  maxTokens: number,
  temperature: number,
  timeoutMs: number,
): Promise<{ raw: string; usage?: { inputTokens: number; outputTokens: number } }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(LLM_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: MODEL_MAP[model],
        messages,
        max_tokens: maxTokens,
        temperature,
      }),
      signal: controller.signal,
    })
    if (!response.ok) {
      const err = await response.json().catch(() => ({}))
      throw new Error((err as any)?.error?.message || `HTTP ${response.status}`)
    }
    const data = await response.json()
    return {
      raw: data.choices?.[0]?.message?.content || '',
      usage: {
        inputTokens: data.usage?.prompt_tokens || 0,
        outputTokens: data.usage?.completion_tokens || 0,
      },
    }
  } finally {
    clearTimeout(timer)
  }
}

export async function generateWechatTopics(
  input: { profile: WechatProfile; reference?: string; count?: number },
  model: ModelChoice,
  apiKey: string,
): Promise<WechatGenerationResult<WechatTopic[]>> {
  if (!apiKey) return { error: '请先在设置里填写网关 Token' }
  const count = Math.min(10, Math.max(3, input.count || 8))
  try {
    const { raw } = await callModel(
      [
        { role: 'system', content: TOPIC_SYSTEM },
        { role: 'user', content: TOPIC_PROMPT(input.profile, input.reference || '', count) },
      ],
      model,
      apiKey,
      2600,
      0.9,
      60000,
    )
    const topics = normalizeTopics(parseJsonObject(raw))
    if (!topics.length) return { error: 'AI 返回的选题格式不对，请重试' }
    return { data: topics }
  } catch (err: any) {
    return { error: err?.name === 'AbortError' ? '选题生成超时，请重试' : (err?.message || '选题生成失败') }
  }
}

export async function generateWechatArticle(
  topic: WechatTopic,
  profile: WechatProfile,
  model: ModelChoice,
  apiKey: string,
): Promise<WechatGenerationResult<WechatArticle>> {
  if (!apiKey) return { error: '请先在设置里填写网关 Token' }
  try {
    const { raw, usage } = await callModel(
      [
        { role: 'system', content: ARTICLE_SYSTEM },
        { role: 'user', content: ARTICLE_PROMPT(topic, profile) },
      ],
      model,
      apiKey,
      8192,
      0.75,
      120000,
    )
    const article = normalizeArticle(raw, topic, profile, MODEL_MAP[model])
    if (!article) return { error: 'AI 返回的正文太短或格式不对，请重试' }
    return { data: { ...article, usage } }
  } catch (err: any) {
    return { error: err?.name === 'AbortError' ? '写稿超时，请重试' : (err?.message || '写稿失败，请检查网关和网络') }
  }
}

export function countWechatWords(content: string): number {
  return String(content || '').replace(/\s+/g, '').length
}