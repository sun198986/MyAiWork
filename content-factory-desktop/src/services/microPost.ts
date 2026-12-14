import type { ModelChoice } from '../types'
import { MODEL_MAP } from './generator'

export interface MicroAngle {
  id: string
  category: string
  title: string
  hint: string
}

export interface MicroPost {
  id: string
  angle: string
  category: string
  content: string
  createdAt: string
}

interface AngleSeed {
  category: string
  title: string
  hint: string
}

/** 日常灵感库：不追热点，写普通人的生活观察 */
const ANGLE_BANK: AngleSeed[] = [
  // 生活
  { category: '生活', title: '菜市场的季节感', hint: '写一种当季食材，以及摊主随口说的一句话' },
  { category: '生活', title: '下班路上的小店', hint: '一家每天路过却没进去过的小店，或终于进去的一次' },
  { category: '生活', title: '周末大扫除', hint: '整理抽屉或扔掉旧物时，翻出的回忆和感受' },
  { category: '生活', title: '一个人的晚饭', hint: '给自己认真做一顿简单的饭，厨房里的声音和热气' },
  { category: '生活', title: '阳台上的植物', hint: '一盆普通植物的变化，对照自己这段时间的状态' },
  { category: '生活', title: '冬天的一件小事', hint: '围巾、热水袋、霜、早起的冷空气，任选一个细节' },
  // 职场
  { category: '职场', title: '午饭搭子', hint: '和同事一起吃午饭的固定节目，或某次聊到的话题' },
  { category: '职场', title: '开会时的走神', hint: '会议里突然飘走的念头，以及被拉回现实的瞬间' },
  { category: '职场', title: '通勤路上的观察', hint: '地铁、公交或骑车路上每天都会看到的一幕' },
  { category: '职场', title: '工作几年后的小变化', hint: '一个具体习惯或心态的变化，不要写成成功学' },
  { category: '职场', title: '加班后的那顿饭', hint: '深夜下班后吃什么，和谁一起，或独自回家' },
  // 家庭
  { category: '家庭', title: '和父母打电话', hint: '电话里他们总说“没事”，挂断后的真实感受' },
  { category: '家庭', title: '家里的旧物件', hint: '一件用了很多年、舍不得扔的东西' },
  { category: '家庭', title: '家常菜的味道', hint: '一道家里常做的菜，以及它让人安心的原因' },
  { category: '家庭', title: '换季收拾衣柜', hint: '翻出去年的衣服，想起当时的生活' },
  // 城市
  { category: '城市', title: '城市公园的早晨', hint: '晨练的人、树影、长椅上的一个细节' },
  { category: '城市', title: '夜晚散步', hint: '饭后走一圈看到的街景、灯光和行人' },
  { category: '城市', title: '老街与新店', hint: '熟悉的老街开了新店，自己的复杂心情' },
  { category: '城市', title: '下雨天的一座城', hint: '一场雨让城市慢下来，写一个具体场景' },
  // 消费
  { category: '消费', title: '这个月省下的一笔钱', hint: '一笔忍住没花的钱，以及省下后的真实想法' },
  { category: '消费', title: '超市打折的快乐', hint: '买到划算东西的小确幸，不夸张、不炫富' },
  { category: '消费', title: '闲置卖掉了', hint: '在二手平台卖掉一件东西，和它告别的心情' },
  { category: '消费', title: '外卖还是做饭', hint: '一个普通工作日晚饭的选择和理由' },
  // 情绪
  { category: '情绪', title: '松弛下来的一刻', hint: '某个突然不着急的瞬间，具体到场景和动作' },
  { category: '情绪', title: '停止内耗的小事', hint: '一件让自己从反复纠结里走出来的小事' },
  { category: '情绪', title: '独处的周末', hint: '一个人过周末的安排，不写成孤独叙事' },
  { category: '情绪', title: '被一件小事治愈', hint: '陌生人的一句话、一个动作，或一段路' },
  { category: '情绪', title: '学会拒绝', hint: '一次得体地说“不”，以及之后的轻松或不安' },
]

const SYSTEM_PROMPT = `你是一位今日头条微头条作者，擅长写普通人的日常生活观察。

## 写作要求
- 口语化、有画面感，像一个人认真分享自己的生活，不像营销号
- 从具体场景、动作、细节写起，少讲大道理
- 结尾自然收住，不喊口号，不强行升华
- 每条 120-280 字

## 事实底线（必须遵守）
- 只写日常观察和个人感受，不编造新闻事件、数据、人物身份或采访
- 不虚构“朋友、同事、内部人士”的离奇经历来冒充事实
- 涉及价格、地点、政策等具体信息时，不确定就不写
- 不冒充新闻当事人，不消费悲剧和他人隐私`

