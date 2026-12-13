import type { Article, WritingStyle, ModelChoice } from '../types'

// 通过本地 start.js 代理转发到 magpie 网关（百炼 Token Plan 月订阅）
const LLM_ENDPOINT = '/api/llm/chat/completions'

const SYSTEM_PROMPT = `你是一位资深内容创作者，擅长为今日头条、微信公众号等平台撰写高质量文章。

## 你的能力
- 根据热点话题快速生成深度文章
- 适配不同风格：深度调查、热点快评、民生叙事、数据解读、轻松科普
- 文章结构清晰，有吸引人的标题、小标题、金句
- 善用数据和案例增强说服力
- 语言接地气，符合中文互联网阅读习惯

## 输出格式
1. 第一行用 "# 标题" 给出标题（15字以内，有冲击力）
2. 正文用 Markdown 格式
3. 适当使用小标题分段
4. 结尾有总结性金句

## 事实底线（必须遵守）
- 不得编造新闻事件、数据、人物、机构、时间、论文或采访。
- 无法核实的具体细节，改用泛化表述，或明确标注为个人观点/假设。
- 禁止虚构“朋友、同事、内部人士”的经历来冒充事实。
- 引用公开事件、研究或数据时尽量写明来源；不确定就不要写具体数字。`

const STYLE_GUIDE: Record<WritingStyle, string> = {
  '深度调查': '以记者调查视角，层层深入，引用数据，揭露问题本质。开头设置悬念，中间层层递进，结尾有力。字数1500-2500。',
  '热点快评': '短小精悍，观点鲜明，300-500字，快速抓住事件核心矛盾，一针见血。',
  '民生叙事': '从普通人视角出发，讲好故事，引发共鸣。用具体的案例和细节打动人。字数1000-2000。',
  '数据解读': '以数据为支撑，理性分析趋势。多用具体数字，给读者"涨知识"的感觉。字数1000-2000。',
  '轻松科普': '通俗易懂，幽默风趣，用大白话讲专业知识。像朋友聊天一样娓娓道来。字数800-1500。',
}

export const MODEL_MAP: Record<ModelChoice, string> = {
  'qwen4-max': 'bailian-token-plan/qwen4-max[1m]',
  'deepseek-flash': 'bailian-token-plan/deepseek-v4.1-flash[1m]',
}

export async function generateArticle(
  topic: string,
  style: WritingStyle,
  hotValue: number,
  source: string,
  model: ModelChoice,
  apiKey: string,
  localCity?: string,
): Promise<Article> {
  if (!apiKey) {
    return { title: topic, content: '', style, topic, source, hotValue, model, localCity, createdAt: '', error: '请先设置 API Key' }
  }

  const styleDesc = STYLE_GUIDE[style]
  const dsModel = MODEL_MAP[model]

  const localGuide = localCity ? `

【本地投稿要求】
这是今日头条本地投稿活动，目标城市是「${localCity}」。请务必：
- 从${localCity}本地人的视角切入，写出具体的地点、生活场景、通勤/消费/教育/医疗等本地细节
- 不要写成全国通稿；标题和开头要有本地辨识度，让${localCity}读者觉得“这说的就是我”
- 如果话题本身是全国性的，必须找到它与${localCity}的具体连接点，不要只做泛泛评论
- 结尾单独列出 2-3 个可添加的同城话题标签，例如 #${localCity}身边事# #${localCity}生活#` : ''

  const prompt = `请就以下热点话题撰写一篇文章：

【话题】${topic}
【热度】${hotValue}
【来源平台】${source}
【风格要求】${styleDesc}${localGuide}

请生成一篇完整的文章，用 Markdown 格式输出。`

  try {
    const response = await fetch(LLM_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: dsModel,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: prompt },
        ],
        max_tokens: 8192,
        temperature: 0.7,
      }),
    })

    if (!response.ok) {
      const err = await response.json().catch(() => ({}))
      throw new Error((err as any).error?.message || `HTTP ${response.status}`)
    }

    const data = await response.json()
    const content: string = data.choices?.[0]?.message?.content || ''

    // 提取标题
    let title = topic
    const firstLine = content.split('\n')[0]?.trim() || ''
    if (firstLine.startsWith('# ')) {
      title = firstLine.replace(/^#\s+/, '')
    }

    return {
      title,
      content,
      style,
      topic,
      source,
      hotValue,
      model: dsModel,
      localCity,
      usage: {
        inputTokens: data.usage?.prompt_tokens || 0,
        outputTokens: data.usage?.completion_tokens || 0,
      },
      createdAt: new Date().toISOString(),
    }
  } catch (err: any) {
    return {
      title: topic, content: '', style, topic, source, hotValue, model,
      localCity,
      createdAt: '',
      error: err.message || '生成失败，请检查 API Key 和网络',
    }
  }
}