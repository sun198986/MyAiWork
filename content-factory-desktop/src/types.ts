/** 热点话题 */
export interface HotTopic {
  title: string
  hotValue: number
  url: string
  source: string
  platform?: '头条' | '微博' | '抖音' | '知乎' | 'B站'
  /** 本地投稿城市（来自头条本地频道） */
  localCity?: string
}

/** 文章 */
export interface Article {
  title: string
  content: string
  style: string
  topic: string
  source: string
  hotValue: number
  model: string
  /** 本地投稿城市 */
  localCity?: string
  /** 参加的本地投稿活动任务 */
  activity?: import('./services/localActivity').LocalActivityContext
  usage?: {
    inputTokens: number
    outputTokens: number
  }
  createdAt: string
  error?: string
}

/** 写作风格 */
export type WritingStyle = '深度调查' | '热点快评' | '民生叙事' | '数据解读' | '轻松科普'

/** 模型选择 */
export type ModelChoice = 'qwen4-max' | 'deepseek-flash'