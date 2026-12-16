import { pickDailyInsight, pickRandomInsight } from './microPost'
import type { InsightTopic } from './microPost'

export type DailyKind = 'change' | 'experience' | 'micro'

export interface DailyAngle {
  id: string
  /** 卡片上显示的短标题 */
  title: string
  /** 交给文章生成器的具体选题 */
  prompt: string
  /** 写作角度提示 */
  hint: string
}

export interface DailyPlan {
  dateKey: string
  kind: DailyKind
  label: string
  angle: DailyAngle
  insightTopic?: InsightTopic
  activityTaskId?: 'change' | 'experience'
}

export const DAILY_KIND_LABEL: Record<DailyKind, string> = {
  change: '记录当地变化',
  experience: '分享本地生活经验',
  micro: '今日微头条',
}

export const DAILY_KIND_TOPIC: Record<DailyKind, string> = {
  change: '#记录当地变化#',
  experience: '#分享本地生活经验#',
  micro: '#普通人生活#',
}

const CHANGE_ANGLES: DailyAngle[] = [
  {
    id: 'suzhou-creek',
    title: '苏州河步道贯通以后',
    prompt: '苏州河两岸步道贯通后，周边居民的周末和散步习惯发生了什么变化（只写普通居民能观察到的变化，不编具体数据、人物和文件）',
    hint: '写清哪一段、什么时候去、和以前有什么不一样',
  },
  {
    id: 'old-elevator',
    title: '老小区加装电梯',
    prompt: '上海老小区加装电梯后，楼里老人和邻居的生活发生了什么变化（只写常见情况和真实感受，不编具体小区名和数据）',
    hint: '写清推进过程、邻居意见和上下楼的变化',
  },
  {
    id: 'market-renovation',
    title: '菜市场改造之后',
    prompt: '家门口的菜市场改造后，买菜的人和摊主有什么变化（不编具体价格和人物）',
    hint: '环境、摊位、菜价和熟客关系，选一个具体变化写',
  },
  {
    id: 'metro-new-station',
    title: '地铁新站开通以后',
    prompt: '附近地铁新站开通后，早高峰和周边小店发生了什么变化（不编具体线路名和客流数据）',
    hint: '通勤时间、换乘方式、站口周边的生意',
  },
  {
    id: 'old-street',
    title: '老街改造后的新店与老店',
    prompt: '一条老街改造后，新开的店和原来的老店各自怎样了（不编具体店名和租金）',
    hint: '写一家老店和一家新店的对照，别写成招商广告',
  },
  {
    id: 'community-canteen',
    title: '社区食堂开起来之后',
    prompt: '社区食堂开起来后，附近老人和上班族的午饭有什么变化（不编具体价格和补贴政策）',
    hint: '排队、菜品、价格感受和常客',
  },
  {
    id: 'pocket-park',
    title: '家门口的口袋公园',
    prompt: '家门口的口袋公园建好后，傍晚和周末的公共空间有什么变化（不编具体面积和投资）',
    hint: '谁在使用、几点最热闹、和以前那块地比',
  },
  {
    id: 'old-factory',
    title: '老厂房改成园区之后',
    prompt: '老厂房改成园区后，周边上班的人和居民的生活有什么变化（不编具体园区名和品牌）',
    hint: '通勤、吃饭、租房和周末活动',
  },
  {
    id: 'charging-piles',
    title: '小区加装充电桩之后',
    prompt: '小区加装电动自行车充电桩后，停车和充电发生了什么变化（不编具体数量和收费）',
    hint: '飞线、占位、排队和物业的管理',
  },
  {
    id: 'river-cleanup',
    title: '河道治理后，夏天敢开窗了',
    prompt: '附近河道治理后，沿河居民的生活发生了什么变化（不编水质数据和工程细节）',
    hint: '气味、蚊虫、散步和沿河房价的体感',
  },
  {
    id: 'community-clinic',
    title: '社区医院延长门诊之后',
    prompt: '社区医院延长门诊时间后，附近居民看病方便在哪里（不编具体科室和医保比例）',
    hint: '挂号、排队、配药和老人复诊',
  },
  {
    id: 'school-pickup',
    title: '学校门口接送区改造之后',
    prompt: '学校门口接送区改造后，放学时段的拥堵和秩序有什么变化（不编具体学校名）',
    hint: '停车、排队、家长志愿者的配合',
  },
]

