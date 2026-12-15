import type { Article, WritingStyle, ModelChoice } from '../types'
import { LOCAL_ACTIVITY } from './localActivity'
import type { LocalActivityContext } from './localActivity'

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
4. 结尾用一句大白话收住，不要喊口号、不要强行升华

## 语言风格（必须遵守）
- 用日常口语写，像跟朋友聊天，不要写成公文、论文、新闻通稿或营销文案。
- 禁止使用这些套话：综上所述、由此可见、不难发现、总而言之、值得注意的是、首先/其次/最后、一方面/另一方面、随着……的发展、在当今社会、基于此、换言之、与此同时。
- 需要转折、总结或解释时，用口语：说白了、其实、慢慢才发现、说到底、你看、问题是、更麻烦的是、我后来才琢磨过来、这话怎么说呢。
- 句子短一点，少用长定语和层层嵌套；能说“大家”就别说“公众”，能说“钱”就别说“资金”，能说“这事”就别说“该事件”。
- 口语化不等于可以编造。时间、地点、数据、人物仍然要准确；不确定就模糊说，别硬编。

## 事实底线（必须遵守）
- 不得编造新闻事件、数据、人物、机构、时间、论文或采访。
- 无法核实的具体细节，改用泛化表述，或明确标注为个人观点/假设。
- 禁止虚构“朋友、同事、内部人士”的经历来冒充事实。
- 引用公开事件、研究或数据时尽量写明来源；不确定就不要写具体数字。`

const STYLE_GUIDE: Record<WritingStyle, string> = {
  '深度调查': '以记者调查视角，层层深入，引用数据，揭露问题本质。开头设置悬念，中间层层递进，结尾有力；但全程用日常口语讲，不要写成报告。字数1500-2500。',
  '热点快评': '短小精悍，观点鲜明，像跟朋友聊天，300-500字，快速抓住事件核心矛盾，一针见血。',
  '民生叙事': '从普通人视角出发，讲好故事，引发共鸣。用具体的案例和细节打动人，多用口语。字数1000-2000。',
  '数据解读': '以数据为支撑，理性分析趋势。多用具体数字，但别堆术语，给读者"涨知识"的感觉。字数1000-2000。',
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
  activity?: LocalActivityContext,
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

  const activityGuide = activity ? `

【头条本地投稿活动】
活动名称：${activity.name}
参加任务：${activity.taskTitle}
活动话题：${activity.topic}
任务要求：${activity.requirement}

请务必：
- 从${localCity || '本地'}人的视角写，写清具体时间、地点、人物或场景，以及前后变化或事情经过
- 只写真实可核实的内容，不编造人物、数据、事件、对话，不写网传爆料和未经证实的指控
- 不要把活动规则写进正文，不要写成攻略软广或模板套话
- 只使用 ${activity.topic} 这一个任务话题，不要带其他活动任务话题
- 正文结尾单独一行加上活动话题 ${activity.topic}${localCity ? `，再加 1-2 个 ${localCity} 同城话题` : ''}` : ''

  const prompt = `请就以下热点话题撰写一篇文章：

【话题】${topic}
【热度】${hotValue}
【来源平台】${source}
【风格要求】${styleDesc}${localGuide}${activityGuide}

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

    // 一篇作品只能关联一个活动任务话题：清掉模型可能带上的其他任务话题
    let finalContent = content
    if (activity) {
      for (const task of LOCAL_ACTIVITY.tasks) {
        if (task.topic !== activity.topic) {
          finalContent = finalContent.split(task.topic).join('')
        }
      }
      finalContent = finalContent
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    }
    if (activity?.topic && !finalContent.includes(activity.topic)) {
      finalContent = `${finalContent.trim()}\n\n${activity.topic}`
    }

    return {
      title,
      content: finalContent,
      style,
      topic,
      source,
      hotValue,
      model: dsModel,
      localCity,
      activity,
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
      activity,
      createdAt: '',
      error: err.message || '生成失败，请检查 API Key 和网络',
    }
  }
}