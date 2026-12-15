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
  { category: '生活', title: '菜市场买菜', hint: '写一种当季食材，以及摊主随口说的一句话' },
  { category: '生活', title: '路边那家小店', hint: '一家每天路过却没进去过的小店，或终于进去的一次' },
  { category: '生活', title: '周末收拾屋子', hint: '整理抽屉或扔掉旧物时，翻出的回忆和感受' },
  { category: '生活', title: '自己弄点吃的', hint: '给自己认真做一顿简单的饭，厨房里的声音和热气' },
  { category: '生活', title: '阳台那盆花', hint: '一盆普通植物的变化，对照自己这段时间的状态' },
  { category: '生活', title: '冬天的早上', hint: '围巾、热水袋、霜、早起的冷空气，任选一个细节' },
  // 职场
  { category: '职场', title: '午饭搭子', hint: '和同事一起吃午饭的固定节目，或某次聊到的话题' },
  { category: '职场', title: '开会走神', hint: '会议里突然飘走的念头，以及被拉回现实的瞬间' },
  { category: '职场', title: '通勤路上', hint: '地铁、公交或骑车路上每天都会看到的一幕' },
  { category: '职场', title: '上班久了的变化', hint: '一个具体习惯或心态的变化，不要写成成功学' },
  { category: '职场', title: '加班后吃啥', hint: '深夜下班后吃什么，和谁一起，或独自回家' },
  // 家庭
  { category: '家庭', title: '给爸妈打电话', hint: '电话里他们总说“没事”，挂断后的真实感受' },
  { category: '家庭', title: '家里那件旧东西', hint: '一件用了很多年、舍不得扔的东西' },
  { category: '家庭', title: '家里常做的那道菜', hint: '一道家里常做的菜，以及它让人安心的原因' },
  { category: '家庭', title: '换季翻衣柜', hint: '翻出去年的衣服，想起当时的生活' },
  // 城市
  { category: '城市', title: '公园早上', hint: '晨练的人、树影、长椅上的一个细节' },
  { category: '城市', title: '吃完饭遛弯', hint: '饭后走一圈看到的街景、灯光和行人' },
  { category: '城市', title: '老街开了新店', hint: '熟悉的老街开了新店，自己的复杂心情' },
  { category: '城市', title: '下雨天', hint: '一场雨让城市慢下来，写一个具体场景' },
  // 消费
  { category: '消费', title: '这个月少花了一笔', hint: '一笔忍住没花的钱，以及省下后的真实想法' },
  { category: '消费', title: '超市打折', hint: '买到划算东西的小确幸，不夸张、不炫富' },
  { category: '消费', title: '闲鱼卖了件东西', hint: '在二手平台卖掉一件东西，和它告别的心情' },
  { category: '消费', title: '外卖还是做饭', hint: '一个普通工作日晚饭的选择和理由' },
  // 情绪
  { category: '情绪', title: '突然不着急的时候', hint: '某个突然不着急的瞬间，具体到场景和动作' },
  { category: '情绪', title: '不再纠结的那一下', hint: '一件让自己从反复纠结里走出来的小事' },
  { category: '情绪', title: '一个人过周末', hint: '一个人过周末的安排，不写成孤独叙事' },
  { category: '情绪', title: '今天有件小事挺开心', hint: '陌生人的一句话、一个动作，或一段路' },
  { category: '情绪', title: '第一次说了不', hint: '一次得体地说“不”，以及之后的轻松或不安' },
]

/** 生活感悟题库：每天按日期随机抽一个题目，写普通人的成长、生活和心态变化 */
export interface InsightTopic {
  id: string
  category: string
  title: string
  hint: string
}

const SEED_DATE_KEY = '2026-12-15'

/** 首日指定题目 */
const SEED_TOPIC: Omit<InsightTopic, 'id'> = {
  category: '人际',
  title: '解决不了矛盾，就公开矛盾',
  hint: '与其各自憋着猜，不如把话摊在桌面上说清楚',
}