const EXPERIENCE_ANGLES: DailyAngle[] = [
  {
    id: 'rent-first',
    title: '第一次在上海租房',
    prompt: '第一次在上海租房，签合同前要看清哪些事（按看房、谈钱、交接的顺序讲，只写通用经验，不确定的政策以最新官方口径为准）',
    hint: '看房、押金、合同、交接四件事',
  },
  {
    id: 'hospital',
    title: '在上海看病挂号报销',
    prompt: '第一次在上海看病，挂号、医保和复诊要注意什么（只写通用流程，不编具体医院和报销比例）',
    hint: '适用人群、办理顺序、要带的材料',
  },
  {
    id: 'residence-permit',
    title: '办居住登记和居住证',
    prompt: '在上海办居住登记和居住证，需要哪些材料、按什么顺序办（只写通用流程，政策以最新官方口径为准）',
    hint: '先登记后办证，材料和时间节点',
  },
  {
    id: 'social-security',
    title: '换工作社保断缴怎么办',
    prompt: '在上海换工作，社保断缴会有什么影响、怎么处理（只写通用情况，不编具体政策条款）',
    hint: '断缴影响、补缴边界、入职时间',
  },
  {
    id: 'metro-transfer',
    title: '早晚高峰怎么换乘',
    prompt: '在上海早晚高峰坐地铁，怎样换乘更省时间、少挤一点（只写通用经验，不编具体客流数据）',
    hint: '选车厢、换乘通道、错峰十分钟',
  },
  {
    id: 'repair-fund',
    title: '老小区维修基金怎么用',
    prompt: '上海老小区的维修基金，普通住户什么情况下能申请、流程大概怎样（只写通用流程，以最新官方口径为准）',
    hint: '谁能提、找谁签字、公示和施工',
  },
  {
    id: 'buy-groceries',
    title: '菜场、超市、团购怎么选',
    prompt: '在上海买菜，菜场、超市和社区团购各适合什么人（只写日常经验，不编具体价格）',
    hint: '新鲜度、价格、时间和退换',
  },
  {
    id: 'school-transfer',
    title: '孩子转学要准备什么',
    prompt: '在上海给孩子办转学或入学，家长要提前准备哪些材料（只写通用流程，政策以最新官方口径为准）',
    hint: '户籍、居住证、学籍和时间窗口',
  },
  {
    id: 'second-hand-home',
    title: '看二手房要注意什么',
    prompt: '在上海看二手房，第一次去应该重点看什么（只写看房经验，不编具体房价和小区）',
    hint: '采光、噪音、房龄、物业和周边',
  },
  {
    id: 'renovation-report',
    title: '装修报备和垃圾清运',
    prompt: '在上海装修房子，报备、押金和建筑垃圾清运大概怎么弄（只写通用流程，以物业和官方口径为准）',
    hint: '先问物业，再谈清运和施工时间',
  },
  {
    id: 'e-bike-license',
    title: '电动自行车上牌',
    prompt: '在上海给电动自行车上牌，需要准备什么、去哪里办（只写通用流程，政策以最新官方口径为准）',
    hint: '车型、材料、验车和牌照',
  },
  {
    id: 'weekend-trip',
    title: '上海周边周末一日游',
    prompt: '从上海出发，周末一日游怎么安排更省心（只写通用经验，不编具体票价和班次）',
    hint: '交通、时间、吃饭和返程',
  },
]

const ANGLE_BANK: Record<'change' | 'experience', DailyAngle[]> = {
  change: CHANGE_ANGLES,
  experience: EXPERIENCE_ANGLES,
}

const HISTORY_KEY = 'cf_daily_history_v1'
const PLAN_KEY = 'cf_daily_plan_v1'

interface DailyHistory {
  change: string[]
  experience: string[]
  micro: string[]
}

function emptyHistory(): DailyHistory {
  // 2026-12-15 已经发过的三篇，先把对应角度记为已用，首次打开就不会重复
  return {
    change: ['suzhou-creek'],
    experience: ['rent-first'],
    micro: ['解决不了矛盾，就公开矛盾'],
  }
}

function readHistory(): DailyHistory {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    if (!raw) return emptyHistory()
    const data = JSON.parse(raw)
    return {
      change: Array.isArray(data?.change) ? data.change : [],
      experience: Array.isArray(data?.experience) ? data.experience : [],
      micro: Array.isArray(data?.micro) ? data.micro : [],
    }
  } catch {
    return emptyHistory()
  }
}

function writeHistory(history: DailyHistory) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history))
  } catch {}
}

export function dateKey(date: Date): string {
  const m = `${date.getMonth() + 1}`.padStart(2, '0')
  const d = `${date.getDate()}`.padStart(2, '0')
  return `${date.getFullYear()}-${m}-${d}`
}

/** 按日期轮换三类内容：记录变化 → 生活经验 → 微头条 */
export function defaultDailyKind(date = new Date()): DailyKind {
  const days = Math.floor(
    (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(2026, 11, 15)) / 86400000,
  )
  const order: DailyKind[] = ['change', 'experience', 'micro']
  return order[((days % order.length) + order.length) % order.length]
}

