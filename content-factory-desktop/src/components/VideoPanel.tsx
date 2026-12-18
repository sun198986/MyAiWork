import { useEffect, useRef, useState } from 'react'
import {
  Alert, Button, Input, Modal, Progress, Segmented, Select, Space, Tag, Tooltip, message,
} from 'antd'
import {
  VideoCameraOutlined, ThunderboltOutlined, PlayCircleOutlined, DownloadOutlined,
  SoundOutlined, ClockCircleOutlined, CheckCircleFilled, CloseCircleFilled,
  LoadingOutlined, FileTextOutlined, StopOutlined, ReloadOutlined, ReadOutlined,
} from '@ant-design/icons'
import type { ModelChoice } from '../types'
import {
  planVideo, createVideoJob, getVideoJob, listVideoJobs, cancelVideoJob,
} from '../services/video'
import type { VideoJob, VideoPlan, VideoScene } from '../services/video'
import { planVideoFromScript, readCurrentScript } from '../services/script'
import { archiveDocument } from '../services/documents'
import { listCharacters, readVideoCharacterId, saveVideoCharacterId } from '../services/characters'
import type { Character } from '../services/characters'

const TONES = [
  { value: '生活口播', label: '生活口播' },
  { value: '情感口播', label: '情感口播' },
  { value: '干货科普', label: '干货科普' },
  { value: '故事叙述', label: '故事叙述' },
]

const TERMINAL = ['done', 'failed', 'cancelled']

const SCENE_STATUS: Record<string, { label: string; color: string }> = {
  pending: { label: '等待', color: '#94a3b8' },
  audio: { label: '配音中', color: '#f59e0b' },
  video: { label: '视频中', color: '#2f6fed' },
  done: { label: '完成', color: '#22c55e' },
  failed: { label: '失败', color: '#ef4444' },
}

function errText(err: unknown) {
  return (err as any)?.message || '操作失败'
}

function SceneEditor({
  scene, index, disabled, onChange,
}: {
  scene: VideoScene
  index: number
  disabled: boolean
  onChange: (patch: Partial<VideoScene>) => void
}) {
  return (
    <div style={{
      border: '1px solid var(--border)', borderRadius: 12,
      background: 'var(--surface)', padding: '10px 11px',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 7 }}>
        <span style={{
          width: 20, height: 20, borderRadius: 7, flexShrink: 0,
          background: 'var(--primary-soft)', color: 'var(--primary)',
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 11, fontWeight: 700,
        }}>{index + 1}</span>
        <Input
          value={scene.title}
          disabled={disabled}
          onChange={e => onChange({ title: e.target.value })}
          variant="borderless"
          style={{ padding: 0, fontSize: 12.5, fontWeight: 700, flex: 1 }}
          maxLength={40}
        />
        <Tag style={{ margin: 0, fontSize: 10.5, lineHeight: '17px', border: 'none', background: 'var(--surface-soft)', color: 'var(--text-tertiary)' }}>
          5 秒
        </Tag>
      </div>
      <Input.TextArea
        value={scene.narration}
        disabled={disabled}
        onChange={e => onChange({ narration: e.target.value })}
        autoSize={{ minRows: 2, maxRows: 4 }}
        maxLength={120}
        placeholder="口播文案"
        style={{ fontSize: 12, lineHeight: 1.65, marginBottom: 6 }}
      />
      <div style={{ display: 'flex', gap: 6 }}>
        <Input
          value={scene.caption}
          disabled={disabled}
          onChange={e => onChange({ caption: e.target.value })}
          placeholder="屏幕字幕"
          maxLength={40}
          style={{ fontSize: 11.5, flex: 1 }}
        />
        <Tooltip title={scene.visualPrompt} placement="topRight">
          <Button size="small" icon={<FileTextOutlined />} disabled={disabled}>画面</Button>
        </Tooltip>
      </div>
    </div>
  )
}

