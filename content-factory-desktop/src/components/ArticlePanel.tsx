import { Button, Spin, Typography, Tag, Divider, Space, Empty, Statistic, Row, Col } from 'antd'
import {
  SendOutlined, ReloadOutlined, CopyOutlined,
  FileTextOutlined, ClockCircleOutlined,
} from '@ant-design/icons'
import ReactMarkdown from 'react-markdown'
import type { HotTopic, Article } from '../types'

const { Title, Text } = Typography

interface Props {
  selectedTopic: HotTopic | null
  article: Article | null
  generating: boolean
  onGenerate: () => void
  onRegenerate: () => void
}

export function ArticlePanel({ selectedTopic, article, generating, onGenerate, onRegenerate }: Props) {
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
        <Tag>{article.style}</Tag>
      </Space>

      <Divider style={{ margin: '8px 0 20px' }} />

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