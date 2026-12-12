import { useState, useCallback, useMemo, useEffect, useRef } from 'react'
import { Layout, Input, Select, Button, Divider, Space, Tag, message, Spin, Segmented, Switch, TimePicker } from 'antd'
import {
  FireOutlined, EditOutlined, SettingOutlined,
  ThunderboltOutlined, ReloadOutlined, BookOutlined,
  StarOutlined, RocketOutlined, ClockCircleOutlined,
} from '@ant-design/icons'
import dayjs, { Dayjs } from 'dayjs'
import { HotTopicPanel } from './components/HotTopicPanel'
import { ArticlePanel } from './components/ArticlePanel'
import { fetchAllHot } from './services/hotTopics'
import { generateArticle } from './services/generator'
import type { HotTopic, Article, WritingStyle, ModelChoice } from './types'

const { Sider, Content } = Layout

// 娱乐相关关键词
const ENTERTAINMENT_KW = [
  '明星', '演员', '歌手', '导演', '电影', '电视', '综艺', '音乐', '演唱会',
  '恋情', '出轨', '分手', '结婚', '离婚', '绯闻', '八卦', '恋情',
  '爆料', '曝光', '私生活', '前男友', '前女友', '恋情',
  '选秀', '真人秀', '网剧', '新剧', '开播', '上映', '票房',
  '红毯', '颁奖', '走秀', '代言', '写真', '杂志', '封面',
  '直播', '网红', '主播', 'UP主', '博主',
  '娱乐', '八卦', '娱乐圈', '艺人', '偶像', '男团', '女团',
  '王菲', '谢霆锋', '刘晓庆', '范冰冰', '吴京', '周杰伦', '蔡徐坤', '肖战', '王一博',
  '张艺兴', '杨幂', '赵丽颖', '刘德华', '成龙', '周星驰', '章子怡',
  '奥运', '世界杯', 'NBA', '足球', '篮球', '电竞', '游戏',
  '乒乓', '决赛', '夺冠', '金牌', '冠军', '王楚钦', '孙颖莎', '马龙',
]

