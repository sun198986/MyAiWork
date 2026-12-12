import type { HotTopic } from '../types'

export type Platform = '头条' | '微博' | '抖音' | '知乎' | 'B站'

// 开发环境用 Vite 代理，生产环境用 start.js 代理
const TOUTIAO_API = '/api/toutiao/hot-event/hot-board/?origin=toutiao_pc'
const WEIBO_API = '/api/weibo/ajax/side/hotSearch'
const DOUYIN_API = '/api/douyin/web/api/v2/hotsearch/billboard/word/'
const ZHIHU_API = '/api/zhihu/topstory/hot-list?limit=30'
const BILIBILI_API = '/api/bilibili/x/v2/search/trending/ranking?limit=20'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

/** 把「1.2万」「3.4亿」「12,345热度」解析成数字 */
function parseHotValue(raw: unknown): number {
  if (typeof raw === 'number') return raw
  if (!raw) return 0
  const m = String(raw).match(/([\d.]+)\s*(万|亿|w|W)?/)
  if (!m) return 0
  const n = parseFloat(m[1])
  if (isNaN(n)) return 0
  if (m[2] === '亿') return Math.round(n * 1e8)
  if (m[2] === '万' || m[2] === 'w' || m[2] === 'W') return Math.round(n * 1e4)
  return Math.round(n)
}

async function jget(url: string): Promise<any> {
  const resp = await fetch(url, { headers: { 'User-Agent': UA } })
  return resp.json()
}

export async function fetchToutiao(): Promise<HotTopic[]> {
  try {
    const data = await jget(TOUTIAO_API)
    return (data.data || []).map((item: any) => ({
      title: item.Title || '',
      hotValue: parseInt(item.HotValue) || 0,
      url: item.Url || '',
      source: '头条热搜',
      platform: '头条' as const,
    }))
  } catch {
    console.warn('头条抓取失败')
    return []
  }
}

export async function fetchWeibo(): Promise<HotTopic[]> {
  try {
    const data = await jget(WEIBO_API)
    return (data.data?.realtime || [])
      .filter((item: any) => !item.word?.includes('广告'))
      .map((item: any) => ({
        title: item.word || '',
        hotValue: item.num || 0,
        url: `https://s.weibo.com/weibo?q=${encodeURIComponent(item.word || '')}`,
        source: '微博热搜',
        platform: '微博' as const,
      }))
  } catch {
    console.warn('微博抓取失败')
    return []
  }
}

/** 抖音热榜 */
export async function fetchDouyin(): Promise<HotTopic[]> {
  try {
    const data = await jget(DOUYIN_API)
    return (data.word_list || []).map((item: any) => ({
      title: item.word || '',
      hotValue: item.hot_value || 0,
      url: `https://www.douyin.com/search/${encodeURIComponent(item.word || '')}`,
      source: '抖音热榜',
      platform: '抖音' as const,
    })).filter((t: HotTopic) => t.title)
  } catch {
    console.warn('抖音抓取失败')
    return []
  }
}

/** 知乎热榜 */
export async function fetchZhihu(): Promise<HotTopic[]> {
  try {
    const data = await jget(ZHIHU_API)
    return (data.data || []).map((item: any) => {
      const target = item.target || {}
      return {
        title: target.title || '',
        hotValue: parseHotValue(item.detail_text),
        url: target.id ? `https://www.zhihu.com/question/${target.id}` : (target.url || ''),
        source: '知乎热榜',
        platform: '知乎' as const,
      }
    }).filter((t: HotTopic) => t.title)
  } catch {
    console.warn('知乎抓取失败')
    return []
  }
}

/** B站热搜 */
export async function fetchBilibili(): Promise<HotTopic[]> {
  try {
    const data = await jget(BILIBILI_API)
    return (data.data?.list || []).map((item: any) => ({
      title: item.show_name || item.keyword || '',
      hotValue: 0,
      url: `https://search.bilibili.com/all?keyword=${encodeURIComponent(item.keyword || '')}`,
      source: 'B站热搜',
      platform: 'B站' as const,
    })).filter((t: HotTopic) => t.title)
  } catch {
    console.warn('B站抓取失败')
    return []
  }
}

/** 按平台拉取 */
export async function fetchByPlatform(platform: Platform): Promise<HotTopic[]> {
  switch (platform) {
    case '头条':
      return fetchToutiao()
    case '微博':
      return fetchWeibo()
    case '抖音':
      return fetchDouyin()
    case '知乎':
      return fetchZhihu()
    case 'B站':
      return fetchBilibili()
  }
}

/** 保留：头条+微博（定时任务用） */
export async function fetchAllHot(limit = 15): Promise<HotTopic[]> {
  const [toutiao, weibo] = await Promise.all([fetchToutiao(), fetchWeibo()])
  const all = [...toutiao, ...weibo]
  all.sort((a, b) => b.hotValue - a.hotValue)
  return all.slice(0, limit * 2)
}