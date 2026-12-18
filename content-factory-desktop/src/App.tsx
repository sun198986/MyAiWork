import { useState, useCallback, useMemo, useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import {
  Layout, Input, Select, Button, Divider, Space, message, Segmented,
  Drawer, Tooltip, Badge, Modal, Switch,
} from 'antd'
import {
  FireOutlined, EditOutlined, SettingOutlined,
  ThunderboltOutlined, ReloadOutlined, BookOutlined,
  RocketOutlined, UserOutlined, BulbOutlined, EnvironmentOutlined,
  MessageOutlined, RobotOutlined, CommentOutlined, WechatOutlined, VideoCameraOutlined,
  ReadOutlined, SmileOutlined,
} from '@ant-design/icons'
import { HotTopicPanel } from './components/HotTopicPanel'
import { TopicIdeaPanel } from './components/TopicIdeaPanel'
import { LocalPanel } from './components/LocalPanel'
import { ToutiaoAccountModal } from './components/ToutiaoAccountModal'
import { ToutiaoAccountPanel } from './components/ToutiaoAccountPanel'
import { ArticlePanel } from './components/ArticlePanel'
import { MicroPostWorkspace } from './components/MicroPostWorkspace'
import { CommentAssistantPanel } from './components/CommentAssistantPanel'
import { WechatPanel } from './components/WechatPanel'
import { VideoPanel } from './components/VideoPanel'
import { ScriptPanel } from './components/ScriptPanel'
import { CharacterPanel } from './components/CharacterPanel'
import { AgentWorkspace } from './components/AgentWorkspace'
import { readDailyArtifacts, saveDailyArtifacts } from './services/dailyArtifacts'
import type { DailyArtifact } from './services/dailyArtifacts'
import { readDailyTimeline, saveDailyTimeline } from './services/dailyTimeline'
import type { DailyTimelineEvent, DailyTimelineTone } from './services/dailyTimeline'
import { useAppTheme, THEME_PRESETS } from './theme'
import { fetchByPlatform, fetchAllHot } from './services/hotTopics'
import { fetchLocalTopics } from './services/localFeed'
import { LOCAL_ACTIVITY, getLocalActivityTask } from './services/localActivity'
import type { LocalActivityContext } from './services/localActivity'
import {
  getPublishStatus, startToutiaoLogin, logoutToutiao, publishToToutiao,
  publishMicroPost, confirmToutiaoPublish, closeToutiaoPublishWindow, markdownToPlain,
} from './services/publisher'
import type { PublishStatus } from './services/publisher'
import { searchTopicIdeas } from './services/topicIdeas'
import { recommendTopics } from './services/recommend'
import type { Recommendation } from './services/recommend'
import { reviewArticle, reviewMicroPost } from './services/review'
import type { ArticleReview } from './services/review'
import { generateInsightPost } from './services/microPost'
import {
  dateKey, pickDailyBatch, pickDailyPlan, readSavedDailyBatch, saveDailyBatch, markDailyUsed,
} from './services/dailyPlan'
import type { DailyBatch, DailyKind, DailyPlan } from './services/dailyPlan'
import { readDailySchedule, saveDailySchedule, isDailyKindDue } from './services/dailySchedule'
import type { DailySchedule } from './services/dailySchedule'
import {
  readPublishRecords, addPublishRecord, updatePublishRecord,
  updateLatestDailyRecord, latestDailyRecordFor, hasDailyAttemptToday, allDailyKindsPublished,
} from './services/publishLog'
import type { PublishRecord } from './services/publishLog'
import { generateCover } from './services/cover'
import type { CoverResult, CoverTemplate } from './services/cover'
import { generateArticleImages } from './services/articleImages'
import type { ArticleImage } from './services/articleImages'
import type { Platform } from './services/hotTopics'
import { generateArticle } from './services/generator'
import { archiveDocument } from './services/documents'
import type { VideoPlan } from './services/video'
import type { HotTopic, Article, WritingStyle, ModelChoice } from './types'
import { ENTERTAINMENT_KW } from './constants'

const { Header, Content, Sider } = Layout

const PLATFORMS: Platform[] = ['头条', '微博', '抖音', '知乎', 'B站']
const PLATFORM_LABEL: Record<Platform, string> = {
  '头条': '🔥 头条', '微博': '💬 微博', '抖音': '🎵 抖音', '知乎': '📘 知乎', 'B站': '📺 B站',
}
const PLATFORM_ICON: Record<Platform, string> = {
  '头条': '🔥', '微博': '💬', '抖音': '🎵', '知乎': '📘', 'B站': '📺',
}

type AppView = 'daily' | 'hot' | 'idea' | 'toutiao-hot' | 'toutiao-micro' | 'toutiao-comment' | 'toutiao-local' | 'toutiao-account' | 'wechat' | 'script' | 'characters' | 'video'

const TOUTIAO_TABS: Array<{ view: AppView; label: string; icon: ReactNode }> = [
  { view: 'toutiao-hot', label: '头条热榜', icon: <FireOutlined /> },
  { view: 'toutiao-micro', label: '微头条', icon: <MessageOutlined /> },
  { view: 'toutiao-comment', label: '评论助手', icon: <CommentOutlined /> },
  { view: 'toutiao-local', label: '本地投稿', icon: <EnvironmentOutlined /> },
  { view: 'toutiao-account', label: '账号与发布', icon: <UserOutlined /> },
]

const VIEW_META: Record<AppView, { title: string; subtitle: string }> = {
  daily: { title: '内容智能体', subtitle: '告诉智能体今天做什么：选题、写稿、检查，发布前等你确认' },
  hot: { title: '全网热榜', subtitle: '多平台热点，选中即可写稿' },
  idea: { title: '选题灵感', subtitle: '关键词联想与推荐选题' },
  'toutiao-hot': { title: '头条热榜', subtitle: '头条实时热点与娱乐写稿' },
  'toutiao-micro': { title: '日常微头条', subtitle: '每天一道生活感悟，一键生成、检查后填入发布页' },
  'toutiao-comment': { title: '评论助手', subtitle: '生成大白话评论草稿，可一键填入评论框；只填入，不发送' },
  'toutiao-local': { title: '本地投稿', subtitle: '头条本地频道，带同城话题' },
  'toutiao-account': { title: '账号与发布', subtitle: '头条号登录、发布进度与定时写稿' },
  wechat: { title: '公众号运营', subtitle: '选题、长文、排版和封面；发布由你在公众号后台完成' },
  script: { title: '剧本工坊', subtitle: '上传或写主题，AI 出初稿并反复打磨；可拆成视频分镜' },
  characters: { title: '角色库', subtitle: '定妆照与固定形象；改描述即可换形象，并接进视频分镜' },
  video: { title: 'AI 视频', subtitle: '脚本分镜、画面生成、配音合成；导出后手动发布' },
}

function NavItem({ icon, label, active, onClick }: {
  icon: ReactNode
  label: string
  active: boolean
  onClick: () => void
}) {
  return (
    <Tooltip title={label} placement="right" mouseEnterDelay={0.5}>
      <button
        type="button"
        className={`app-nav-item${active ? ' active' : ''}`}
        onClick={onClick}
      >
        <span className="app-nav-icon">{icon}</span>
        <span className="app-nav-label">{label}</span>
      </button>
    </Tooltip>
  )
}

export default function App() {
  const { themeKey, setThemeKey, customColor, setCustomColor } = useAppTheme()

  // ── 设置 ──
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('cf_api_key') || 'magpie')
  const [model, setModel] = useState<ModelChoice>(() => {
    const saved = localStorage.getItem('cf_model')
    return saved === 'qwen4-max' || saved === 'deepseek-flash' ? saved : 'deepseek-flash'
  })
  const [style, setStyle] = useState<WritingStyle>(() =>
    (localStorage.getItem('cf_style') as WritingStyle) || '深度调查'
  )
  const [settingsOpen, setSettingsOpen] = useState(false)

  // ── 平台 ──
  const [platform, setPlatform] = useState<Platform>(() => {
    const saved = localStorage.getItem('cf_platform') as Platform
    return PLATFORMS.includes(saved) ? saved : '头条'
  })

  // ── 页面导航 ──
  const [view, setView] = useState<AppView>('daily')
  const [videoSeedPlan, setVideoSeedPlan] = useState<VideoPlan | null>(null)
  const viewRef = useRef<AppView>('daily')
  useEffect(() => { viewRef.current = view }, [view])
  // 头条模块记住上一次打开的子页面
  const lastToutiaoView = useRef<AppView>('toutiao-hot')
  useEffect(() => {
    if (view.startsWith('toutiao-')) lastToutiaoView.current = view
  }, [view])

  // ── 热点数据 ──
  const [topics, setTopics] = useState<HotTopic[]>([])
  const [loadingTopics, setLoadingTopics] = useState(false)
  const [selectedTopic, setSelectedTopic] = useState<HotTopic | null>(null)

  // ── 文章 ──
  const [article, setArticle] = useState<Article | null>(null)
  const [generating, setGenerating] = useState(false)
  const [customTopic, setCustomTopic] = useState('')

  // ── 发布前检查 ──
  const [review, setReview] = useState<ArticleReview | null>(null)
  const [reviewing, setReviewing] = useState(false)
  const reviewSeq = useRef(0)

  // ── 分类筛选（仅头条） ──
  const [category, setCategory] = useState<string>('全部')

  // ── 选题灵感 ──
  const [keyword, setKeyword] = useState('')
  const [ideaLoading, setIdeaLoading] = useState(false)
  const [ideaSearched, setIdeaSearched] = useState(false)
  const [ideaSuggestions, setIdeaSuggestions] = useState<HotTopic[]>([])
  const [ideaHits, setIdeaHits] = useState<HotTopic[]>([])
  const [recentKeywords, setRecentKeywords] = useState<string[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('cf_idea_recent') || '[]')
      return Array.isArray(raw) ? raw : []
    } catch {
      return []
    }
  })
  const [recommendations, setRecommendations] = useState<Recommendation[]>([])
  const [recIndex, setRecIndex] = useState(0)
  const [recLoading, setRecLoading] = useState(false)

  // ── 本地投稿 ──
  const [city, setCity] = useState(() => localStorage.getItem('cf_local_city') || '')
  const [localTopics, setLocalTopics] = useState<HotTopic[]>([])
  const [localLoading, setLocalLoading] = useState(false)
  const [localError, setLocalError] = useState('')
  const [localTaskId, setLocalTaskId] = useState(() => {
    const saved = localStorage.getItem('cf_local_task')
    return saved && getLocalActivityTask(saved) ? saved : 'change'
  })
  const localLoadedRef = useRef(false)

  // ── 今日一键创作 ──
  const [dailyBatch, setDailyBatch] = useState<DailyBatch>(() => readSavedDailyBatch() || pickDailyBatch())
  const [dailyRunning, setDailyRunning] = useState(false)
  const [dailyStep, setDailyStep] = useState('')
  const [dailyError, setDailyError] = useState('')
  const [dailyReview, setDailyReview] = useState<ArticleReview | null>(null)
  const [dailyPreparedKind, setDailyPreparedKind] = useState<'article' | 'micro' | null>(null)
  const [dailyConfirming, setDailyConfirming] = useState(false)
  const [dailyDone, setDailyDone] = useState(() => allDailyKindsPublished())
  const [dailySchedule, setDailySchedule] = useState<DailySchedule>(() => readDailySchedule())
  const [dailyArtifacts, setDailyArtifacts] = useState<Partial<Record<DailyKind, DailyArtifact>>>(() => readDailyArtifacts())
  const [dailyTimeline, setDailyTimeline] = useState<DailyTimelineEvent[]>(() => readDailyTimeline())
  const [publishRecords, setPublishRecords] = useState<PublishRecord[]>(() => readPublishRecords())
  const dailyRecordIdRef = useRef<string | null>(null)
  const scheduleFiringRef = useRef(false)

  const refreshPublishRecords = useCallback(() => {
    setPublishRecords(readPublishRecords())
  }, [])

  const pushDailyEvent = useCallback((title: string, tone: DailyTimelineTone = 'info', detail?: string) => {
    const at = new Date()
    setDailyTimeline(prev => [...prev, {
      id: `${at.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
      at: at.toISOString(),
      dateKey: dateKey(at),
      tone,
      title,
      detail,
    }].slice(-100))
  }, [])

  useEffect(() => {
    saveDailyArtifacts(dailyArtifacts)
  }, [dailyArtifacts])

  useEffect(() => {
    saveDailyTimeline(dailyTimeline)
  }, [dailyTimeline])

  const updateDailySchedule = useCallback((patch: Partial<DailySchedule>) => {
    setDailySchedule(prev => {
      const next = { ...prev, ...patch }
      saveDailySchedule(next)
      return next
    })
  }, [])

  const handleDailyTimeChange = useCallback((kind: DailyKind, value: string) => {
    setDailySchedule(prev => {
      const next = { ...prev, times: { ...prev.times, [kind]: value } }
      saveDailySchedule(next)
      return next
    })
  }, [])

  // ── 头条号发布 ──
  const [publishStatus, setPublishStatus] = useState<PublishStatus | null>(null)
  const [accountOpen, setAccountOpen] = useState(false)
  const [accountLoading, setAccountLoading] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [publishPrepared, setPublishPrepared] = useState(false)
  const [confirmingPublish, setConfirmingPublish] = useState(false)
  const loginSuccessRef = useRef(false)

  // ── 主题封面 ──
  const [cover, setCover] = useState<CoverResult | null>(null)
  const [coverLoading, setCoverLoading] = useState(false)
  const [coverTemplate, setCoverTemplate] = useState<CoverTemplate>('auto')
  const coverSeq = useRef(0)

  const resetCover = useCallback(() => {
    coverSeq.current++
    setCover(null)
    setCoverLoading(false)
    setCoverTemplate('auto')
  }, [])

  const generateCoverFor = useCallback(async (
    art: Article,
    template: CoverTemplate = 'auto',
    notify = true,
  ): Promise<CoverResult | null> => {
    const seq = ++coverSeq.current
    setCoverLoading(true)
    try {
      const result = await generateCover({
        title: art.title,
        template,
        city: art.localCity,
        style: art.style,
      })
      if (coverSeq.current !== seq) return null
      setCover(result)
      return result
    } catch (err: any) {
      if (coverSeq.current === seq) {
        if (notify) message.error(err?.message || '封面生成失败')
        else console.warn('[封面] 自动生成失败:', err?.message || err)
      }
      return null
    } finally {
      if (coverSeq.current === seq) setCoverLoading(false)
    }
  }, [])

  // ── 文章配图 ──
  const [articleImages, setArticleImages] = useState<ArticleImage[]>([])
  const [imagesLoading, setImagesLoading] = useState(false)
  const imagesSeq = useRef(0)

  const resetImages = useCallback(() => {
    imagesSeq.current++
    setArticleImages([])
    setImagesLoading(false)
  }, [])

  const generateImagesFor = useCallback(async (
    art: Article,
    template: CoverTemplate = 'auto',
    notify = true,
  ): Promise<ArticleImage[] | null> => {
    const seq = ++imagesSeq.current
    setImagesLoading(true)
    try {
      const result = await generateArticleImages({
        title: art.title,
        content: art.content,
        template,
        city: art.localCity,
        style: art.style,
      })
      if (imagesSeq.current !== seq) return null
      setArticleImages(result.images)
      return result.images
    } catch (err: any) {
      if (imagesSeq.current === seq) {
        if (notify) message.error(err?.message || '配图生成失败')
        else console.warn('[配图] 自动生成失败:', err?.message || err)
      }
      return null
    } finally {
      if (imagesSeq.current === seq) setImagesLoading(false)
    }
  }, [])

  // 头条菜单固定看头条，多平台热榜跟随顶部平台切换
  const activePlatform: Platform = view === 'toutiao-hot' ? '头条' : platform
  const isHotView = view === 'hot' || view === 'toutiao-hot'
  const isToutiaoView = view.startsWith('toutiao-')
  const isWechatView = view === 'wechat'
  const isScriptView = view === 'script'
  const isCharactersView = view === 'characters'
  const isVideoView = view === 'video'

  // 根据分类筛选话题
  const filteredTopics = useMemo(() => {
    if (activePlatform !== '头条' || category === '全部') return topics
    return topics.filter(t => ENTERTAINMENT_KW.some(kw => t.title.includes(kw)))
  }, [topics, category, activePlatform])

  // 娱乐热点中热度最高的
  const topEntertainment = useMemo(() => {
    if (activePlatform !== '头条') return null
    const ents = topics.filter(t => ENTERTAINMENT_KW.some(kw => t.title.includes(kw)))
    if (ents.length === 0) return null
    return ents.reduce((a, b) => a.hotValue > b.hotValue ? a : b)
  }, [topics, activePlatform])

  // ── 定时写稿 ──
  const [scheduleEnabled, setScheduleEnabled] = useState(() =>
    localStorage.getItem('cf_schedule_enabled') === 'true'
  )
  const [scheduleTime, setScheduleTime] = useState<string>(() =>
    localStorage.getItem('cf_schedule_time') || '01:00'
  )
  const lastAutoDate = useRef<string>('')

  // ── 自动发布（默认关闭，只用于今日一键创作）──
  const [autoPublish, setAutoPublish] = useState(() => localStorage.getItem('cf_auto_publish') === '1')
  const handleAutoPublishChange = useCallback((value: boolean) => {
    setAutoPublish(value)
    localStorage.setItem('cf_auto_publish', value ? '1' : '0')
    if (value) {
      message.warning('已开启自动发布：今日一键创作会直接提交，发布后只能删除/撤回')
    } else if (dailySchedule.enabled) {
      const next = { ...dailySchedule, enabled: false }
      setDailySchedule(next)
      saveDailySchedule(next)
      message.info('自动发布已关闭，定时发布已同步关闭')
    }
  }, [dailySchedule])

  // ── 今日定时发布（三个固定时间点）──
  const handleDailyScheduleEnabledChange = useCallback((value: boolean) => {
    if (!value) {
      updateDailySchedule({ enabled: false })
      return
    }
    const now = new Date()
    const batch = readSavedDailyBatch(now) || pickDailyBatch(now)
    const enabledSchedule: DailySchedule = { ...dailySchedule, enabled: true }
    const labels: Record<DailyKind, string> = {
      change: '记录变化', experience: '生活经验', micro: '微头条',
    }
    const pendingPast = batch.items.filter(item =>
      isDailyKindDue(enabledSchedule, item.kind, now) && !hasDailyAttemptToday(item.kind, now),
    )
    const timesText = `${dailySchedule.times.change} 记录变化、${dailySchedule.times.experience} 生活经验、${dailySchedule.times.micro} 微头条`

    if (!autoPublish || pendingPast.length) {
      const catchUp = pendingPast.length
        ? `今天已过时间：${pendingPast.map(item => `${dailySchedule.times[item.kind]} ${labels[item.kind]}`).join('、')}，开启后会补发。`
        : ''
      Modal.confirm({
        title: pendingPast.length ? '开启定时发布并补发今天？' : '开启定时发布？',
        content: `每天 ${timesText}；错过当天补发。${catchUp}${autoPublish ? '' : '需要同时开启「自动发布」。'}发布后只能删除/撤回。`,
        okText: pendingPast.length ? '开启并补发' : '开启定时发布',
        okType: 'danger',
        cancelText: '取消',
        onOk: () => {
          if (!autoPublish) handleAutoPublishChange(true)
          updateDailySchedule({ enabled: true })
          message.warning(`定时发布已开启：${timesText}，错过的当天补发`)
        },
      })
      return
    }
    updateDailySchedule({ enabled: true })
    message.warning(`定时发布已开启：${timesText}`)
  }, [autoPublish, dailySchedule, handleAutoPublishChange, updateDailySchedule])

  const markDailyRecordPublished = useCallback(() => {
    const updated = updatePublishRecord(dailyRecordIdRef.current, { status: '已发布', note: undefined })
    if (!updated) updateLatestDailyRecord('已发布')
    refreshPublishRecords()
  }, [refreshPublishRecords])

  // 定时设置即时保存
  const handleScheduleEnabledChange = useCallback((value: boolean) => {
    setScheduleEnabled(value)
    localStorage.setItem('cf_schedule_enabled', String(value))
  }, [])

  const handleScheduleTimeChange = useCallback((value: string) => {
    setScheduleTime(value)
    localStorage.setItem('cf_schedule_time', value)
  }, [])

  // 定时器：每 15 秒检查一次（首次立即检查）
  useEffect(() => {
    if (!scheduleEnabled) return
    const checkAndRun = () => {
      const now = new Date()
      const today = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`
      const current = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      if (current !== scheduleTime || lastAutoDate.current === today) return

      lastAutoDate.current = today
      console.log(`[⏰ 定时任务] ${scheduleTime} 已触发，准备自动写稿...`)
      setLoadingTopics(true)
      fetchAllHot(15).then(data => {
        setTopics(data)
        setLoadingTopics(false)
        const ents = data.filter((t: HotTopic) => ENTERTAINMENT_KW.some(kw => t.title.includes(kw)))
        if (ents.length === 0) {
          message.warning('定时任务：未找到娱乐热点，跳过写稿')
          return
        }
        const top = ents.reduce((a: HotTopic, b: HotTopic) => a.hotValue > b.hotValue ? a : b)
        setPlatform('头条')
        setSelectedTopic(top)
        resetCover()
        resetImages()
        setPublishPrepared(false)
        setGenerating(true)
        setArticle(null)
        return generateArticle(top.title, style, top.hotValue, top.source, model, apiKey)
      }).then(result => {
        if (result && !result.error) {
          setArticle(result)
          message.success(`⏰ 定时写稿完成：「${result.title}」`)
          void generateCoverFor(result, 'auto', false)
          void generateImagesFor(result, 'auto', false)
        } else if (result?.error) {
          message.error(`定时写稿失败：${result.error}`)
        }
      }).catch(() => {
        message.error('定时写稿失败')
      }).finally(() => {
        setGenerating(false)
      })
    }
    checkAndRun()
    const timer = setInterval(checkAndRun, 15_000)
    return () => clearInterval(timer)
  }, [scheduleEnabled, scheduleTime, style, model, apiKey, resetCover, resetImages, generateCoverFor, generateImagesFor])

  // ── 加载热点 ──
  const loadTopics = useCallback(async (p: Platform, silent = false) => {
    setLoadingTopics(true)
    try {
      const data = await fetchByPlatform(p)
      setTopics(data)
      if (!silent) {
        if (data.length === 0) message.warning('未获取到热点，请稍后重试')
        else message.success(`获取到 ${data.length} 条热点`)
      }
    } catch (err: any) {
      message.error(err?.message || '热点获取失败，请检查网络')
    }
    setLoadingTopics(false)
  }, [])

  // 切换平台自动加载（保留已生成的文章，只刷新列表）
  useEffect(() => {
    setCategory('全部')
    const hotView = viewRef.current === 'hot' || viewRef.current === 'toutiao-hot' || viewRef.current === 'idea'
    loadTopics(platform, !hotView)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [platform])

  // 生成的文章自动归档到仓库内 workspace/documents/articles/
  useEffect(() => {
    if (!article || article.error) return
    const timer = window.setTimeout(() => {
      void archiveDocument({
        kind: 'articles',
        id: `article-${article.createdAt || article.title}`,
        title: article.title,
        content: article.content,
        meta: {
          style: article.style,
          topic: article.topic,
          source: article.source,
          model: article.model,
          hotValue: article.hotValue,
          localCity: article.localCity || '',
          activity: article.activity?.name || '',
          createdAt: article.createdAt,
        },
      })
    }, 1200)
    return () => window.clearTimeout(timer)
  }, [article])

  // 保存设置
  const saveSettings = useCallback(() => {
    localStorage.setItem('cf_api_key', apiKey)
    localStorage.setItem('cf_model', model)
    localStorage.setItem('cf_style', style)
    localStorage.setItem('cf_platform', platform)
    localStorage.setItem('cf_auto_publish', autoPublish ? '1' : '0')
    message.success('设置已保存')
  }, [apiKey, model, style, platform, autoPublish])

  // 手动刷新
  const refreshTopics = useCallback(() => loadTopics(activePlatform), [loadTopics, activePlatform])

  // 选题灵感：关键词 → 搜索联想 + 平台热榜命中
  const runIdeaSearch = useCallback(async (kwArg?: string) => {
    const kw = (kwArg ?? keyword).trim()
    if (!kw) {
      message.warning('请输入关键词')
      return
    }
    setKeyword(kw)
    setView('idea')
    setIdeaLoading(true)
    setIdeaSearched(true)
    try {
      const res = await searchTopicIdeas(kw)
      setIdeaSuggestions(res.suggestions)
      setIdeaHits(res.platformHits)
      const total = res.suggestions.length + res.platformHits.length
      if (total === 0) message.warning('没有找到相关联想，换个关键词试试')
      else message.success(`找到 ${total} 条选题灵感`)
      setRecentKeywords(prev => {
        const next = [kw, ...prev.filter(x => x !== kw)].slice(0, 8)
        localStorage.setItem('cf_idea_recent', JSON.stringify(next))
        return next
      })
    } catch (err: any) {
      message.error(err?.message || '联想获取失败，请检查网络')
    }
    setIdeaLoading(false)
  }, [keyword])

  // 进入「选题灵感」时自动推荐一个选题
  useEffect(() => {
    if (view !== 'idea') return
    let cancelled = false
    setRecLoading(true)
    recommendTopics()
      .then(list => {
        if (cancelled) return
        setRecommendations(list)
        setRecIndex(0)
      })
      .catch(() => {
        if (!cancelled) message.error('推荐选题获取失败')
      })
      .finally(() => {
        if (!cancelled) setRecLoading(false)
      })
    return () => { cancelled = true }
  }, [view])

  // 选中话题
  const selectTopic = useCallback((topic: HotTopic) => {
    reviewSeq.current++
    setSelectedTopic(topic)
    setArticle(null)
    setReview(null)
    setReviewing(false)
    resetCover()
    resetImages()
    setPublishPrepared(false)
  }, [resetCover, resetImages])

  // 推荐选题：换一个 / 采用
  const nextRecommendation = useCallback(() => {
    setRecIndex(i => (recommendations.length ? (i + 1) % recommendations.length : 0))
  }, [recommendations.length])

  const useRecommendation = useCallback((topic: HotTopic) => {
    selectTopic(topic)
    message.success(`已采用推荐选题：${topic.title}`)
  }, [selectTopic])

  // ── 本地投稿：按城市抓取头条本地频道 ──
  const loadLocalTopics = useCallback(async (targetCity?: string) => {
    const wanted = (targetCity ?? city).trim()
    setLocalLoading(true)
    setLocalError('')
    try {
      const feed = await fetchLocalTopics(wanted || undefined)
      setLocalTopics(feed.topics)
      if (!wanted && feed.city) {
        setCity(feed.city)
        localStorage.setItem('cf_local_city', feed.city)
      }
      if (feed.topics.length === 0) {
        setLocalError('没有抓到本地内容，换一个城市或稍后重试')
      }
    } catch (err: any) {
      localLoadedRef.current = false
      setLocalError(err?.message || '本地频道抓取失败')
    } finally {
      setLocalLoading(false)
    }
  }, [city])

  const changeCity = useCallback((next: string) => {
    setCity(next)
    const trimmed = next.trim()
    if (trimmed) localStorage.setItem('cf_local_city', trimmed)
    // 城市变了，旧城市的列表先清空，避免标题显示新城市但内容还是旧城市
    setLocalTopics([])
    setLocalError('')
    localLoadedRef.current = false
  }, [])

  const changeLocalTask = useCallback((id: string) => {
    const next = id === 'none' || getLocalActivityTask(id) ? id : 'none'
    setLocalTaskId(next)
    localStorage.setItem('cf_local_task', next)
  }, [])

  const buildLocalActivity = useCallback((localCity?: string): LocalActivityContext | undefined => {
    if (!localCity || localTaskId === 'none') return undefined
    const task = getLocalActivityTask(localTaskId)
    if (!task) return undefined
    return {
      id: LOCAL_ACTIVITY.id,
      name: LOCAL_ACTIVITY.name,
      taskId: task.id,
      taskTitle: task.title,
      topic: task.topic,
      requirement: task.requirement,
    }
  }, [localTaskId])

  // 左侧功能菜单切换
  const openView = useCallback((next: AppView) => {
    setView(next)
    if (next === 'toutiao-hot') {
      if (platform !== '头条') setPlatform('头条')
      else if (topics.length === 0 && !loadingTopics) loadTopics('头条')
    }
    if (next === 'toutiao-local' && !localLoadedRef.current) {
      localLoadedRef.current = true
      loadLocalTopics(city || undefined)
    }
  }, [platform, topics.length, loadingTopics, loadTopics, city, loadLocalTopics])

  // ── 头条号登录态 ──
  const refreshPublishStatus = useCallback(async () => {
    try {
      setPublishStatus(await getPublishStatus())
    } catch {
      // 发布服务未启动时不影响主流程
    }
  }, [])

  useEffect(() => {
    refreshPublishStatus()
  }, [refreshPublishStatus])

  useEffect(() => {
    if (!accountOpen) return
    const timer = setInterval(refreshPublishStatus, 2500)
    return () => clearInterval(timer)
  }, [accountOpen, refreshPublishStatus])

  useEffect(() => {
    if (publishStatus?.login.status === 'success' && !loginSuccessRef.current) {
      loginSuccessRef.current = true
      message.success('头条号登录成功')
    }
    if (publishStatus?.login.status === 'waiting') {
      loginSuccessRef.current = false
    }
  }, [publishStatus])

  const handleToutiaoLogin = useCallback(async () => {
    setAccountOpen(true)
    setAccountLoading(true)
    try {
      setPublishStatus(await startToutiaoLogin())
      message.info('已打开登录窗口，请用今日头条 App 扫码')
    } catch (err: any) {
      message.error(err?.message || '打开登录窗口失败')
    } finally {
      setAccountLoading(false)
    }
  }, [])

  const handleToutiaoLogout = useCallback(async () => {
    setAccountLoading(true)
    try {
      setPublishStatus(await logoutToutiao())
      setPublishPrepared(false)
      message.success('已退出头条号')
    } catch (err: any) {
      message.error(err?.message || '退出登录失败')
    } finally {
      setAccountLoading(false)
    }
  }, [])

  const handleGenerateCover = useCallback(async () => {
    if (!article) return
    const result = await generateCoverFor(article, coverTemplate, true)
    if (result) message.success('主题封面已生成')
  }, [article, coverTemplate, generateCoverFor])

  const handleGenerateImages = useCallback(async () => {
    if (!article) return
    const result = await generateImagesFor(article, coverTemplate, true)
    if (result) message.success(`已生成 ${result.length} 张正文配图`)
  }, [article, coverTemplate, generateImagesFor])

  const handleDownloadCover = useCallback(() => {
    if (!cover || !article) return
    const link = document.createElement('a')
    link.href = cover.url
    link.download = `${article.title.slice(0, 24)}-封面.png`
    document.body.appendChild(link)
    link.click()
    link.remove()
  }, [cover, article])

  const handlePublish = useCallback(async () => {
    if (!article) return
    if (!publishStatus?.hasSession) {
      setAccountOpen(true)
      message.info('请先扫码登录头条号')
      return
    }
    if ((!cover && coverLoading) || (!articleImages.length && imagesLoading)) {
      message.info('封面或配图还在生成中，请稍候再发布')
      return
    }
    setPublishing(true)
    setPublishPrepared(false)
    try {
      let activeCover = cover
      if (!activeCover) {
        activeCover = await generateCoverFor(article, coverTemplate, false)
        if (!activeCover) message.warning('封面自动生成失败，将继续不带封面发布')
      }
      let activeImages = articleImages
      if (!activeImages.length) {
        activeImages = (await generateImagesFor(article, coverTemplate, false)) || []
        if (!activeImages.length) message.warning('配图自动生成失败，将继续只发布正文')
      }
      const body = markdownToPlain(article.content)
      const tags: string[] = []
      if (article.activity?.topic) tags.push(article.activity.topic)
      if (article.localCity) tags.push(`#${article.localCity}身边事#`, `#${article.localCity}生活#`)
      const missingTags = tags.filter(tag => !body.includes(tag))
      const publishBody = missingTags.length ? `${body}\n\n${missingTags.join(' ')}` : body
      const result = await publishToToutiao(
        article.title,
        publishBody,
        activeCover?.path,
        activeImages.map(img => ({
          path: img.path,
          anchor: img.anchor,
          anchorType: img.anchorType,
          caption: img.caption,
        })),
        article.activity?.id,
      )
      const imageIncomplete = (result.imagesRequested || 0) > (result.imagesInserted || 0)
      const prepared = Boolean(result.ok && result.filledTitle && result.filledBody)
      setPublishPrepared(prepared)
      if (result.coverError || imageIncomplete || !result.filledTitle || !result.filledBody) {
        message.warning(result.message)
      } else {
        message.success(result.message)
      }
      if (article.activity) {
        message.info(`已关联活动「${article.activity.name}」· ${article.activity.taskTitle}；请在发布页把「添加位置」选为${article.localCity || '所在城市'}`)
      } else if (article.localCity) {
        message.info(`本地投稿：请在发布页把「添加位置」选为${article.localCity}`)
      }
      refreshPublishStatus()
    } catch (err: any) {
      setPublishPrepared(false)
      message.error(err?.message || '打开发布页失败')
      if (String(err?.message || '').includes('登录')) {
        setAccountOpen(true)
        refreshPublishStatus()
      }
    } finally {
      setPublishing(false)
    }
  }, [article, publishStatus, refreshPublishStatus, cover, coverLoading, coverTemplate, articleImages, imagesLoading, generateCoverFor, generateImagesFor])

  const handleConfirmPublish = useCallback(() => {
    if (!publishPrepared || confirmingPublish) return
    Modal.confirm({
      title: '确认发布到头条？',
      content: '文章将直接提交发布并上线，发布后可能只能删除/撤回。请确认已在头条窗口检查标题、正文、封面和配图。',
      okText: '确认发布',
      okType: 'danger',
      cancelText: '再检查一下',
      onOk: async () => {
        setConfirmingPublish(true)
        try {
          const result = await confirmToutiaoPublish()
          if (result.ok) {
            message.success(result.message || '文章已提交发布')
            setPublishPrepared(false)
            refreshPublishStatus()
          } else {
            message.warning(result.error || result.message || '发布未完成，请在头条窗口检查')
          }
        } catch (err: any) {
          message.error(err?.message || '确认发布失败')
          if (String(err?.message || '').includes('关闭')) setPublishPrepared(false)
        } finally {
          setConfirmingPublish(false)
        }
      },
    })
  }, [publishPrepared, confirmingPublish, refreshPublishStatus])

  // ── 今日三条任务 ──
  // 当天角度固定，刷新窗口不会换成另一组
  useEffect(() => { saveDailyBatch(dailyBatch) }, [dailyBatch])

  // 跨天自动换一组
  useEffect(() => {
    const check = () => {
      const now = new Date()
      if (dailyBatch.dateKey === dateKey(now)) return
      const batch = readSavedDailyBatch(now) || pickDailyBatch(now)
      setDailyBatch(batch)
      saveDailyBatch(batch)
      setDailyDone(false)
      setDailyReview(null)
      setDailyError('')
      setDailyArtifacts(readDailyArtifacts(now))
      setDailyTimeline(readDailyTimeline(now))
    }
    check()
    const timer = setInterval(check, 60_000)
    return () => clearInterval(timer)
  }, [dailyBatch.dateKey])

  const handleRerollDaily = useCallback((kind: DailyKind) => {
    const now = new Date()
    const current = dailyBatch.items.find(item => item.kind === kind)
    if (!current) return
    const record = latestDailyRecordFor(kind, now)
    if (record && record.status !== '失败') {
      message.warning(`「${current.label}」已生成并等待确认/发布，不能再刷新选题`)
      return
    }
    setDailyArtifacts(prev => {
      if (!prev[kind]) return prev
      const next = { ...prev }
      delete next[kind]
      return next
    })
    const fresh = pickDailyPlan(kind, now, current.angle.id)
    const batch: DailyBatch = {
      ...dailyBatch,
      items: dailyBatch.items.map(item => item.kind === kind ? fresh : item),
    }
    setDailyBatch(batch)
    saveDailyBatch(batch)
    message.success(`已刷新「${fresh.angle.title}」`)
  }, [dailyBatch])

  type DailyItemOutcome = {
    kind: DailyKind
    title: string
    ok: boolean
    status: '已发布' | '待确认' | '失败'
    stopBatch: boolean
    note?: string
  }

  const runDailyItem = useCallback(async (
    plan: DailyPlan,
    source: '今日' | '定时',
    label: string,
  ): Promise<DailyItemOutcome> => {
    const recordKind = plan.kind === 'micro' ? '微头条' : '文章'
    const planTitle = plan.kind === 'micro'
      ? (plan.insightTopic ? `【${plan.insightTopic.title}】` : plan.angle.title)
      : plan.angle.title
    dailyRecordIdRef.current = null

    const failRecord = (note: string) => {
      if (dailyRecordIdRef.current) {
        updatePublishRecord(dailyRecordIdRef.current, { status: '失败', note })
      } else {
        const record = addPublishRecord({
          platform: '头条',
          kind: recordKind,
          dailyKind: plan.kind,
          title: planTitle,
          status: '失败',
          source,
          note,
        })
        dailyRecordIdRef.current = record.id
      }
      refreshPublishRecords()
    }

    const finishAutoPublish = async (kind: 'article' | 'micro'): Promise<{ ok: boolean; note?: string }> => {
      setDailyStep(`${label} · 正在自动发布到头条…`)
      setDailyConfirming(true)
      try {
        await new Promise(resolve => setTimeout(resolve, 1500))
        const result = await confirmToutiaoPublish(kind)
        if (!result.ok) {
          const note = result.error || result.message || '自动发布未完成，请在头条窗口检查后手动点「确认发布」'
          updatePublishRecord(dailyRecordIdRef.current, { note })
          refreshPublishRecords()
          pushDailyEvent('自动发布未完成', 'warning', note)
          return { ok: false, note }
        }
        markDailyRecordPublished()
        setDailyPreparedKind(null)
        setPublishPrepared(false)
        refreshPublishStatus()
        pushDailyEvent('已自动发布到头条', 'success')
        return { ok: true, note: result.message }
      } catch (err: any) {
        const note = err?.message || '自动发布失败，请在头条窗口检查后手动点「确认发布」'
        updatePublishRecord(dailyRecordIdRef.current, { note })
        refreshPublishRecords()
        pushDailyEvent('自动发布失败', 'error', note)
        return { ok: false, note }
      } finally {
        setDailyConfirming(false)
      }
    }

    const itemLabel = plan.kind === 'change' ? '记录变化' : plan.kind === 'experience' ? '生活经验' : '微头条'
    pushDailyEvent(`开始处理：${itemLabel}`, 'info', `「${plan.angle.title}」`)

    try {
      let publishMode: 'article' | 'micro' = 'article'
      let preparedTitle = planTitle

      if (plan.kind === 'micro') {
        const topic = plan.insightTopic
        if (!topic) throw new Error('微头条题目为空，请重新生成今天的任务')

        setDailyStep(`${label} · 正在写微头条…`)
        const generated = await generateInsightPost(topic, model, apiKey)
        const post = generated.post
        if (!post) throw new Error(generated.error || '生成失败，请重试')
        setDailyArtifacts(prev => ({
          ...prev,
          [plan.kind]: {
            dateKey: dateKey(new Date()),
            kind: plan.kind,
            title: topic.title,
            content: post.content,
            format: 'plain',
          },
        }))
        pushDailyEvent('微头条正文已生成', 'success', `「${topic.title}」· ${post.content.length} 字`)

        setDailyStep(`${label} · 正在查重和检查法律、事实风险…`)
        const checked = await reviewMicroPost(
          { title: topic.title, content: post.content },
          model,
          apiKey,
        )
        setDailyReview(checked)
        pushDailyEvent(
          `发布前检查：${checked.verdict}`,
          checked.verdict === '可发表' ? 'success' : checked.verdict === '不建议发表' ? 'error' : 'warning',
          `查重 ${checked.plagiarism.risk} · 法律 ${checked.legal.risk} · 事实 ${checked.facts.risk}`,
        )
        if (checked.verdict === '不建议发表') {
          failRecord('发布检查结论为「不建议发表」，未填入发布页')
          pushDailyEvent('未填入发布页', 'warning', '检查结论为「不建议发表」')
          return { kind: plan.kind, title: planTitle, ok: false, status: '失败', stopBatch: false, note: '发布检查结论为「不建议发表」' }
        }

        setDailyStep(`${label} · 正在填入微头条发布页…`)
        const published = await publishMicroPost(post.content)
        if (!published.readyToConfirm) {
          throw new Error(published.message || '自动填入不完整，请到头条窗口手动粘贴')
        }
        preparedTitle = `【${topic.title}】`
        const record = addPublishRecord({
          platform: '头条',
          kind: '微头条',
          dailyKind: plan.kind,
          title: preparedTitle,
          status: '待确认',
          source,
        })
        dailyRecordIdRef.current = record.id
        refreshPublishRecords()
        setDailyPreparedKind('micro')
        markDailyUsed(plan)
        publishMode = 'micro'
        pushDailyEvent('已填入微头条发布页', 'warning', '等待确认后才会提交')
      } else {
        const taskId = plan.kind === 'change' ? 'change' : 'experience'
        const task = getLocalActivityTask(taskId)
        if (!task) throw new Error('没有找到对应的本地投稿任务')
        const activity: LocalActivityContext = {
          id: LOCAL_ACTIVITY.id,
          name: LOCAL_ACTIVITY.name,
          taskId: task.id,
          taskTitle: task.title,
          topic: task.topic,
          requirement: task.requirement,
        }
        const dailyStyle: WritingStyle = plan.kind === 'change' ? '深度调查' : '民生叙事'

        setDailyStep(`${label} · 正在写${plan.kind === 'change' ? '本地变化稿' : '生活经验稿'}…`)
        const result = await generateArticle(
          plan.angle.prompt,
          dailyStyle,
          0,
          '今日一键创作',
          model,
          apiKey,
          city,
          activity,
        )
        if (result.error) throw new Error(result.error)

        setDailyArtifacts(prev => ({
          ...prev,
          [plan.kind]: {
            dateKey: dateKey(new Date()),
            kind: plan.kind,
            title: result.title,
            content: result.content,
            format: 'markdown',
          },
        }))
        setArticle(result)
        setSelectedTopic({ title: result.title, hotValue: 0, url: '', source: '今日一键创作', localCity: city })
        setReview(null)
        resetCover()
        resetImages()
        pushDailyEvent('文章正文已生成', 'success', `「${result.title}」· ${result.content.length} 字`)

        setDailyStep(`${label} · 正在生成封面和配图…`)
        const [coverResult, imageResults] = await Promise.all([
          generateCoverFor(result, 'auto', false),
          generateImagesFor(result, 'auto', false),
        ])
        pushDailyEvent('封面和配图已生成', 'success', coverResult?.path ? '封面已保存到本机' : '使用本地兜底封面')

        setDailyStep(`${label} · 正在做发布前检查…`)
        const checked = await reviewArticle(result, model, apiKey)
        setReview(checked)
        setDailyReview(checked)
        pushDailyEvent(
          `发布前检查：${checked.verdict}`,
          checked.verdict === '可发表' ? 'success' : checked.verdict === '不建议发表' ? 'error' : 'warning',
          `查重 ${checked.plagiarism.risk} · 法律 ${checked.legal.risk} · 事实 ${checked.facts.risk}`,
        )
        if (checked.verdict === '不建议发表') {
          failRecord('发布检查结论为「不建议发表」，未填入发布页')
          pushDailyEvent('未填入发布页', 'warning', '检查结论为「不建议发表」')
          return { kind: plan.kind, title: result.title, ok: false, status: '失败', stopBatch: false, note: '发布检查结论为「不建议发表」' }
        }

        setDailyStep(`${label} · 正在填入头条发布页…`)
        const body = markdownToPlain(result.content)
        const tags = [activity.topic, `#${city}身边事#`, `#${city}生活#`]
        const missingTags = tags.filter(tag => !body.includes(tag))
        const publishBody = missingTags.length ? `${body}\n\n${missingTags.join(' ')}` : body
        const published = await publishToToutiao(
          result.title,
          publishBody,
          coverResult?.path,
          (imageResults || []).map(img => ({
            path: img.path,
            anchor: img.anchor,
            anchorType: img.anchorType,
            caption: img.caption,
          })),
          activity.id,
        )
        if (!published.ok || !published.filledTitle || !published.filledBody) {
          throw new Error(published.message || '自动填入不完整，请到头条窗口手动检查')
        }

        preparedTitle = result.title
        const record = addPublishRecord({
          platform: '头条',
          kind: '文章',
          dailyKind: plan.kind,
          title: preparedTitle,
          status: '待确认',
          source,
        })
        dailyRecordIdRef.current = record.id
        refreshPublishRecords()
        setPublishPrepared(true)
        setDailyPreparedKind('article')
        markDailyUsed(plan)
        publishMode = 'article'
        pushDailyEvent('已填入头条发布页', 'warning', '等待确认后才会提交')
      }

      const confirmed = await finishAutoPublish(publishMode)
      if (!confirmed.ok) {
        return {
          kind: plan.kind,
          title: preparedTitle,
          ok: false,
          status: '待确认',
          stopBatch: true,
          note: confirmed.note,
        }
      }
      return { kind: plan.kind, title: preparedTitle, ok: true, status: '已发布', stopBatch: false, note: confirmed.note }
    } catch (err: any) {
      const note = err?.message || '生成失败，请重试'
      failRecord(note)
      pushDailyEvent(`处理失败：${itemLabel}`, 'error', note)
      const stopBatch = /登录|验证码|窗口|浏览器|已关闭/.test(note)
      return { kind: plan.kind, title: planTitle, ok: false, status: '失败', stopBatch, note }
    }
  }, [
    apiKey, city, model, generateCoverFor, generateImagesFor, resetCover, resetImages,
    refreshPublishStatus, markDailyRecordPublished, refreshPublishRecords, pushDailyEvent,
  ])

  const runDailyItems = useCallback(async (
    plans: DailyPlan[],
    source: '今日' | '定时',
    forceAutoPublish = false,
  ): Promise<boolean> => {
    if (dailyRunning || !plans.length) return false
    if (!autoPublish && !forceAutoPublish) {
      message.warning('请先开启自动发布')
      return false
    }
    if (!apiKey) {
      message.warning('请先在设置里填写网关 Token')
      return false
    }
    if (!publishStatus?.hasSession) {
      message.warning('请先扫码登录头条号')
      openView('toutiao-account')
      return false
    }
    if (plans.some(plan => plan.kind !== 'micro') && !city) {
      message.warning('请先在「本地」选择城市')
      openView('toutiao-local')
      return false
    }

    setDailyRunning(true)
    setDailyError('')
    setDailyStep('')
    setDailyDone(false)
    setDailyPreparedKind(null)
    setPublishPrepared(false)
    dailyRecordIdRef.current = null
    pushDailyEvent(
      `${source === '定时' ? '定时任务' : '新一轮执行'}：${plans.length} 条`,
      'info',
      plans.map(plan => plan.kind === 'change' ? '记录变化' : plan.kind === 'experience' ? '生活经验' : '微头条').join('、'),
    )

    const outcomes: DailyItemOutcome[] = []
    try {
      for (let i = 0; i < plans.length; i++) {
        const plan = plans[i]
        const kindLabel = plan.kind === 'change' ? '记录变化' : plan.kind === 'experience' ? '生活经验' : '微头条'
        const label = `第 ${i + 1}/${plans.length} 条 · ${kindLabel}`
        console.log(`[⏰ 今日任务] ${source} ${label}「${plan.angle.title}」`)
        const outcome = await runDailyItem(plan, source, label)
        outcomes.push(outcome)
        if (outcome.note && !outcome.ok) setDailyError(outcome.note)
        if (outcome.stopBatch) break
      }
    } finally {
      setDailyRunning(false)
      setDailyStep('')
    }

    const okCount = outcomes.filter(item => item.ok).length
    const failed = outcomes.filter(item => !item.ok)
    const allDone = allDailyKindsPublished()
    setDailyDone(allDone)
    pushDailyEvent(
      failed.length ? '本轮结束：有未完成条目' : '本轮结束：全部完成',
      failed.length ? 'warning' : 'success',
      `${okCount} 条完成${failed.length ? `，${failed.length} 条未完成` : ''}`,
    )
    if (failed.length === 0) {
      message.success(allDone ? '今日 3 条已全部发布' : `本次发布完成：${okCount} 条`)
    } else {
      message.warning(`本次发布完成 ${okCount} 条，${failed.length} 条未完成，详见下面的发布记录`)
      if (!dailyError) setDailyError(failed[0]?.note || '部分内容未完成')
    }
    return failed.length === 0
  }, [dailyRunning, autoPublish, apiKey, publishStatus?.hasSession, city, openView, runDailyItem, dailyError, pushDailyEvent])

  const handleRunAllDaily = useCallback(() => {
    if (dailyRunning) return
    const now = new Date()
    const remaining = dailyBatch.items.filter(item => {
      const record = latestDailyRecordFor(item.kind, now)
      return !record || record.status === '失败'
    })
    if (!remaining.length) {
      message.success('今天的 3 条已经全部发布')
      return
    }
    if (!publishStatus?.hasSession) {
      message.warning('请先扫码登录头条号')
      openView('toutiao-account')
      return
    }
    if (remaining.some(item => item.kind !== 'micro') && !city) {
      message.warning('请先在「本地」选择城市')
      openView('toutiao-local')
      return
    }
    const names = remaining.map(item => item.kind === 'change' ? '记录变化' : item.kind === 'experience' ? '生活经验' : '微头条').join('、')
    const run = (force: boolean) => runDailyItems(remaining, '今日', force)
    if (!autoPublish) {
      Modal.confirm({
        title: '开启自动发布并发布今日任务？',
        content: `将依次发布 ${remaining.length} 条内容：${names}。发布后只能删除/撤回，需要同时开启「自动发布」。`,
        okText: '开启并发布',
        okType: 'danger',
        cancelText: '取消',
        onOk: () => {
          handleAutoPublishChange(true)
          return run(true)
        },
      })
      return
    }
    Modal.confirm({
      title: `发布今日 ${remaining.length} 条内容？`,
      content: `将依次发布：${names}。内容会直接提交到头条，发布后只能删除/撤回。`,
      okText: '开始发布',
      okType: 'danger',
      cancelText: '取消',
      onOk: () => run(false),
    })
  }, [
    dailyRunning, dailyBatch, publishStatus?.hasSession, city, autoPublish,
    runDailyItems, handleAutoPublishChange, openView,
  ])

  const handleRunOneDaily = useCallback((kind: DailyKind) => {
    if (dailyRunning) return
    const plan = dailyBatch.items.find(item => item.kind === kind)
    if (!plan) return
    if (dailyPreparedKind) {
      message.warning('有内容停在发布页，请先确认或放弃本次')
      return
    }
    const record = latestDailyRecordFor(kind)
    if (record && record.status !== '失败') {
      message.warning('这条已经生成并等待确认/发布，不能重复执行')
      return
    }
    if (!apiKey) {
      message.warning('请先在设置里填写网关 Token')
      return
    }
    if (!publishStatus?.hasSession) {
      message.warning('请先扫码登录头条号')
      openView('toutiao-account')
      return
    }
    if (kind !== 'micro' && !city) {
      message.warning('请先在「本地」选择城市')
      openView('toutiao-local')
      return
    }
    const kindLabel = kind === 'change' ? '记录变化' : kind === 'experience' ? '生活经验' : '微头条'
    const run = (force: boolean) => runDailyItems([plan], '今日', force)
    const content = `将处理「${plan.angle.title}」（${kindLabel}）：生成、检查、填入发布页，然后${autoPublish ? '直接提交发布' : '开启自动发布并提交'}。发布后只能删除/撤回。`
    if (!autoPublish) {
      Modal.confirm({
        title: record?.status === '失败' ? '重试这一条并发布？' : '生成并发布这一条？',
        content,
        okText: '开启并发布',
        okType: 'danger',
        cancelText: '取消',
        onOk: () => {
          handleAutoPublishChange(true)
          return run(true)
        },
      })
      return
    }
    Modal.confirm({
      title: record?.status === '失败' ? '重试这一条并发布？' : '生成并发布这一条？',
      content,
      okText: '开始发布',
      okType: 'danger',
      cancelText: '取消',
      onOk: () => run(false),
    })
  }, [
    dailyRunning, dailyBatch, dailyPreparedKind, apiKey, publishStatus?.hasSession,
    city, autoPublish, openView, runDailyItems, handleAutoPublishChange,
  ])

  const tryRunScheduledDaily = useCallback(() => {
    if (scheduleFiringRef.current) return
    if (!dailySchedule.enabled || !autoPublish) return
    if (dailyRunning || generating || publishing || confirmingPublish) return
    if (dailyPreparedKind || publishPrepared) return
    if (!publishStatus?.hasSession || !apiKey) return
    const now = new Date()
    const batch = readSavedDailyBatch(now) || pickDailyBatch(now)
    if (batch.dateKey !== dailyBatch.dateKey) {
      setDailyBatch(batch)
      saveDailyBatch(batch)
    }
    const due = batch.items.filter(item => {
      if (!isDailyKindDue(dailySchedule, item.kind, now)) return false
      if (hasDailyAttemptToday(item.kind, now)) return false
      if (item.kind !== 'micro' && !city) return false
      return true
    })
    if (!due.length) return
    scheduleFiringRef.current = true
    console.log(`[⏰ 定时任务] 触发 ${due.length} 条：${due.map(item => item.kind).join(',')}`)
    void runDailyItems(due, '定时').finally(() => {
      scheduleFiringRef.current = false
    })
  }, [
    dailySchedule, autoPublish, dailyRunning, generating, publishing, confirmingPublish,
    dailyPreparedKind, publishPrepared, publishStatus?.hasSession, apiKey, city,
    dailyBatch.dateKey, runDailyItems,
  ])

  useEffect(() => {
    if (!dailySchedule.enabled || !autoPublish) return
    tryRunScheduledDaily()
    const timer = setInterval(tryRunScheduledDaily, 30_000)
    return () => clearInterval(timer)
  }, [dailySchedule.enabled, autoPublish, tryRunScheduledDaily])

  const handleDailyConfirm = useCallback(() => {
    if (!dailyPreparedKind || dailyConfirming) return
    const kind = dailyPreparedKind
    Modal.confirm({
      title: kind === 'micro' ? '确认发布这条微头条？' : '确认发布这篇本地稿？',
      content: kind === 'micro'
        ? '点击确认后，程序会在头条发布窗口点击「发布」，微头条会直接提交上线。请先在头条窗口检查文字和话题标签。'
        : '文章将直接提交发布并上线，发布后可能只能删除/撤回。请确认已在头条窗口检查标题、正文、封面、配图和活动话题。',
      okText: '确认发布',
      okButtonProps: { danger: true },
      cancelText: '再检查一下',
      onOk: async () => {
        setDailyConfirming(true)
        try {
          const result = await confirmToutiaoPublish(kind === 'micro' ? 'micro' : 'article')
          if (!result.ok) {
            const note = result.error || result.message || '发布未完成，请在头条窗口检查'
            message.error(note)
            updatePublishRecord(dailyRecordIdRef.current, { note })
            refreshPublishRecords()
            pushDailyEvent('确认发布未完成', 'warning', note)
            return
          }
          message.success(result.message || '已提交发布')
          markDailyRecordPublished()
          setDailyPreparedKind(null)
          setDailyReview(null)
          setDailyDone(allDailyKindsPublished())
          setPublishPrepared(false)
          refreshPublishStatus()
          pushDailyEvent('已确认发布到头条', 'success')
        } catch (err: any) {
          const note = err?.message || '确认发布失败'
          message.error(note)
          updatePublishRecord(dailyRecordIdRef.current, { note })
          refreshPublishRecords()
          pushDailyEvent('确认发布失败', 'error', note)
        } finally {
          setDailyConfirming(false)
        }
      },
    })
  }, [dailyPreparedKind, dailyConfirming, refreshPublishStatus, markDailyRecordPublished, refreshPublishRecords, pushDailyEvent])

  const handleDailyDiscard = useCallback(async () => {
    try {
      await closeToutiaoPublishWindow()
    } catch {}
    const updated = updatePublishRecord(dailyRecordIdRef.current, { status: '失败', note: '已放弃本次' })
    if (!updated) updateLatestDailyRecord('失败', '已放弃本次')
    dailyRecordIdRef.current = null
    refreshPublishRecords()
    setDailyPreparedKind(null)
    setDailyReview(null)
    setPublishPrepared(false)
    refreshPublishStatus()
    pushDailyEvent('已放弃本次发布', 'warning', '发布页窗口已关闭，记录标记为失败')
  }, [refreshPublishStatus, refreshPublishRecords, pushDailyEvent])

  // 发布前检查：查重 + 法律风险 + 事实风险 + 可发表性
  const runReview = useCallback(async (art: Article) => {
    const seq = ++reviewSeq.current
    setReviewing(true)
    setReview(null)
    try {
      const result = await reviewArticle(art, model, apiKey)
      if (reviewSeq.current === seq) {
        setReview(result)
        if (result.source === 'local') message.warning('AI 审核暂不可用，已切换为本地规则预检')
      }
    } catch (err: any) {
      if (reviewSeq.current === seq) message.error(`发布检查失败：${err?.message || '未知错误'}`)
    } finally {
      if (reviewSeq.current === seq) setReviewing(false)
    }
  }, [model, apiKey])

  // 生成文章
  const doGenerate = useCallback(async (
    topicText: string,
    source: string,
    hotValue: number,
    localCity?: string,
    activity?: LocalActivityContext,
  ) => {
    if (!apiKey) {
      message.error('请先设置网关 Token')
      return
    }
    reviewSeq.current++
    setReview(null)
    setReviewing(false)
    resetCover()
    resetImages()
    setPublishPrepared(false)
    setGenerating(true)
    setArticle(null)
    try {
      const result = await generateArticle(topicText, style, hotValue, source, model, apiKey, localCity, activity)
      if (result.error) message.error(result.error)
      else {
        setArticle(result)
        message.success('文章生成完成！正在做发布前检查...')
        runReview(result)
        void generateCoverFor(result, 'auto', false)
        void generateImagesFor(result, 'auto', false)
      }
    } catch (err: any) {
      message.error(err.message || '生成失败')
    }
    setGenerating(false)
  }, [apiKey, style, model, runReview, resetCover, resetImages, generateCoverFor, generateImagesFor])

  const generateFromSelected = () => {
    if (selectedTopic) {
      doGenerate(
        selectedTopic.title,
        selectedTopic.source,
        selectedTopic.hotValue,
        selectedTopic.localCity,
        buildLocalActivity(selectedTopic.localCity),
      )
    }
  }

  const generateFromCustom = () => {
    const text = customTopic.trim()
    if (text) {
      // 自定义话题也要选中，右侧才会显示「创作中 / 文章」
      setSelectedTopic({ title: text, hotValue: 0, url: '', source: '自定义话题' })
      doGenerate(text, '自定义话题', 0)
      setSettingsOpen(false)
    }
  }

  // 本地投稿：自定义本地话题
  const generateFromLocalCustom = (text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return
    const localCity = city.trim() || undefined
    if (localTaskId !== 'none' && !localCity) {
      message.warning('参加本地投稿活动请先选择城市')
      return
    }
    const source = localCity ? `头条·${localCity}` : '头条·本地'
    setSelectedTopic({ title: trimmed, hotValue: 0, url: '', source, platform: '头条', localCity })
    doGenerate(trimmed, source, 0, localCity, buildLocalActivity(localCity))
  }

  // 一键娱乐写稿
  const autoGenerateEntertainment = useCallback(async () => {
    if (!apiKey) { message.error('请先设置网关 Token'); return }
    if (!topEntertainment) { message.warning('未找到娱乐相关热点'); return }
    const t = topEntertainment
    reviewSeq.current++
    setReview(null)
    setReviewing(false)
    setSelectedTopic(t)
    resetCover()
    resetImages()
    setPublishPrepared(false)
    setGenerating(true)
    setArticle(null)
    try {
      const result = await generateArticle(t.title, style, t.hotValue, t.source, model, apiKey)
      if (result.error) message.error(result.error)
      else {
        setArticle(result)
        message.success(`娱乐热稿生成完成：「${result.title}」，正在做发布前检查...`)
        runReview(result)
        void generateCoverFor(result, 'auto', false)
        void generateImagesFor(result, 'auto', false)
      }
    } catch (err: any) {
      message.error(err.message || '生成失败')
    }
    setGenerating(false)
  }, [apiKey, style, model, topEntertainment, runReview, resetCover, resetImages, generateCoverFor, generateImagesFor])

  const regenerate = () => {
    if (article) doGenerate(article.topic, article.source, article.hotValue, article.localCity, article.activity)
  }

  const platformTitle = activePlatform === '头条'
    ? (view === 'toutiao-hot' ? '🔥 头条热榜' : '🔥 实时热点')
    : `${PLATFORM_ICON[activePlatform]} ${activePlatform}热榜`

  return (
    <Layout style={{ height: '100vh' }}>
      {/* ══ 左侧功能菜单 ══ */}
      <Sider
        width={66}
        theme="light"
        className="app-sidebar"
        style={{ flexShrink: 0 }}
      >
        <div style={{
          height: '100%', display: 'flex', flexDirection: 'column',
          alignItems: 'center', padding: '12px 0 10px',
        }}>
          <div style={{
            width: 34, height: 34, borderRadius: 11, flexShrink: 0,
            background: 'linear-gradient(140deg, var(--primary-2) 0%, var(--primary) 58%, var(--primary-dark) 100%)',
            color: '#fff',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 5px 14px var(--primary-shadow)',
            marginBottom: 4,
          }}>
            <ThunderboltOutlined style={{ fontSize: 18 }} />
          </div>

          <nav style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 4, marginTop: 10 }}>
            <NavItem icon={<RobotOutlined />} label="智能体" active={view === 'daily'} onClick={() => openView('daily')} />
            <NavItem icon={<FireOutlined />} label="热榜" active={view === 'hot'} onClick={() => openView('hot')} />
            <NavItem icon={<BulbOutlined />} label="灵感" active={view === 'idea'} onClick={() => openView('idea')} />
            <div style={{ height: 1, background: 'color-mix(in srgb, var(--primary) 12%, transparent)', margin: '6px 12px' }} />
            <NavItem
              icon={<RocketOutlined />}
              label="头条"
              active={isToutiaoView}
              onClick={() => openView(lastToutiaoView.current)}
            />
            <NavItem
              icon={<WechatOutlined />}
              label="公众号"
              active={isWechatView}
              onClick={() => openView('wechat')}
            />
            <NavItem
              icon={<ReadOutlined />}
              label="剧本"
              active={isScriptView}
              onClick={() => openView('script')}
            />
            <NavItem
              icon={<SmileOutlined />}
              label="角色"
              active={isCharactersView}
              onClick={() => openView('characters')}
            />
            <NavItem
              icon={<VideoCameraOutlined />}
              label="视频"
              active={isVideoView}
              onClick={() => openView('video')}
            />
          </nav>

          <div style={{ flex: 1 }} />

          <Tooltip title={publishStatus?.hasSession ? '头条号已连接' : '头条号未连接'} placement="right">
            <div style={{
              width: 10, height: 10, borderRadius: '50%', marginBottom: 10,
              background: publishStatus?.hasSession ? '#22c55e' : '#cbd5e1',
              boxShadow: publishStatus?.hasSession ? '0 0 0 3px rgba(34,197,94,.12)' : 'none',
            }} />
          </Tooltip>
          <NavItem icon={<SettingOutlined />} label="设置" active={false} onClick={() => setSettingsOpen(true)} />
        </div>
      </Sider>

      <Layout>
        {/* ══ 页面标题 ══ */}
        <Header style={{
          height: 'auto', lineHeight: 1.2, background: 'transparent',
          padding: '14px 16px 8px', display: 'flex', alignItems: 'flex-start',
          gap: 12, flexShrink: 0,
        }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="app-page-title">{isToutiaoView ? '头条运营' : VIEW_META[view].title}</div>
            <div className="app-page-subtitle">
              {isWechatView ? (
                <>
                  <span style={{
                    width: 6, height: 6, borderRadius: '50%', display: 'inline-block',
                    background: '#07c160',
                  }} />
                  <span>公众号 · 手动发布</span>
                </>
              ) : isScriptView ? (
                <>
                  <span style={{
                    width: 6, height: 6, borderRadius: '50%', display: 'inline-block',
                    background: '#6d5df0',
                  }} />
                  <span>剧本工坊 · 本机草稿</span>
                </>
              ) : isCharactersView ? (
                <>
                  <span style={{
                    width: 6, height: 6, borderRadius: '50%', display: 'inline-block',
                    background: '#6d5df0',
                  }} />
                  <span>角色库 · 本地定妆照</span>
                </>
              ) : isVideoView ? (
                <>
                  <span style={{
                    width: 6, height: 6, borderRadius: '50%', display: 'inline-block',
                    background: 'var(--primary)',
                  }} />
                  <span>AI 视频 · 本地合成</span>
                </>
              ) : (
                <>
                  <span style={{
                    width: 6, height: 6, borderRadius: '50%', display: 'inline-block',
                    background: publishStatus?.hasSession ? '#22c55e' : '#f59e0b',
                  }} />
                  <span>{publishStatus?.hasSession ? '头条号已连接' : '头条号未连接'}</span>
                </>
              )}
              <span style={{ color: 'var(--text-tertiary)' }}>·</span>
              <span>{VIEW_META[view].subtitle}</span>
            </div>

            {isToutiaoView && (
              <div style={{ display: 'flex', gap: 5, marginTop: 9, flexWrap: 'wrap' }}>
                {TOUTIAO_TABS.map(tab => {
                  const active = view === tab.view
                  return (
                    <button
                      key={tab.view}
                      type="button"
                      onClick={() => openView(tab.view)}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 6,
                        padding: '6px 12px', borderRadius: 999, cursor: 'pointer',
                        border: `1px solid ${active ? 'var(--primary)' : 'var(--border)'}`,
                        background: active ? 'var(--primary-soft)' : 'var(--surface)',
                        color: active ? 'var(--primary)' : 'var(--text-secondary)',
                        fontSize: 11.5, fontWeight: active ? 700 : 600,
                        transition: 'all .18s',
                      }}
                    >
                      {tab.icon}{tab.label}
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          <Space size={6}>
            {isHotView && (
              <Tooltip title="刷新热点">
                <Button
                  icon={<ReloadOutlined />}
                  shape="circle"
                  onClick={refreshTopics}
                  loading={loadingTopics}
                  style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
                />
              </Tooltip>
            )}
            {view === 'toutiao-local' && (
              <Tooltip title="刷新本地">
                <Button
                  icon={<ReloadOutlined />}
                  shape="circle"
                  onClick={() => loadLocalTopics(city || undefined)}
                  loading={localLoading}
                  style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
                />
              </Tooltip>
            )}
            <Tooltip title="头条号">
              <Badge dot={Boolean(publishStatus?.hasSession)} color="#22c55e" offset={[-4, 4]}>
                <Button
                  icon={<UserOutlined />}
                  shape="circle"
                  onClick={() => openView('toutiao-account')}
                  style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
                />
              </Badge>
            </Tooltip>
            <Tooltip title="设置">
              <Button
                icon={<SettingOutlined />}
                shape="circle"
                onClick={() => setSettingsOpen(true)}
                style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
              />
            </Tooltip>
          </Space>
        </Header>

      <Content style={{ display: 'flex', flex: 1, overflow: 'hidden', background: 'transparent', padding: '0 16px 14px', gap: 12 }}>
        {view === 'daily' ? (
          <AgentWorkspace
            batch={dailyBatch}
            city={city}
            connected={Boolean(publishStatus?.hasSession)}
            running={dailyRunning}
            step={dailyStep}
            error={dailyError}
            review={dailyReview}
            preparedMode={dailyPreparedKind}
            confirming={dailyConfirming}
            done={dailyDone}
            autoPublish={autoPublish}
            schedule={dailySchedule}
            publishRecords={publishRecords}
            artifacts={dailyArtifacts}
            timeline={dailyTimeline}
            onReroll={handleRerollDaily}
            onRunOne={handleRunOneDaily}
            onRunAll={handleRunAllDaily}
            onScheduleEnabledChange={handleDailyScheduleEnabledChange}
            onScheduleTimeChange={handleDailyTimeChange}
            onConfirm={handleDailyConfirm}
            onDiscard={handleDailyDiscard}
            onOpenAccount={() => openView('toutiao-account')}
            onOpenLocal={() => openView('toutiao-local')}
          />
        ) : view === 'wechat' ? (
          <WechatPanel apiKey={apiKey} model={model} />
        ) : view === 'script' ? (
          <ScriptPanel
            apiKey={apiKey}
            model={model}
            onUseAsVideo={plan => {
              setVideoSeedPlan(plan)
              openView('video')
            }}
          />
        ) : view === 'characters' ? (
          <CharacterPanel onOpenVideo={() => openView('video')} />
        ) : view === 'video' ? (
          <VideoPanel
            apiKey={apiKey}
            model={model}
            seedPlan={videoSeedPlan}
            onSeedConsumed={() => setVideoSeedPlan(null)}
          />
        ) : view === 'toutiao-micro' ? (
          <MicroPostWorkspace
            apiKey={apiKey}
            model={model}
            connected={Boolean(publishStatus?.hasSession)}
            onOpenAccount={() => openView('toutiao-account')}
          />
        ) : view === 'toutiao-comment' ? (
          <CommentAssistantPanel apiKey={apiKey} model={model} />
        ) : view === 'toutiao-account' ? (
          <div style={{ flex: 1, overflow: 'auto', width: '100%' }}>
            <div style={{ maxWidth: 720, margin: '0 auto' }}>
              <ToutiaoAccountPanel
                status={publishStatus}
                loading={accountLoading}
                onRefresh={refreshPublishStatus}
                onLogin={handleToutiaoLogin}
                onLogout={handleToutiaoLogout}
                article={article}
                coverReady={Boolean(cover)}
                imageCount={articleImages.length}
                reviewReady={Boolean(review)}
                publishPrepared={publishPrepared}
                publishReady={Boolean(publishStatus?.hasSession)}
                scheduleEnabled={scheduleEnabled}
                scheduleTime={scheduleTime}
                onScheduleEnabledChange={handleScheduleEnabledChange}
                onScheduleTimeChange={handleScheduleTimeChange}
              />
            </div>
          </div>
        ) : (<>
        {/* ══ 左：热点列表 ══ */}
        <div className="app-card" style={{
          width: 320, flexShrink: 0,
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
        }}>
          {isHotView ? (<>
          {view === 'hot' && (
            <div style={{ padding: '8px 10px 0' }}>
              <Segmented
                block
                size="small"
                value={platform}
                onChange={v => setPlatform(v as Platform)}
                options={PLATFORMS.map(p => ({ value: p, label: PLATFORM_LABEL[p] }))}
                style={{ fontSize: 12 }}
              />
            </div>
          )}
          <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: activePlatform === '头条' ? 10 : 0 }}>
              <span style={{ fontWeight: 700, fontSize: 14 }}>{platformTitle}</span>
              <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                {filteredTopics.length > 0 && <Badge count={filteredTopics.length} color="#ff4757" />}
              </span>
            </div>
            {activePlatform === '头条' && (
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
            )}
          </div>

          {/* 一键娱乐写稿（头条 + 娱乐） */}
          {activePlatform === '头条' && category === '娱乐' && (
            <div style={{
              margin: '10px 12px 0',
              background: 'linear-gradient(135deg, var(--primary-2) 0%, var(--primary) 100%)',
              borderRadius: 10, padding: 12,
            }}>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.8)', marginBottom: 4 }}>
                🎯 热度最高娱乐话题
              </div>
              <div style={{
                fontSize: 13, color: '#fff', fontWeight: 600, marginBottom: 8, lineHeight: 1.4,
                display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
              }}>
                {topEntertainment ? topEntertainment.title : '未找到娱乐热点'}
              </div>
              <Button
                block size="small" icon={<RocketOutlined />}
                onClick={autoGenerateEntertainment}
                loading={generating}
                disabled={!topEntertainment}
                style={{ background: '#fff', color: 'var(--primary-ink)', border: 'none', fontWeight: 700 }}
              >
                一键生成娱乐稿
              </Button>
            </div>
          )}

          <div style={{ flex: 1, overflow: 'auto' }}>
            <HotTopicPanel
              topics={filteredTopics}
              loading={loadingTopics}
              selectedTopic={selectedTopic}
              onSelect={selectTopic}
              onRefresh={refreshTopics}
            />
          </div>
          </>) : view === 'idea' ? (
            <TopicIdeaPanel
              keyword={keyword}
              onKeywordChange={setKeyword}
              onSearch={runIdeaSearch}
              loading={ideaLoading}
              searched={ideaSearched}
              suggestions={ideaSuggestions}
              platformHits={ideaHits}
              recent={recentKeywords}
              selectedTopic={selectedTopic}
              onSelect={selectTopic}
              recommendations={recommendations}
              recIndex={recIndex}
              recLoading={recLoading}
              onNextRecommendation={nextRecommendation}
              onUseRecommendation={useRecommendation}
            />
          ) : view === 'toutiao-local' ? (
            <LocalPanel
              city={city}
              onCityChange={changeCity}
              topics={localTopics}
              loading={localLoading}
              error={localError}
              selectedTopic={selectedTopic}
              onSelect={selectTopic}
              onRefresh={() => loadLocalTopics(city || undefined)}
              onCustomGenerate={generateFromLocalCustom}
              activityTaskId={localTaskId}
              onActivityTaskChange={changeLocalTask}
            />
          ) : null}
        </div>

        {/* ══ 右：创作区 ══ */}
        <div className="app-card" style={{ flex: 1, overflow: 'auto' }}>
          <div className="article-shell">
            <ArticlePanel
              selectedTopic={selectedTopic}
              article={article}
              generating={generating}
              onGenerate={generateFromSelected}
              onRegenerate={regenerate}
              review={review}
              reviewing={reviewing}
              onReview={() => { if (article) runReview(article) }}
              onPublish={handlePublish}
              publishing={publishing}
              publishReady={Boolean(publishStatus?.hasSession)}
              publishPrepared={publishPrepared}
              onConfirmPublish={handleConfirmPublish}
              confirmingPublish={confirmingPublish}
              cover={cover}
              coverLoading={coverLoading}
              coverTemplate={coverTemplate}
              onCoverTemplateChange={setCoverTemplate}
              onGenerateCover={handleGenerateCover}
              onDownloadCover={handleDownloadCover}
              onCoverInvalid={resetCover}
              images={articleImages}
              imagesLoading={imagesLoading}
              onGenerateImages={handleGenerateImages}
            />
          </div>
        </div>
        </>)}
      </Content>
      </Layout>

      {/* ══ 设置抽屉 ══ */}
      <Drawer
        title={<span><SettingOutlined /> 设置</span>}
        width={340}
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      >
        <div style={{ marginBottom: 20 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10, color: 'var(--text-tertiary)' }}>界面主题</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6 }}>
            {Object.values(THEME_PRESETS).map(p => {
              const active = themeKey === p.key
              const swatch = p.key === 'custom' ? customColor : p.primary
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setThemeKey(p.key)}
                  style={{
                    border: `1px solid ${active ? swatch : 'var(--border)'}`,
                    background: active ? 'var(--primary-soft)' : 'var(--surface)',
                    borderRadius: 10, padding: '10px 2px', cursor: 'pointer',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6,
                    transition: 'all .18s',
                  }}
                >
                  <span style={{
                    width: 22, height: 22, borderRadius: '50%', background: swatch,
                    boxShadow: '0 3px 8px rgba(0,0,0,.12)',
                  }} />
                  <span style={{
                    fontSize: 10.5, fontWeight: active ? 700 : 500,
                    color: active ? swatch : 'var(--text-secondary)',
                    whiteSpace: 'nowrap',
                  }}>{p.label}</span>
                </button>
              )
            })}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 }}>
            <input
              type="color"
              value={customColor}
              onChange={e => setCustomColor(e.target.value)}
              style={{
                width: 36, height: 28, padding: 0, border: 'none',
                background: 'transparent', cursor: 'pointer',
              }}
              title="选择任意主题色"
            />
            <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
              自定义主题色，点色块可自由选色
            </span>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 6 }}>切换后立即生效，并保存在本机。</div>
        </div>

        <Divider style={{ margin: '0 0 20px' }} />

        <div style={{ marginBottom: 20 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6, color: 'var(--text-tertiary)' }}>本地网关 Token</div>
          <Input.Password
            value={apiKey}
            onChange={e => setApiKey(e.target.value)}
            placeholder="magpie"
            size="small"
          />
          <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 4 }}>默认 magpie，走本地百炼网关</div>
        </div>

        <div style={{ marginBottom: 20 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6, color: 'var(--text-tertiary)' }}>AI 模型</div>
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
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6, color: 'var(--text-tertiary)' }}>写作风格</div>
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

        <div style={{
          marginBottom: 20, borderRadius: 10, padding: '12px 14px',
          border: `1px solid ${autoPublish ? '#ffbb96' : 'var(--border)'}`,
          background: autoPublish ? '#fff2e8' : 'var(--surface)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>自动发布</div>
            <Switch checked={autoPublish} onChange={handleAutoPublishChange} />
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 6, lineHeight: 1.7 }}>
            仅对「今日一键创作」生效。开启后，生成和检查通过会直接填入发布页并点击头条发布，不再弹应用内确认。发布后只能删除/撤回；遇到验证码或页面异常会停下提醒你。
          </div>
          {autoPublish && (
            <div style={{ fontSize: 11, color: '#d4380d', fontWeight: 700, marginTop: 6 }}>
              当前已开启：每次点「一键生成并自动发布」都会直接提交。
            </div>
          )}
        </div>

        <Button type="primary" block onClick={() => { saveSettings(); setSettingsOpen(false) }} size="small">
          保存设置
        </Button>

        <Divider />

        {/* 定时写稿已移到头条运营 */}
        <div style={{
          marginBottom: 20, background: '#f6ffed', border: '1px solid #b7eb8f',
          borderRadius: 6, padding: '8px 10px', fontSize: 11, color: '#52c41a', lineHeight: 1.7,
        }}>
          ⏰ 定时写稿已移到左侧「头条 → 账号与发布」，在那里可以设置每天自动写娱乐热稿。
        </div>

        <Divider />

        {/* 自定义话题 */}
        <div style={{ marginBottom: 20 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6, color: 'var(--text-tertiary)' }}>
            <EditOutlined /> 自定义话题
          </div>
          <Input.TextArea
            value={customTopic}
            onChange={e => setCustomTopic(e.target.value)}
            placeholder="输入想写的话题..."
            rows={3}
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
        <div style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>
          <BookOutlined /> 历史文章功能即将上线
        </div>
      </Drawer>

      <ToutiaoAccountModal
        open={accountOpen}
        status={publishStatus}
        loading={accountLoading}
        onClose={() => setAccountOpen(false)}
        onRefresh={refreshPublishStatus}
        onLogin={handleToutiaoLogin}
        onLogout={handleToutiaoLogout}
      />
    </Layout>
  )
}