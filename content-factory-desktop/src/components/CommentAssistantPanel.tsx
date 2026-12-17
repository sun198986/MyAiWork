import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Button, Empty, Input, Modal, Space, Switch, Tag, message } from 'antd'
import {
  CheckCircleFilled, CloseCircleFilled, CopyOutlined, DownloadOutlined,
  ExclamationCircleFilled, FormOutlined, InfoCircleFilled, ReloadOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons'
import type { ModelChoice } from '../types'
import {
  checkCommentLocal, checkCommentRelevance, extractArticle, generateCommentDrafts,
  getLastCommentUrl, prepareComment,
} from '../services/commentDrafts'
import type { CommentCheck, CommentDraft, ExtractedPost } from '../services/commentDrafts'
import { archiveDocument } from '../services/documents'

interface Props {
  apiKey: string
  model: ModelChoice
}

const STORAGE_KEY = 'cf_comment_assistant'

interface SavedState {
  url: string
  title: string
  content: string
  posts: ExtractedPost[]
  selectedPostId: string
  drafts: CommentDraft[]
}

function readSaved(): SavedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { url: '', title: '', content: '', posts: [], selectedPostId: '', drafts: [] }
    const data = JSON.parse(raw)
    return {
      url: String(data?.url || ''),
      title: String(data?.title || ''),
      content: String(data?.content || ''),
      posts: Array.isArray(data?.posts)
        ? data.posts.filter((item: any) => item?.id && item?.content).slice(0, 30)
        : [],
      selectedPostId: String(data?.selectedPostId || ''),
      drafts: Array.isArray(data?.drafts)
        ? data.drafts.filter((item: any) => item?.text).slice(0, 3)
        : [],
    }
  } catch {
    return { url: '', title: '', content: '', posts: [], selectedPostId: '', drafts: [] }
  }
}

function formatPostTime(timestamp: number) {
  if (!timestamp) return ''
  const date = new Date(timestamp * 1000)
  if (Number.isNaN(date.getTime())) return ''
  const diff = Date.now() - date.getTime()
  if (diff >= 0 && diff < 60_000) return '刚刚'
  if (diff >= 0 && diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`
  if (diff >= 0 && diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`
  return `${date.getMonth() + 1}-${date.getDate()}`
}

function CheckIcon({ level }: { level: CommentCheck['level'] }) {
  if (level === 'ok') return <CheckCircleFilled style={{ color: '#16a34a' }} />
  if (level === 'warn') return <ExclamationCircleFilled style={{ color: '#d97706' }} />
  if (level === 'block') return <CloseCircleFilled style={{ color: '#dc2626' }} />
  return <InfoCircleFilled style={{ color: '#2563eb' }} />
}

interface CheckState {
  draft: CommentDraft
  targetUrl: string
  checks: CommentCheck[]
  blocked: boolean
  hasWarning: boolean
}

function copyText(text: string) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text)
  return new Promise<void>((resolve, reject) => {
    try {
      const area = document.createElement('textarea')
      area.value = text
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      document.body.removeChild(area)
      resolve()
    } catch (err) {
      reject(err)
    }
  })
}

