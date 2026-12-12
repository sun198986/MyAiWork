import type { HotTopic } from '../types'
import { ENTERTAINMENT_KW, TECH_KW } from '../constants'
import {
  fetchToutiao, fetchWeibo, fetchDouyin, fetchZhihu, fetchBilibili,
} from './hotTopics'

export interface Recommendation {
  topic: HotTopic
  /** 给用户看的推荐理由 */
  reason: string
  score: number
}

/** 通用词不参与事件聚类，避免「中国/网友/冠军」把无关话题连成一片 */
const STOP_WORDS = new Set([
  '中国', '美国', '全球', '国家', '社会', '市场', '经济', '网友', '回应', '宣布', '表示',
  '认为', '发现', '曝光', '最新', '消息', '视频', '现场', '今天', '昨天', '明天', '今年',
  '去年', '明年', '目前', '相关', '进行', '开始', '结束', '成为', '没有', '一个', '两个',
  '第一', '第二', '这个', '那个', '已经', '可以', '不是', '就是', '还是', '我们', '他们',
  '自己', '为何', '什么', '怎么', '如何', '哪些', '男子', '女子', '学生', '老师', '警方',
  '家长', '孩子', '公司', '医院', '工作', '问题', '情况', '事件', '时间', '地方', '事情',
  // 体育/赛事通用词：会把无关的夺冠新闻错误地聚成同一事件
  '冠军', '决赛', '总决赛', '夺冠', '夺得', '首夺', '战胜', '击败', '获得', '比赛', '赛事',
  '邀请赛', '世界赛', '联赛', '半决赛', '混双', '男单', '女单', '男团', '女团', '颁奖',
  '金牌', '银牌', '铜牌', '奖杯', '发文', '告别', '追分', '强势', '国际', '组合', '自拍',
  // 泛娱乐/新闻类别词
  '电影', '电视剧', '综艺', '演唱会', '官方', '声明', '发布', '举行', '召开', '参加',
  '出席', '状态', '表情', '接受', '现身', '迎接', '宾客',
])

/** 体育/电竞类娱乐词：可以推荐，但优先级低于明星八卦 */
const SOFT_ENT_KW = new Set([
  '奥运', '世界杯', 'NBA', '足球', '篮球', '电竞', '游戏', '乒乓',
  '决赛', '夺冠', '金牌', '冠军', '王楚钦', '孙颖莎', '马龙', '莎头', '谷爱凌',
])

const fmtHot = (v: number) => (v > 10000 ? `${(v / 10000).toFixed(0)}万` : v > 0 ? String(v) : '')

/**
 * 提取用于「事件聚类」的实体词：
 * - 中文 3~4 字片段（能覆盖霍启山、王楚钦、塞尔维亚这类人名/地名）；
 * - 英文/数字串（AG、LEV、WTT）。
 * 不用 2 字中文片段，避免「回应/状态」这类词造成误聚类。
 */
function entityTokens(title: string): string[] {
  const out = new Set<string>()
  for (const run of title.match(/[一-龥]+/g) || []) {
    for (let n = 3; n <= 4; n++) {
      for (let i = 0; i + n <= run.length; i++) out.add(run.slice(i, i + n))
    }
  }
  for (const w of title.match(/[A-Za-z0-9]{2,}/g) || []) out.add(w)
  return [...out].filter(t => !STOP_WORDS.has(t))
}

const entScoreOf = (title: string): number => {
  if (!ENTERTAINMENT_KW.some(kw => title.includes(kw))) return 0
  return [...SOFT_ENT_KW].some(kw => title.includes(kw)) ? 1 : 3
}

// 五平台热榜缓存
let listCache: { at: number; lists: HotTopic[][] } | null = null

async function fetchAllLists(): Promise<HotTopic[][]> {
  if (listCache && Date.now() - listCache.at < 120_000) return listCache.lists
  const results = await Promise.allSettled([
    fetchToutiao(), fetchWeibo(), fetchDouyin(), fetchZhihu(), fetchBilibili(),
  ])
  const lists = results.map(r => (r.status === 'fulfilled' ? r.value : []))
  listCache = { at: Date.now(), lists }
  return lists
}

interface Entry {
  topic: HotTopic
  /** 平台内排名归一化：越靠前越接近 1 */
  rankNorm: number
}

