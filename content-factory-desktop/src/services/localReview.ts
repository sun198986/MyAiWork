import type { Article } from '../types'
import type { ArticleReview, ReviewIssue, RiskLevel } from './review'

const MAX_ISSUES = 5

function uniq<T>(items: T[]): T[] {
  return Array.from(new Set(items))
}

function splitSentences(text: string): string[] {
  return text
    .split(/[。！？!?；;\n]+/)
    .map(s => s.trim())
    .filter(Boolean)
}

function normalize(text: string): string {
  return text.replace(/[\s\p{P}\p{S}]/gu, '')
}

function worstLevel(levels: RiskLevel[], fallback: RiskLevel = '低'): RiskLevel {
  if (levels.includes('高')) return '高'
  if (levels.includes('中')) return '中'
  return levels.length ? '低' : fallback
}

function riskFromCount(count: number): RiskLevel {
  if (count >= 3) return '中'
  return '低'
}

/** 文本特征查重：重复句、内部重复片段、模板化表达。无法替代知网/维普等数据库。 */
function checkPlagiarism(content: string): ArticleReview['plagiarism'] {
  const sentences = splitSentences(content)
  const seen = new Map<string, { sentence: string; count: number }>()
  for (const sentence of sentences) {
    const key = normalize(sentence)
    if (key.length < 12) continue
    const hit = seen.get(key)
    if (hit) hit.count += 1
    else seen.set(key, { sentence, count: 1 })
  }
  const duplicates = Array.from(seen.values()).filter(item => item.count > 1)
  const suspects = duplicates.slice(0, MAX_ISSUES).map(item => item.sentence)

  // 12 字滑窗：找出在同一篇稿子里反复出现的片段（自我复制/凑字数）
  const normalized = normalize(content)
  const shingles = new Map<string, number>()
  for (let i = 0; i + 12 <= normalized.length; i += 1) {
    const key = normalized.slice(i, i + 12)
    shingles.set(key, (shingles.get(key) || 0) + 1)
  }
  const repeatedShingles = Array.from(shingles.values()).filter(count => count > 1).length

  const templates = [
    '众所周知', '不得不说', '值得一提的是', '话不多说', '让我们拭目以待',
    '时间会给出答案', '欢迎在评论区留言', '点赞关注', '在这个信息爆炸的时代',
    '随着社会的发展', '引发了广泛关注', '网友们纷纷',
  ].filter(phrase => content.includes(phrase))

  const risk: RiskLevel = suspects.length >= 3 || repeatedShingles >= 6
    ? '中'
    : riskFromCount(suspects.length)

  const notes: string[] = ['仅做文本特征预检，未接入知网/维普/微信原创库，不能给出重复率结论。']
  if (suspects.length) notes.push(`发现 ${suspects.length} 处重复句。`)
  if (repeatedShingles >= 6) notes.push(`存在 ${repeatedShingles} 个高频重复片段。`)
  if (templates.length) notes.push(`含模板化表达：${templates.slice(0, 4).join('、')}。`)
  if (!suspects.length && repeatedShingles < 6) notes.push('未发现明显逐字复制或内部重复。')

  return { risk, note: notes.join(''), suspects }
}

interface LegalRule {
  type: string
  level: RiskLevel
  pattern: RegExp
  detail: (matched: string) => string
  fix: string
}