export function CommentAssistantPanel({ apiKey, model }: Props) {
  const [initial] = useState(readSaved)
  const [url, setUrl] = useState(initial.url)
  const [title, setTitle] = useState(initial.title)
  const [content, setContent] = useState(initial.content)
  const [posts, setPosts] = useState<ExtractedPost[]>(initial.posts)
  const [selectedPostId, setSelectedPostId] = useState(initial.selectedPostId)
  const [onlyQuestions, setOnlyQuestions] = useState(true)
  const [drafts, setDrafts] = useState<CommentDraft[]>(initial.drafts)
  const [extracting, setExtracting] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [checkingId, setCheckingId] = useState('')
  const [preparing, setPreparing] = useState(false)
  const [checkState, setCheckState] = useState<CheckState | null>(null)
  const autoLoadedRef = useRef(false)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        url, title, content, posts, selectedPostId, drafts,
      }))
    } catch {
      // 正文过长时 localStorage 可能写不进去，不影响本次使用
    }
  }, [url, title, content, posts, selectedPostId, drafts])

  // 评论草稿归档到仓库内 workspace/documents/comments/
  useEffect(() => {
    if (!drafts.length) return
    const timer = window.setTimeout(() => {
      drafts.forEach((draft, index) => {
        if (!draft.text.trim()) return
        void archiveDocument({
          kind: 'comments',
          id: `comment-${draft.id}`,
          title: title || `评论草稿 ${index + 1}`,
          content: draft.text,
          meta: {
            url,
            selectedPostId,
            draftIndex: index + 1,
          },
        })
      })
    }, 1500)
    return () => window.clearTimeout(timer)
  }, [drafts, title, url, selectedPostId])

  const applyPost = useCallback((post: ExtractedPost) => {
    setSelectedPostId(post.id)
    setContent(post.content)
    const firstLine = post.content.split(/\n+/)[0].replace(/#[^#\s]+#/g, '').trim()
    setTitle((firstLine || post.author || '').slice(0, 60))
    setDrafts([])
  }, [])

  const handleExtract = useCallback(async (targetUrl?: string) => {
    const target = String(targetUrl ?? url).trim()
    if (!target) {
      message.warning('先粘贴头条文章链接')
      return
    }
    setExtracting(true)
    setError('')
    try {
      const data = await extractArticle(target)
      const list = data.posts || []
      setPosts(list)
      if (list.length === 1) {
        applyPost(list[0])
        message.success('已读取帖子，可以生成评论了')
      } else if (list.length > 1) {
        setSelectedPostId('')
        setTitle('')
        setContent('')
        setDrafts([])
        const hotCount = list.filter(post => post.isQuestion && (post.heat || 0) > 0).length
        message.success(hotCount
          ? `读到 ${list.length} 条帖子，其中 ${hotCount} 条提问有评论/点赞，已按热度排序`
          : `读到 ${list.length} 条帖子，当前提问暂无评论/点赞，已按提问质量排序`)
      } else {
        setSelectedPostId('')
        setTitle(data.title || '')
        setContent(data.content || '')
        setDrafts([])
        message.success('已读取文章正文，可以生成评论了')
      }
    } catch (err: any) {
      const text = err?.message || '读取文章失败'
      setError(text)
      message.error(text)
    } finally {
      setExtracting(false)
    }
  }, [applyPost, url])

  // 首次打开：有上次的链接就直接预填并读取，不让用户再粘一遍
  useEffect(() => {
    if (autoLoadedRef.current) return
    autoLoadedRef.current = true
    if (url.trim()) {
      const needsHeat = posts.length > 1
        && !drafts.length
        && posts.some(post => typeof post.heat !== 'number')
      if ((!content.trim() && !posts.length) || needsHeat) void handleExtract(url)
      return
    }
    getLastCommentUrl()
      .then((last) => {
        if (!last) return
        setUrl(last)
        void handleExtract(last)
      })
      .catch(() => {})
    // 只在挂载时执行一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleGenerate = useCallback(async () => {
    if (!content.trim()) {
      message.warning('先粘贴文章正文，或点「读取正文」')
      return
    }
    setLoading(true)
    setError('')
    try {
      const result = await generateCommentDrafts({ title, content }, model, apiKey)
      if (result.error) {
        setError(result.error)
        message.error(result.error)
        return
      }
      setDrafts(result.drafts)
      message.success(`已生成 ${result.drafts.length} 条评论草稿`)
    } finally {
      setLoading(false)
    }
  }, [apiKey, content, model, title])

  const updateDraft = useCallback((id: string, text: string) => {
    setDrafts(prev => prev.map(item => (item.id === id ? { ...item, text } : item)))
  }, [])

  const copyDraft = useCallback(async (draft: CommentDraft) => {
    if (!draft.text.trim()) return
    try {
      await copyText(draft.text)
      message.success('已复制，去文章下面粘贴发送')
    } catch {
      message.error('复制失败，请手动选中文字')
    }
  }, [])

  const handleCheckAndPrepare = useCallback(async (draft: CommentDraft) => {
    if (!draft.text.trim()) {
      message.warning('这条草稿是空的')
      return
    }
    const post = posts.find(item => item.id === selectedPostId)
    const directUrl = url.trim()
    const targetUrl = post?.url || (/\/w\/\d+\/?$/.test(directUrl) ? directUrl : '')
    if (!targetUrl) {
      message.warning('填入评论只支持单条帖子，先在上面的列表里选一条')
      return
    }

    setCheckingId(draft.id)
    try {
      const [local, relevance] = await Promise.all([
        checkCommentLocal({ url: targetUrl, text: draft.text }),
        checkCommentRelevance({ title, content, text: draft.text }, model, apiKey),
      ])
      const checks: CommentCheck[] = [
        ...local.checks,
        {
          id: 'relevance',
          label: '是否跑题',
          level: relevance.status === 'ok' ? 'ok' : relevance.status === 'warn' ? 'warn' : 'info',
          detail: relevance.reason,
        },
      ]
      setCheckState({
        draft,
        targetUrl: local.postUrl || targetUrl,
        checks,
        blocked: checks.some(item => item.level === 'block'),
        hasWarning: checks.some(item => item.level === 'warn'),
      })
    } catch (err: any) {
      message.error(err?.message || '检查失败')
    } finally {
      setCheckingId('')
    }
  }, [apiKey, content, model, posts, selectedPostId, title, url])

  const handleConfirmFill = useCallback(async () => {
    if (!checkState) return
    setPreparing(true)
    try {
      const result = await prepareComment({
        url: checkState.targetUrl,
        text: checkState.draft.text,
        title,
      })
      if (result.submitEnabled === false) {
        message.warning(result.message || '已填入，但「评论」按钮还是灰的', 10)
      } else {
        message.success(result.message || '已填入评论框，还没有发送', 8)
      }
      setCheckState(null)
    } catch (err: any) {
      if (Array.isArray(err?.checks) && err.checks.length) {
        setCheckState(prev => (prev ? {
          ...prev,
          checks: err.checks,
          blocked: Boolean(err.blocked),
          hasWarning: err.checks.some((item: CommentCheck) => item.level === 'warn'),
        } : prev))
      }
      message.error(err?.message || '填入失败')
    } finally {
      setPreparing(false)
    }
  }, [checkState, title])

  const clearAll = useCallback(() => {
    setUrl('')
    setTitle('')
    setContent('')
    setPosts([])
    setSelectedPostId('')
    setDrafts([])
    setError('')
  }, [])

  const questionPosts = posts.filter(post => post.isQuestion)
  const filterActive = onlyQuestions && questionPosts.length > 0
  const visiblePosts = filterActive ? questionPosts : posts
  const hasHeat = visiblePosts.some(post => (post.heat || 0) > 0)

  return (
    <div className="app-card" style={{
      flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden',
    }}>
      <div style={{
        padding: '18px 20px', borderBottom: '1px solid var(--border)',
        display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16,
      }}>
        <div>
          <div style={{ fontWeight: 800, fontSize: 18 }}>评论助手</div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 5, lineHeight: 1.7 }}>
            粘贴头条文章链接或正文，生成 3 条大白话评论草稿。话题页会按热度排序，并可只看提问；可以一键填入评论框，但不会替你发送。
          </div>
        </div>
        <Space size={6} wrap>
          <Tag color="blue" style={{ marginInlineEnd: 0 }}>大白话 · 实在话</Tag>
          <Tag color="orange" style={{ marginInlineEnd: 0 }}>只填入 · 不发送</Tag>
        </Space>
      </div>

      <div style={{
        flex: 1, overflow: 'auto', padding: 20,
        display: 'flex', gap: 20, flexWrap: 'wrap', alignContent: 'flex-start',
      }}>
        {/* 左：文章输入 */}
        <div style={{ flex: '1 1 360px', minWidth: 300, maxWidth: 540 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6 }}>
            文章链接
          </div>
          <Space.Compact style={{ width: '100%' }}>
            <Input
              value={url}
              onChange={e => setUrl(e.target.value)}
              placeholder="https://www.toutiao.com/article/..."
              allowClear
              onPressEnter={() => handleExtract()}
            />
            <Button
              icon={<DownloadOutlined />}
              loading={extracting}
              onClick={() => handleExtract()}
            >
              读取正文
            </Button>
          </Space.Compact>
          <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 5 }}>
            读取失败就直接把正文粘到下面。话题页会逐条读取评论/点赞来排热度，约多花 10-20 秒。
          </div>

          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', margin: '14px 0 6px' }}>
            文章标题（可选）
          </div>
          <Input
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="不填也可以，评论会按正文写"
            allowClear
          />

          {posts.length > 1 && (
            <div style={{ marginTop: 14 }}>
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                gap: 8, marginBottom: 6,
              }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
                  选择要评论的帖子（{visiblePosts.length} 条{filterActive ? ' · 只看提问' : ''}）
                </span>
                <span style={{
                  display: 'inline-flex', alignItems: 'center', gap: 5,
                  fontSize: 11, color: 'var(--text-tertiary)',
                }}>
                  <Switch size="small" checked={onlyQuestions} onChange={setOnlyQuestions} />
                  只看提问
                </span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginBottom: 6, lineHeight: 1.7 }}>
                {hasHeat
                  ? '按热度排序：评论 × 3 + 点赞'
                  : '当前提问暂无评论/点赞，按提问质量排序'}
                {!filterActive && onlyQuestions ? '；没识别到提问，先显示全部' : ''}
                {' · '}点一条自动填入
              </div>
              <div style={{
                maxHeight: 260, overflow: 'auto',
                border: '1px solid var(--border)', borderRadius: 10,
                background: 'var(--surface)',
              }}>
                {visiblePosts.map((post, index) => {
                  const active = post.id === selectedPostId
                  return (
                    <button
                      key={post.id}
                      type="button"
                      onClick={() => applyPost(post)}
                      style={{
                        display: 'block', width: '100%', textAlign: 'left',
                        padding: '10px 12px', border: 'none',
                        borderBottom: index === visiblePosts.length - 1 ? 'none' : '1px solid var(--border)',
                        background: active ? 'var(--primary-soft)' : 'transparent',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        gap: 8, fontSize: 11, color: 'var(--text-tertiary)',
                      }}>
                        <span style={{
                          fontWeight: 700,
                          color: active ? 'var(--primary)' : 'var(--text-secondary)',
                        }}>
                          {post.author || '匿名用户'}
                        </span>
                        <span style={{
                          display: 'inline-flex', alignItems: 'center', gap: 6,
                          justifyContent: 'flex-end', flexWrap: 'wrap',
                        }}>
                          {(post.heat || 0) > 0 && (
                            <Tag
                              color="volcano"
                              bordered={false}
                              style={{
                                marginInlineEnd: 0, fontSize: 10, lineHeight: '16px',
                                paddingInline: 5,
                              }}
                            >
                              热 {post.heat}
                            </Tag>
                          )}
                          {typeof post.commentCount === 'number' && (
                            <span>评论 {post.commentCount} · 赞 {post.likeCount || 0}</span>
                          )}
                          <span>{formatPostTime(post.time)}</span>
                        </span>
                      </div>
                      <div style={{
                        marginTop: 4, fontSize: 12.5, lineHeight: 1.65,
                        color: active ? 'var(--text)' : 'var(--text-secondary)',
                        display: '-webkit-box', WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical', overflow: 'hidden',
                      }}>
                        {post.content}
                      </div>
                      {active && (
                        <div style={{ marginTop: 4, fontSize: 11, color: 'var(--primary)' }}>
                          已选择这条
                        </div>
                      )}
                    </button>
                  )
                })}
              </div>
              {selectedPostId && (
                <a
                  href={posts.find(post => post.id === selectedPostId)?.url}
                  target="_blank"
                  rel="noreferrer"
                  style={{ display: 'inline-block', marginTop: 6, fontSize: 12 }}
                >
                  打开原帖
                </a>
              )}
            </div>
          )}

          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', margin: '14px 0 6px' }}>
            文章正文 / 你想评论的内容
          </div>
          <Input.TextArea
            value={content}
            onChange={e => setContent(e.target.value)}
            placeholder="把文章正文粘到这里，或点上面的「读取正文」自动填入"
            autoSize={{ minRows: 10, maxRows: 18 }}
            style={{ fontSize: 13, lineHeight: 1.7 }}
          />
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            gap: 10, marginTop: 10, flexWrap: 'wrap',
          }}>
            <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
              {content.trim().length} 字
            </span>
            <Space>
              <Button size="small" onClick={clearAll}>清空</Button>
              <Button
                type="primary"
                icon={<ThunderboltOutlined />}
                loading={loading}
                onClick={handleGenerate}
              >
                生成 3 条评论
              </Button>
            </Space>
          </div>

          {error && (
            <Alert
              type="error"
              showIcon
              message={error}
              style={{ marginTop: 12 }}
              closable
              onClose={() => setError('')}
            />
          )}

          <div style={{
            marginTop: 14, padding: '10px 12px', borderRadius: 10,
            background: 'var(--surface-soft)', border: '1px solid var(--border)',
            fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.8,
          }}>
            口吻按「大白话、实在话」写：扣住文章里的具体细节，不喊口号、不上价值、不编经历。
            生成后自己改一改，确认贴合文章再发；一天发多少条、发在哪篇文章，由你自己控制。
          </div>
        </div>

        {/* 右：草稿 */}
        <div style={{ flex: '1 1 420px', minWidth: 300 }}>
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            gap: 10, marginBottom: 10,
          }}>
            <span style={{ fontSize: 13, fontWeight: 700 }}>
              评论草稿
              <Tag style={{ marginLeft: 8 }}>{drafts.length} 条</Tag>
            </span>
            {drafts.length > 0 && (
              <Button
                size="small"
                icon={<ReloadOutlined />}
                loading={loading}
                onClick={handleGenerate}
              >
                换一批
              </Button>
            )}
          </div>

          {drafts.length === 0 ? (
            <div style={{
              border: '1px dashed var(--border)', borderRadius: 12,
              padding: '36px 16px', background: 'var(--surface-soft)',
            }}>
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="还没有草稿，先把文章正文粘到左边"
              />
            </div>
          ) : (
            drafts.map((draft, index) => (
              <div key={draft.id} style={{
                border: '1px solid var(--border)', borderRadius: 12,
                padding: '12px 14px', marginBottom: 10,
                background: 'var(--surface-soft)',
              }}>
                <div style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  gap: 10, marginBottom: 6,
                }}>
                  <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                    草稿 {index + 1} · {draft.text.length} 字
                  </span>
                  <Space size={4}>
                    <Button
                      size="small"
                      type="text"
                      icon={<CopyOutlined />}
                      onClick={() => copyDraft(draft)}
                    >
                      复制
                    </Button>
                    <Button
                      size="small"
                      icon={<FormOutlined />}
                      loading={checkingId === draft.id}
                      onClick={() => handleCheckAndPrepare(draft)}
                    >
                      填入评论
                    </Button>
                  </Space>
                </div>
                <Input.TextArea
                  value={draft.text}
                  onChange={e => updateDraft(draft.id, e.target.value)}
                  autoSize={{ minRows: 2, maxRows: 5 }}
                  style={{
                    fontSize: 14, lineHeight: 1.85, background: 'transparent',
                    border: 'none', padding: 0, boxShadow: 'none', resize: 'none',
                  }}
                />
              </div>
            ))
          )}

          {drafts.length > 0 && (
            <div style={{ fontSize: 11, color: 'var(--text-tertiary)', lineHeight: 1.8 }}>
              「填入评论」只把文字写进头条评论框，停在发送前；发不发、什么时候发，你自己点。
              评论是公开内容，发送前自己再看一遍。
            </div>
          )}
        </div>
      </div>

      <Modal
        open={Boolean(checkState)}
        title="填入前检查"
        width={540}
        maskClosable={!preparing}
        closable={!preparing}
        onCancel={() => { if (!preparing) setCheckState(null) }}
        footer={checkState ? [
          <Button
            key="cancel"
            disabled={preparing}
            onClick={() => setCheckState(null)}
          >
            {checkState.blocked ? '知道了' : '取消'}
          </Button>,
          <Button
            key="fill"
            type="primary"
            danger={checkState.hasWarning}
            disabled={checkState.blocked}
            loading={preparing}
            onClick={handleConfirmFill}
          >
            {checkState.blocked ? '不能填入' : checkState.hasWarning ? '仍然填入' : '填入评论'}
          </Button>,
        ] : null}
      >
        {checkState && (
          <>
            <Alert
              type="info"
              showIcon
              message="只填入，不发送"
              description="程序只把评论写进输入框，不会点发送。填入后请到浏览器里自己检查，再点发送。"
            />
            <div style={{
              marginTop: 10, fontSize: 11, color: 'var(--text-tertiary)',
              wordBreak: 'break-all',
            }}>
              目标帖子：{checkState.targetUrl}
            </div>

            <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {checkState.checks.map(item => (
                <div
                  key={item.id}
                  style={{
                    display: 'flex', alignItems: 'flex-start', gap: 8,
                    padding: '8px 10px', borderRadius: 8,
                    border: '1px solid var(--border)', background: 'var(--surface-soft)',
                  }}
                >
                  <span style={{ lineHeight: '20px' }}><CheckIcon level={item.level} /></span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700 }}>{item.label}</div>
                    <div style={{
                      marginTop: 2, fontSize: 12, lineHeight: 1.7,
                      color: 'var(--text-secondary)', wordBreak: 'break-word',
                    }}>
                      {item.detail}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {checkState.blocked && (
              <Alert
                type="error"
                showIcon
                style={{ marginTop: 12 }}
                message="这条不能填入"
                description="先把标红的内容改掉，或者换一条草稿。"
              />
            )}
            {!checkState.blocked && checkState.hasWarning && (
              <Alert
                type="warning"
                showIcon
                style={{ marginTop: 12 }}
                message="有提醒项"
                description="确认没问题再点「仍然填入」；填入后仍然不会自动发送。"
              />
            )}
          </>
        )}
      </Modal>
    </div>
  )
}