function planForArticle(kind: 'change' | 'experience', date: Date, excludeId?: string): DailyPlan {
  const bank = ANGLE_BANK[kind]
  const history = readHistory()
  let pool = bank.filter(angle => !history[kind].includes(angle.id) && angle.id !== excludeId)
  if (!pool.length) {
    history[kind] = []
    writeHistory(history)
    pool = bank.filter(angle => angle.id !== excludeId)
  }
  const angle = pool[Math.floor(Math.random() * pool.length)] || bank[0]
  return {
    dateKey: dateKey(date),
    kind,
    label: DAILY_KIND_LABEL[kind],
    angle,
    activityTaskId: kind,
  }
}

function recentMicroTitles(): string[] {
  try {
    const posts = JSON.parse(localStorage.getItem('cf_micro_posts') || '[]')
    return Array.isArray(posts) ? posts.map(post => String(post?.angle || '')).filter(Boolean) : []
  } catch {
    return []
  }
}

function planForMicro(date: Date, excludeId?: string): DailyPlan {
  const excludeTitle = excludeId?.startsWith('micro:') ? excludeId.slice(6) : undefined
  const used = new Set([...readHistory().micro, ...recentMicroTitles(), excludeTitle || ''])
  let topic = pickDailyInsight(date)
  if (used.has(topic.title)) {
    for (let i = 0; i < 30; i++) {
      const next = pickRandomInsight(excludeTitle)
      if (!used.has(next.title)) {
        topic = next
        break
      }
    }
  }
  return {
    dateKey: dateKey(date),
    kind: 'micro',
    label: DAILY_KIND_LABEL.micro,
    angle: {
      id: `micro:${topic.title}`,
      title: topic.title,
      prompt: topic.hint,
      hint: `${topic.category} · 普通人的成长、生活和心态变化`,
    },
    insightTopic: topic,
  }
}

/** 取当天的一个创作角度；excludeId 用于“换一个角度” */
export function pickDailyPlan(
  kind: DailyKind,
  date = new Date(),
  excludeId?: string,
): DailyPlan {
  return kind === 'micro'
    ? planForMicro(date, excludeId)
    : planForArticle(kind, date, excludeId)
}

/** 生成成功后记下这个角度，之后换角度时尽量不再重复 */
export function markDailyUsed(plan: DailyPlan) {
  const history = readHistory()
  const key = plan.kind === 'micro' ? plan.insightTopic?.title || plan.angle.title : plan.angle.id
  if (!history[plan.kind].includes(key)) history[plan.kind].push(key)
  // 题库用完后从头开始
  const limit = plan.kind === 'micro' ? 60 : ANGLE_BANK[plan.kind].length
  if (history[plan.kind].length > limit) history[plan.kind] = history[plan.kind].slice(-limit)
  writeHistory(history)
}

export function readSavedDailyPlan(date = new Date()): DailyPlan | null {
  try {
    const raw = localStorage.getItem(PLAN_KEY)
    if (!raw) return null
    const plan = JSON.parse(raw) as DailyPlan
    if (!plan?.angle?.id || plan.dateKey !== dateKey(date)) return null
    if (plan.kind !== 'change' && plan.kind !== 'experience' && plan.kind !== 'micro') return null
    return plan
  } catch {
    return null
  }
}

export function saveDailyPlan(plan: DailyPlan) {
  try {
    localStorage.setItem(PLAN_KEY, JSON.stringify(plan))
  } catch {}
}

export interface DailyBatch {
  dateKey: string
  items: DailyPlan[]
}

export const DAILY_BATCH_KINDS: DailyKind[] = ['change', 'experience', 'micro']

const BATCH_KEY = 'cf_daily_batch_v1'

/** 每天固定三条：记录变化、生活经验、今日微头条 */
export function pickDailyBatch(date = new Date()): DailyBatch {
  return {
    dateKey: dateKey(date),
    items: DAILY_BATCH_KINDS.map(kind => pickDailyPlan(kind, date)),
  }
}

export function readSavedDailyBatch(date = new Date()): DailyBatch | null {
  try {
    const raw = localStorage.getItem(BATCH_KEY)
    if (!raw) return null
    const batch = JSON.parse(raw) as DailyBatch
    if (!batch || batch.dateKey !== dateKey(date) || !Array.isArray(batch.items) || batch.items.length !== 3) return null
    const kinds = batch.items.map(item => item?.kind)
    if (!DAILY_BATCH_KINDS.every(kind => kinds.includes(kind))) return null
    if (!batch.items.every(item => item?.angle?.id && item.dateKey === batch.dateKey)) return null
    return batch
  } catch {
    return null
  }
}

export function saveDailyBatch(batch: DailyBatch) {
  try {
    localStorage.setItem(BATCH_KEY, JSON.stringify(batch))
  } catch {}
}