export default function App() {
  // 设置
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('cf_api_key') || 'magpie')
  const [model, setModel] = useState<ModelChoice>(() => {
    const saved = localStorage.getItem('cf_model')
    return saved === 'qwen4-max' || saved === 'deepseek-flash' ? saved : 'deepseek-flash'
  })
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

  // 分类筛选
  const [category, setCategory] = useState<string>('全部')

  // 根据分类筛选话题
  const filteredTopics = useMemo(() => {
    if (category === '全部') return topics
    if (category === '娱乐') {
      return topics.filter(t =>
        ENTERTAINMENT_KW.some(kw => t.title.includes(kw))
      )
    }
    return topics
  }, [topics, category])

  // 娱乐热点中热度最高的
  const topEntertainment = useMemo(() => {
    const ents = topics.filter(t =>
      ENTERTAINMENT_KW.some(kw => t.title.includes(kw))
    )
    if (ents.length === 0) return null
    return ents.reduce((a, b) => a.hotValue > b.hotValue ? a : b)
  }, [topics])

  // ── 定时写稿 ──
  const [scheduleEnabled, setScheduleEnabled] = useState(() =>
    localStorage.getItem('cf_schedule_enabled') === 'true'
  )
  const [scheduleTime, setScheduleTime] = useState<string>(() =>
    localStorage.getItem('cf_schedule_time') || '01:00'
  )
  const lastAutoDate = useRef<string>('')

  // 保存定时设置
  const saveSchedule = useCallback(() => {
    localStorage.setItem('cf_schedule_enabled', String(scheduleEnabled))
    localStorage.setItem('cf_schedule_time', scheduleTime)
    message.success('定时设置已保存')
  }, [scheduleEnabled, scheduleTime])

  // 定时器：每 15 秒检查一次（首次立即检查）
  useEffect(() => {
    if (!scheduleEnabled) return

    const checkAndRun = () => {
      const now = new Date()
      const today = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`
      const current = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`

      // 到达设定时间，且今天还没执行过
      if (current !== scheduleTime || lastAutoDate.current === today) return

      lastAutoDate.current = today
      console.log(`[⏰ 定时任务] ${scheduleTime} 已触发，准备自动写稿...`)
        // 先刷新热点，等热点加载完再生成
        setLoadingTopics(true)
        fetchAllHot(15).then(data => {
          setTopics(data)
          setLoadingTopics(false)
          // 找娱乐热点
          const ents = data.filter((t: HotTopic) =>
            ENTERTAINMENT_KW.some(kw => t.title.includes(kw))
          )
          if (ents.length === 0) {
            message.warning('定时任务：未找到娱乐热点，跳过写稿')
            return
          }
          const top = ents.reduce((a: HotTopic, b: HotTopic) => a.hotValue > b.hotValue ? a : b)
          setSelectedTopic(top)
          setGenerating(true)
          setArticle(null)
          return generateArticle(top.title, style, top.hotValue, top.source, model, apiKey)
        }).then(result => {
          if (result && !result.error) {
            setArticle(result)
            message.success(`⏰ 定时写稿完成：「${result.title}」`)
          } else if (result?.error) {
            message.error(`定时写稿失败：${result.error}`)
          }
        }).catch(err => {
          message.error('定时写稿失败')
        }).finally(() => {
          setGenerating(false)
        })
      }
    // 立即检查一次，然后每 15 秒检查
    checkAndRun()
    const timer = setInterval(checkAndRun, 15_000)
    return () => clearInterval(timer)
  }, [scheduleEnabled, scheduleTime, style, model, apiKey])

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

  // 一键娱乐写稿：找热度最高的娱乐话题，自动生成
  const autoGenerateEntertainment = useCallback(async () => {
    if (!apiKey) { message.error('请先设置 API Key'); return }
    if (!topEntertainment) { message.warning('未找到娱乐相关热点'); return }

    const t = topEntertainment
    setSelectedTopic(t)
    setGenerating(true)
    setArticle(null)

    try {
      const result = await generateArticle(t.title, style, t.hotValue, t.source, model, apiKey)
      if (result.error) {
        message.error(result.error)
      } else {
        setArticle(result)
        message.success(`娱乐热稿生成完成：「${result.title}」`)
      }
    } catch (err: any) {
      message.error(err.message || '生成失败')
    }
    setGenerating(false)
  }, [apiKey, style, model, topEntertainment])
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
              <SettingOutlined /> 本地网关 Token（默认 magpie）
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
                { value: 'deepseek-flash', label: '⚡ DeepSeek V4.1 Flash（推荐）' },
                { value: 'qwen4-max', label: '🧠 Qwen4 Max（最强）' },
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

          {/* 分类筛选 */}
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6, color: '#999' }}>
              <StarOutlined /> 话题分类
            </div>
            <Segmented
              block
              size="small"
              value={category}
              onChange={v => { setCategory(v as string); setSelectedTopic(null); setArticle(null) }}
              options={[
                { value: '全部', label: '全部' },
                { value: '娱乐', label: '🎬 娱乐' },
              ]}
            />
          </div>

          {/* 一键娱乐写稿 */}
          {category === '娱乐' && (
            <div style={{
              background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
              borderRadius: 8, padding: 12, marginBottom: 12,
            }}>
              <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.8)', marginBottom: 4 }}>
                🎯 热度最高娱乐话题
              </div>
              <div style={{ fontSize: 13, color: '#fff', fontWeight: 600, marginBottom: 8, lineHeight: 1.4 }}>
                {topEntertainment ? topEntertainment.title : '未找到娱乐热点'}
              </div>
              <Button
                type="primary"
                block
                size="small"
                icon={<RocketOutlined />}
                onClick={autoGenerateEntertainment}
                loading={generating}
                disabled={!topEntertainment}
                style={{ background: '#fff', color: '#764ba2', border: 'none', fontWeight: 700 }}
              >
                一键生成娱乐稿
              </Button>
            </div>
          )}

          {/* 定时写稿 */}
          <Divider />
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6, color: '#999' }}>
              <ClockCircleOutlined /> 定时写稿
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontSize: 12, color: '#666' }}>启用定时</span>
              <Switch
                size="small"
                checked={scheduleEnabled}
                onChange={v => { setScheduleEnabled(v); localStorage.setItem('cf_schedule_enabled', String(v)) }}
              />
            </div>
            {scheduleEnabled && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span style={{ fontSize: 12, color: '#666' }}>执行时间</span>
                  <TimePicker
                    size="small"
                    value={dayjs(scheduleTime, 'HH:mm')}
                    format="HH:mm"
                    minuteStep={5}
                    onChange={(v: Dayjs | null) => {
                      if (v) { setScheduleTime(v.format('HH:mm')); localStorage.setItem('cf_schedule_time', v.format('HH:mm')) }
                    }}
                    style={{ width: 100 }}
                  />
                </div>
                <div style={{
                  background: '#f6ffed', borderRadius: 6, padding: '6px 10px',
                  fontSize: 11, color: '#52c41a', marginBottom: 4
                }}>
                  ⏰ 每天 {scheduleTime} 自动写娱乐热稿
                </div>
              </>
            )}
          </div>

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
              {category === '娱乐' ? '🎬 娱乐热点' : '实时热点'}
            </span>
            <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {category === '娱乐' && (
                <Tag color="purple" style={{ margin: 0 }}>{filteredTopics.length}条</Tag>
              )}
              <Button
                icon={<ReloadOutlined />}
                size="small"
                onClick={refreshTopics}
                loading={loadingTopics}
              >
                刷新
              </Button>
            </span>
          </div>

          <div style={{ flex: 1, overflow: 'auto' }}>
            <HotTopicPanel
              topics={filteredTopics}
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