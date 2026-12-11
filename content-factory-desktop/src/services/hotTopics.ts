import type { HotTopic } from '../types'

// 开发环境用 Vite 代理，生产环境直接请求
const TOUTIAO_API = '/api/toutiao/hot-event/hot-board/?origin=toutiao_pc'
const WEIBO_API = '/api/weibo/ajax/side/hotSearch'

async function fetchToutiao(): Promise<HotTopic[]> {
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
    }))
  } catch {
    console.warn('头条抓取失败')
    return []
  }
}

async function fetchWeibo(): Promise<HotTopic[]> {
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
      }))
  } catch {
    console.warn('微博抓取失败')
    return []
  }
}

export async function fetchAllHot(limit = 15): Promise<HotTopic[]> {
  const [toutiao, weibo] = await Promise.all([fetchToutiao(), fetchWeibo()])
  const all = [...toutiao, ...weibo]
  all.sort((a, b) => b.hotValue - a.hotValue)
  return all.slice(0, limit * 2)
}