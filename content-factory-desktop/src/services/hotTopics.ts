import type { HotTopic } from '../types'

// 开发环境用 Vite 代理，生产环境用 start.js 代理
const TOUTIAO_API = '/api/toutiao/hot-event/hot-board/?origin=toutiao_pc'
const WEIBO_API = '/api/weibo/ajax/side/hotSearch'
const XHS_API = '/api/xhs' // → ALAPI 今日热榜 (tophub)

/** 把「1.2万」「3.4亿」「12,345」解析成数字 */
function parseHotValue(raw: unknown): number {
  if (typeof raw === 'number') return raw
  if (!raw) return 0
  const s = String(raw).replace(/[^\d.万亿wW]/g, '')
  const m = s.match(/([\d.]+)\s*(万|亿|w|W)?/)
  if (!m) return 0
  const n = parseFloat(m[1])
  if (isNaN(n)) return 0
  if (m[2] === '亿') return Math.round(n * 1e8)
  if (m[2] === '万' || m[2] === 'w' || m[2] === 'W') return Math.round(n * 1e4)
  return Math.round(n)
}

export async function fetchToutiao(): Promise<HotTopic[]> {
  try {
    const resp = await fetch(TOUTIAO_API, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
    })
    const data = await resp.json()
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
    const resp = await fetch(WEIBO_API, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      }
    })
    const data = await resp.json()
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

/**
 * 小红书热榜（ALAPI 今日热榜）
 * 返回格式: { code:200, data:{ name, list:[{ title, link, other }] } }
 */
export async function fetchXiaohongshu(token: string, type = 'xhs'): Promise<HotTopic[]> {
  if (!token) return []
  try {
    const resp = await fetch(
      `${XHS_API}?token=${encodeURIComponent(token)}&type=${encodeURIComponent(type)}`
    )
    const data = await resp.json()
    if (data?.code && data.code !== 200) {
      console.warn('小红书接口返回:', data.code, data.message || data.msg || '')
      return []
    }
    const list: any[] = data?.data?.list || []
    return list.map((item: any) => ({
      title: item.title || '',
      hotValue: parseHotValue(item.other),
      url: item.link || '',
      source: '小红书热榜',
      platform: '小红书' as const,
    })).filter(t => t.title)
  } catch {
    console.warn('小红书抓取失败')
    return []
  }
}

/** 按平台拉取 */
export async function fetchByPlatform(
  platform: '头条' | '小红书',
  xhsToken: string,
): Promise<HotTopic[]> {
  if (platform === '小红书') {
    return fetchXiaohongshu(xhsToken)
  }
  const [toutiao, weibo] = await Promise.all([fetchToutiao(), fetchWeibo()])
  const all = [...toutiao, ...weibo]
  all.sort((a, b) => b.hotValue - a.hotValue)
  return all
}

/** 保留：全部平台聚合（定时任务用） */
export async function fetchAllHot(limit = 15): Promise<HotTopic[]> {
  const [toutiao, weibo] = await Promise.all([fetchToutiao(), fetchWeibo()])
  const all = [...toutiao, ...weibo]
  all.sort((a, b) => b.hotValue - a.hotValue)
  return all.slice(0, limit * 2)
}