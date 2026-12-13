import type { HotTopic } from '../types'

export interface LocalFeed {
  city: string
  topics: HotTopic[]
  fetchedAt: string
}

/** 获取指定城市的头条本地频道内容；city 为空时由头条按 IP 自动定位 */
export async function fetchLocalTopics(city?: string): Promise<LocalFeed> {
  const query = city ? `?city=${encodeURIComponent(city)}` : ''
  const resp = await fetch(`/api/local-feed${query}`)
  const data = await resp.json().catch(() => ({}))
  if (!resp.ok) throw new Error((data as any)?.error || `本地频道抓取失败（HTTP ${resp.status}）`)

  const resolvedCity = String((data as any)?.city || city || '本地')
  const topics: HotTopic[] = ((data as any)?.items || [])
    .map((item: any) => ({
      title: String(item.title || ''),
      hotValue: Number(item.hotValue) || 0,
      url: String(item.url || ''),
      source: `头条·${resolvedCity}`,
      platform: '头条' as const,
      localCity: resolvedCity,
    }))
    .filter((topic: HotTopic) => topic.title)

  return {
    city: resolvedCity,
    topics,
    fetchedAt: String((data as any)?.fetchedAt || new Date().toISOString()),
  }
}

/** 常用城市列表（头条本地频道支持直接传中文城市名） */
export const LOCAL_CITIES = [
  '北京', '上海', '广州', '深圳', '成都', '杭州', '重庆', '武汉',
  '西安', '南京', '天津', '苏州', '长沙', '郑州', '青岛', '宁波',
  '东莞', '佛山', '合肥', '福州', '厦门', '济南', '沈阳', '大连',
  '昆明', '南宁', '贵阳', '太原', '石家庄', '哈尔滨', '长春', '南昌',
  '海口', '兰州', '乌鲁木齐', '呼和浩特', '银川', '西宁', '拉萨',
  '无锡', '温州', '珠海', '惠州', '中山',
]