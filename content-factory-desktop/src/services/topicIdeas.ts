import type { HotTopic } from '../types'
import {
  fetchToutiao, fetchWeibo, fetchDouyin, fetchZhihu, fetchBilibili,
} from './hotTopics'

// 开发环境用 Vite 代理，生产环境用 start.js 代理
const BAIDU_SUG_API = '/api/baidu/sugrec?prod=pc&wd='
const BILI_SUG_API = '/api/bili-suggest/main/suggest?term='

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

async function jget(url: string): Promise<any> {
  const resp = await fetch(url, { headers: { 'User-Agent': UA } })
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
  return resp.json()
}

/** 百度搜索联想（输入关键词时的下拉推荐） */
export async function fetchBaiduSuggest(keyword: string): Promise<HotTopic[]> {
  try {
    const data = await jget(BAIDU_SUG_API + encodeURIComponent(keyword))
    return (data.g || [])
      .map((item: any) => String(item.q || '').trim())
      .filter(Boolean)
      .slice(0, 10)
      .map((title: string) => ({
        title,
        hotValue: 0,
        url: `https://www.baidu.com/s?wd=${encodeURIComponent(title)}`,
        source: '百度联想',
      }))
  } catch {
    console.warn('百度联想抓取失败')
    return []
  }
}

/** B站搜索联想 */
export async function fetchBilibiliSuggest(keyword: string): Promise<HotTopic[]> {
  try {
    const data = await jget(BILI_SUG_API + encodeURIComponent(keyword))
    return (data.result?.tag || [])
      .map((item: any) => String(item.value || item.term || '').trim())
      .filter(Boolean)
      .slice(0, 10)
      .map((title: string) => ({
        title,
        hotValue: 0,
        url: `https://search.bilibili.com/all?keyword=${encodeURIComponent(title)}`,
        source: 'B站联想',
        platform: 'B站' as const,
      }))
  } catch {
    console.warn('B站联想抓取失败')
    return []
  }
}

// 五平台热榜缓存（60 秒），避免每次联想都全量拉取
let hotCache: { at: number; list: HotTopic[] } | null = null

async function fetchAllPlatformHot(): Promise<HotTopic[]> {
  if (hotCache && Date.now() - hotCache.at < 60_000) return hotCache.list
  const results = await Promise.allSettled([
    fetchToutiao(), fetchWeibo(), fetchDouyin(), fetchZhihu(), fetchBilibili(),
  ])
  const list = results.flatMap(r => (r.status === 'fulfilled' ? r.value : []))
  hotCache = { at: Date.now(), list }
  return list
}

const normalize = (s: string) => s.replace(/\s+/g, '').toLowerCase()

export interface TopicIdeas {
  /** 搜索联想词（百度 + B站） */
  suggestions: HotTopic[]
  /** 五大平台热榜中包含关键词的条目 */
  platformHits: HotTopic[]
}

/**
 * 选题灵感：一个关键词 → 搜索联想 + 平台热榜命中
 * 知乎/微博/抖音/头条的联想接口需要登录或签名，因此用热榜命中作为替代信源。
 */
export async function searchTopicIdeas(keyword: string): Promise<TopicIdeas> {
  const kw = keyword.trim()
  if (!kw) return { suggestions: [], platformHits: [] }

  const [baidu, bili, allHot] = await Promise.allSettled([
    fetchBaiduSuggest(kw),
    fetchBilibiliSuggest(kw),
    fetchAllPlatformHot(),
  ])

  const seen = new Set<string>()
  const suggestions: HotTopic[] = []
  const merged = [
    ...(baidu.status === 'fulfilled' ? baidu.value : []),
    ...(bili.status === 'fulfilled' ? bili.value : []),
  ]
  for (const item of merged) {
    const key = normalize(item.title)
    if (!key || seen.has(key)) continue
    seen.add(key)
    suggestions.push(item)
  }

  const kwKey = normalize(kw)
  const platformHits = (allHot.status === 'fulfilled' ? allHot.value : [])
    .filter(t => {
      const key = normalize(t.title)
      if (!key || !key.includes(kwKey) || seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort((a, b) => b.hotValue - a.hotValue)
    .slice(0, 15)

  return { suggestions, platformHits }
}