/** 并查集：共享实体词的话题归为同一事件 */
function createUnionFind(n: number) {
  const parent = Array.from({ length: n }, (_, i) => i)
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]]
      x = parent[x]
    }
    return x
  }
  const union = (a: number, b: number) => {
    const ra = find(a), rb = find(b)
    if (ra !== rb) parent[rb] = ra
  }
  return { find, union }
}

/**
 * 选题推荐算法：
 * 1. 五大平台热榜合并，按平台内排名归一化热度；
 * 2. 用 3~4 字实体词做事件聚类（同一事件在多个平台出现 = 共振）；
 * 3. 聚类平台数 + 讨论条数 + 热度 + 娱乐属性打分，优先明星八卦；
 * 4. 每个事件取热度最高的一条作为代表，返回前 3 个供「换一个」轮换。
 */
export async function recommendTopics(): Promise<Recommendation[]> {
  const lists = await fetchAllLists()
  const entries: Entry[] = []
  for (const list of lists) {
    const len = Math.max(list.length, 1)
    list.forEach((topic, i) => entries.push({ topic, rankNorm: 1 - i / len }))
  }
  if (entries.length === 0) return []

  // 实体词 → 出现的话题 / 平台
  const tokenInfo = new Map<string, { topics: Set<number>; platforms: Set<string> }>()
  entries.forEach((entry, idx) => {
    for (const tok of entityTokens(entry.topic.title)) {
      let info = tokenInfo.get(tok)
      if (!info) {
        info = { topics: new Set(), platforms: new Set() }
        tokenInfo.set(tok, info)
      }
      info.topics.add(idx)
      if (entry.topic.platform) info.platforms.add(entry.topic.platform)
    }
  })

  const uf = createUnionFind(entries.length)
  for (const info of tokenInfo.values()) {
    // 至少两个平台、且不是全网泛滥的词，才作为事件关联依据
    if (info.platforms.size < 2 || info.topics.size < 2 || info.topics.size > 12) continue
    const idxs = [...info.topics]
    for (let i = 1; i < idxs.length; i++) uf.union(idxs[0], idxs[i])
  }

  const clusters = new Map<number, number[]>()
  entries.forEach((_, idx) => {
    const root = uf.find(idx)
    if (!clusters.has(root)) clusters.set(root, [])
    clusters.get(root)!.push(idx)
  })

  const candidates: (Recommendation & { tech: boolean })[] = []
  for (const idxs of clusters.values()) {
    const members = idxs.map(i => entries[i])
    const techMembers = members.filter(m => TECH_KW.some(kw => m.topic.title.includes(kw)))
    const entMembers = members.filter(m => ENTERTAINMENT_KW.some(kw => m.topic.title.includes(kw)))
    if (techMembers.length === 0 && entMembers.length === 0) continue

    const isTech = techMembers.length > 0
    const platforms = new Set(members.map(m => m.topic.platform).filter(Boolean))
    const bestRank = Math.max(...members.map(m => m.rankNorm))
    const entScore = entMembers.length > 0 ? Math.max(...entMembers.map(m => entScoreOf(m.topic.title))) : 0
    // 科技话题额外加权；排序时科技候选整体排在娱乐候选之前
    const score = platforms.size * 5 + Math.min(members.length, 8) * 0.5 + bestRank * 2 + entScore + (isTech ? 6 : 0)

    // 代表话题：科技事件取科技成员，否则取娱乐成员，选其中热度最高的一条
    const pool = isTech ? techMembers : entMembers
    const rep = pool.reduce((a, b) => (b.topic.hotValue > a.topic.hotValue ? b : a))
    const platName = rep.topic.platform ? `${rep.topic.platform}热榜` : '热榜'
    const hot = rep.topic.hotValue > 0 ? ` · 🔥 ${fmtHot(rep.topic.hotValue)}` : ''
    const techLabel = isTech ? ' · 科技话题' : ''
    const reason = platforms.size >= 2
      ? `${platName}${hot}${techLabel} · ${platforms.size} 个平台 ${members.length} 条相关讨论`
      : `${platName}${hot}${techLabel} · 当前${isTech ? '科技' : '娱乐'}热度最高`

    candidates.push({ topic: rep.topic, reason, score, tech: isTech })
  }

  const techCandidates = candidates.filter(c => c.tech).sort((a, b) => b.score - a.score)
  const otherCandidates = candidates.filter(c => !c.tech).sort((a, b) => b.score - a.score)
  return [...techCandidates, ...otherCandidates]
    .slice(0, 3)
    .map(({ topic, reason, score }) => ({ topic, reason, score }))
}