function shuffle<T>(list: T[]): T[] {
  const arr = [...list]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

/** 随机挑 3 个不同分类的日常灵感 */
export function pickDailyAngles(count = 3): MicroAngle[] {
  const categories = shuffle([...new Set(ANGLE_BANK.map(a => a.category))])
  const picked: AngleSeed[] = []
  for (const category of categories) {
    if (picked.length >= count) break
    const pool = ANGLE_BANK.filter(a => a.category === category)
    picked.push(pool[Math.floor(Math.random() * pool.length)])
  }
  // 分类不足时从剩余灵感里补足
  if (picked.length < count) {
    const rest = shuffle(ANGLE_BANK.filter(a => !picked.includes(a)))
    picked.push(...rest.slice(0, count - picked.length))
  }
  return picked.map((a, i) => ({
    ...a,
    id: `angle-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
  }))
}

/** 把结尾的 #标签 统一成头条的 #标签# 格式 */
function normalizeHashtags(content: string): string {
  const lines = content.split('\n')
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].trim()) continue
    const line = lines[i].trim()
    if (!/^#/.test(line)) return content
    // 整行只能由话题标签和空格组成，避免误改正文里的 # 号
    if (!/^(?:#[^#\s]{1,20}#?(?:\s+|$))+$/.test(line)) return content
    lines[i] = line
      .replace(/#([^#\s]{1,20})#?/g, '#$1#')
      .replace(/\s+/g, ' ')
      .trim()
    return lines.join('\n')
  }
  return content
}

function parseItems(raw: string): Array<{ angle?: string; category?: string; content?: string }> {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim()

  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  const candidate = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned

  try {
    const data = JSON.parse(candidate)
    if (Array.isArray(data)) return data
    if (Array.isArray(data.items)) return data.items
    if (Array.isArray(data.posts)) return data.posts
  } catch {}

  // 兜底：有些模型会返回 JSON 数组
  const arrStart = cleaned.indexOf('[')
  const arrEnd = cleaned.lastIndexOf(']')
  if (arrStart >= 0 && arrEnd > arrStart) {
    try {
      const data = JSON.parse(cleaned.slice(arrStart, arrEnd + 1))
      if (Array.isArray(data)) return data
    } catch {}
  }
  return []
}

export async function generateMicroPosts(
  angles: MicroAngle[],
  model: ModelChoice,
  apiKey: string,
): Promise<{ posts: MicroPost[]; error?: string }> {
  if (!apiKey) return { posts: [], error: '请先设置网关 Token' }
  if (!angles.length) return { posts: [], error: '请先生成今日灵感' }

  const today = new Date()
  const dateText = `${today.getFullYear()}年${today.getMonth() + 1}月${today.getDate()}日`
  const angleText = angles
    .map((a, i) => `${i + 1}. 【${a.category}】${a.title}：${a.hint}`)
    .join('\n')

  const prompt = `今天是 ${dateText}。请围绕下面 ${angles.length} 个日常灵感，各写一条今日头条「微头条」。

【灵感】
${angleText}

【输出要求】
- 三条内容角度要明显不同，不要互相重复
- 每条直接写正文，不要标题、不要分点、不要 Markdown
- 每条结尾单独一行放 2-3 个话题标签，标签前后都要有 # 号，格式如 #冬日生活# #人间烟火#
- 只输出严格 JSON，不要代码块、不要解释：
{"items":[{"angle":"灵感标题","category":"分类","content":"正文（含话题标签）"}]}`

  try {
    const response = await fetch('/api/llm/chat/completions', {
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
        max_tokens: 4096,
        temperature: 0.9,
      }),
    })

    if (!response.ok) {
      const err = await response.json().catch(() => ({}))
      throw new Error((err as any).error?.message || `HTTP ${response.status}`)
    }

    const data = await response.json()
    const raw: string = data.choices?.[0]?.message?.content || ''
    const items = parseItems(raw)
    if (!items.length) throw new Error('AI 返回格式异常，请重试')

    const posts: MicroPost[] = items.slice(0, angles.length).map((item, i) => ({
      id: `micro-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
      angle: String(item.angle || angles[i]?.title || '日常'),
      category: String(item.category || angles[i]?.category || '生活'),
      content: normalizeHashtags(String(item.content || '').trim()).slice(0, 2000),
      createdAt: new Date().toISOString(),
    })).filter(p => p.content.length > 0)

    if (!posts.length) throw new Error('AI 没有生成有效内容，请重试')
    return { posts }
  } catch (err: any) {
    return { posts: [], error: err?.message || '生成失败，请检查网关和网络' }
  }
}