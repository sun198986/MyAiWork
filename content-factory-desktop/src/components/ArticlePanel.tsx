import { Button, Spin, Typography, Tag, Divider, Space, Empty, Statistic, Row, Col } from 'antd'
import {
  SendOutlined, ReloadOutlined, CopyOutlined,
  FileTextOutlined, ClockCircleOutlined, SafetyCertificateOutlined,
} from '@ant-design/icons'
import ReactMarkdown from 'react-markdown'
import type { HotTopic, Article } from '../types'
import type { ArticleReview, ReviewIssue, RiskLevel } from '../services/review'

const { Title, Text } = Typography

const RISK_COLOR: Record<RiskLevel, string> = { 低: 'green', 中: 'orange', 高: 'red' }
const VERDICT_COLOR: Record<string, string> = {
  '可发表': 'green',
  '修改后可发表': 'orange',
  '不建议发表': 'red',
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
      <div style={{ fontSize: 12, fontWeight: 700, color: '#666', marginBottom: 4 }}>
        {title}（{issues.length}）
      </div>
      {issues.map((it, i) => (
        <div key={i} style={{
          fontSize: 12, color: '#666', background: '#fafafa',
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

export function ArticlePanel({
  selectedTopic, article, generating, onGenerate, onRegenerate,
  review, reviewing, onReview,
}: Props) {
  // 空状态：没有选中话题
  if (!selectedTopic) {
    return (
      <Empty
        description={
          <div>
            <div style={{ fontSize: 18, fontWeight: 600, marginBottom: 8, color: '#333' }}>欢迎使用 AI 内容工厂</div>
            <div style={{ color: '#999', fontSize: 13, lineHeight: 1.8 }}>
              1. 顶部切换平台选择热点，或点「💡 选题灵感」输入关键词<br />
              2. 右上角 ⚙ 设置模型与 Token<br />
              3. 选中话题，点击「生成文章」
            </div>
          </div>
        }
        style={{ padding: 80 }}
      />
    )
  }

  // 正在生成
  if (generating) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 420, gap: 20 }}>
        <Spin size="large" />
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: '#333', marginBottom: 8 }}>🤖 AI 正在创作中...</div>
          <div style={{ color: '#999', fontSize: 13 }}>
            话题：{selectedTopic.title}
          </div>
        </div>
      </div>
    )
  }

  // 有已选话题但没有文章
  if (!article) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 420, gap: 16 }}>
        <div style={{
          background: '#fff', padding: 24, borderRadius: 12, border: '1px solid #f0f0f0',
          maxWidth: 480, textAlign: 'center',
        }}>
          <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 12, color: '#333' }}>
            📌 已选中话题
          </div>
          <div style={{ fontSize: 18, fontWeight: 600, color: '#ff4757', marginBottom: 6 }}>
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
      <Space style={{ marginBottom: 16 }}>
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
        <Button
          icon={<SafetyCertificateOutlined />}
          size="small"
          onClick={onReview}
          loading={reviewing}
        >
          发布检查
        </Button>
        <Tag>{article.style}</Tag>
      </Space>

      <Divider style={{ margin: '8px 0 20px' }} />

      {/* 发布前检查 */}
      {(reviewing || review) && (
        <div style={{
          marginBottom: 20, borderRadius: 12, border: '1px solid #f0f0f0',
          background: '#fff', padding: '16px 20px',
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
            <div style={{ color: '#999', fontSize: 13 }}>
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
                <div style={{ fontSize: 12, color: '#999', marginBottom: 8 }}>
                  查重说明：{review.plagiarism.note}
                </div>
              )}
              {review.plagiarism.suspects.length > 0 && (
                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#666', marginBottom: 4 }}>疑似高风险原句</div>
                  {review.plagiarism.suspects.map((s, i) => (
                    <div key={i} style={{
                      fontSize: 12, color: '#999', background: '#fafafa',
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
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#666', marginBottom: 4 }}>发表前清单</div>
                  {review.checklist.map((c, i) => (
                    <div key={i} style={{ fontSize: 12, color: '#666', lineHeight: 1.9 }}>• {c}</div>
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
        background: '#fff', padding: '32px 40px', borderRadius: 12,
        border: '1px solid #f0f0f0', minHeight: 400,
      }}>
        <Title level={2} style={{ marginBottom: 24, fontSize: 24, lineHeight: 1.4 }}>
          {article.title}
        </Title>
        <div className="article-content">
          <ReactMarkdown>{contentWithoutTitle}</ReactMarkdown>
        </div>
      </div>
    </div>
  )
}