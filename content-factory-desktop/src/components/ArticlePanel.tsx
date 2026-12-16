import { Fragment } from 'react'
import { Button, Spin, Typography, Tag, Divider, Space, Empty, Statistic, Row, Col, Segmented } from 'antd'
import {
  SendOutlined, ReloadOutlined, CopyOutlined,
  FileTextOutlined, ClockCircleOutlined, SafetyCertificateOutlined,
  CloudUploadOutlined, PictureOutlined, DownloadOutlined, CheckCircleOutlined,
} from '@ant-design/icons'
import ReactMarkdown from 'react-markdown'
import type { HotTopic, Article } from '../types'
import type { ArticleReview, ReviewIssue, RiskLevel } from '../services/review'
import type { CoverResult, CoverTemplate } from '../services/cover'
import type { ArticleImage } from '../services/articleImages'

const { Title, Text } = Typography

const RISK_COLOR: Record<RiskLevel, string> = { 低: 'green', 中: 'orange', 高: 'red' }
const VERDICT_COLOR: Record<string, string> = {
  '可发表': 'green',
  '修改后可发表': 'orange',
  '不建议发表': 'red',
}
const COVER_TEMPLATE_LABEL: Record<string, string> = {
  news: '新闻',
  tech: '科技',
  life: '民生',
  ent: '娱乐',
}

interface Props {
  selectedTopic: HotTopic | null
  article: Article | null
  generating: boolean
  onGenerate: () => void
  onRegenerate: () => void
  review: ArticleReview | null
  reviewing: boolean
  onReview: () => void
  onPublish: () => void
  publishing: boolean
  publishReady: boolean
  publishPrepared: boolean
  onConfirmPublish: () => void
  confirmingPublish: boolean
  cover: CoverResult | null
  coverLoading: boolean
  coverTemplate: CoverTemplate
  onCoverTemplateChange: (value: CoverTemplate) => void
  onGenerateCover: () => void
  onDownloadCover: () => void
  onCoverInvalid: () => void
  images: ArticleImage[]
  imagesLoading: boolean
  onGenerateImages: () => void
}

function RiskItem({ label, level }: { label: string; level: RiskLevel }) {
  return (
    <span style={{ fontSize: 13 }}>
      {label}：<Tag color={RISK_COLOR[level]} style={{ marginLeft: 2 }}>{level}</Tag>
    </span>
  )
}

function IssueList({ title, issues }: { title: string; issues: ReviewIssue[] }) {
  if (issues.length === 0) return null
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 4 }}>
        {title}（{issues.length}）
      </div>
      {issues.map((it, i) => (
        <div key={i} style={{
          fontSize: 12, color: 'var(--text-secondary)', background: 'var(--surface-soft)',
          borderRadius: 6, padding: '8px 10px', marginBottom: 6,
        }}>
          <div style={{ marginBottom: 2 }}>
            <Tag color={RISK_COLOR[it.level]} style={{ fontSize: 10, lineHeight: '16px' }}>{it.level}</Tag>
            <b>{it.type}</b>
          </div>
          <div>{it.detail}</div>
          {it.fix && <div style={{ color: '#52c41a', marginTop: 2 }}>建议：{it.fix}</div>}
        </div>
      ))}
    </div>
  )
}

/**
 * 按配图锚点把正文拆成多个 Markdown 块，并在对应段落后插入配图。
 * 与 toutiaoPublisher 的插入逻辑保持同一套锚点规则。
 */
