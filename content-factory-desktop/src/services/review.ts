import type { Article, ModelChoice } from '../types'
import { MODEL_MAP } from './generator'
import { buildLocalReview } from './localReview'

export type RiskLevel = '低' | '中' | '高'

export interface ReviewIssue {
  type: string
  level: RiskLevel
  detail: string
  fix: string
}

export interface ArticleReview {
  plagiarism: {
    risk: RiskLevel
    note: string
    suspects: string[]
  }
  legal: {
    risk: RiskLevel
    issues: ReviewIssue[]
  }
  facts: {
    risk: RiskLevel
    issues: ReviewIssue[]
  }
  publishable: boolean
  verdict: '可发表' | '修改后可发表' | '不建议发表'
  summary: string
  checklist: string[]
  checkedAt: string
  model: string
  /** ai = 大模型审核；local = 本地规则兜底 */
  source: 'ai' | 'local'
  warning?: string
}

const REVIEW_SYSTEM = `你是中国内容平台的资深审核编辑，熟悉《民法典》《广告法》《著作权法》《个人信息保护法》以及今日头条、微信公众号等平台的内容规范。
你只负责发布前预检，结论要保守、具体、可执行，不替代专业查重数据库和法务意见。`

function buildPrompt(article: Article): string {
  const content = article.content.slice(0, 12000)
  return `请对下面这篇文章做「发布前预检」，只输出一个 JSON 对象，不要输出任何其他文字或 Markdown 代码块。

【文章标题】${article.title}
【文章正文】
${content}

请检查以下四项：

1. 查重（文本特征预检）：是否存在逐字抄袭、洗稿、模板化套话、大段引用未标注。列出最多 5 条疑似高风险原句；没有则给空数组。你无法访问知网/维普等数据库，请在 note 中说明这只是文本预检。

2. 法律风险：重点核查——
- 名誉权/隐私权/肖像权：真实人物 + 未经证实的负面指控或私生活细节
- 著作权：大段引用他人作品未标注来源
- 广告法：绝对化用语（最、第一、100%、永久、绝对、国家级等）、虚假宣传、疗效保证
- 医疗、金融、投资建议：是否给出确定性结论或荐股/荐药
- 未成年人保护、个人信息泄露
逐条给出 type、level（高/中/低）、detail、fix。

3. 事实风险：无法核实的数据、时间、人物、机构、因果关系；逐条给出 type、level、detail、fix。

4. 可发表性：给出 publishable（true/false）、verdict（只能是「可发表」「修改后可发表」「不建议发表」）、summary（一句话结论）、checklist（发表前必须做的事，字符串数组）。

要求：法律和事实两项各最多 3 条，detail 与 fix 各不超过 60 字，checklist 最多 5 条。只输出 JSON，不要解释。

严格按以下 JSON 结构输出：
{"plagiarism":{"risk":"低|中|高","note":"...","suspects":["..."]},"legal":{"risk":"低|中|高","issues":[{"type":"...","level":"高|中|低","detail":"...","fix":"..."}]},"facts":{"risk":"低|中|高","issues":[]},"publishable":true,"verdict":"可发表|修改后可发表|不建议发表","summary":"...","checklist":["..."]}`
}

function toRisk(value: unknown, fallback: RiskLevel = '中'): RiskLevel {
  const s = String(value ?? '')
  if (s.includes('高')) return '高'
  if (s.includes('低')) return '低'
  if (s.includes('中')) return '中'
  return fallback
}

function toIssues(value: unknown): ReviewIssue[] {
  if (!Array.isArray(value)) return []
  return value
    .filter(item => item && typeof item === 'object')
    .map((item: any) => ({
      type: String(item.type || '未分类'),
      level: toRisk(item.level, '中'),
      detail: String(item.detail || ''),
      fix: String(item.fix || ''),
    }))
}

function normalizeReview(raw: any, model: string): ArticleReview {
  const verdicts = ['可发表', '修改后可发表', '不建议发表'] as const
  const verdict = verdicts.includes(raw?.verdict) ? raw.verdict : '修改后可发表'
  return {
    plagiarism: {
      risk: toRisk(raw?.plagiarism?.risk, '中'),
      note: String(raw?.plagiarism?.note || ''),
      suspects: Array.isArray(raw?.plagiarism?.suspects)
        ? raw.plagiarism.suspects.map((s: any) => String(s)).filter(Boolean).slice(0, 5)
        : [],
    },
    legal: {
      risk: toRisk(raw?.legal?.risk, '中'),
      issues: toIssues(raw?.legal?.issues),
    },
    facts: {
      risk: toRisk(raw?.facts?.risk, '中'),
      issues: toIssues(raw?.facts?.issues),
    },
    publishable: Boolean(raw?.publishable),
    verdict,
    summary: String(raw?.summary || ''),
    checklist: Array.isArray(raw?.checklist)
      ? raw.checklist.map((s: any) => String(s)).filter(Boolean).slice(0, 8)
      : [],
    checkedAt: new Date().toISOString(),
    model,
    source: 'ai',
  }
}