export function VideoPanel({
  apiKey, model, seedPlan, onSeedConsumed,
}: {
  apiKey: string
  model: ModelChoice
  seedPlan?: VideoPlan | null
  onSeedConsumed?: () => void
}) {
  const [topic, setTopic] = useState('')
  const [tone, setTone] = useState('生活口播')
  const [sceneCount, setSceneCount] = useState(4)
  const [characters, setCharacters] = useState<Character[]>([])
  const [characterId, setCharacterId] = useState(() => readVideoCharacterId())
  const [planCharacterId, setPlanCharacterId] = useState('')
  const [plan, setPlan] = useState<VideoPlan | null>(null)
  const [planning, setPlanning] = useState(false)
  const [scriptPlanning, setScriptPlanning] = useState(false)
  const [job, setJob] = useState<VideoJob | null>(null)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const [canceling, setCanceling] = useState(false)
  const pollBusy = useRef(false)
  const doneNoticeRef = useRef('')
  const planningRef = useRef(false)
  const startingRef = useRef(false)

  const busy = Boolean(job && !TERMINAL.includes(job.status))
  const editorDisabled = Boolean(plan && job && !TERMINAL.includes(job.status))
  const selectedCharacter = characters.find(character => character.id === characterId) || null
  const planCharacter = characters.find(character => character.id === planCharacterId) || null

  useEffect(() => {
    let alive = true
    listCharacters()
      .then(items => {
        if (!alive) return
        setCharacters(items)
        setCharacterId(current => current && items.some(item => item.id === current) ? current : '')
      })
      .catch(() => {})
    return () => { alive = false }
  }, [])

  // 分镜方案自动归档到仓库内 workspace/documents/video-plans/
  useEffect(() => {
    if (!plan) return
    const timer = window.setTimeout(() => {
      const content = [
        plan.summary ? `> ${plan.summary}` : '',
        '',
        ...plan.scenes.flatMap((scene, index) => [
          `## 镜头 ${index + 1} · ${scene.title}`,
          '',
          `**口播/台词：** ${scene.narration || ''}`,
          '',
          `**字幕：** ${scene.caption || ''}`,
          '',
          `**画面：** ${scene.visualPrompt || ''}`,
          '',
        ]),
      ].join('\n')
      void archiveDocument({
        kind: 'video-plans',
        id: `video-plan-${plan.title || '未命名分镜'}`,
        title: plan.title || '未命名分镜',
        content,
        meta: {
          tone: plan.tone,
          scenes: plan.scenes.length,
          seconds: plan.scenes.reduce((sum, scene) => sum + (scene.duration || 5), 0),
        },
      })
    }, 1200)
    return () => window.clearTimeout(timer)
  }, [plan])

  // 从剧本页带过来的分镜优先；否则恢复最近一个后台任务或 24 小时内的成片
  useEffect(() => {
    if (seedPlan) {
      setPlan(seedPlan)
      setPlanCharacterId('')
      setJob(null)
      setError('')
      doneNoticeRef.current = ''
      onSeedConsumed?.()
      return
    }
    let alive = true
    listVideoJobs()
      .then(items => {
        if (!alive) return
        const active = items.find(item => !TERMINAL.includes(item.status))
        const recentDone = items.find(item =>
          item.status === 'done' && Date.now() - Date.parse(item.createdAt || '') < 24 * 3600 * 1000
        )
        const latest = active || recentDone
        if (!latest) return
        if (latest.status === 'done') doneNoticeRef.current = latest.id
        setJob(latest)
        setPlanCharacterId(latest.characterId || '')
        setPlan({
          title: latest.title,
          summary: '',
          tone: '历史任务',
          scenes: latest.scenes.map(scene => ({ ...scene })),
        })
        if (active) message.info('已恢复后台视频任务')
      })
      .catch(() => {})
    return () => { alive = false }
  }, [])

  const runScriptPlan = async () => {
    if (planningRef.current) return
    const current = readCurrentScript()
    if (!current || current.content.trim().length < 30) {
      message.warning('先在「剧本」里写或上传一段剧本')
      return
    }
    planningRef.current = true
    setScriptPlanning(true)
    setError('')
    doneNoticeRef.current = ''
    try {
      const result = await planVideoFromScript({
        title: current.title,
        script: current.content,
        sceneCount,
        model,
        apiKey,
        characterId: characterId || undefined,
      })
      setPlan(result)
      setPlanCharacterId(characterId)
      setJob(null)
      message.success(`已从剧本拆出 ${result.scenes.length} 个镜头`)
    } catch (err) {
      setError(errText(err))
    } finally {
      planningRef.current = false
      setScriptPlanning(false)
    }
  }

  const runPlan = async () => {
    if (planningRef.current) return
    if (!topic.trim()) {
      message.warning('先写一个视频主题')
      return
    }
    planningRef.current = true
    setPlanning(true)
    setError('')
    doneNoticeRef.current = ''
    try {
      const result = await planVideo({
        topic: topic.trim(),
        tone,
        sceneCount,
        model,
        apiKey,
        characterId: characterId || undefined,
      })
      setPlan(result)
      setPlanCharacterId(characterId)
      setJob(null)
      const total = result.scenes.reduce((sum, scene) => sum + (scene.duration || 5), 0)
      message.success(`分镜已生成：${result.scenes.length} 个镜头，约 ${total} 秒`)
    } catch (err) {
      setError(errText(err))
    } finally {
      planningRef.current = false
      setPlanning(false)
    }
  }

  const start = async (limit?: number) => {
    if (!plan || startingRef.current) return
    startingRef.current = true
    setStarting(true)
    setError('')
    doneNoticeRef.current = ''
    try {
      const scenes = limit ? plan.scenes.slice(0, limit) : plan.scenes
      const created = await createVideoJob({
        title: limit ? `${plan.title} · 单镜头测试` : plan.title,
        scenes,
        aiLabel: true,
        characterId: planCharacterId || undefined,
      })
      setJob(created)
    } catch (err) {
      setError(errText(err))
    } finally {
      startingRef.current = false
      setStarting(false)
    }
  }

  const confirmFull = () => {
    if (!plan) return
    Modal.confirm({
      title: '生成完整视频？',
      content: `将调用 ${plan.scenes.length} 次视频模型并合成 1 条成片，会产生费用。建议先用「试跑 1 个镜头」确认画面风格。`,
      okText: '开始生成',
      cancelText: '再想想',
      onOk: async () => {
        await start()
      },
    })
  }

  const stop = async () => {
    if (!job || TERMINAL.includes(job.status)) return
    setCanceling(true)
    try {
      const next = await cancelVideoJob(job.id)
      setJob(next)
      message.info('已取消任务；已生成的文件会保留')
    } catch (err) {
      message.error(errText(err))
    } finally {
      setCanceling(false)
    }
  }

  useEffect(() => {
    if (!job || TERMINAL.includes(job.status)) return
    let alive = true
    const tick = async () => {
      if (pollBusy.current) return
      pollBusy.current = true
      try {
        const next = await getVideoJob(job.id)
        if (alive) setJob(next)
      } catch {
        // 网络抖动时下一轮继续
      } finally {
        pollBusy.current = false
      }
    }
    const timer = window.setInterval(tick, 3000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [job?.id, job?.status])

  useEffect(() => {
    if (job?.status === 'done' && doneNoticeRef.current !== job.id) {
      doneNoticeRef.current = job.id
      message.success('视频合成完成，可以预览或下载了')
    }
    if (job?.status === 'failed' && job.error) setError(job.error)
  }, [job?.status, job?.id, job?.error])

  const updateScene = (id: string, patch: Partial<VideoScene>) => {
    setPlan(prev => prev ? {
      ...prev,
      scenes: prev.scenes.map(scene => scene.id === id ? { ...scene, ...patch } : scene),
    } : prev)
  }

  const totalSeconds = plan ? plan.scenes.reduce((sum, scene) => sum + (scene.duration || 5), 0) : 0

  return (
    <div style={{ display: 'flex', flex: 1, minHeight: 0, width: '100%', gap: 12 }}>
      {/* ══ 左：主题与分镜编辑 ══ */}
      <div className="app-card" style={{
        width: 390, flexShrink: 0, display: 'flex', flexDirection: 'column',
        overflow: 'hidden', padding: 0,
      }}>
        <div style={{ padding: '14px 15px 11px', borderBottom: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
            <span style={{
              width: 27, height: 27, borderRadius: 9,
              background: 'linear-gradient(140deg, #6ea0ff, var(--primary))',
              color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 4px 10px var(--primary-shadow)',
            }}><VideoCameraOutlined style={{ fontSize: 14 }} /></span>
            <span style={{ fontSize: 14, fontWeight: 750, color: 'var(--text)' }}>视频工厂</span>
            <Tag style={{ marginLeft: 'auto', margin: 0, fontSize: 10.5, border: 'none', background: 'var(--primary-soft)', color: 'var(--primary)' }}>
              竖屏 · 本地合成
            </Tag>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', lineHeight: 1.55 }}>
            文字分镜 → AI 画面 → 自动配音 → 1080×1920 成片
          </div>
        </div>

        <div style={{ padding: 13, overflow: 'auto', flex: 1 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6 }}>
            这条视频讲什么
          </div>
          <Input.TextArea
            value={topic}
            onChange={e => setTopic(e.target.value)}
            placeholder="比如：下班回家路上，那些被忽略的小事"
            autoSize={{ minRows: 3, maxRows: 6 }}
            maxLength={200}
            showCount
            style={{ fontSize: 12.5, lineHeight: 1.7, marginBottom: 12 }}
          />

          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6 }}>
              固定角色
            </div>
            <Select
              value={characterId}
              onChange={value => {
                const changed = value !== characterId
                setCharacterId(value)
                saveVideoCharacterId(value)
                if (changed && plan && value !== planCharacterId) {
                  message.warning('角色已切换；重新生成分镜后，画面才会按新角色生成')
                }
              }}
              style={{ width: '100%' }}
              options={[
                { value: '', label: '不使用固定角色' },
                ...characters.map(character => ({
                  value: character.id,
                  label: `${character.name} · ${character.species}`,
                })),
              ]}
            />
            {selectedCharacter && (
              <div style={{
                fontSize: 10.5, color: 'var(--text-tertiary)', lineHeight: 1.6,
                marginTop: 5, maxHeight: 48, overflow: 'hidden',
              }}>
                分镜会自动带上：{selectedCharacter.appearance}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <div style={{ flex: 1.2, minWidth: 0 }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6 }}>口吻</div>
              <Select
                value={tone}
                onChange={setTone}
                options={TONES}
                style={{ width: '100%' }}
                size="middle"
              />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6 }}>镜头数</div>
              <Segmented
                value={sceneCount}
                onChange={value => setSceneCount(Number(value))}
                options={[3, 4, 6]}
                block
              />
            </div>
          </div>

          <Button
            type="primary"
            icon={<ThunderboltOutlined />}
            loading={planning}
            disabled={planning || scriptPlanning}
            onClick={runPlan}
            block
            style={{ height: 36, fontWeight: 700, marginBottom: 7 }}
          >
            {planning ? '正在拆分镜…' : plan ? '重新生成分镜' : '生成分镜脚本'}
          </Button>
          <Button
            icon={<ReadOutlined />}
            loading={scriptPlanning}
            disabled={planning || scriptPlanning || busy}
            onClick={runScriptPlan}
            block
            style={{ height: 34, fontWeight: 650, marginBottom: 10 }}
          >
            {scriptPlanning ? '正在读剧本…' : '从当前剧本生成分镜'}
          </Button>

          <Alert
            type="warning"
            showIcon
            style={{ fontSize: 11, padding: '7px 10px', marginBottom: 12 }}
            message={<span style={{ fontSize: 11 }}>视频模型按调用计费，先用「试跑 1 个镜头」确认风格，再生成完整视频。</span>}
          />

          {error && (
            <Alert
              type="error"
              showIcon
              closable
              onClose={() => setError('')}
              message={<span style={{ fontSize: 11.5 }}>{error}</span>}
              style={{ marginBottom: 12 }}
            />
          )}

          {plan && (
            <>
              <div style={{
                display: 'flex', alignItems: 'center', gap: 6,
                fontSize: 11.5, fontWeight: 700, color: 'var(--text-secondary)',
                margin: '2px 0 8px',
              }}>
                <FileTextOutlined />
                分镜脚本
                <span style={{ fontWeight: 500, color: 'var(--text-tertiary)' }}>
                  {plan.scenes.length} 个镜头 · 约 {totalSeconds} 秒
                </span>
                {planCharacter && (
                  <Tag color="purple" style={{ margin: 0, fontSize: 10 }}>
                    角色 · {planCharacter.name}
                  </Tag>
                )}
              </div>
              <Space direction="vertical" size={8} style={{ width: '100%' }}>
                {plan.scenes.map((scene, index) => (
                  <SceneEditor
                    key={scene.id}
                    scene={scene}
                    index={index}
                    disabled={editorDisabled}
                    onChange={patch => updateScene(scene.id, patch)}
                  />
                ))}
              </Space>
            </>
          )}
        </div>

        {plan && (
          <div style={{
            padding: 12, borderTop: '1px solid var(--border)',
            display: 'flex', gap: 8, background: 'var(--surface)',
          }}>
            <Button
              icon={<PlayCircleOutlined />}
              onClick={() => start(1)}
              loading={starting}
              disabled={busy || starting}
              style={{ flex: 1, fontWeight: 650 }}
            >
              试跑 1 个镜头
            </Button>
            <Button
              type="primary"
              icon={<VideoCameraOutlined />}
              onClick={confirmFull}
              loading={starting}
              disabled={busy || starting}
              style={{ flex: 1.2, fontWeight: 700 }}
            >
              生成完整视频
            </Button>
          </div>
        )}
      </div>

      {/* ══ 右：预览与任务进度 ══ */}
      <div className="app-card" style={{ flex: 1, minWidth: 0, overflow: 'auto', padding: 16 }}>
        {!plan ? (
          <div style={{
            height: '100%', minHeight: 420, display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 12,
          }}>
            <div style={{
              width: 76, height: 76, borderRadius: 24,
              background: 'linear-gradient(145deg, var(--primary-soft), color-mix(in srgb, var(--primary) 16%, white))',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--primary)', boxShadow: '0 10px 30px var(--primary-shadow)',
            }}>
              <VideoCameraOutlined style={{ fontSize: 34 }} />
            </div>
            <div style={{ fontSize: 15, fontWeight: 750, color: 'var(--text)' }}>先写一个主题，生成分镜</div>
            <div style={{ maxWidth: 390, fontSize: 12, lineHeight: 1.8, color: 'var(--text-tertiary)' }}>
              文字模型负责脚本和分镜，视频模型逐镜头生成画面，语音模型配音，最后在本机用 FFmpeg 合成竖屏 MP4。
              不会自动发布，成片由你手动上传。
            </div>
            <div style={{
              display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center', marginTop: 4,
            }}>
              {[
                { icon: <FileTextOutlined />, label: '1 脚本分镜' },
                { icon: <VideoCameraOutlined />, label: '2 AI 画面' },
                { icon: <SoundOutlined />, label: '3 自动配音' },
                { icon: <DownloadOutlined />, label: '4 导出成片' },
              ].map(item => (
                <span key={item.label} style={{
                  display: 'inline-flex', alignItems: 'center', gap: 5,
                  fontSize: 11, color: 'var(--text-secondary)',
                  background: 'var(--surface-soft)', borderRadius: 999, padding: '5px 9px',
                }}>
                  {item.icon}{item.label}
                </span>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div style={{
              display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 14,
            }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 17, fontWeight: 780, color: 'var(--text)', lineHeight: 1.4 }}>
                  {plan.title}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 5, lineHeight: 1.6 }}>
                  {plan.summary || '按分镜生成画面和配音，再合成为竖屏视频。'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                <Tag style={{ margin: 0, border: 'none', background: 'var(--primary-soft)', color: 'var(--primary)', fontSize: 10.5 }}>
                  {plan.tone}
                </Tag>
                <Tag style={{ margin: 0, border: 'none', background: 'var(--surface-soft)', color: 'var(--text-secondary)', fontSize: 10.5 }}>
                  <ClockCircleOutlined /> 约 {totalSeconds} 秒
                </Tag>
                <Tag style={{ margin: 0, border: 'none', background: 'rgba(34,197,94,.10)', color: '#16a34a', fontSize: 10.5 }}>
                  AI 生成 · 非实景
                </Tag>
              </div>
            </div>

            {!job ? (
              <>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', margin: '2px 0 9px' }}>
                  镜头预览
                </div>
                <div style={{
                  display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))',
                  gap: 10, marginBottom: 16,
                }}>
                  {plan.scenes.map((scene, index) => (
                    <div key={scene.id} style={{
                      border: '1px solid var(--border)', borderRadius: 13,
                      background: 'linear-gradient(160deg, var(--surface-soft), var(--surface))',
                      padding: 12, minHeight: 130,
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 7 }}>
                        <span style={{
                          width: 20, height: 20, borderRadius: 7,
                          background: 'var(--primary-soft)', color: 'var(--primary)',
                          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: 10.5, fontWeight: 750,
                        }}>{String(index + 1).padStart(2, '0')}</span>
                        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {scene.title}
                        </span>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.7, marginBottom: 8 }}>
                        {scene.narration}
                      </div>
                      <div style={{ fontSize: 10.5, color: 'var(--text-tertiary)', lineHeight: 1.6, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        画面：{scene.visualPrompt}
                      </div>
                    </div>
                  ))}
                </div>
                <div style={{
                  borderRadius: 12, border: '1px dashed var(--border)',
                  padding: '12px 14px', fontSize: 11.5, color: 'var(--text-tertiary)', lineHeight: 1.8,
                }}>
                  <b style={{ color: 'var(--text-secondary)' }}>生成顺序：</b>
                  每个镜头先写配音，再提交视频任务；服务端逐 3 秒轮询，全部片段完成后自动拼接、烧字幕、混音。
                  任务在后台运行，页面刷新后可从任务状态继续查看。
                </div>
              </>
            ) : (
              <>
                <div style={{
                  border: '1px solid var(--border)', borderRadius: 14,
                  padding: '13px 14px', marginBottom: 14, background: 'var(--surface)',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 750, color: 'var(--text)' }}>
                      {job.status === 'done' ? '合成完成' : job.status === 'failed' ? '生成失败' : job.status === 'cancelled' ? '已取消' : '正在生成'}
                    </span>
                    <Tag style={{
                      margin: 0, border: 'none', fontSize: 10.5,
                      background: job.status === 'done' ? 'rgba(34,197,94,.10)' : job.status === 'failed' ? 'rgba(239,68,68,.10)' : 'var(--primary-soft)',
                      color: job.status === 'done' ? '#16a34a' : job.status === 'failed' ? '#dc2626' : 'var(--primary)',
                    }}>
                      {job.step}
                    </Tag>
                    {busy && (
                      <Button
                        size="small"
                        danger
                        icon={<StopOutlined />}
                        loading={canceling}
                        onClick={stop}
                        style={{ marginLeft: 'auto' }}
                      >
                        取消
                      </Button>
                    )}
                  </div>
                  <Progress
                    percent={Math.max(0, Math.min(100, Math.round(job.progress || 0)))}
                    size="small"
                    status={job.status === 'failed' ? 'exception' : job.status === 'done' ? 'success' : 'active'}
                    strokeColor={job.status === 'failed' ? '#ef4444' : undefined}
                  />
                  {job.warning && (
                    <div style={{ fontSize: 10.5, color: '#d97706', marginTop: 6 }}>{job.warning}</div>
                  )}
                </div>

                {job.finalUrl && job.status === 'done' && (
                  <div style={{
                    display: 'flex', gap: 18, alignItems: 'flex-start', flexWrap: 'wrap',
                    marginBottom: 16, padding: 14, borderRadius: 14,
                    border: '1px solid var(--border)', background: 'var(--surface-soft)',
                  }}>
                    <video
                      key={job.finalUrl}
                      src={job.finalUrl}
                      controls
                      playsInline
                      preload="metadata"
                      style={{
                        width: 248, maxWidth: '46%', aspectRatio: '9 / 16',
                        borderRadius: 12, background: '#0b1020',
                        boxShadow: '0 8px 24px rgba(15,23,42,.16)',
                      }}
                    />
                    <div style={{ flex: 1, minWidth: 220 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 750, color: 'var(--text)', marginBottom: 6 }}>
                        {job.title}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', lineHeight: 1.8, marginBottom: 12 }}>
                        1080×1920 竖屏 MP4，已烧录字幕和「AI 生成 · 非实景画面」角标。<br />
                        发布前请自己看一遍：口播、字幕、画面是否合适。
                      </div>
                      <Space wrap>
                        <a href={job.finalUrl} download={`${job.title || 'AI视频'}.mp4`}>
                          <Button type="primary" icon={<DownloadOutlined />} style={{ fontWeight: 700 }}>
                            下载成片
                          </Button>
                        </a>
                        <Button
                          icon={<ReloadOutlined />}
                          onClick={() => {
                            setJob(null)
                            setError('')
                          }}
                        >
                          再生成一条
                        </Button>
                      </Space>
                    </div>
                  </div>
                )}

                {job.error && job.status === 'failed' && (
                  <Alert
                    type="error"
                    showIcon
                    style={{ marginBottom: 14 }}
                    message={<span style={{ fontSize: 12 }}>{job.error}</span>}
                    description={<span style={{ fontSize: 11 }}>已完成的镜头文件会保留，可修改分镜后重新生成。</span>}
                  />
                )}

                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 9 }}>
                  镜头进度
                </div>
                <Space direction="vertical" size={8} style={{ width: '100%' }}>
                  {job.scenes.map((scene, index) => {
                    const meta = SCENE_STATUS[scene.status || 'pending'] || SCENE_STATUS.pending
                    return (
                      <div key={scene.id} style={{
                        display: 'flex', alignItems: 'center', gap: 10,
                        padding: '9px 10px', borderRadius: 11,
                        border: '1px solid var(--border)', background: 'var(--surface)',
                      }}>
                        {scene.status === 'done' ? (
                          <CheckCircleFilled style={{ color: meta.color, fontSize: 15, flexShrink: 0 }} />
                        ) : scene.status === 'failed' ? (
                          <CloseCircleFilled style={{ color: meta.color, fontSize: 15, flexShrink: 0 }} />
                        ) : scene.status === 'audio' || scene.status === 'video' ? (
                          <LoadingOutlined style={{ color: meta.color, fontSize: 15, flexShrink: 0 }} />
                        ) : (
                          <span style={{
                            width: 15, height: 15, borderRadius: '50%', flexShrink: 0,
                            border: `2px solid ${meta.color}`,
                          }} />
                        )}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text)' }}>
                            {String(index + 1).padStart(2, '0')} · {scene.title}
                          </div>
                          <div style={{
                            fontSize: 10.5, color: scene.error ? '#dc2626' : 'var(--text-tertiary)',
                            marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                          }}>
                            {scene.error || meta.label}
                          </div>
                        </div>
                        {scene.videoUrl && (
                          <video
                            src={scene.videoUrl}
                            muted
                            playsInline
                            preload="metadata"
                            style={{
                              width: 36, aspectRatio: '9 / 16', borderRadius: 6,
                              background: '#0b1020', flexShrink: 0,
                            }}
                          />
                        )}
                        <span style={{ fontSize: 10.5, color: 'var(--text-tertiary)', flexShrink: 0 }}>
                          {scene.duration || 5}s
                        </span>
                      </div>
                    )
                  })}
                </Space>
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}