const INSIGHT_BANK: Array<Omit<InsightTopic, 'id'>> = [
  { category: '成长', title: '慢慢才发现，沉默也是一种回答', hint: '有些话不接，比争个输赢更省劲' },
  { category: '人际', title: '别把别人的客气当真', hint: '“改天一起吃饭”听多了，就懂了' },
  { category: '消费', title: '钱要花在让自己踏实的地方', hint: '一笔花完不后悔的钱，往往很普通' },
  { category: '人际', title: '不是所有关系都要维护', hint: '有些人一年不联系，见面还是那样' },
  { category: '成长', title: '越长大越不想解释', hint: '被误会的时候，先问问自己值不值得解释' },
  { category: '生活', title: '先把自己的日子过稳', hint: '按时吃饭、按时睡觉，比什么都强' },
  { category: '人际', title: '有些忙，帮一次就够了', hint: '帮惯了，别人就当成理所当然' },
  { category: '心态', title: '情绪上来的时候先别做决定', hint: '那口气顺过去，很多话就不想说了' },
  { category: '生活', title: '普通人的体面，是按时吃饭', hint: '再忙也别拿身体硬扛' },
  { category: '成长', title: '别急着证明自己', hint: '刚工作那几年，总怕别人看不见自己' },
  { category: '心态', title: '接受自己是个普通人', hint: '不是躺平，是终于不跟自己较劲了' },
  { category: '人际', title: '该拒绝的时候，直接说不', hint: '第一次说“不”，天并没有塌' },
  { category: '消费', title: '攒钱不是为了抠，是为了有底气', hint: '账户里那点余额，关键时候真能救命' },
  { category: '家庭', title: '家里人说话难听，不一定是不爱你', hint: '他们只是不会好好说话' },
  { category: '人际', title: '有些朋友，走着走着就散了', hint: '没有吵架，就是慢慢没话说了' },
  { category: '健康', title: '身体给的提醒，别硬扛', hint: '一次熬夜后的心慌，比体检报告管用' },
  { category: '成长', title: '比起赢，先把事情做完', hint: '不完美地开始，也比一直准备强' },
  { category: '心态', title: '不必让所有人都满意', hint: '你又不是人民币，哪能人人都喜欢' },
  { category: '成长', title: '慢一点，不代表落后', hint: '别人跑得快，不代表你走的路不对' },
  { category: '生活', title: '日子是自己的，不用演给别人看', hint: '朋友圈里的体面，关了手机就没了' },
  { category: '心态', title: '难的时候，先把今天过完', hint: '别一下子想完这一辈子' },
  { category: '人际', title: '学会麻烦别人，也是一种本事', hint: '什么都自己扛，关系反而远了' },
  { category: '职场', title: '别用忙来证明自己重要', hint: '忙到没空吃饭，不叫努力，叫不会安排' },
  { category: '心态', title: '很多焦虑，是拿别人的进度表量自己', hint: '同龄人过得怎样，跟你其实没多大关系' },
  { category: '人际', title: '道歉不丢人，死扛才累', hint: '一句“是我没想周到”，能省很多事' },
  { category: '人际', title: '有些话，说给懂的人听就够了', hint: '不是所有人都配得上你的解释' },
  { category: '职场', title: '工作只是工作，别把命搭进去', hint: '公司离了谁都转，家里离了你不行' },
  { category: '生活', title: '普通人的安全感，是一点点攒出来的', hint: '存款、手艺、靠谱的朋友，都算' },
]

const INSIGHT_SYSTEM_PROMPT = `你是深耕普通人生活感悟的创作者，一直写普通人的成长、生活和心态变化。

## 你是谁
- 你过的是普通日子：上班、做饭、还房贷、跟家里人磨合
- 你写的都是自己经历过、看见过的小事，不装专家，不端着
- 读者是跟你一样的普通人，看完会觉得“这说的不就是我吗”

## 语气（必须遵守）
- 全程大白话，像跟老朋友聊天，不要书面语、不要排比、不要金句
- 可以用：说白了、其实、慢慢才发现、说到底、你看、问题是、更麻烦的是、我后来才琢磨过来
- 不要用：综上所述、由此可见、不难发现、总而言之、值得注意的是、随着……的发展、在当今社会
- 不要鸡汤，不要喊口号，不要结尾强行升华；说完就停
- 少用“人生”“岁月”“治愈”“松弛感”“人间烟火”“成年人的世界”这类大词
- 句子短一点，能说“大家”就别说“公众”，能说“这事”就别说“该事件”

## 内容要求
- 从题目出发，写一个具体场景或一件小事，再落到一个真实的念头
- 观点可以有点扎心，但不能刻薄、不能地图炮、不能教人使坏
- 不编造新闻、数据、专家、机构；不虚构离奇经历冒充事实
- 不点名具体的人、公司、单位，不泄露他人隐私，不消费悲剧
- 结尾用一句大白话收住，不要“愿你……”“希望我们都能……”这种句子`

/** 日期转成稳定 key，同一天拿到同一个题目 */
function dateKey(date: Date): string {
  const m = `${date.getMonth() + 1}`.padStart(2, '0')
  const d = `${date.getDate()}`.padStart(2, '0')
  return `${date.getFullYear()}-${m}-${d}`
}