function buildMicroPrompt(title: string, content: string): string {
  return `这是一条今日头条「微头条」，不是长文章。内容偏日常生活分享，可能带 #话题# 标签。
请对它做「发布前预检」，只输出一个 JSON 对象，不要输出任何其他文字或 Markdown 代码块。

【话题/角度】${title || '日常分享'}
【微头条正文】
${content.slice(0, 3000)}

请检查以下四项：

1. 查重（文本特征预检）：是否存在逐字抄袭、洗稿、网上流传的段子/模板化金句、大段引用未标注。列出最多 5 条疑似高风险原句；没有则给空数组。你无法访问知网/维普等数据库，请在 note 中说明这只是文本预检。

2. 法律风险：重点核查——
- 名誉权/隐私权/肖像权：真实人物（同事、家人、路人、商家）的负面描述或私生活细节；单位、小区、车牌等可识别信息
- 著作权：大段引用歌词、段子、他人作品未标注
- 广告法：绝对化用语、虚假宣传、导流促销
- 医疗、金融、投资建议：确定性结论或荐药/荐股
- 未成年人隐私与个人信息泄露
逐条给出 type、level（高/中/低）、detail、fix。

3. 事实风险：无法核实的数据、时间、人物、机构、地点、价格、政策；把个人推测写成确定事实；编造“专家说/数据显示”等信源。日常感受和主观看法不算事实问题。逐条给出 type、level、detail、fix。

4. 可发表性：给出 publishable（true/false）、verdict（只能是「可发表」「修改后可发表」「不建议发表」）、summary（一句话结论）、checklist（发表前必须做的事，字符串数组）。

要求：法律和事实两项各最多 3 条，detail 与 fix 各不超过 60 字，checklist 最多 5 条。只输出 JSON，不要解释。

严格按以下 JSON 结构输出：
{"plagiarism":{"risk":"低|中|高","note":"...","suspects":["..."]},"legal":{"risk":"低|中|高","issues":[{"type":"...","level":"高|中|低","detail":"...","fix":"..."}]},"facts":{"risk":"低|中|高","issues":[]},"publishable":true,"verdict":"可发表|修改后可发表|不建议发表","summary":"...","checklist":["..."]}`
}

/**
 * 发布前预检：查重（文本特征）+ 法律风险 + 事实风险 + 可发表性。
 * AI 不可用时自动降级为本地规则预检。
 */
async function runReview(
  prompt: string,
  articleForLocal: Article,
  model: ModelChoice,
  apiKey: string,
): Promise<ArticleReview> {
  if (!articleForLocal.content?.trim()) throw new Error('内容为空')

  const localFallback = (reason: string) =>
    buildLocalReview(articleForLocal, `AI 审核暂不可用（${reason}），以下为本地规则预检结果。`)

  if (!apiKey) return localFallback('未配置网关 Token')

  const dsModel = MODEL_MAP[model]
  const payload = JSON.stringify({
    model: dsModel,
    messages: [
      { role: 'system', content: REVIEW_SYSTEM },
      { role: 'user', content: prompt },
    ],
    max_tokens: 2600,
    temperature: 0.2,
  })

  let lastError = '发布检查失败'
  for (let attempt = 0; attempt < 2; attempt++) {
    // 网关偶发挂起，单次最多等 25 秒，超时后走重试/本地兜底
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 25000)
    try {
      const response = await fetch('/api/llm/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        },
        body: payload,
        signal: controller.signal,
      })

      if (!response.ok) {
        const err = await response.json().catch(() => ({}))
        lastError = (err as any).error?.message || `HTTP ${response.status}`
        if (attempt === 0 && (response.status === 401 || response.status >= 500)) {
          await new Promise(resolve => setTimeout(resolve, 1500))
          continue
        }
        return localFallback(lastError)
      }

      const data = await response.json()
      const text: string = data.choices?.[0]?.message?.content || ''
      const start = text.indexOf('{')
      const end = text.lastIndexOf('}')
      if (start < 0 || end <= start) {
        lastError = '检查结果解析失败'
        if (attempt === 0) continue
        return localFallback(lastError)
      }

      try {
        const parsed = JSON.parse(text.slice(start, end + 1))
        return normalizeReview(parsed, dsModel)
      } catch {
        lastError = '检查结果解析失败'
        if (attempt === 0) continue
        return localFallback(lastError)
      }
    } catch (err: any) {
      lastError = err?.name === 'AbortError' ? '审核请求超时' : (err?.message || '网络异常')
      if (attempt === 0) {
        await new Promise(resolve => setTimeout(resolve, 1200))
        continue
      }
    } finally {
      clearTimeout(timer)
    }
  }

  return localFallback(lastError)
}

/** 文章发布前预检 */
export async function reviewArticle(
  article: Article,
  model: ModelChoice,
  apiKey: string,
): Promise<ArticleReview> {
  return runReview(buildPrompt(article), article, model, apiKey)
}

/** 微头条发布前预检：更关注真实人物隐私、网上段子/金句和编造的具体细节 */
export async function reviewMicroPost(
  input: { title?: string; content: string },
  model: ModelChoice,
  apiKey: string,
): Promise<ArticleReview> {
  const pseudoArticle: Article = {
    title: input.title || '日常微头条',
    content: input.content,
    style: '日常随记',
    topic: input.title || '日常微头条',
    source: '日常微头条',
    hotValue: 0,
    model: '',
    createdAt: new Date().toISOString(),
  }
  return runReview(buildMicroPrompt(input.title || '', input.content), pseudoArticle, model, apiKey)
}