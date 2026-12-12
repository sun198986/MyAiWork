/** 热点话题 */
export interface HotTopic {
  title: string
  hotValue: number
  url: string
  source: string
  platform?: '头条' | '微博' | '抖音' | '知乎' | 'B站'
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
export type ModelChoice = 'qwen4-max' | 'deepseek-flash'