function hashString(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** 固定种子的伪随机数，保证同一天题目不变 */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 随机换一个生活感悟题目，跳过当前题目 */
export function pickRandomInsight(excludeTitle?: string): InsightTopic {
  const pool = INSIGHT_BANK.filter(t => t.title !== excludeTitle)
  const picked = pool[Math.floor(Math.random() * pool.length)] || SEED_TOPIC
  return {
    ...picked,
    id: `insight-random-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  }
}

/** 按日期抽当天的生活感悟题目；首日为指定题目 */
export function pickDailyInsight(date = new Date()): InsightTopic {
  const key = dateKey(date)
  if (key === SEED_DATE_KEY) {
    return { ...SEED_TOPIC, id: `insight-${key}` }
  }
  const rand = seededRandom(hashString(key))
  const pool = [...INSIGHT_BANK]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  const picked = pool[0] || SEED_TOPIC
  return { ...picked, id: `insight-${key}` }
}

const SYSTEM_PROMPT = `你是一个普通人在今日头条发微头条，不是作家，也不是小编。

## 语气
- 像发朋友圈、跟朋友聊天，随手记录今天遇到的一件小事
- 多用短句和口语词：今天、就、还挺、结果、说实话、懒得、反正
- 不要书面语、排比、金句、诗意比喻，不要每段都升华
- 可以有点小情绪、小吐槽，但别端着，别教育读者
- 结尾自然停下，不用总结，不用金句
- 少用“日子”“人生”“成年人的世界”“岁月”“治愈”“松弛感”“人间烟火”这类大词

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

/** 从模型返回里取一条正文，兼容 JSON 和纯文本 */
function parseSingleContent(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim()
  if (!cleaned) return ''

  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start >= 0 && end > start) {
    try {
      const data = JSON.parse(cleaned.slice(start, end + 1))
      const content = data?.content || data?.text || data?.items?.[0]?.content
      if (typeof content === 'string' && content.trim()) return content.trim()
    } catch {}
  }
  // 没有 JSON 就当纯正文；看起来像残缺 JSON 的不要
  if (/^[{[]/.test(cleaned) && !/[。！？]/.test(cleaned)) return ''
  return cleaned
}

/** 围绕一个生活感悟题目，生成一条微头条 */
export async function generateInsightPost(
  topic: InsightTopic,
  model: ModelChoice,
  apiKey: string,
): Promise<{ post?: MicroPost; error?: string }> {
  if (!apiKey) return { error: '请先设置网关 Token' }
  if (!topic?.title) return { error: '请先选一个题目' }

  const today = new Date()
  const dateText = `${today.getFullYear()}年${today.getMonth() + 1}月${today.getDate()}日`

  const prompt = `今天是 ${dateText}。请以【${topic.title}】为题，写一条今日头条「微头条」。

【题目分类】${topic.category}
【这个题可以往哪写】${topic.hint}

【输出要求】
- 只写这一条，150-300 字，像普通人随手发的一条动态，不要写成小作文
- 开头别复述题目，直接从一件具体的小事或一个场景写起
- 中间说清楚自己怎么想通的，用大白话，可以有转折和自嘲
- 结尾一句大白话收住，不要鸡汤、不要口号、不要“愿你”“希望我们都能”
- 不编造新闻、数据、专家、机构，不点名具体的人或单位
- 直接写正文，不要标题、不要分点、不要 Markdown
- 正文最后单独一行放 2-3 个话题标签，标签前后都要有 # 号，格式如 #普通人生活# #成长感悟#
- 只输出严格 JSON，不要代码块、不要解释：
{"content":"正文（含话题标签）"}`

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
          { role: 'system', content: INSIGHT_SYSTEM_PROMPT },
          { role: 'user', content: prompt },
        ],
        max_tokens: 2048,
        temperature: 0.9,
      }),
    })

    if (!response.ok) {
      const err = await response.json().catch(() => ({}))
      throw new Error((err as any).error?.message || `HTTP ${response.status}`)
    }

    const data = await response.json()
    const raw: string = data.choices?.[0]?.message?.content || ''
    const content = normalizeHashtags(parseSingleContent(raw)).slice(0, 2000)
    if (!content.trim()) throw new Error('AI 返回格式异常，请重试')

    return {
      post: {
        id: `micro-insight-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        angle: topic.title,
        category: topic.category,
        content,
        createdAt: new Date().toISOString(),
      },
    }
  } catch (err: any) {
    return { error: err?.message || '生成失败，请检查网关和网络' }
  }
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
- 每条 100-250 字，像随手发的一条动态，不要写成小作文
- 口语、随意一点：可以有小吐槽和小情绪；不要抒情、排比、金句，不要结尾升华
- 写具体的一件小事和一个真实念头，不要编造新闻、数据、专家或机构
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
        temperature: 1.0,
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