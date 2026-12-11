/** 热点话题 */
export interface HotTopic {
  title: string
  hotValue: number
  url: string
  source: string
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
export type ModelChoice = 'claude-opus-5-5' | 'claude-sonnet-5-5'