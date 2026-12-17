import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, Button, Input, Modal, Space, Spin, Tag, message } from 'antd'
import {
  CheckCircleOutlined, CopyOutlined, EditOutlined, ReloadOutlined,
  SafetyCertificateOutlined, SendOutlined, ThunderboltOutlined, UserOutlined,
} from '@ant-design/icons'
import type { ModelChoice } from '../types'
import {
  pickDailyAngles, generateMicroPosts, pickDailyInsight, generateInsightPost,
} from '../services/microPost'
import type { MicroAngle, MicroPost, InsightTopic } from '../services/microPost'
import { confirmToutiaoPublish, publishMicroPost } from '../services/publisher'
import { reviewMicroPost } from '../services/review'
import type { ArticleReview, ReviewIssue, RiskLevel } from '../services/review'
import { archiveDocument } from '../services/documents'

interface Props {
  apiKey: string
  model: ModelChoice
  connected: boolean
  onOpenAccount: () => void
}

const RISK_COLOR: Record<RiskLevel, string> = { 低: 'green', 中: 'orange', 高: 'red' }
const VERDICT_COLOR: Record<string, string> = {
  可发表: 'green', 修改后可发表: 'orange', 不建议发表: 'red',
}

function RiskPill({ label, level }: { label: string; level: RiskLevel }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--text-secondary)' }}>
      {label}
      <Tag color={RISK_COLOR[level]} style={{ marginInlineEnd: 0, fontSize: 10, lineHeight: '16px' }}>
        {level}
      </Tag>
    </span>
  )
}

function IssueList({ title, issues }: { title: string; issues: ReviewIssue[] }) {
  if (!issues.length) return null
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 4 }}>{title}</div>
      {issues.map((item, i) => (
        <div key={i} style={{
          fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.7,
          background: 'var(--surface)', borderRadius: 6, padding: '6px 8px', marginBottom: 4,
        }}>
          <Tag color={RISK_COLOR[item.level]} style={{ marginInlineEnd: 6, fontSize: 10 }}>
            {item.level}
          </Tag>
          <span style={{ fontWeight: 600 }}>{item.type}</span>
          <div style={{ color: 'var(--text-tertiary)' }}>{item.detail}</div>
          {item.fix && <div style={{ color: 'var(--text-secondary)' }}>建议：{item.fix}</div>}
        </div>
      ))}
    </div>
  )
}

const STORAGE_DATE = 'cf_micro_date'
const STORAGE_ANGLES = 'cf_micro_angles'
const STORAGE_POSTS = 'cf_micro_posts'
const STORAGE_SELECTED = 'cf_micro_selected'
const STORAGE_INSIGHT_TOPIC = 'cf_micro_insight_topic'