const LEGAL_RULES: LegalRule[] = [
  {
    type: '广告法·绝对化用语',
    level: '中',
    pattern: /(?:全球|全国|全网|行业|史上|世界|业界)?(?:最|第一|唯一)(?:好|佳|强|大|新|先进|安全|有效|专业|权威|便宜|贵|受欢迎|领先|品牌)|100%|百分百|绝对(?:有效|安全|可靠|放心)|永久(?:有效|免费)?|永不(?:复发|反弹)|零风险/g,
    detail: m => `出现「${m}」等绝对化或承诺性表述，可能违反《广告法》第九条。`,
    fix: '改为可证实的限定表述，如「较早」「之一」「在部分场景下」。',
  },
  {
    type: '医疗/功效宣称',
    level: '高',
    pattern: /治愈|根治|抗癌|药到病除|包治百病|替代药物|不用吃药|降血糖|降血压/g,
    detail: m => `出现「${m}」等医疗功效表述，非医疗资质账号发布有合规风险。`,
    fix: '删除疗效承诺，改为「有助于」「部分人群可能」并注明个体差异。',
  },
  {
    type: '金融/投资建议',
    level: '高',
    pattern: /稳赚|必涨|必赚|翻倍|抄底|荐股|保本|年化收益|投资建议|零风险/g,
    detail: m => `出现「${m}」等收益承诺或投资建议，可能违反金融内容规范。`,
    fix: '删除收益承诺，补充「不构成投资建议，市场有风险」。',
  },
  {
    type: '名誉权·负面指控',
    level: '中',
    pattern: /骗子|造假|欺诈|违法|犯罪|坐牢|吸毒|嫖娼|贪污|受贿|抄袭|洗稿|出轨|私生活/g,
    detail: m => `出现「${m}」等负面指控，若指向真实人物且无权威信源，存在名誉权风险。`,
    fix: '补充法院判决、官方通报等权威来源，或改为中性表述并注明「据……报道」。',
  },
  {
    type: '隐私/个人信息',
    level: '高',
    pattern: /1[3-9]\d{9}|\d{17}[\dXx]|[\w.+-]+@[\w-]+\.[\w.]+|身份证号|家庭住址|病历/g,
    detail: m => `疑似包含个人信息「${m}」，公开发布可能违反《个人信息保护法》。`,
    fix: '打码或删除手机号、身份证号、住址、病历等个人敏感信息。',
  },
  {
    type: '著作权·引用',
    level: '中',
    pattern: /[「“"][^」”"]{80,}[」”"]/g,
    detail: () => '存在超过 80 字的大段引用，需确认是否获得授权并标注来源。',
    fix: '控制引用比例，注明作者与出处；核心内容用自己的话重写。',
  },
  {
    type: '广告/导流',
    level: '中',
    pattern: /加微信|扫码|购买链接|优惠券|限时折扣|点击购买|代理加盟|加群|私信我/g,
    detail: m => `出现「${m}」等导流或促销表述，可能被平台判定为广告。`,
    fix: '删除站外导流信息，或按平台广告规范进行报备。',
  },
  {
    type: '未成年人保护',
    level: '低',
    pattern: /未成年|小学生|初中生|高中生|幼儿园|儿童/g,
    detail: m => `涉及「${m}」，需注意未成年人隐私与形象保护。`,
    fix: '对未成年人姓名、学校、正脸等信息做打码处理。',
  },
]

function checkLegal(content: string): ArticleReview['legal'] {
  const issues: ReviewIssue[] = []
  for (const rule of LEGAL_RULES) {
    const matches = uniq(content.match(new RegExp(rule.pattern.source, 'g')) || [])
    if (!matches.length) continue
    const matched = matches.slice(0, 3).join('、')
    issues.push({
      type: rule.type,
      level: rule.level,
      detail: rule.detail(matched),
      fix: rule.fix,
    })
  }
  return { risk: worstLevel(issues.map(i => i.level)), issues: issues.slice(0, MAX_ISSUES) }
}

const SOURCE_HINT = /据[^，。]{1,12}(?:报道|显示|发布|统计|调查)|来源[:：]|《[^》]{2,30}》|[一-龥]{2,6}(?:大学|研究院|研究所|公司|机构|法院|警方|卫健委)/

function checkFacts(content: string): ArticleReview['facts'] {
  const issues: ReviewIssue[] = []
  const sentences = splitSentences(content)

  for (const sentence of sentences) {
    const hasNumber = /\d+(?:\.\d+)?\s*(?:%|％|亿|万|千|人|元|美元|倍)/.test(sentence)
    if (hasNumber && !SOURCE_HINT.test(sentence)) {
      issues.push({
        type: '数据来源',
        level: '中',
        detail: `句子「${sentence.slice(0, 42)}」中的数字缺少可核查来源。`,
        fix: '补充报告名称、发布机构或链接；无法核实则删除具体数字。',
      })
      continue
    }
    if (/(研究表明|专家表示|业内人士|知情人士|有消息称|数据显示|据统计)/.test(sentence) && !SOURCE_HINT.test(sentence)) {
      issues.push({
        type: '信源模糊',
        level: '低',
        detail: `句子「${sentence.slice(0, 42)}」使用了模糊信源。`,
        fix: '写明机构、报告或受访者身份；找不到来源则改为个人观点。',
      })
      continue
    }
    if (/(必然|一定会|注定|毫无疑问|事实证明|显然)/.test(sentence)) {
      issues.push({
        type: '绝对化因果',
        level: '低',
        detail: `句子「${sentence.slice(0, 42)}」把因果关系说得过于绝对。`,
        fix: '改为「可能」「在……情况下」等限定表述，避免绝对化判断。',
      })
    }
  }

  return { risk: worstLevel(issues.map(i => i.level)), issues: issues.slice(0, MAX_ISSUES) }
}

function buildChecklist(review: Pick<ArticleReview, 'plagiarism' | 'legal' | 'facts'>, overall: RiskLevel): string[] {
  const checklist: string[] = []
  if (review.legal.issues.some(i => i.level === '高')) {
    checklist.push('删除或改写高风险法律表述，涉及真实人物的负面指控必须补充权威信源')
  }
  if (review.legal.issues.some(i => i.level === '中')) {
    checklist.push('弱化绝对化用语、收益承诺和站外导流信息')
  }
  if (review.facts.issues.length) {
    checklist.push('为数据、时间、人物、机构等关键事实标注可核查来源')
  }
  if (review.plagiarism.suspects.length) {
    checklist.push('对重复句进行改写，并补充自己的分析和案例')
  }
  checklist.push('发布前用知网/维普等专业工具做正式查重')
  checklist.push('涉及法律边界的内容，请法务或平台运营复核')
  if (overall === '低') checklist.push('保留采访记录和数据来源备查，可直接发布')
  return checklist.slice(0, 8)
}

/** 本地规则预检：AI 网关不可用时的兜底，保证发布检查始终有结果。 */
export function buildLocalReview(article: Article, warning?: string): ArticleReview {
  const content = article.content || ''
  const plagiarism = checkPlagiarism(content)
  const legal = checkLegal(content)
  const facts = checkFacts(content)
  const overall = worstLevel([plagiarism.risk, legal.risk, facts.risk])
  const verdict = overall === '高' ? '不建议发表' : overall === '中' ? '修改后可发表' : '可发表'
  const issueCount = legal.issues.length + facts.issues.length

  const summary = overall === '高'
    ? `本地规则预检发现高风险问题，建议先修改再考虑发布。`
    : overall === '中'
      ? `发现 ${issueCount} 处需要处理的问题，建议修改后再发布。`
      : `未发现明显高风险问题，但查重与法务仍需专业工具复核。`

  return {
    plagiarism,
    legal,
    facts,
    publishable: overall === '低',
    verdict,
    summary,
    checklist: buildChecklist({ plagiarism, legal, facts }, overall),
    checkedAt: new Date().toISOString(),
    model: '本地规则引擎',
    source: 'local',
    warning,
  }
}