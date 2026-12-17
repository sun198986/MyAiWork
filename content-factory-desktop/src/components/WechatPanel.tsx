import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import {
  Button, Input, InputNumber, Select, Space, Tag, Spin, Empty, Divider, Drawer, Tooltip, message,
} from 'antd'
import {
  WechatOutlined, ThunderboltOutlined, FireOutlined, SettingOutlined, ReloadOutlined,
  CopyOutlined, FileTextOutlined, PictureOutlined, DownloadOutlined, SaveOutlined,
  SafetyCertificateOutlined, ExportOutlined, EditOutlined, FolderOpenOutlined,
  CheckCircleOutlined,
} from '@ant-design/icons'
import ReactMarkdown from 'react-markdown'
import type { Article, ModelChoice } from '../types'
import type { ArticleReview, ReviewIssue } from '../services/review'
import { reviewArticle } from '../services/review'
import { fetchAllHot } from '../services/hotTopics'
import {
  DEFAULT_WECHAT_PROFILE, countWechatWords, generateWechatArticle, generateWechatTopics,
} from '../services/wechat'
import type { WechatArticle, WechatProfile, WechatTopic } from '../services/wechat'
import { generateWechatCover } from '../services/wechatCover'
import type { WechatCoverResult } from '../services/wechatCover'
import { archiveDocument } from '../services/documents'

const PROFILE_KEY = 'cf_wechat_profile'
const DRAFT_KEY = 'cf_wechat_drafts'

function loadProfile(): WechatProfile {
  try {
    const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}')
    return {
      ...DEFAULT_WECHAT_PROFILE,
      ...saved,
      wordCount: Number(saved?.wordCount) || DEFAULT_WECHAT_PROFILE.wordCount,
    }
  } catch {
    return DEFAULT_WECHAT_PROFILE
  }
}

function loadDrafts(): WechatArticle[] {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || '[]')
    return Array.isArray(saved) ? saved.filter(item => item?.title && item?.content).slice(0, 20) : []
  } catch {
    return []
  }
}

function escapeHtml(value: string): string {
  return String(value || '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch] || ch))
}

function safeFileName(value: string): string {
  return String(value || '公众号文章').replace(/[\\/:*?"<>|]/g, '-').slice(0, 30)
}

function formatDate(value: string): string {
  if (!value) return '-'
  try {
    return new Date(value).toLocaleString('zh-CN', { hour12: false })
  } catch {
    return value
  }
}

const RISK_COLOR: Record<string, string> = { 低: 'green', 中: 'orange', 高: 'red' }

function IssueList({ title, issues }: { title: string; issues: ReviewIssue[] }) {
  if (!issues.length) return null
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 4 }}>
        {title}（{issues.length}）
      </div>
      {issues.map((issue, index) => (
        <div key={index} style={{
          fontSize: 12, color: 'var(--text-secondary)', background: 'var(--surface-soft)',
          borderRadius: 6, padding: '8px 10px', marginBottom: 6, lineHeight: 1.7,
        }}>
          <div>
            <Tag color={RISK_COLOR[issue.level]} style={{ fontSize: 10, lineHeight: '16px' }}>{issue.level}</Tag>
            <b>{issue.type}</b>
          </div>
          <div>{issue.detail}</div>
          {issue.fix && <div style={{ color: '#52c41a' }}>建议：{issue.fix}</div>}
        </div>
      ))}
    </div>
  )
}

function ReviewBlock({ review }: { review: ArticleReview }) {
  return (
    <div className="app-card" style={{ padding: '14px 16px', marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 9 }}>
        <span style={{ fontWeight: 700, fontSize: 13 }}>
          <SafetyCertificateOutlined /> 发布前检查
        </span>
        <Space size={6}>
          <Tag color={review.source === 'local' ? 'gold' : 'blue'}>
            {review.source === 'local' ? '本地预检' : 'AI 审核'}
          </Tag>
          <Tag color={review.verdict === '可发表' ? 'green' : review.verdict === '不建议发表' ? 'red' : 'orange'}>
            {review.verdict}
          </Tag>
        </Space>
      </div>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 8 }}>
        {[
          ['查重', review.plagiarism.risk],
          ['法律', review.legal.risk],
          ['事实', review.facts.risk],
        ].map(([label, level]) => (
          <span key={label} style={{ fontSize: 12.5 }}>
            {label}：<Tag color={RISK_COLOR[level]} style={{ marginInlineEnd: 0 }}>{level}</Tag>
          </span>
        ))}
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.8, marginBottom: 6 }}>
        {review.summary}
      </div>
      {review.plagiarism.suspects.length > 0 && (
        <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginBottom: 6 }}>
          疑似高风险原句：{review.plagiarism.suspects.map(item => `“${item}”`).join('、')}
        </div>
      )}
      <IssueList title="法律问题" issues={review.legal.issues} />
      <IssueList title="事实问题" issues={review.facts.issues} />
      {review.checklist.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 3 }}>发表前清单</div>
          {review.checklist.map((item, index) => (
            <div key={index} style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.9 }}>• {item}</div>
          ))}
        </div>
      )}
      <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 8 }}>
        预检不替代专业查重与法务审核 · {new Date(review.checkedAt).toLocaleTimeString('zh-CN')}
      </div>
    </div>
  )
}