function todayKey() {
  return new Date().toDateString()
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function MicroPostWorkspace({ apiKey, model, connected, onOpenAccount }: Props) {
  const freshToday = localStorage.getItem(STORAGE_DATE) === todayKey()

  const [angles, setAngles] = useState<MicroAngle[]>(() => {
    const saved = freshToday ? readJson<MicroAngle[]>(STORAGE_ANGLES, []) : []
    return saved.length === 3 ? saved : pickDailyAngles(3)
  })
  const [posts, setPosts] = useState<MicroPost[]>(() =>
    freshToday ? readJson<MicroPost[]>(STORAGE_POSTS, []) : []
  )
  const [selectedId, setSelectedId] = useState<string>(() =>
    freshToday ? localStorage.getItem(STORAGE_SELECTED) || '' : ''
  )
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')
  const [preparing, setPreparing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [prepared, setPrepared] = useState(false)
  const [notice, setNotice] = useState('')
  const [review, setReview] = useState<ArticleReview | null>(null)
  const [reviewing, setReviewing] = useState(false)
  const [insightTopic, setInsightTopic] = useState<InsightTopic>(() => {
    const saved = freshToday ? readJson<InsightTopic | null>(STORAGE_INSIGHT_TOPIC, null) : null
    return saved?.title ? saved : pickDailyInsight()
  })
  const [oneClickBusy, setOneClickBusy] = useState(false)
  const [oneClickStep, setOneClickStep] = useState('')
  const [oneClickError, setOneClickError] = useState('')

  const selected = useMemo(
    () => posts.find(p => p.id === selectedId) || posts[0] || null,
    [posts, selectedId],
  )
  const draft = selected?.content || ''
  const charCount = draft.length

  // 持久化，切换页面不丢草稿
  useEffect(() => { localStorage.setItem(STORAGE_ANGLES, JSON.stringify(angles)) }, [angles])
  useEffect(() => { localStorage.setItem(STORAGE_POSTS, JSON.stringify(posts)) }, [posts])
  useEffect(() => {
    if (selectedId) localStorage.setItem(STORAGE_SELECTED, selectedId)
  }, [selectedId])
  useEffect(() => {
    localStorage.setItem(STORAGE_INSIGHT_TOPIC, JSON.stringify(insightTopic))
  }, [insightTopic])

  // 微头条自动归档到仓库内 workspace/documents/micro-posts/
  useEffect(() => {
    if (!posts.length) return
    const timer = window.setTimeout(() => {
      posts.forEach(post => {
        if (!post.content.trim()) return
        void archiveDocument({
          kind: 'micro-posts',
          id: `micro-${post.id}`,
          title: post.angle || post.category || '微头条',
          content: post.content,
          meta: {
            category: post.category,
            angle: post.angle,
            createdAt: post.createdAt,
          },
        })
      })
    }, 1500)
    return () => window.clearTimeout(timer)
  }, [posts])

  // 选中的内容变了，之前填入的发布页就失效了
  const updateDraft = useCallback((value: string) => {
    if (!selected) return
    setPosts(prev => prev.map(p => (p.id === selected.id ? { ...p, content: value } : p)))
    setPrepared(false)
    setReview(null)
    setNotice('')
  }, [selected])

  const refreshAngles = useCallback(() => {
    setAngles(pickDailyAngles(3))
    setError('')
  }, [])

  const generate = useCallback(async () => {
    if (!apiKey) {
      message.warning('请先在设置里填写网关 Token')
      return
    }
    if (posts.length > 0) {
      Modal.confirm({
        title: '重新生成 3 条？',
        content: '当前 3 条内容会被替换，已做的修改不会保留。',
        okText: '重新生成',
        cancelText: '取消',
        onOk: async () => {
          setGenerating(true)
          setError('')
          const result = await generateMicroPosts(angles, model, apiKey)
          setGenerating(false)
          if (result.error) {
            setError(result.error)
            return
          }
          setPosts(result.posts)
          setSelectedId(result.posts[0]?.id || '')
          setPrepared(false)
          setReview(null)
          setNotice('')
          localStorage.setItem(STORAGE_DATE, todayKey())
          message.success('已生成 3 条微头条，选一条编辑')
        },
      })
      return
    }

    setGenerating(true)
    setError('')
    const result = await generateMicroPosts(angles, model, apiKey)
    setGenerating(false)
    if (result.error) {
      setError(result.error)
      return
    }
    setPosts(result.posts)
    setSelectedId(result.posts[0]?.id || '')
    setPrepared(false)
    setReview(null)
    setNotice('')
    localStorage.setItem(STORAGE_DATE, todayKey())
    message.success('已生成 3 条微头条，选一条编辑')
  }, [angles, apiKey, model, posts.length])

  const copyDraft = useCallback(async () => {
    if (!draft.trim()) return
    try {
      await navigator.clipboard.writeText(draft)
      message.success('已复制到剪贴板')
    } catch {
      const area = document.createElement('textarea')
      area.value = draft
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      document.body.removeChild(area)
      message.success('已复制到剪贴板')
    }
  }, [draft])

  const check = useCallback(async () => {
    if (!draft.trim() || !selected) {
      message.warning('内容为空')
      return
    }
    if (!apiKey) {
      message.warning('请先在设置里填写网关 Token')
      return
    }
    setReviewing(true)
    try {
      const result = await reviewMicroPost(
        { title: selected.angle, content: draft },
        model,
        apiKey,
      )
      setReview(result)
      if (result.verdict === '不建议发表') {
        message.warning('检查结论：不建议发表，请先按建议修改')
      } else if (result.verdict === '修改后可发表') {
        message.info('检查完成：建议修改后再发布')
      } else {
        message.success('检查完成：可发表')
      }
    } catch (err: any) {
      message.error(err?.message || '发布检查失败')
    } finally {
      setReviewing(false)
    }
  }, [apiKey, draft, model, selected])

  const prepare = useCallback(async () => {
    if (!connected) {
      message.warning('请先到「账号与发布」扫码登录头条号')
      return
    }
    if (!draft.trim()) {
      message.warning('内容为空')
      return
    }
    if (!review) {
      message.warning('请先点「发布检查」，确认查重和法律风险')
      return
    }
    if (review.verdict === '不建议发表') {
      message.error('检查结论为「不建议发表」，请先按建议修改并重新检查')
      return
    }
    setPreparing(true)
    setNotice('')
    try {
      const result = await publishMicroPost(draft)
      setPrepared(Boolean(result.readyToConfirm))
      setNotice(result.message || '')
      if (result.readyToConfirm) {
        message.success('已填入微头条发布页，请在头条窗口检查')
      } else {
        message.warning('自动填入可能不完整，请在头条窗口手动粘贴')
      }
    } catch (err: any) {
      message.error(err?.message || '打开微头条发布页失败')
    } finally {
      setPreparing(false)
    }
  }, [connected, draft, review])

  /** 一键：按今日题目生成 → 发布检查 → 填入头条发布页（最终发布仍需手动确认） */
  const oneClick = useCallback(async () => {
    if (!apiKey) {
      message.warning('请先在设置里填写网关 Token')
      return
    }
    if (!connected) {
      message.warning('请先到「账号与发布」扫码登录头条号')
      onOpenAccount()
      return
    }
    setOneClickBusy(true)
    setOneClickError('')
    setError('')
    setNotice('')
    try {
      setOneClickStep('正在写今天的微头条…')
      const gen = await generateInsightPost(insightTopic, model, apiKey)
      if (gen.error || !gen.post) {
        setOneClickError(gen.error || '生成失败，请重试')
        return
      }
      setPosts([gen.post])
      setSelectedId(gen.post.id)
      setPrepared(false)
      setReview(null)
      localStorage.setItem(STORAGE_DATE, todayKey())

      setOneClickStep('正在查重和检查法律、事实风险…')
      const checked = await reviewMicroPost(
        { title: insightTopic.title, content: gen.post.content },
        model,
        apiKey,
      )
      setReview(checked)
      if (checked.verdict === '不建议发表') {
        setOneClickError('检查结论为「不建议发表」，内容已放在下面编辑区，请按建议修改后重新检查')
        message.warning('检查未通过，已停在编辑区')
        return
      }

      setOneClickStep('正在填入头条微头条发布页…')
      const result = await publishMicroPost(gen.post.content)
      setPrepared(Boolean(result.readyToConfirm))
      setNotice(result.message || '')
      if (result.readyToConfirm) {
        message.success('今日微头条已生成并填入发布页，请核对后点「确认发布」')
      } else {
        setOneClickError('自动填入可能不完整，请到头条窗口手动粘贴，或点下方「填入头条发布页」重试')
      }
    } catch (err: any) {
      setOneClickError(err?.message || '一键流程失败，请重试')
    } finally {
      setOneClickBusy(false)
      setOneClickStep('')
    }
  }, [apiKey, connected, insightTopic, model, onOpenAccount])

  const confirm = useCallback(() => {
    if (!prepared) {
      message.warning('请先点「填入头条发布页」')
      return
    }
    Modal.confirm({
      title: '确认发布这条微头条？',
      content: (
        <div style={{ fontSize: 13, lineHeight: 1.8 }}>
          {review && (
            <div style={{ marginBottom: 6 }}>
              发布检查结论：
              <Tag color={VERDICT_COLOR[review.verdict] || 'default'} style={{ marginInlineEnd: 0 }}>
                {review.verdict}
              </Tag>
            </div>
          )}
          点击确认后，程序会在头条发布窗口点击「发布」，内容会直接提交上线。
          请先在头条窗口检查文字和话题标签，确认无误再继续。
        </div>
      ),
      okText: '确认发布',
      okButtonProps: { danger: true },
      cancelText: '再检查一下',
      onOk: async () => {
        setConfirming(true)
        try {
          const result = await confirmToutiaoPublish('micro')
          if (!result.ok) {
            message.error(result.error || '发布失败，请在头条窗口手动处理')
            return
          }
          setPrepared(false)
          setNotice('')
          message.success(result.message || '微头条已提交发布')
        } catch (err: any) {
          message.error(err?.message || '确认发布失败')
        } finally {
          setConfirming(false)
        }
      },
    })
  }, [prepared, review])

  return (
    <div className="app-card" style={{ flex: 1, overflow: 'auto', padding: '16px 18px' }}>
      <div style={{ maxWidth: 1120, margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ minWidth: 240 }}>
            <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--text)' }}>今日微头条</div>
            <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 4, lineHeight: 1.7 }}>
              不用追热点，也别端着——就像发朋友圈，随手记一件今天的小事。AI 只负责起草，发布前会先查重和风险。
            </div>
          </div>
          <Space size={8} wrap>
            <Button size="small" icon={<ReloadOutlined />} onClick={refreshAngles}>
              换一批灵感
            </Button>
            <Button
              size="small"
              type="primary"
              icon={<ThunderboltOutlined />}
              loading={generating}
              onClick={generate}
            >
              {posts.length ? '重新生成 3 条' : '生成 3 条微头条'}
            </Button>
          </Space>
        </div>

        {/* 今日生活感悟 · 一键生成并填入发布页 */}
        <div style={{
          marginTop: 16, borderRadius: 14, padding: '16px 18px',
          background: 'linear-gradient(135deg, var(--primary-soft), var(--surface))',
          border: '1px solid var(--primary)',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <div style={{ minWidth: 260, flex: 1 }}>
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1, color: 'var(--primary)' }}>
                今日生活感悟 · 每天自动换题
              </div>
              <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--text)', marginTop: 6, lineHeight: 1.4 }}>
                【{insightTopic.title}】
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 6, lineHeight: 1.7 }}>
                {insightTopic.category} · {insightTopic.hint}
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 230 }}>
              <Button
                type="primary"
                icon={<ThunderboltOutlined />}
                loading={oneClickBusy}
                onClick={oneClick}
              >
                一键生成并填入发布页
              </Button>
              <div style={{ fontSize: 10, color: 'var(--text-tertiary)', textAlign: 'center' }}>
                生成 → 查重 → 风险检查 → 填入发布页
              </div>
            </div>
          </div>
          {oneClickStep && (
            <div style={{ marginTop: 10, fontSize: 12, color: 'var(--primary)' }}>
              <Spin size="small" /> <span style={{ marginLeft: 6 }}>{oneClickStep}</span>
            </div>
          )}
          {oneClickError && (
            <Alert style={{ marginTop: 10 }} type="error" showIcon message={oneClickError} />
          )}
          {prepared && !oneClickBusy && (
            <Alert
              style={{ marginTop: 10 }}
              type="success"
              showIcon
              message="内容已填入头条发布页"
              description="请切到头条窗口核对文字和话题标签，然后回到页面下方点「确认发布」，再完成一次确认。程序不会自动提交。"
            />
          )}
        </div>

        {/* 今日灵感 */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10, marginTop: 16 }}>
          {angles.map((angle, i) => (
            <div key={angle.id} style={{
              borderRadius: 12, padding: '12px 14px', minHeight: 96,
              background: 'var(--surface-soft)', border: '1px solid var(--border)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{
                  width: 18, height: 18, borderRadius: 6, flexShrink: 0,
                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                  background: 'var(--primary-soft)', color: 'var(--primary)',
                  fontSize: 10, fontWeight: 800,
                }}>{i + 1}</span>
                <Tag style={{ marginInlineEnd: 0, fontSize: 10, lineHeight: '16px' }}>{angle.category}</Tag>
              </div>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', marginTop: 8 }}>
                {angle.title}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 4, lineHeight: 1.6 }}>
                {angle.hint}
              </div>
            </div>
          ))}
        </div>

        {error && (
          <Alert
            style={{ marginTop: 14 }}
            type="error"
            showIcon
            message={error}
            action={<Button size="small" onClick={generate} loading={generating}>重试</Button>}
          />
        )}

        {generating && posts.length === 0 && (
          <div style={{ marginTop: 50, textAlign: 'center', color: 'var(--text-tertiary)', fontSize: 13 }}>
            <Spin /> <span style={{ marginLeft: 10 }}>AI 正在写 3 条日常微头条…</span>
          </div>
        )}

        {posts.length > 0 && (
          <>
            <div style={{ marginTop: 22, marginBottom: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>备选内容</span>
              <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>点选一条，在下面继续修改</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
              {posts.map((post, i) => {
                const active = selected?.id === post.id
                return (
                  <button
                    key={post.id}
                    type="button"
                    onClick={() => { setSelectedId(post.id); setPrepared(false); setReview(null); setNotice('') }}
                    style={{
                      textAlign: 'left', cursor: 'pointer', borderRadius: 12,
                      padding: '12px 14px', minHeight: 132,
                      background: active ? 'var(--primary-soft)' : 'var(--surface)',
                      border: `1px solid ${active ? 'var(--primary)' : 'var(--border)'}`,
                      display: 'flex', flexDirection: 'column', gap: 6,
                      transition: 'all .18s',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: active ? 'var(--primary)' : 'var(--text-secondary)' }}>
                        方案 {i + 1} · {post.category}
                      </span>
                      {active && <CheckCircleOutlined style={{ color: 'var(--primary)', fontSize: 13 }} />}
                    </div>
                    <div style={{
                      fontSize: 12, color: 'var(--text)', lineHeight: 1.65,
                      display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical',
                      overflow: 'hidden', whiteSpace: 'pre-wrap',
                    }}>
                      {post.content}
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text-tertiary)', marginTop: 'auto' }}>
                      {post.content.length} 字
                    </div>
                  </button>
                )
              })}
            </div>

            {/* 编辑与发布 */}
            <div style={{
              marginTop: 16, borderRadius: 14, border: '1px solid var(--border)',
              background: 'var(--surface)', padding: '16px 18px',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <EditOutlined style={{ color: 'var(--primary)' }} />
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
                    编辑：{selected?.angle || '日常'}
                  </span>
                </div>
                <span style={{
                  fontSize: 11,
                  color: charCount > 2000 ? '#cf1322' : 'var(--text-tertiary)',
                }}>
                  {charCount} / 2000 字
                </span>
              </div>

              <Input.TextArea
                value={draft}
                onChange={e => updateDraft(e.target.value)}
                autoSize={{ minRows: 8, maxRows: 18 }}
                placeholder="写下今天想分享的日常…"
                style={{ fontSize: 13, lineHeight: 1.8 }}
              />

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 12, flexWrap: 'wrap' }}>
                <Space size={8} wrap>
                  <Button
                    size="small"
                    icon={<SafetyCertificateOutlined />}
                    onClick={check}
                    loading={reviewing}
                    disabled={!draft.trim()}
                  >
                    发布检查
                  </Button>
                  <Button size="small" icon={<CopyOutlined />} onClick={copyDraft}>复制</Button>
                  {!connected && (
                    <Button size="small" icon={<UserOutlined />} onClick={onOpenAccount}>
                      去登录头条号
                    </Button>
                  )}
                </Space>
                <Space size={8} wrap>
                  <Button
                    size="small"
                    type="primary"
                    ghost
                    icon={<SendOutlined />}
                    onClick={prepare}
                    loading={preparing}
                    disabled={!connected || !draft.trim() || !review || review.verdict === '不建议发表'}
                  >
                    填入头条发布页
                  </Button>
                  <Button
                    size="small"
                    type="primary"
                    danger
                    icon={<CheckCircleOutlined />}
                    onClick={confirm}
                    loading={confirming}
                    disabled={!prepared}
                  >
                    确认发布
                  </Button>
                </Space>
              </div>

              {!review && !reviewing && (
                <div style={{ marginTop: 8, fontSize: 11, color: 'var(--text-tertiary)', lineHeight: 1.7 }}>
                  发布前先点「发布检查」：查重、法律风险、事实风险各过一遍。检查后如果又改了内容，需要重新检查。
                </div>
              )}

              {(reviewing || review) && (
                <div style={{
                  marginTop: 12, borderRadius: 10, border: '1px solid var(--border)',
                  background: 'var(--surface-soft)', padding: '12px 14px',
                }}>
                  <div style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    gap: 8, flexWrap: 'wrap', marginBottom: 8,
                  }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
                      <SafetyCertificateOutlined /> 发布检查
                    </span>
                    <Space size={6}>
                      {review && (
                        <Tag color={review.source === 'local' ? 'gold' : 'blue'} style={{ marginInlineEnd: 0 }}>
                          {review.source === 'local' ? '本地规则预检' : 'AI 审核'}
                        </Tag>
                      )}
                      {review && (
                        <Tag color={VERDICT_COLOR[review.verdict] || 'default'} style={{ marginInlineEnd: 0 }}>
                          {review.verdict}
                        </Tag>
                      )}
                    </Space>
                  </div>

                  {reviewing && !review ? (
                    <div style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>
                      <Spin size="small" /> 正在查重、核查法律与事实风险…
                    </div>
                  ) : review ? (
                    <>
                      {review.warning && (
                        <div style={{
                          fontSize: 11, color: '#b26a00', background: '#fffbe6',
                          border: '1px solid #ffe58f', borderRadius: 6,
                          padding: '6px 8px', marginBottom: 8,
                        }}>
                          {review.warning}
                        </div>
                      )}
                      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 8 }}>
                        <RiskPill label="查重" level={review.plagiarism.risk} />
                        <RiskPill label="法律" level={review.legal.risk} />
                        <RiskPill label="事实" level={review.facts.risk} />
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.7 }}>{review.summary}</div>
                      {review.plagiarism.note && (
                        <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 4 }}>
                          查重说明：{review.plagiarism.note}
                        </div>
                      )}
                      {review.plagiarism.suspects.length > 0 && (
                        <div style={{ marginTop: 8 }}>
                          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 4 }}>
                            疑似高风险原句
                          </div>
                          {review.plagiarism.suspects.map((s, i) => (
                            <div key={i} style={{
                              fontSize: 11, color: 'var(--text-tertiary)', background: 'var(--surface)',
                              borderRadius: 6, padding: '6px 8px', marginBottom: 4,
                            }}>
                              “{s}”
                            </div>
                          ))}
                        </div>
                      )}
                      <IssueList title="法律问题" issues={review.legal.issues} />
                      <IssueList title="事实问题" issues={review.facts.issues} />
                      {review.checklist.length > 0 && (
                        <div style={{ marginTop: 8 }}>
                          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 2 }}>
                            发布前清单
                          </div>
                          {review.checklist.map((c, i) => (
                            <div key={i} style={{ fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.8 }}>
                              • {c}
                            </div>
                          ))}
                        </div>
                      )}
                      <div style={{ fontSize: 10, color: 'var(--text-tertiary)', marginTop: 8 }}>
                        {review.source === 'local' ? '本地规则预检' : 'AI 预检'}，不替代知网/维普等专业查重与法务审核 ·{' '}
                        {new Date(review.checkedAt).toLocaleTimeString('zh-CN')}
                      </div>
                    </>
                  ) : null}
                </div>
              )}

              {!connected && (
                <Alert
                  style={{ marginTop: 12 }}
                  type="warning"
                  showIcon
                  message="头条号尚未连接"
                  description="请先到「账号与发布」扫码登录，才能把微头条填入发布页。"
                />
              )}

              {prepared && (
                <Alert
                  style={{ marginTop: 12 }}
                  type="warning"
                  showIcon
                  message="内容已填入头条发布页"
                  description="请切到头条窗口检查文字和话题标签。确认无误后回到这里点「确认发布」，再完成一次确认，程序才会点击头条的发布按钮。如果你在头条窗口直接改过文字，请回应用同步修改并重新做发布检查。"
                />
              )}

              {notice && !prepared && !generating && (
                <div style={{ marginTop: 10, fontSize: 11, color: 'var(--text-tertiary)', lineHeight: 1.7 }}>
                  {notice}
                </div>
              )}
            </div>

            <div style={{ marginTop: 14, fontSize: 11, color: 'var(--text-tertiary)', lineHeight: 1.8 }}>
              微头条会直接提交到头条号，没有草稿预览步骤。检查通过后才能填入发布页；发布前请务必在头条窗口核对内容；遇到验证码请手动完成，程序不会绕过。
            </div>
          </>
        )}
      </div>
    </div>
  )
}