import { useState, useCallback } from 'react'
import { Layout, Input, Select, Button, Divider, Space, Tag, message, Spin } from 'antd'
import {
  FireOutlined, EditOutlined, SettingOutlined,
  ThunderboltOutlined, ReloadOutlined, BookOutlined,
} from '@ant-design/icons'
import { HotTopicPanel } from './components/HotTopicPanel'
import { ArticlePanel } from './components/ArticlePanel'
import { fetchAllHot } from './services/hotTopics'
import { generateArticle } from './services/generator'
import type { HotTopic, Article, WritingStyle, ModelChoice } from './types'

const { Sider, Content } = Layout

export default function App() {
  // 设置
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('cf_api_key') || 'sk-dc59c6ae551142f2b3ca1520c9abec5e')
  const [model, setModel] = useState<ModelChoice>(() =>
    (localStorage.getItem('cf_model') as ModelChoice) || 'claude-opus-5-5'
  )
  const [style, setStyle] = useState<WritingStyle>(() =>
    (localStorage.getItem('cf_style') as WritingStyle) || '深度调查'
  )

  // 热点数据
  const [topics, setTopics] = useState<HotTopic[]>([])
  const [loadingTopics, setLoadingTopics] = useState(false)
  const [selectedTopic, setSelectedTopic] = useState<HotTopic | null>(null)

  // 文章
  const [article, setArticle] = useState<Article | null>(null)
  const [generating, setGenerating] = useState(false)
  const [customTopic, setCustomTopic] = useState('')

  // 保存设置
  const saveSettings = useCallback(() => {
    localStorage.setItem('cf_api_key', apiKey)
    localStorage.setItem('cf_model', model)
    localStorage.setItem('cf_style', style)
    message.success('设置已保存')
  }, [apiKey, model, style])

  // 刷新热点
  const refreshTopics = useCallback(async () => {
    setLoadingTopics(true)
    try {
      const data = await fetchAllHot(15)
      setTopics(data)
      message.success(`获取到 ${data.length} 条热点`)
    } catch {
      message.error('热点获取失败，请检查网络')
    }
    setLoadingTopics(false)
  }, [])

  // 选中话题
  const selectTopic = useCallback((topic: HotTopic) => {
    setSelectedTopic(topic)
    setArticle(null)
  }, [])

  // 生成文章
  const doGenerate = useCallback(async (topicText: string, source: string, hotValue: number) => {
    if (!apiKey) {
      message.error('请先设置 API Key')
      return
    }
    setGenerating(true)
    setArticle(null)
    try {
      const result = await generateArticle(topicText, style, hotValue, source, model, apiKey)
      if (result.error) {
        message.error(result.error)
      } else {
        setArticle(result)
        message.success('文章生成完成！')
      }
    } catch (err: any) {
      message.error(err.message || '生成失败')
    }
    setGenerating(false)
  }, [apiKey, style, model])

  // 从选中话题生成
  const generateFromSelected = () => {
    if (selectedTopic) {
      doGenerate(selectedTopic.title, selectedTopic.source, selectedTopic.hotValue)
    }
  }

  // 从自定义话题生成
  const generateFromCustom = () => {
    if (customTopic.trim()) {
      doGenerate(customTopic.trim(), '自定义话题', 0)
    }
  }

  // 重新生成
  const regenerate = () => {
    if (article) {
      doGenerate(article.topic, article.source, article.hotValue)
    }
  }

  return (
    <Layout style={{ height: '100vh' }}>
      {/* ── 设置侧边栏 ── */}
      <Sider width={280} style={{ background: '#fff', borderRight: '1px solid #f0f0f0', overflow: 'auto' }}>
        <div style={{ padding: '20px 16px' }}>
          <div style={{ fontSize: 18, fontWeight: 900, marginBottom: 24, display: 'flex', alignItems: 'center', gap: 8 }}>
            <ThunderboltOutlined style={{ color: '#4d6bfe', fontSize: 22 }} />
            AI 内容工厂
          </div>

          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6, color: '#999' }}>
              <SettingOutlined /> DeepSeek API Key
            </div>
            <Input.Password
              value={apiKey}
              onChange={e => setApiKey(e.target.value)}
              placeholder="sk-..."
              size="small"
              style={{ fontSize: 12 }}
            />
          </div>

          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6, color: '#999' }}>AI 模型</div>
            <Select
              value={model}
              onChange={v => setModel(v)}
              size="small"
              style={{ width: '100%' }}
              options={[
                { value: 'claude-opus-5-5', label: '🧠 DeepSeek-V3（推荐）' },
                { value: 'claude-sonnet-5-5', label: '🚀 DeepSeek-R1（推理）' },
              ]}
            />
          </div>

          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6, color: '#999' }}>写作风格</div>
            <Select
              value={style}
              onChange={v => setStyle(v)}
              size="small"
              style={{ width: '100%' }}
              options={[
                { value: '深度调查', label: '🔍 深度调查' },
                { value: '热点快评', label: '⚡ 热点快评' },
                { value: '民生叙事', label: '👤 民生叙事' },
                { value: '数据解读', label: '📊 数据解读' },
                { value: '轻松科普', label: '😄 轻松科普' },
              ]}
            />
          </div>

          <Button type="primary" block onClick={saveSettings} size="small">
            保存设置
          </Button>

          <Divider />

          {/* 自定义话题 */}
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6, color: '#999' }}>
              <EditOutlined /> 自定义话题
            </div>
            <Input.TextArea
              value={customTopic}
              onChange={e => setCustomTopic(e.target.value)}
              placeholder="输入想写的话题..."
              rows={2}
              size="small"
              style={{ fontSize: 13 }}
            />
            <Button
              type="dashed"
              block
              size="small"
              onClick={generateFromCustom}
              disabled={!customTopic.trim() || !apiKey}
              style={{ marginTop: 8 }}
            >
              直接写稿
            </Button>
          </div>

          <Divider />

          <div style={{ fontSize: 12, color: '#bbb' }}>
            <BookOutlined /> 历史文章功能即将上线
          </div>
        </div>
      </Sider>

      {/* ── 主内容区 ── */}
      <Content style={{ display: 'flex', background: '#fafafa', overflow: 'hidden' }}>
        {/* 左侧：热点列表 */}
        <div style={{ width: 360, borderRight: '1px solid #f0f0f0', background: '#fff', display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '16px', borderBottom: '1px solid #f0f0f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 700, fontSize: 15 }}>
              <FireOutlined style={{ color: '#ff4757', marginRight: 6 }} />
              实时热点
            </span>
            <Button
              icon={<ReloadOutlined />}
              size="small"
              onClick={refreshTopics}
              loading={loadingTopics}
            >
              刷新
            </Button>
          </div>

          <div style={{ flex: 1, overflow: 'auto' }}>
            <HotTopicPanel
              topics={topics}
              loading={loadingTopics}
              selectedTopic={selectedTopic}
              onSelect={selectTopic}
              onRefresh={refreshTopics}
            />
          </div>
        </div>

        {/* 右侧：创作区 */}
        <div style={{ flex: 1, overflow: 'auto', padding: 24 }}>
          <ArticlePanel
            selectedTopic={selectedTopic}
            article={article}
            generating={generating}
            onGenerate={generateFromSelected}
            onRegenerate={regenerate}
          />
        </div>
      </Content>
    </Layout>
  )
}