const MARKDOWN_STYLES: Record<string, CSSProperties> = {
  h1: { fontSize: 22, lineHeight: 1.5, fontWeight: 800, margin: '30px 0 14px', color: '#1f2937' },
  h2: { fontSize: 20, lineHeight: 1.5, fontWeight: 800, margin: '30px 0 13px', color: '#1f2937' },
  h3: { fontSize: 17.5, lineHeight: 1.6, fontWeight: 800, margin: '24px 0 10px', color: '#1f2937' },
  p: { margin: '0 0 18px', fontSize: 16, lineHeight: 1.95, color: '#333333', letterSpacing: '0.4px' },
  blockquote: {
    margin: '0 0 18px', padding: '12px 16px', borderLeft: '3px solid #a78bfa',
    background: '#faf7ff', color: '#5b4b73', fontSize: 15, lineHeight: 1.9, borderRadius: '0 8px 8px 0',
  },
  ul: { margin: '0 0 18px', paddingLeft: 22 },
  ol: { margin: '0 0 18px', paddingLeft: 22 },
  li: { fontSize: 16, lineHeight: 1.95, color: '#333333', marginBottom: 6, letterSpacing: '0.3px' },
  strong: { fontWeight: 800, color: '#1f2937' },
  a: { color: '#7c3aed', textDecoration: 'underline' },
  hr: { border: 'none', borderTop: '1px solid #ece7f6', margin: '28px 0' },
  code: {
    background: '#f4f0fb', color: '#6d28d9', padding: '2px 5px', borderRadius: 4,
    fontSize: 14, fontFamily: 'Consolas, Monaco, monospace',
  },
}

const MARKDOWN_COMPONENTS: any = {
  h1: ({ children }: any) => <h1 style={MARKDOWN_STYLES.h1}>{children}</h1>,
  h2: ({ children }: any) => <h2 style={MARKDOWN_STYLES.h2}>{children}</h2>,
  h3: ({ children }: any) => <h3 style={MARKDOWN_STYLES.h3}>{children}</h3>,
  p: ({ children }: any) => <p style={MARKDOWN_STYLES.p}>{children}</p>,
  blockquote: ({ children }: any) => <blockquote style={MARKDOWN_STYLES.blockquote}>{children}</blockquote>,
  ul: ({ children }: any) => <ul style={MARKDOWN_STYLES.ul}>{children}</ul>,
  ol: ({ children }: any) => <ol style={MARKDOWN_STYLES.ol}>{children}</ol>,
  li: ({ children }: any) => <li style={MARKDOWN_STYLES.li}>{children}</li>,
  strong: ({ children }: any) => <strong style={MARKDOWN_STYLES.strong}>{children}</strong>,
  a: ({ children, href }: any) => <a href={href} style={MARKDOWN_STYLES.a}>{children}</a>,
  hr: () => <hr style={MARKDOWN_STYLES.hr} />,
  code: ({ children }: any) => <code style={MARKDOWN_STYLES.code}>{children}</code>,
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6 }}>{label}</div>
      {children}
      {hint && <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 4, lineHeight: 1.6 }}>{hint}</div>}
    </div>
  )
}

interface Props {
  apiKey: string
  model: ModelChoice
}

