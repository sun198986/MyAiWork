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
  /** 我的性格、脾气和日常说话习惯，越具体越像本人 */
  personality: string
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
  personality: '过日子的人，说话直接、简短，不爱绕弯子，也不装专家。遇到事习惯先看实际情况，偶尔自嘲；跟熟人聊天想到哪说到哪，不爱讲大道理。',
  columns: '吵架复盘、钱和家务、见家长、长期关系',
  wordCount: 1500,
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

const personalityOf = (profile: WechatProfile) =>
  String(profile.personality || '').trim() || DEFAULT_WECHAT_PROFILE.personality

const TOPIC_SYSTEM = (profile: WechatProfile) => `你是个人公众号的选题编辑，服务一个把日子写成文章的普通人，不是情感机构。
这个人的性格和说话习惯：${personalityOf(profile)}

选题要求：
1. 选题要从这个人的日子里长出来：具体到一件事、一句话、一个场景，比如交房租、做饭、走亲戚、跟伴侣算账、被家里催问。不要“如何经营感情”“爱情的真谛”这种空题。
2. 标题 12-24 个字，像这个人随口说的一句话，不用“震惊”“必看”“所有人”“毁掉”这类词；不制造焦虑，不挑动男女对立。
3. 开头钩子用第一人称的日常片段，比如“上周交房租的时候，我们俩又沉默了”“我妈在电话里问了一句，我半天没接上话”。不要用“很多人”“不少情侣”“你可能也遇到过”这种泛化开头。
4. 可以写普通人的日常经历和感受，但不要编造新闻、数据、专家、机构、真实姓名或具体单位；不确定的事不写。
5. 每个选题标明固定栏目、文章类型（故事型/清单型/问答型/复盘型）、一句话角度、开头钩子、为什么值得写。
6. 角度要有自己的偏好和脾气，别写成“双方都有道理”的万金油。
7. 只输出 JSON，不要代码块，不要解释。`

const ARTICLE_SYSTEM = (profile: WechatProfile) => `你是一个个人公众号作者，写自己的日子和关系里的真事，不是情感专栏，也不是专家答疑。
你的性格和说话习惯：${personalityOf(profile)}
说话方式：${profile.tone || '大白话、实在话'}

写作要求：
1. 全程第一人称“我”，像跟熟人坐在饭桌边聊天：短句、口语，可以停顿、自问自答，可以用“说白了”“我当时还没反应过来”“现在想想”这类话。
2. 标题 12-24 个字，像随口说出的一句话，不标题党。第一行用 "# 标题" 输出。
3. 第二行用 "> 摘要" 输出 40-80 字，用大白话说这篇在聊什么，不喊口号。
4. 开头 80 字内进入一个具体的生活片段：一个动作、一句话、一个场景。不要从大道理、时代背景写起。
5. 正文 3-4 段，每段一个口语化的小标题；每段 250-450 字，段落 1-4 行。不要为了字数注水，写不透的地方宁可停住。
6. 每段都要有“实”的东西：当时在做什么、谁说了什么（可转述，不写真实姓名或单位）、花了多少钱、什么反应、后来怎么处理。没有具体细节就不要硬编。
7. 写“我”的日常经历和感受，要像普通人过日子：买菜、做饭、通勤、房租、家务、见家长、吵架、和好。不要编造新闻、数据、专家、机构、具体真实人物，也不要把网上的段子当成自己的经历。
8. 观点从事情里长出来，不要每段都总结升华。不劝分、不劝忍、不站队，但可以有自己的偏好，并说清楚“这是我自己的看法”。
9. 结尾停在一件具体的事、一句话或一个动作上，不写“希望大家都”“愿我们都能”。
10. 用词、脾气、幽默感都要像上面这个性格的人；不要写成客服、情感导师或公众号模板。
11. 不用表格、代码块、图片占位符、外部链接。
12. 禁止使用这些词：综上所述、不得不说、值得深思、引人深思、令人感慨、时代缩影、折射出、彰显、赋能、底层逻辑、闭环、赛道、格局、情怀、岁月静好、正能量、yyds、绝绝子、家人们、谁懂啊。
13. 只根据给定选题写，不确定的事实不要写。`

const TOPIC_PROMPT = (profile: WechatProfile, reference: string, count: number) => `账号信息：
- 公众号名称：${profile.name || '未命名'}
- 定位：${profile.positioning || '情感与关系'}
- 目标读者：${profile.audience || '普通人'}
- 说话方式：${profile.tone || '大白话、实在话'}
- 我的性格和日常说话习惯：${personalityOf(profile)}
- 固定栏目：${profile.columns || '关系观察'}
- 每篇目标字数：${profile.wordCount || 1500}

${reference.trim() ? `可参考的近期热点或读者问题（只借题，不要硬蹭，不要照搬）：\n${reference.trim()}\n` : ''}
请给出 ${count} 个适合写成公众号文章的选题，要像从我的日子里长出来的，不要泛泛的情感话题。按下面的 JSON 输出：
{"topics":[{"title":"标题","column":"栏目","format":"故事型|清单型|问答型|复盘型","angle":"一句话角度","hook":"开头钩子","reason":"为什么值得写"}]}`

const ARTICLE_PROMPT = (topic: WechatTopic, profile: WechatProfile) => `账号信息：
- 公众号名称：${profile.name || '未命名'}
- 定位：${profile.positioning || '情感与关系'}
- 目标读者：${profile.audience || '普通人'}
- 说话方式：${profile.tone || '大白话、实在话'}
- 我的性格和日常说话习惯：${personalityOf(profile)}
- 固定栏目：${profile.columns || '关系观察'}
- 目标字数：${profile.wordCount || 1500}（允许上下浮动 20%，写不到也没关系，宁短勿空）

本次选题：
- 标题方向：${topic.title}
- 栏目：${topic.column || '关系观察'}
- 文章类型：${topic.format || '故事型'}
- 角度：${topic.angle || ''}
- 开头钩子：${topic.hook || ''}

请写一篇完整的公众号文章。标题可以在这个方向上再打磨，但不要跑题。
按我的性格，像跟熟人聊家常一样写：多用短句和口语，每段都要有具体发生的事，不要写成情感专栏，也不要用空话凑字数。`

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
        { role: 'system', content: TOPIC_SYSTEM(input.profile) },
        { role: 'user', content: TOPIC_PROMPT(input.profile, input.reference || '', count) },
      ],
      model,
      apiKey,
      8000,
      0.9,
      120000,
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
        { role: 'system', content: ARTICLE_SYSTEM(profile) },
        { role: 'user', content: ARTICLE_PROMPT(topic, profile) },
      ],
      model,
      apiKey,
      20000,
      0.85,
      180000,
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