function renderArticleBody(markdown: string, images: ArticleImage[]) {
  if (!images.length) {
    return <ReactMarkdown>{markdown}</ReactMarkdown>
  }

  const blocks = markdown.split(/\n{2,}/).map(block => block.trim()).filter(Boolean)
  if (!blocks.length) {
    return <ReactMarkdown>{markdown}</ReactMarkdown>
  }

  const normalize = (text: string) => text.replace(/[\s#*_`>]/g, '').trim()
  const used = new Set<number>()
  const insertAfter = new Map<number, ArticleImage[]>()

  images.forEach((image, order) => {
    const anchor = normalize(image.anchor || '')
    let target = -1
    if (anchor) {
      for (let i = 0; i < blocks.length; i++) {
        if (used.has(i)) continue
        const blockText = normalize(blocks[i])
        if (blockText === anchor || (blockText.length > 8 && blockText.includes(anchor.slice(0, 24)))) {
          target = i
          break
        }
      }
    }
    if (target < 0) {
      target = Math.min(blocks.length - 1, Math.floor(((order + 1) * blocks.length) / (images.length + 1)))
    }
    used.add(target)
    const after = image.anchorType === 'heading' && target + 1 < blocks.length ? target + 1 : target
    const list = insertAfter.get(after) || []
    list.push(image)
    insertAfter.set(after, list)
  })

  return (
    <>
      {blocks.map((block, index) => (
        <Fragment key={index}>
          <ReactMarkdown>{block}</ReactMarkdown>
          {(insertAfter.get(index) || []).map(image => (
            <figure key={image.path} style={{ margin: '22px 0 26px' }}>
              <img
                src={image.url}
                alt={image.caption || image.heading}
                loading="lazy"
                style={{ width: '100%', display: 'block', borderRadius: 10 }}
              />
              <figcaption style={{
                fontSize: 12, color: 'var(--text-tertiary)', marginTop: 8, textAlign: 'center', lineHeight: 1.6,
              }}>
                {image.caption || image.heading}
              </figcaption>
            </figure>
          ))}
        </Fragment>
      ))}
    </>
  )
}

export function ArticlePanel({
  selectedTopic, article, generating, onGenerate, onRegenerate,
  review, reviewing, onReview,
  onPublish, publishing, publishReady,
  publishPrepared, onConfirmPublish, confirmingPublish,
  cover, coverLoading, coverTemplate,
  onCoverTemplateChange, onGenerateCover, onDownloadCover, onCoverInvalid,
  images, imagesLoading, onGenerateImages,
}: Props) {
  // 空状态：没有选中话题
  if (!selectedTopic) {
    return (
      <div style={{ minHeight: 'calc(100vh - 260px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Empty
          description={
            <div>
              <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 7, color: 'var(--text)' }}>欢迎使用 AI 内容工厂</div>
              <div style={{ color: 'var(--text-tertiary)', fontSize: 12, lineHeight: 1.8 }}>
                1. 左侧「热榜」看全网热点，或进「头条」模块用头条热榜 / 本地投稿<br />
                2. 用「灵感」找角度，选中一个话题<br />
                3. 生成文章后，完成封面、配图和头条发布
              </div>
            </div>
          }
          style={{ padding: 0 }}
        />
      </div>
    )
  }

  // 正在生成
  if (generating) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 'calc(100vh - 260px)', gap: 20 }}>
        <Spin size="large" />
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--text)', marginBottom: 8 }}>🤖 AI 正在创作中...</div>
          <div style={{ color: 'var(--text-tertiary)', fontSize: 13 }}>
            话题：{selectedTopic.title}
          </div>
        </div>
      </div>
    )
  }

  // 有已选话题但没有文章
  if (!article) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 'calc(100vh - 260px)', gap: 16 }}>
        <div style={{
          background: 'var(--surface)', padding: 24, borderRadius: 12, border: '1px solid var(--border)',
          maxWidth: 480, textAlign: 'center',
        }}>
          <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 12, color: 'var(--text)' }}>
            📌 已选中话题
          </div>
          <div style={{ fontSize: 18, fontWeight: 600, color: 'var(--primary-ink)', marginBottom: 6 }}>
            {selectedTopic.title}
          </div>
          <Space size={4}>
            <Tag color="red">{selectedTopic.source}</Tag>
            {selectedTopic.hotValue > 0 && (
              <Tag>{selectedTopic.hotValue > 10000 ? `${(selectedTopic.hotValue / 10000).toFixed(0)}万` : selectedTopic.hotValue}</Tag>
            )}
          </Space>
          <div style={{ marginTop: 20 }}>
            <Button
              type="primary"
              size="large"
              icon={<SendOutlined />}
              onClick={onGenerate}
              style={{ width: 200, height: 44, fontSize: 15 }}
            >
              生成文章
            </Button>
          </div>
        </div>
      </div>
    )
  }

  // 有文章：显示
  const contentWithoutTitle = article.content
    .replace(/^#\s+.+\n?/, '')
    .trim()

  return (
    <div>
      {/* 文章元数据 */}
      <Row gutter={16} style={{ marginBottom: 20 }}>
        <Col span={8}>
          <Statistic
            title="模型"
            value={article.model}
            valueStyle={{ fontSize: 14 }}
          />
        </Col>
        <Col span={8}>
          <Statistic
            title="Token消耗"
            value={`${article.usage?.inputTokens || 0} + ${article.usage?.outputTokens || 0}`}
            valueStyle={{ fontSize: 14 }}
          />
        </Col>
        <Col span={8}>
          <Statistic
            title="生成时间"
            value={article.createdAt ? new Date(article.createdAt).toLocaleTimeString('zh-CN') : '-'}
            prefix={<ClockCircleOutlined />}
            valueStyle={{ fontSize: 14 }}
          />
        </Col>
      </Row>

      {/* 操作按钮 */}
      <Space style={{ marginBottom: 16 }} wrap>
        <Button icon={<ReloadOutlined />} onClick={onRegenerate} size="small">
          重新生成
        </Button>
        <Button
          icon={<CopyOutlined />}
          size="small"
          onClick={() => {
            navigator.clipboard.writeText(`# ${article.title}\n\n${contentWithoutTitle}`)
          }}
        >
          复制全文
        </Button>
        <Button icon={<FileTextOutlined />} size="small" disabled>
          导出文件
        </Button>
        <Tag>{article.style}</Tag>
        <Divider type="vertical" style={{ margin: '0 2px' }} />
        <span style={{ fontSize: 11, color: 'var(--text-tertiary)', fontWeight: 600 }}>头条发布</span>
        <Button
          icon={<SafetyCertificateOutlined />}
          size="small"
          onClick={onReview}
          loading={reviewing}
        >
          发布检查
        </Button>
        <Button
          icon={<CloudUploadOutlined />}
          size="small"
          type={publishReady && !publishPrepared ? 'primary' : 'default'}
          onClick={onPublish}
          loading={publishing}
        >
          {publishReady ? (publishPrepared ? '重新填入发布页' : '填入发布页') : '绑定头条号'}
        </Button>
        {publishPrepared && (
          <Button
            icon={<CheckCircleOutlined />}
            size="small"
            danger
            type="primary"
            onClick={onConfirmPublish}
            loading={confirmingPublish}
          >
            确认发布
          </Button>
        )}
      </Space>

      {!publishReady ? (
        <div style={{ fontSize: 11, color: '#bbb', marginTop: -6, marginBottom: 14 }}>
          发布到头条需要先扫码绑定头条号；程序会打开发布页并填入内容，最终发布由你确认。
        </div>
      ) : publishPrepared ? (
        <div style={{
          fontSize: 12, color: '#d46b08', background: '#fffbe6',
          border: '1px solid #ffe58f', borderRadius: 6,
          padding: '6px 10px', marginTop: -6, marginBottom: 14,
        }}>
          发布页已填入内容。请在头条窗口检查标题、正文、封面和配图，确认无误后点「确认发布」。确认后会直接提交上线。
        </div>
      ) : (
        <div style={{ fontSize: 11, color: '#bbb', marginTop: -6, marginBottom: 14 }}>
          程序只填入内容，不会自动发布；检查无误后再点「确认发布」。
        </div>
      )}

      {/* 主题封面 */}
      <div style={{
        marginBottom: 20, borderRadius: 12, border: '1px solid var(--border)',
        background: 'var(--surface)', padding: 16,
      }}>
        <div style={{ display: 'flex', gap: 16, alignItems: 'stretch', flexWrap: 'wrap' }}>
          <div style={{
            width: 320, maxWidth: '100%', aspectRatio: '1200 / 935', position: 'relative',
            flexShrink: 0, borderRadius: 8, overflow: 'hidden',
            background: 'linear-gradient(135deg, #1d2b64 0%, #0b1020 55%, #3a0d2e 100%)',
            border: cover ? 'none' : '1px dashed #d9d9d9',
          }}>
            {cover ? (
              <img
                src={cover.url}
                alt="主题封面"
                onError={onCoverInvalid}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            ) : (
              <div style={{
                position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
                alignItems: 'center', justifyContent: 'center', gap: 8,
                color: 'rgba(255,255,255,.75)',
              }}>
                <PictureOutlined style={{ fontSize: 34 }} />
                <div style={{ fontSize: 13 }}>生成一张与主题匹配的封面</div>
                <div style={{ fontSize: 11, color: 'rgba(255,255,255,.42)' }}>1200 × 935 · 头条单图比例</div>
              </div>
            )}
            {coverLoading && (
              <div style={{
                position: 'absolute', inset: 0, background: 'rgba(0,0,0,.45)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <Spin />
              </div>
            )}
          </div>

          <div style={{ flex: 1, minWidth: 260, display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ fontWeight: 700, fontSize: 14 }}>
                <PictureOutlined /> 主题封面
              </span>
              {cover && (
                <Tag color="blue" style={{ marginInlineEnd: 0 }}>
                  {COVER_TEMPLATE_LABEL[cover.template] || cover.template}模板
                </Tag>
              )}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 4, lineHeight: 1.7 }}>
              按标题、城市和文章风格自动配色，比例对齐头条号单图封面；生成后会随「发布到头条」自动上传。
            </div>
            <div style={{ marginTop: 10 }}>
              <Segmented
                size="small"
                value={coverTemplate}
                onChange={v => onCoverTemplateChange(v as CoverTemplate)}
                options={[
                  { label: '自动', value: 'auto' },
                  { label: '新闻', value: 'news' },
                  { label: '科技', value: 'tech' },
                  { label: '民生', value: 'life' },
                  { label: '娱乐', value: 'ent' },
                ]}
              />
            </div>
            <Space size={8} style={{ marginTop: 12 }}>
              <Button
                size="small"
                type="primary"
                icon={<PictureOutlined />}
                loading={coverLoading}
                onClick={onGenerateCover}
              >
                {cover ? '重新生成' : '生成封面'}
              </Button>
              {cover && (
                <Button size="small" icon={<DownloadOutlined />} onClick={onDownloadCover}>
                  下载封面
                </Button>
              )}
            </Space>
            <div style={{ fontSize: 11, color: '#bbb', marginTop: 8 }}>
              封面会按标题匹配 AI 写实底图，失败时回退本地插画；换模板后点「重新生成」切换风格，下载后可手动用于其他平台。
            </div>
          </div>
        </div>
      </div>

      {/* 文章配图 */}
      <div style={{
        marginBottom: 20, borderRadius: 12, border: '1px solid var(--border)',
        background: 'var(--surface)', padding: 16,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ fontWeight: 700, fontSize: 14 }}>
            <PictureOutlined /> 文章配图
          </span>
          <Tag color={images.length ? 'blue' : 'default'} style={{ marginInlineEnd: 0 }}>
            {images.length ? `${images.length} 张` : '未生成'}
          </Tag>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 4, lineHeight: 1.7 }}>
          按文章小标题自动生成 2–3 张编辑卡片，发布时会插入到对应段落之后；配图优先用本地 AI 生成写实底图并叠加标题（首次约 1 分钟，之后复用缓存），失败时回退本地插画，不抓取外部图库。
        </div>

        {(images.length > 0 || imagesLoading) && (
          <div style={{
            display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))',
            gap: 10, marginTop: 12,
          }}>
            {images.map(image => (
              <div key={image.path} style={{
                border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden', background: 'var(--surface-soft)',
              }}>
                <div style={{ aspectRatio: '16 / 9', background: '#111' }}>
                  <img
                    src={image.url}
                    alt={image.heading}
                    loading="lazy"
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                </div>
                <div style={{
                  padding: '6px 8px', fontSize: 11, color: 'var(--text-secondary)',
                  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                }}>
                  {image.index}. {image.heading}
                </div>
              </div>
            ))}
            {imagesLoading && (
              <div style={{
                aspectRatio: '16 / 9', border: '1px dashed #d9d9d9', borderRadius: 8,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                gap: 8, color: 'var(--text-tertiary)', fontSize: 12,
              }}>
                <Spin size="small" /> 生成中
              </div>
            )}
          </div>
        )}

        <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <Button
            size="small"
            type="primary"
            icon={<PictureOutlined />}
            loading={imagesLoading}
            onClick={onGenerateImages}
          >
            {images.length ? '重新生成配图' : '生成配图'}
          </Button>
          <span style={{ fontSize: 11, color: '#bbb' }}>配图会跟随「发布到头条」自动插入正文。</span>
        </div>
      </div>

      <Divider style={{ margin: '8px 0 20px' }} />

      {/* 发布前检查 */}
      {(reviewing || review) && (
        <div style={{
          marginBottom: 20, borderRadius: 12, border: '1px solid var(--border)',
          background: 'var(--surface)', padding: '16px 20px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <span style={{ fontWeight: 700, fontSize: 14 }}>
              <SafetyCertificateOutlined /> 发布前检查
            </span>
            <Space size={6}>
              {review && (
                <Tag color={review.source === 'local' ? 'gold' : 'blue'}>
                  {review.source === 'local' ? '本地规则预检' : 'AI 审核'}
                </Tag>
              )}
              {review && <Tag color={VERDICT_COLOR[review.verdict] || 'default'}>{review.verdict}</Tag>}
            </Space>
          </div>

          {reviewing && !review ? (
            <div style={{ color: 'var(--text-tertiary)', fontSize: 13 }}>
              <Spin size="small" /> 正在查重、核查法律与事实风险...
            </div>
          ) : review ? (
            <>
              {review.warning && (
                <div style={{
                  fontSize: 12, color: '#b26a00', background: '#fffbe6',
                  border: '1px solid #ffe58f', borderRadius: 6,
                  padding: '6px 10px', marginBottom: 10,
                }}>
                  {review.warning}
                </div>
              )}
              <div style={{ display: 'flex', gap: 16, marginBottom: 10, flexWrap: 'wrap' }}>
                <RiskItem label="查重风险" level={review.plagiarism.risk} />
                <RiskItem label="法律风险" level={review.legal.risk} />
                <RiskItem label="事实风险" level={review.facts.risk} />
              </div>
              <div style={{ fontSize: 13, color: '#555', marginBottom: 10 }}>{review.summary}</div>
              {review.plagiarism.note && (
                <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginBottom: 8 }}>
                  查重说明：{review.plagiarism.note}
                </div>
              )}
              {review.plagiarism.suspects.length > 0 && (
                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 4 }}>疑似高风险原句</div>
                  {review.plagiarism.suspects.map((s, i) => (
                    <div key={i} style={{
                      fontSize: 12, color: 'var(--text-tertiary)', background: 'var(--surface-soft)',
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
                <div style={{ marginTop: 10 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 4 }}>发表前清单</div>
                  {review.checklist.map((c, i) => (
                    <div key={i} style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.9 }}>• {c}</div>
                  ))}
                </div>
              )}
              <div style={{ fontSize: 11, color: '#bbb', marginTop: 10 }}>
                {review.source === 'local' ? '本地规则预检' : 'AI 预检'}，不替代知网/维普等专业查重与法务审核 · {new Date(review.checkedAt).toLocaleTimeString('zh-CN')}
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* 文章内容 */}
      <div style={{
        background: 'var(--surface)', padding: '32px 40px', borderRadius: 12,
        border: '1px solid var(--border)', minHeight: 400,
      }}>
        <Title level={2} style={{ marginBottom: article.activity ? 12 : 24, fontSize: 24, lineHeight: 1.4 }}>
          {article.title}
        </Title>
        {article.activity && (
          <div style={{ marginBottom: 20, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <Tag color="volcano" style={{ marginInlineEnd: 0 }}>
              本地投稿活动 · {article.activity.taskTitle}
            </Tag>
            <Tag style={{ marginInlineEnd: 0 }}>{article.activity.topic}</Tag>
            {article.localCity && <Tag style={{ marginInlineEnd: 0 }}>{article.localCity}</Tag>}
          </div>
        )}
        <div className="article-content">
          {renderArticleBody(contentWithoutTitle, images)}
        </div>
      </div>
    </div>
  )
}