export function WechatPanel({ apiKey, model }: Props) {
  const [profile, setProfile] = useState<WechatProfile>(loadProfile)
  const [profileOpen, setProfileOpen] = useState(false)
  const [referenceText, setReferenceText] = useState('')
  const [topics, setTopics] = useState<WechatTopic[]>([])
  const [topicsLoading, setTopicsLoading] = useState(false)
  const [hotLoading, setHotLoading] = useState(false)
  const [selectedTopic, setSelectedTopic] = useState<WechatTopic | null>(null)
  const [customTopic, setCustomTopic] = useState('')
  const [article, setArticle] = useState<WechatArticle | null>(null)
  const [generating, setGenerating] = useState(false)
  const [genStep, setGenStep] = useState('')
  const [review, setReview] = useState<ArticleReview | null>(null)
  const [reviewing, setReviewing] = useState(false)
  const [cover, setCover] = useState<WechatCoverResult | null>(null)
  const [coverLoading, setCoverLoading] = useState(false)
  const [drafts, setDrafts] = useState<WechatArticle[]>(loadDrafts)
  const previewRef = useRef<HTMLDivElement>(null)
  const coverSeq = useRef(0)
  const archivedDrafts = useRef(false)

  useEffect(() => {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile))
  }, [profile])

  // 公众号文章自动归档到仓库内 workspace/documents/wechat/
  useEffect(() => {
    if (!article || !article.content.trim()) return
    const timer = window.setTimeout(() => {
      void archiveDocument({
        kind: 'wechat',
        id: `wechat-${article.createdAt || article.title}`,
        title: article.title || '未命名公众号文章',
        content: `> ${article.digest || ''}\n\n${article.content}`,
        meta: {
          topic: article.topicTitle,
          column: article.column,
          model: article.model,
          createdAt: article.createdAt,
        },
      })
    }, 1200)
    return () => window.clearTimeout(timer)
  }, [article])

  // 首次打开时把本机已有的公众号草稿补归档
  useEffect(() => {
    if (archivedDrafts.current || !drafts.length) return
    archivedDrafts.current = true
    drafts.forEach(draft => {
      if (!draft.content.trim()) return
      void archiveDocument({
        kind: 'wechat',
        id: `wechat-${draft.createdAt || draft.title}`,
        title: draft.title || '未命名公众号文章',
        content: `> ${draft.digest || ''}\n\n${draft.content}`,
        meta: {
          topic: draft.topicTitle,
          column: draft.column,
          model: draft.model,
          createdAt: draft.createdAt,
        },
      })
    })
  }, [drafts])

  const wordCount = useMemo(() => (article ? countWechatWords(article.content) : 0), [article])

  const runTopics = useCallback(async (reference?: string) => {
    if (!apiKey) {
      message.warning('请先在设置里填写网关 Token')
      return
    }
    setTopicsLoading(true)
    try {
      const result = await generateWechatTopics(
        { profile, reference: reference ?? referenceText },
        model,
        apiKey,
      )
      if (result.error || !result.data?.length) {
        message.error(result.error || '没有生成选题，换个方向再试')
        return
      }
      setTopics(result.data)
      setSelectedTopic(result.data[0])
      message.success(`生成了 ${result.data.length} 个选题`)
    } finally {
      setTopicsLoading(false)
    }
  }, [apiKey, profile, referenceText, model])

  const useHotReference = useCallback(async () => {
    if (!apiKey) {
      message.warning('请先在设置里填写网关 Token')
      return
    }
    setHotLoading(true)
    try {
      const list = await fetchAllHot(30)
      const picked = list.filter(item => item.title).slice(0, 15)
      if (!picked.length) throw new Error('热榜暂时没取到，稍后再试')
      const text = picked.map((item, index) => `${index + 1}. ${item.title}（${item.source}）`).join('\n')
      const merged = `近期热榜（只借题，不要硬蹭，不要照搬标题）：\n${text}`
      setReferenceText(merged)
      await runTopics(merged)
    } catch (err: any) {
      message.error(err?.message || '热榜获取失败')
    } finally {
      setHotLoading(false)
    }
  }, [apiKey, runTopics])

  const requestCover = useCallback(async (target: WechatArticle, notify = true) => {
    const seq = ++coverSeq.current
    setCoverLoading(true)
    try {
      const result = await generateWechatCover({
        title: target.title,
        digest: target.digest,
        profileName: profile.name,
        column: target.column,
        template: 'auto',
      })
      if (coverSeq.current !== seq) return null
      setCover(result)
      if (notify) message.success('公众号封面已生成')
      return result
    } catch (err: any) {
      if (coverSeq.current === seq && notify) message.error(err?.message || '封面生成失败')
      return null
    } finally {
      if (coverSeq.current === seq) setCoverLoading(false)
    }
  }, [profile.name])

  const runArticle = useCallback(async (topic: WechatTopic) => {
    if (!apiKey) {
      message.warning('请先在设置里填写网关 Token')
      return
    }
    setSelectedTopic(topic)
    setArticle(null)
    setReview(null)
    setCover(null)
    coverSeq.current++
    setGenerating(true)
    setGenStep('正在写公众号长文…')
    try {
      const result = await generateWechatArticle(topic, profile, model, apiKey)
      if (result.error || !result.data) {
        message.error(result.error || '写稿失败，请重试')
        return
      }
      setArticle(result.data)
      setGenStep('正在生成首图和分享小图…')
      message.success('文章写好了，正在生成封面')
      void requestCover(result.data, false)
    } finally {
      setGenerating(false)
      setGenStep('')
    }
  }, [apiKey, profile, model, requestCover])

  const writeCustomTopic = useCallback(() => {
    const title = customTopic.trim()
    if (!title) {
      message.warning('先写一个选题')
      return
    }
    const firstColumn = profile.columns.split(/[、,，]/).map(item => item.trim()).filter(Boolean)[0] || '关系观察'
    runArticle({
      id: `wechat-custom-${Date.now()}`,
      title,
      column: firstColumn,
      format: '复盘型',
      angle: title,
      hook: '',
      reason: '',
    })
  }, [customTopic, profile.columns, runArticle])

  const runReview = useCallback(async () => {
    if (!article) return
    setReviewing(true)
    setReview(null)
    try {
      const pseudo: Article = {
        title: article.title,
        content: article.content,
        style: '公众号长文',
        topic: article.topicTitle,
        source: '公众号',
        hotValue: 0,
        model,
        createdAt: article.createdAt,
      }
      const result = await reviewArticle(pseudo, model, apiKey)
      setReview(result)
      if (result.source === 'local') message.warning('AI 审核暂不可用，已切换为本地规则预检')
    } catch (err: any) {
      message.error(err?.message || '发布检查失败')
    } finally {
      setReviewing(false)
    }
  }, [article, apiKey, model])

  const copyPlain = useCallback(async (value: string, label: string) => {
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      message.success(`${label}已复制`)
    } catch {
      message.error('复制失败，请手动选中复制')
    }
  }, [])

  const copyRichHtml = useCallback(async () => {
    const node = previewRef.current
    if (!node) return
    const html = node.innerHTML
    const plain = node.innerText
    try {
      const ClipboardItemCtor = (window as any).ClipboardItem
      if (navigator.clipboard && ClipboardItemCtor) {
        await navigator.clipboard.write([new ClipboardItemCtor({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plain], { type: 'text/plain' }),
        })])
      } else {
        const range = document.createRange()
        range.selectNodeContents(node)
        const selection = window.getSelection()
        selection?.removeAllRanges()
        selection?.addRange(range)
        document.execCommand('copy')
        selection?.removeAllRanges()
      }
      message.success('已复制排版，去公众号编辑器里粘贴')
    } catch {
      message.error('复制排版失败，可以试「下载 HTML」')
    }
  }, [])

  const copyMarkdown = useCallback(() => {
    if (!article) return
    void copyPlain(`# ${article.title}\n\n> ${article.digest}\n\n${article.content}`, '全文')
  }, [article, copyPlain])

  const downloadHtml = useCallback(() => {
    if (!article || !previewRef.current) return
    const body = previewRef.current.innerHTML
    const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escapeHtml(article.title)}</title></head>
<body style="margin:0;background:#f5f5f5;">
<div style="max-width:677px;margin:0 auto;background:#fff;padding:36px 28px 60px;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;">
<h1 style="font-size:24px;line-height:1.45;font-weight:800;color:#1f2937;margin:0 0 14px;">${escapeHtml(article.title)}</h1>
<p style="font-size:14px;line-height:1.8;color:#888;margin:0 0 28px;">${escapeHtml(article.digest)}</p>
${body}
</div></body></html>`
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `${safeFileName(article.title)}.html`
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 2000)
    message.success('HTML 已下载，可打开后全选复制到公众号')
  }, [article])

  const downloadImage = useCallback((url: string, filename: string) => {
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
  }, [])

  const saveDraft = useCallback(() => {
    if (!article) return
    const next = [
      article,
      ...drafts.filter(item => item.title !== article.title || item.content !== article.content),
    ].slice(0, 20)
    setDrafts(next)
    localStorage.setItem(DRAFT_KEY, JSON.stringify(next))
    message.success('已保存到本机草稿')
  }, [article, drafts])

  const loadDraft = useCallback((index: number) => {
    const draft = drafts[index]
    if (!draft) return
    setArticle(draft)
    setSelectedTopic({
      id: `wechat-draft-${index}`,
      title: draft.topicTitle,
      column: draft.column,
      format: '草稿',
      angle: draft.title,
      hook: '',
      reason: '',
    })
    setReview(null)
    setCover(null)
    coverSeq.current++
    message.success('已载入本机草稿')
  }, [drafts])

  return (
    <div style={{ display: 'flex', gap: 12, flex: 1, minHeight: 0, width: '100%' }}>
      {/* 左：账号、选题、草稿 */}
      <div className="app-card" style={{
        width: 340, flexShrink: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden',
      }}>
        <div style={{ padding: '14px 14px 10px', borderBottom: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                <WechatOutlined style={{ color: '#07c160' }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {profile.name || '公众号'}
                </span>
              </div>
              <div style={{
                fontSize: 11, color: 'var(--text-tertiary)', lineHeight: 1.6, marginTop: 3,
                display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
              }}>
                {profile.positioning}
              </div>
            </div>
            <Tooltip title="公众号设置">
              <Button size="small" type="text" icon={<SettingOutlined />} onClick={() => setProfileOpen(true)} />
            </Tooltip>
          </div>

          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 9 }}>
            <Tag color="green" style={{ marginInlineEnd: 0 }}>男生视角</Tag>
            <Tag color="blue" style={{ marginInlineEnd: 0 }}>{profile.wordCount} 字</Tag>
            <Tag style={{ marginInlineEnd: 0 }}>{profile.audience.slice(0, 16)}{profile.audience.length > 16 ? '…' : ''}</Tag>
          </div>

          <Input.TextArea
            value={referenceText}
            onChange={event => setReferenceText(event.target.value)}
            placeholder="可选：贴几个近期热点、读者问题，或你想写的方向"
            autoSize={{ minRows: 2, maxRows: 4 }}
            style={{ marginTop: 12, fontSize: 12.5 }}
          />
          <Space size={8} style={{ marginTop: 8, width: '100%' }}>
            <Button
              type="primary"
              icon={<ThunderboltOutlined />}
              loading={topicsLoading}
              onClick={() => void runTopics()}
            >
              生成选题
            </Button>
            <Button
              icon={<FireOutlined />}
              loading={hotLoading}
              onClick={() => void useHotReference()}
            >
              借热榜
            </Button>
          </Space>
        </div>

        <div style={{ flex: 1, overflow: 'auto', padding: '10px 10px 8px' }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-secondary)', margin: '0 2px 7px' }}>
            选题池
          </div>

          {topicsLoading ? (
            <div style={{ padding: '44px 0', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: 13 }}>
              <Spin size="small" /> 正在想选题…
            </div>
          ) : topics.length === 0 ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={<span style={{ fontSize: 12 }}>写完定位后，点「生成选题」</span>}
              style={{ margin: '30px 0' }}
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {topics.map(topic => {
                const active = selectedTopic?.id === topic.id
                return (
                  <button
                    key={topic.id}
                    type="button"
                    className={`wechat-topic${active ? ' active' : ''}`}
                    onClick={() => setSelectedTopic(topic)}
                  >
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 5 }}>
                      <Tag color="blue" style={{ marginInlineEnd: 0, fontSize: 10 }}>{topic.column}</Tag>
                      <Tag style={{ marginInlineEnd: 0, fontSize: 10 }}>{topic.format}</Tag>
                    </div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, lineHeight: 1.55, color: 'var(--text)' }}>
                      {topic.title}
                    </div>
                    {topic.angle && (
                      <div style={{
                        fontSize: 11.5, color: 'var(--text-tertiary)', lineHeight: 1.6, marginTop: 4,
                        display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
                      }}>
                        {topic.angle}
                      </div>
                    )}
                    {topic.hook && (
                      <div style={{ fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.55, marginTop: 5 }}>
                        开头：{topic.hook}
                      </div>
                    )}
                  </button>
                )
              })}
            </div>
          )}

          {selectedTopic && topics.length > 0 && (
            <Button
              block
              type="primary"
              icon={<ThunderboltOutlined />}
              loading={generating}
              style={{ marginTop: 10 }}
              onClick={() => void runArticle(selectedTopic)}
            >
              写「{selectedTopic.title.slice(0, 14)}{selectedTopic.title.length > 14 ? '…' : ''}」
            </Button>
          )}

          <Divider style={{ margin: '16px 0 12px' }}>或自己定</Divider>
          <Input.TextArea
            value={customTopic}
            onChange={event => setCustomTopic(event.target.value)}
            placeholder="比如：吵架后他总说“让我静静”，到底在想什么"
            autoSize={{ minRows: 2, maxRows: 4 }}
            style={{ fontSize: 12.5 }}
          />
          <Button
            block
            type="dashed"
            icon={<EditOutlined />}
            style={{ marginTop: 8 }}
            disabled={!customTopic.trim()}
            onClick={writeCustomTopic}
          >
            用这个选题写
          </Button>
        </div>

        {drafts.length > 0 && (
          <div style={{ borderTop: '1px solid var(--border)', padding: 10 }}>
            <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginBottom: 5 }}>
              <FolderOpenOutlined /> 本机草稿（保存在这台电脑）
            </div>
            <Select
              size="small"
              placeholder="打开一篇本机草稿"
              style={{ width: '100%' }}
              value={undefined}
              onChange={value => loadDraft(Number(value))}
              options={drafts.map((draft, index) => ({
                value: index,
                label: `${draft.title.slice(0, 26)} · ${formatDate(draft.createdAt)}`,
              }))}
            />
          </div>
        )}
      </div>

      {/* 右：写稿、封面、预览、导出 */}
      <div className="app-card" style={{ flex: 1, minWidth: 0, overflow: 'auto' }}>
        <div className="article-shell" style={{ paddingTop: 16 }}>
          {!article && !generating && (
            <div style={{ minHeight: 'calc(100vh - 260px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <div style={{ maxWidth: 480, textAlign: 'center' }}>
                <div style={{
                  width: 64, height: 64, borderRadius: 20, margin: '0 auto 18px',
                  background: 'linear-gradient(135deg, #07c160 0%, #10b981 100%)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: '#fff', fontSize: 30, boxShadow: '0 14px 32px rgba(7,193,96,.25)',
                }}>
                  <WechatOutlined />
                </div>
                <div style={{ fontSize: 20, fontWeight: 800, marginBottom: 8 }}>
                  {selectedTopic ? '这个选题可以写了' : '先选一个选题'}
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-tertiary)', lineHeight: 1.9, marginBottom: 20 }}>
                  {selectedTopic
                    ? `「${selectedTopic.title}」`
                    : '左边生成选题，或者直接写一个你想聊的具体问题。'}
                  <br />
                  写完可以复制排版、下载封面，再去公众号后台粘贴；最后一步始终由你点。
                </div>
                {selectedTopic && (
                  <Button
                    type="primary"
                    size="large"
                    icon={<ThunderboltOutlined />}
                    onClick={() => void runArticle(selectedTopic)}
                    style={{ height: 44, paddingInline: 26 }}
                  >
                    生成公众号文章
                  </Button>
                )}
              </div>
            </div>
          )}

          {generating && (
            <div style={{ minHeight: 'calc(100vh - 260px)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
              <Spin size="large" />
              <div style={{ fontSize: 15, fontWeight: 700 }}>正在写公众号长文</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-tertiary)' }}>{genStep || '请稍等…'}</div>
              {selectedTopic && (
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', maxWidth: 420, textAlign: 'center' }}>
                  选题：{selectedTopic.title}
                </div>
              )}
            </div>
          )}

          {article && !generating && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 800 }}>
                    <CheckCircleOutlined style={{ color: '#07c160' }} /> 文章已生成
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginTop: 3 }}>
                    {formatDate(article.createdAt)} · {wordCount} 字 · {article.model}
                  </div>
                </div>
                <Space size={7} wrap>
                  <Button size="small" icon={<ReloadOutlined />} onClick={() => selectedTopic && void runArticle(selectedTopic)}>
                    重写
                  </Button>
                  <Button size="small" icon={<SafetyCertificateOutlined />} loading={reviewing} onClick={() => void runReview()}>
                    发布检查
                  </Button>
                  <Button size="small" icon={<SaveOutlined />} onClick={saveDraft}>
                    存本机草稿
                  </Button>
                </Space>
              </div>

              <div style={{
                display: 'flex', gap: 7, flexWrap: 'wrap', padding: '10px 12px',
                background: 'var(--surface-soft)', borderRadius: 10, border: '1px solid var(--border)',
                marginBottom: 16,
              }}>
                <Button size="small" type="primary" icon={<CopyOutlined />} onClick={() => void copyRichHtml()}>
                  复制排版
                </Button>
                <Button size="small" icon={<FileTextOutlined />} onClick={copyMarkdown}>
                  复制 Markdown
                </Button>
                <Button size="small" icon={<DownloadOutlined />} onClick={downloadHtml}>
                  下载 HTML
                </Button>
                <Button size="small" icon={<ExportOutlined />} onClick={() => window.open('https://mp.weixin.qq.com/', '_blank', 'noopener,noreferrer')}>
                  打开公众号后台
                </Button>
              </div>

              <div style={{
                fontSize: 12, color: '#8a6d1f', background: '#fffbe6', border: '1px solid #ffe58f',
                borderRadius: 8, padding: '8px 11px', marginBottom: 16, lineHeight: 1.7,
              }}>
                发布方式：先点「复制排版」，到公众号后台新建图文，粘贴正文；封面下载后手动上传。程序不点群发，最后一步由你确认。
              </div>

              {/* 封面 */}
              <div className="app-card" style={{ padding: 13, marginBottom: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 9 }}>
                  <span style={{ fontWeight: 700, fontSize: 13 }}>
                    <PictureOutlined /> 公众号封面
                  </span>
                  <Tag color={cover ? 'green' : 'default'} style={{ marginInlineEnd: 0 }}>
                    {cover ? '已生成' : '未生成'}
                  </Tag>
                </div>
                <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                  <div style={{
                    width: 310, maxWidth: '100%', aspectRatio: '900 / 383', borderRadius: 8, overflow: 'hidden',
                    background: 'linear-gradient(135deg, #101827 0%, #2a1740 100%)', position: 'relative',
                    border: '1px solid var(--border)',
                  }}>
                    {cover ? (
                      <img src={cover.wide.url} alt="公众号首图" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                    ) : (
                      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,.65)', fontSize: 12 }}>
                        首图 900 × 383
                      </div>
                    )}
                    {coverLoading && (
                      <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.4)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Spin />
                      </div>
                    )}
                  </div>
                  <div style={{
                    width: 88, height: 88, borderRadius: 8, overflow: 'hidden', flexShrink: 0,
                    background: 'linear-gradient(135deg, #101827 0%, #2a1740 100%)', position: 'relative',
                    border: '1px solid var(--border)',
                  }}>
                    {cover ? (
                      <img src={cover.square.url} alt="分享小图" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                    ) : (
                      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,.6)', fontSize: 10, textAlign: 'center' }}>
                        200 × 200
                      </div>
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 190 }}>
                    <div style={{ fontSize: 12, color: 'var(--text-tertiary)', lineHeight: 1.7 }}>
                      首图给公众号封面，小图给分享卡片。AI 底图失败时自动回退本地渐变，不会抓外部图库。
                    </div>
                    <Space size={7} wrap style={{ marginTop: 10 }}>
                      <Button size="small" type="primary" icon={<PictureOutlined />} loading={coverLoading} onClick={() => void requestCover(article)}>
                        {cover ? '重新生成' : '生成封面'}
                      </Button>
                      {cover && (
                        <>
                          <Button size="small" icon={<DownloadOutlined />} onClick={() => downloadImage(cover.wide.url, `${safeFileName(article.title)}-首图.png`)}>
                            下载首图
                          </Button>
                          <Button size="small" icon={<DownloadOutlined />} onClick={() => downloadImage(cover.square.url, `${safeFileName(article.title)}-小图.png`)}>
                            下载小图
                          </Button>
                        </>
                      )}
                    </Space>
                  </div>
                </div>
              </div>

              {review && <ReviewBlock review={review} />}

              {/* 标题、摘要、正文 */}
              <div className="app-card" style={{ padding: '14px 16px', marginBottom: 14 }}>
                <Field label="标题" hint="公众号标题最多 64 字，建议 12-24 字；改完可以重新生成封面。">
                  <Input
                    value={article.title}
                    onChange={event => setArticle({ ...article, title: event.target.value })}
                    maxLength={64}
                    showCount
                  />
                </Field>
                <Field label="摘要" hint="会显示在分享卡片上，40-80 字最好。">
                  <Input.TextArea
                    value={article.digest}
                    onChange={event => setArticle({ ...article, digest: event.target.value })}
                    autoSize={{ minRows: 2, maxRows: 3 }}
                    maxLength={120}
                    showCount
                  />
                </Field>
                <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>
                  正文在下方预览。复制排版时会带上标题之外的正文样式；标题和摘要请在公众号后台分别填写。
                </div>
              </div>

              <div
                className="wechat-paper"
                style={{
                  background: '#fff', border: '1px solid var(--border)', borderRadius: 12,
                  padding: '30px 34px 40px', marginBottom: 20,
                }}
              >
                <h1 style={{
                  fontSize: 24, lineHeight: 1.42, fontWeight: 700, color: '#1f2937',
                  margin: '0 0 12px', letterSpacing: '-.2px',
                }}>
                  {article.title}
                </h1>
                <div style={{
                  fontSize: 13.5, lineHeight: 1.8, color: '#8a8a8a', paddingBottom: 16,
                  borderBottom: '1px solid #f0ecf7', marginBottom: 20,
                }}>
                  {article.digest}
                </div>
                <div ref={previewRef} style={{ fontSize: 16, lineHeight: 1.95, color: '#333' }}>
                  <ReactMarkdown components={MARKDOWN_COMPONENTS}>{article.content}</ReactMarkdown>
                </div>
                <div style={{ textAlign: 'center', color: '#c4b5d8', fontSize: 12, letterSpacing: 4, marginTop: 34 }}>
                  · 完 ·
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <Drawer
        title={<span><WechatOutlined /> 公众号设置</span>}
        width={390}
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
      >
        <Field label="公众号名称" hint="会印在封面上，也会出现在选题提示里。">
          <Input value={profile.name} onChange={event => setProfile({ ...profile, name: event.target.value })} maxLength={30} />
        </Field>
        <Field label="账号定位" hint="写清楚写什么、不写什么，越具体越好。">
          <Input.TextArea
            value={profile.positioning}
            onChange={event => setProfile({ ...profile, positioning: event.target.value })}
            autoSize={{ minRows: 3, maxRows: 5 }}
          />
        </Field>
        <Field label="目标读者">
          <Input.TextArea
            value={profile.audience}
            onChange={event => setProfile({ ...profile, audience: event.target.value })}
            autoSize={{ minRows: 2, maxRows: 4 }}
          />
        </Field>
        <Field label="说话方式" hint="整体语气，比如：大白话、实在话，不劝分也不劝忍。">
          <Input.TextArea
            value={profile.tone}
            onChange={event => setProfile({ ...profile, tone: event.target.value })}
            autoSize={{ minRows: 2, maxRows: 4 }}
          />
        </Field>
        <Field
          label="我的性格 / 日常说话"
          hint="公众号固定用男生第一人称写，这里写这个男生的性格和说话习惯。越具体越像你：直接还是委婉，爱不爱自嘲，跟熟人怎么聊天，常挂在嘴边的话。"
        >
          <Input.TextArea
            value={profile.personality}
            onChange={event => setProfile({ ...profile, personality: event.target.value })}
            placeholder="比如：过日子的人，说话直，不爱绕弯子，遇到事习惯先看实际情况，偶尔自嘲；跟熟人聊天想到哪说到哪，不爱讲大道理。"
            autoSize={{ minRows: 3, maxRows: 6 }}
          />
        </Field>
        <Field label="固定栏目" hint="用顿号或逗号分隔，生成选题时会按这些栏目分配。">
          <Input value={profile.columns} onChange={event => setProfile({ ...profile, columns: event.target.value })} />
        </Field>
        <Field label="每篇目标字数" hint="建议 1200-1800 字；聊家常不用写太长，写不透的地方宁可停住，不要用空话凑字数。">
          <InputNumber
            min={600}
            max={4000}
            step={100}
            value={profile.wordCount}
            onChange={value => setProfile({ ...profile, wordCount: Number(value) || DEFAULT_WECHAT_PROFILE.wordCount })}
            style={{ width: '100%' }}
          />
        </Field>
        <Button type="primary" block onClick={() => setProfileOpen(false)}>
          完成
        </Button>
        <div style={{ fontSize: 11, color: 'var(--text-tertiary)', lineHeight: 1.7, marginTop: 12 }}>
          这些设置只保存在这台电脑，用于生成选题和写稿，不会上传到公众号。
        </div>
      </Drawer>
    </div>
  )
}