import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import {
  Alert, Button, Input, Modal, Segmented, Select, Space, Tag, Tooltip, message,
} from 'antd'
import {
  UploadOutlined, PlusOutlined, SaveOutlined, CopyOutlined, DownloadOutlined,
  VideoCameraOutlined, DeleteOutlined, HistoryOutlined, RobotOutlined,
  ThunderboltOutlined, FileTextOutlined, CheckCircleOutlined,
} from '@ant-design/icons'
import type { ModelChoice } from '../types'
import type { VideoPlan } from '../services/video'
import {
  draftScript, polishScript, planVideoFromScript,
  loadScriptProjects, saveScriptProjects, loadActiveScriptId, saveActiveScriptId,
  saveCurrentScript,
} from '../services/script'
import type { ScriptProject, ScriptVersion } from '../services/script'
import { archiveDocument } from '../services/documents'

const GENRES = [
  { value: '生活口播', label: '生活口播' },
  { value: '情感故事', label: '情感故事' },
  { value: '剧情短剧', label: '剧情短剧' },
  { value: '知识科普', label: '知识科普' },
  { value: '产品故事', label: '产品故事' },
]

function newId() {
  return `sc${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

function blankProject(): ScriptProject {
  const now = new Date().toISOString()
  return {
    id: newId(),
    title: '',
    topic: '',
    genre: '生活口播',
    duration: '60 秒',
    content: '',
    createdAt: now,
    updatedAt: now,
    versions: [],
  }
}

function initialProjects(): ScriptProject[] {
  const loaded = loadScriptProjects()
  return loaded.length ? loaded : [blankProject()]
}

function stamp(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getMonth() + 1}/${date.getDate()} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function errText(err: unknown) {
  return (err as any)?.message || '操作失败'
}

export function ScriptPanel({
  apiKey, model, onUseAsVideo,
}: {
  apiKey: string
  model: ModelChoice
  onUseAsVideo: (plan: VideoPlan) => void
}) {
  const [projects, setProjects] = useState<ScriptProject[]>(initialProjects)
  const [activeId, setActiveId] = useState(() => {
    const saved = loadActiveScriptId()
    return projects.some(item => item.id === saved) ? saved : (projects[0]?.id || '')
  })
  const active0 = projects.find(item => item.id === activeId) || projects[0]

  const [title, setTitle] = useState(active0?.title || '')
  const [content, setContent] = useState(active0?.content || '')
  const [topic, setTopic] = useState(active0?.topic || '')
  const [genre, setGenre] = useState(active0?.genre || '生活口播')
  const [duration, setDuration] = useState(active0?.duration || '60 秒')
  const [suggestion, setSuggestion] = useState('')
  const [notes, setNotes] = useState<string[]>([])
  const [changes, setChanges] = useState<string[]>([])
  const [drafting, setDrafting] = useState(false)
  const [polishing, setPolishing] = useState(false)
  const [planning, setPlanning] = useState(false)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const actionBusy = useRef(false)
  const archivedAll = useRef(false)

  const activeProject = projects.find(item => item.id === activeId) || projects[0]

  const applyProject = (project: ScriptProject) => {
    setActiveId(project.id)
    setTitle(project.title)
    setContent(project.content)
    setTopic(project.topic || '')
    setGenre(project.genre || '生活口播')
    setDuration(project.duration || '60 秒')
    setSuggestion('')
    setNotes([])
    setChanges([])
    setError('')
    saveCurrentScript({ title: project.title, content: project.content })
    saveActiveScriptId(project.id)
  }

  const persistCurrent = (id = activeId) => {
    if (!id) return
    const now = new Date().toISOString()
    setProjects(prev => {
      const next = prev.map(item => item.id === id
        ? { ...item, title, content, topic, genre, duration, updatedAt: now }
        : item)
      saveScriptProjects(next)
      return next
    })
    saveCurrentScript({ title, content })
    saveActiveScriptId(id)
    if (content.trim()) {
      void archiveDocument({
        kind: 'scripts',
        id,
        title: title.trim() || '未命名剧本',
        content,
        meta: {
          topic: topic.trim(),
          genre,
          duration,
          versions: activeProject?.versions?.length || 0,
        },
      })
    }
  }

  // 自动保存到 localStorage，避免切页或刷新丢失
  useEffect(() => {
    if (!activeId) return
    const timer = window.setTimeout(() => {
      persistCurrent(activeId)
    }, 500)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, content, topic, genre, duration, activeId])

  // 首次打开时把本机已有的所有剧本和历史版本补归档到 workspace/documents/scripts/
  useEffect(() => {
    if (archivedAll.current || !projects.length) return
    archivedAll.current = true
    projects.forEach(project => {
      if (project.content.trim()) {
        void archiveDocument({
          kind: 'scripts',
          id: project.id,
          title: project.title.trim() || '未命名剧本',
          content: project.content,
          meta: {
            topic: project.topic || '',
            genre: project.genre || '生活口播',
            duration: project.duration || '60 秒',
            versions: project.versions?.length || 0,
          },
        })
      }
      ;(project.versions || []).forEach(version => {
        if (!version.content.trim()) return
        void archiveDocument({
          kind: 'scripts',
          id: `${project.id}-v${version.id}`,
          title: `${project.title || '未命名剧本'} · ${version.note || '历史版本'}`,
          content: version.content,
          meta: {
            parentId: project.id,
            note: version.note,
            createdAt: version.createdAt,
          },
        })
      })
    })
  }, [projects])

  const selectProject = (project: ScriptProject) => {
    persistCurrent()
    applyProject(project)
  }

  const addProject = (project: ScriptProject) => {
    persistCurrent()
    setProjects(prev => {
      const next = [project, ...prev]
      saveScriptProjects(next)
      return next
    })
    applyProject(project)
  }

  const createNew = () => {
    const project = blankProject()
    addProject(project)
  }

  const deleteProject = (project: ScriptProject) => {
    Modal.confirm({
      title: '删除这份剧本？',
      content: `「${project.title || '未命名剧本'}」删除后不会进入历史版本，建议先下载备份。`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: () => {
        const next = projects.filter(item => item.id !== project.id)
        const fallback = next.length ? next : [blankProject()]
        saveScriptProjects(fallback)
        setProjects(fallback)
        if (project.id === activeId) applyProject(fallback[0])
      },
    })
  }

  const pushVersion = (note: string): ScriptVersion | null => {
    if (!content.trim()) return null
    const version: ScriptVersion = {
      id: newId(),
      title,
      content,
      note,
      createdAt: new Date().toISOString(),
    }
    if (activeId) {
      void archiveDocument({
        kind: 'scripts',
        id: `${activeId}-v${version.id}`,
        title: `${title || '未命名剧本'} · ${note || '历史版本'}`,
        content,
        meta: {
          parentId: activeId,
          note,
          createdAt: version.createdAt,
        },
      })
    }
    return version
  }

  const updateCurrent = (patch: Partial<ScriptProject>, version?: ScriptVersion | null) => {
    setProjects(prev => {
      const next = prev.map(item => {
        if (item.id !== activeId) return item
        return {
          ...item,
          ...patch,
          updatedAt: new Date().toISOString(),
          versions: version ? [version, ...(item.versions || [])].slice(0, 12) : (item.versions || []),
        }
      })
      saveScriptProjects(next)
      return next
    })
  }

  const doDraft = async () => {
    if (actionBusy.current) return
    actionBusy.current = true
    setDrafting(true)
    setError('')
    try {
      const result = await draftScript({ topic: topic.trim(), genre, duration, model, apiKey })
      const version = pushVersion('AI 写初稿前的版本')
      updateCurrent({
        title: result.title,
        content: result.content,
        topic: topic.trim(),
        genre,
        duration,
      }, version)
      setTitle(result.title)
      setContent(result.content)
      setNotes(result.notes || [])
      setChanges([])
      setSuggestion('')
      message.success('初稿已生成，可以直接改，也可以给 AI 提建议继续打磨')
    } catch (err) {
      setError(errText(err))
    } finally {
      actionBusy.current = false
      setDrafting(false)
    }
  }

  const handleDraft = () => {
    if (!topic.trim()) {
      message.warning('先写一个主题，或上传剧本后在右侧打磨')
      return
    }
    if (content.trim()) {
      Modal.confirm({
        title: '重新生成初稿？',
        content: '会用 AI 新初稿覆盖右侧当前剧本，旧内容会存入历史版本。',
        okText: '生成初稿',
        cancelText: '取消',
        onOk: doDraft,
      })
    } else {
      void doDraft()
    }
  }

  const doPolish = async () => {
    if (actionBusy.current) return
    if (content.trim().length < 20) {
      message.warning('剧本内容太短，先写一点或生成初稿')
      return
    }
    actionBusy.current = true
    setPolishing(true)
    setError('')
    try {
      const result = await polishScript({
        title,
        content,
        suggestion: suggestion.trim(),
        model,
        apiKey,
      })
      const version = pushVersion(suggestion.trim() ? `打磨前：${suggestion.trim()}` : 'AI 打磨前')
      updateCurrent({ title: result.title, content: result.content }, version)
      setTitle(result.title)
      setContent(result.content)
      setChanges(result.changes || [])
      setNotes([])
      setSuggestion('')
      message.success('已按建议打磨，旧版本保存在左侧历史版本')
    } catch (err) {
      setError(errText(err))
    } finally {
      actionBusy.current = false
      setPolishing(false)
    }
  }

  const handlePlan = async () => {
    if (actionBusy.current) return
    if (content.trim().length < 30) {
      message.warning('剧本内容太短，先写或上传一段完整剧本')
      return
    }
    actionBusy.current = true
    setPlanning(true)
    setError('')
    try {
      persistCurrent()
      const plan = await planVideoFromScript({
        title,
        script: content,
        sceneCount: 4,
        model,
        apiKey,
      })
      setPlanning(false)
      message.success(`已拆成 ${plan.scenes.length} 个镜头，去视频页试跑或生成成片`)
      onUseAsVideo(plan)
    } catch (err) {
      setError(errText(err))
      setPlanning(false)
    } finally {
      actionBusy.current = false
    }
  }

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!/\.(txt|md|markdown)$/i.test(file.name)) {
      message.warning('目前支持上传 .txt / .md 文本剧本')
      return
    }
    if (file.size > 300 * 1024) {
      message.warning('文件超过 300KB，先精简一下再上传')
      return
    }
    try {
      const text = await file.text()
      if (!text.trim()) {
        message.warning('文件是空的')
        return
      }
      const base = file.name.replace(/\.[^.]+$/, '') || '上传剧本'
      const trimmed = text.trim()
      const project: ScriptProject = {
        ...blankProject(),
        title: base,
        topic: base,
        genre: '生活口播',
        duration: '60 秒',
        content: trimmed.slice(0, 16000),
      }
      addProject(project)
      if (trimmed.length > 16000) {
        message.warning('剧本超过 1.6 万字，已截取前 1.6 万字；完整原文请保留文件备份')
      } else {
        message.success('剧本已上传，可以直接编辑或让 AI 打磨')
      }
    } catch (err) {
      message.error(errText(err))
    }
  }

  const copyContent = async () => {
    try {
      await navigator.clipboard.writeText(content)
      message.success('剧本已复制')
    } catch {
      message.error('剪贴板不可用，请手动全选复制')
    }
  }

  const downloadContent = () => {
    const blob = new Blob([`# ${title || '未命名剧本'}\n\n${content}`], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${(title || '剧本').replace(/[\\/:*?"<>|]/g, '_')}.txt`
    link.click()
    URL.revokeObjectURL(url)
  }

  const restoreVersion = (version: ScriptVersion) => {
    Modal.confirm({
      title: '恢复到这一版？',
      content: '当前内容会先存成一个新版本，再恢复所选版本。',
      okText: '恢复',
      cancelText: '取消',
      onOk: () => {
        const current = pushVersion('恢复历史版本前')
        updateCurrent({ title: version.title, content: version.content }, current)
        setTitle(version.title)
        setContent(version.content)
        setNotes([])
        setChanges([])
        message.success('已恢复历史版本')
      },
    })
  }

  const saveNow = () => {
    persistCurrent()
    message.success('已保存到本机')
  }

  return (
    <div style={{ display: 'flex', flex: 1, minHeight: 0, width: '100%', gap: 12 }}>
      {/* ══ 左：主题、初稿、剧本列表 ══ */}
      <div className="app-card" style={{
        width: 330, flexShrink: 0, display: 'flex', flexDirection: 'column',
        overflow: 'hidden', padding: 0,
      }}>
        <div style={{ padding: '14px 15px 11px', borderBottom: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
            <span style={{
              width: 27, height: 27, borderRadius: 9,
              background: 'linear-gradient(140deg, #9b8cff, #6d5df0)',
              color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 4px 10px rgba(109, 93, 240, .25)',
            }}><FileTextOutlined style={{ fontSize: 14 }} /></span>
            <span style={{ fontSize: 14, fontWeight: 750, color: 'var(--text)' }}>剧本工坊</span>
            <Tag style={{ marginLeft: 'auto', margin: 0, fontSize: 10.5, border: 'none', background: 'rgba(109,93,240,.10)', color: '#6d5df0' }}>
              AI 打磨
            </Tag>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', lineHeight: 1.55 }}>
            上传或写主题 → 出初稿 → 提建议反复打磨 → 拆视频分镜
          </div>
        </div>

        <div style={{ padding: 13, overflow: 'auto', flex: 1 }}>
          <div style={{ display: 'flex', gap: 7, marginBottom: 12 }}>
            <Button icon={<UploadOutlined />} onClick={() => fileRef.current?.click()} style={{ flex: 1 }}>
              上传剧本
            </Button>
            <Button icon={<PlusOutlined />} onClick={createNew} style={{ flex: 1 }}>
              新建
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".txt,.md,.markdown,text/plain,text/markdown"
              style={{ display: 'none' }}
              onChange={handleUpload}
            />
          </div>

          <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6 }}>
            主题 / 一句话故事
          </div>
          <Input.TextArea
            value={topic}
            onChange={e => setTopic(e.target.value)}
            placeholder="比如：一个总加班的男生，决定下班后绕远路回家"
            autoSize={{ minRows: 2, maxRows: 4 }}
            maxLength={300}
            style={{ fontSize: 12, lineHeight: 1.7, marginBottom: 11 }}
          />

          <div style={{ display: 'flex', gap: 8, marginBottom: 11 }}>
            <div style={{ flex: 1.15, minWidth: 0 }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6 }}>类型</div>
              <Select value={genre} onChange={setGenre} options={GENRES} style={{ width: '100%' }} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6 }}>时长</div>
              <Segmented
                value={duration}
                onChange={value => setDuration(String(value))}
                options={['30 秒', '60 秒', '90 秒']}
                block
              />
            </div>
          </div>

          <Button
            type="primary"
            icon={<RobotOutlined />}
            loading={drafting}
            disabled={drafting || polishing}
            onClick={handleDraft}
            block
            style={{ height: 36, fontWeight: 700, marginBottom: 9 }}
          >
            {drafting ? '正在写初稿…' : 'AI 写初稿'}
          </Button>

          <div style={{ fontSize: 10.5, color: 'var(--text-tertiary)', lineHeight: 1.6, marginBottom: 12 }}>
            上传 `.txt` / `.md` 后可直接在右侧改；已有内容时写初稿会先存历史版本。
          </div>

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

          {notes.length > 0 && (
            <div style={{
              border: '1px solid var(--border)', borderRadius: 11,
              background: 'var(--surface-soft)', padding: '9px 10px', marginBottom: 12,
            }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 5 }}>
                初稿说明
              </div>
              {notes.map((note, index) => (
                <div key={index} style={{ fontSize: 10.5, color: 'var(--text-tertiary)', lineHeight: 1.65 }}>
                  · {note}
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '2px 0 7px' }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-secondary)' }}>我的剧本</span>
            <span style={{ fontSize: 10.5, color: 'var(--text-tertiary)' }}>{projects.length} 份</span>
          </div>
          <Space direction="vertical" size={6} style={{ width: '100%' }}>
            {projects.map(project => {
              const active = project.id === activeId
              return (
                <div
                  key={project.id}
                  onClick={() => selectProject(project)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer',
                    padding: '7px 8px', borderRadius: 9,
                    border: `1px solid ${active ? 'rgba(109,93,240,.45)' : 'var(--border)'}`,
                    background: active ? 'rgba(109,93,240,.07)' : 'var(--surface)',
                  }}
                >
                  <FileTextOutlined style={{ color: active ? '#6d5df0' : 'var(--text-tertiary)', fontSize: 12 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{
                      fontSize: 11.5, fontWeight: active ? 700 : 600, color: 'var(--text)',
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }}>
                      {project.title || '未命名剧本'}
                    </div>
                    <div style={{ fontSize: 9.5, color: 'var(--text-tertiary)', marginTop: 1 }}>
                      {stamp(project.updatedAt)} · {project.content.length} 字
                    </div>
                  </div>
                  <Tooltip title="删除">
                    <Button
                      type="text"
                      size="small"
                      danger
                      icon={<DeleteOutlined />}
                      onClick={event => { event.stopPropagation(); deleteProject(project) }}
                    />
                  </Tooltip>
                </div>
              )
            })}
          </Space>

          {activeProject && activeProject.versions?.length > 0 && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, margin: '14px 0 6px' }}>
                <HistoryOutlined style={{ fontSize: 11, color: 'var(--text-tertiary)' }} />
                <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-secondary)' }}>历史版本</span>
              </div>
              <Space direction="vertical" size={4} style={{ width: '100%' }}>
                {activeProject.versions.slice(0, 6).map(version => (
                  <button
                    key={version.id}
                    type="button"
                    onClick={() => restoreVersion(version)}
                    style={{
                      width: '100%', textAlign: 'left', cursor: 'pointer',
                      border: '1px solid var(--border)', borderRadius: 8,
                      background: 'var(--surface)', padding: '6px 8px',
                    }}
                  >
                    <div style={{
                      fontSize: 10.5, color: 'var(--text-secondary)',
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }}>
                      {version.note || '历史版本'}
                    </div>
                    <div style={{ fontSize: 9.5, color: 'var(--text-tertiary)', marginTop: 1 }}>
                      {stamp(version.createdAt)} · {version.content.length} 字
                    </div>
                  </button>
                ))}
              </Space>
            </>
          )}
        </div>
      </div>

      {/* ══ 右：剧本编辑器 ══ */}
      <div className="app-card" style={{
        flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column',
        overflow: 'hidden', padding: 0,
      }}>
        <div style={{
          padding: '12px 16px 10px', borderBottom: '1px solid var(--border)',
          display: 'flex', alignItems: 'center', gap: 10,
        }}>
          <Input
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="给这份剧本起个名字"
            variant="borderless"
            maxLength={60}
            style={{ fontSize: 18, fontWeight: 780, padding: 0, flex: 1, minWidth: 0 }}
          />
          <Tag style={{ margin: 0, border: 'none', background: 'var(--surface-soft)', color: 'var(--text-tertiary)', fontSize: 10.5 }}>
            {content.length} 字
          </Tag>
          <Tooltip title="保存到本机">
            <Button size="small" icon={<SaveOutlined />} onClick={saveNow}>保存</Button>
          </Tooltip>
          <Tooltip title="复制全文">
            <Button size="small" icon={<CopyOutlined />} onClick={copyContent} />
          </Tooltip>
          <Tooltip title="下载 .txt">
            <Button size="small" icon={<DownloadOutlined />} onClick={downloadContent} />
          </Tooltip>
        </div>

        <Input.TextArea
          value={content}
          onChange={e => setContent(e.target.value)}
          maxLength={16000}
          placeholder={'场景 1｜傍晚的小区门口\n画面：一个男生背着包走出来，路灯刚亮……\n台词/旁白：今天不想直接回家。\n\n也可以先在上面写一个主题，让 AI 写初稿。'}
          style={{
            flex: 1, minHeight: 0, resize: 'none', border: 'none',
            borderRadius: 0, padding: '16px 20px',
            fontSize: 13.5, lineHeight: 1.95,
            color: 'var(--text)', background: 'transparent',
            fontFamily: '"Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", sans-serif',
          }}
        />

        <div style={{
          borderTop: '1px solid var(--border)', padding: '11px 14px 12px',
          background: 'var(--surface)',
        }}>
          {changes.length > 0 && (
            <div style={{
              border: '1px solid rgba(34,197,94,.22)', borderRadius: 10,
              background: 'rgba(34,197,94,.06)', padding: '8px 10px', marginBottom: 9,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 700, color: '#16a34a', marginBottom: 4 }}>
                <CheckCircleOutlined /> 本次打磨
              </div>
              {changes.map((change, index) => (
                <div key={index} style={{ fontSize: 10.5, color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                  · {change}
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', gap: 9, alignItems: 'flex-end' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 5 }}>
                给 AI 的修改建议（可留空）
              </div>
              <Input.TextArea
                value={suggestion}
                onChange={e => setSuggestion(e.target.value)}
                placeholder="比如：开头再抓人一点，少一点旁白，结尾别升华，台词更像真人说话"
                autoSize={{ minRows: 1, maxRows: 3 }}
                maxLength={600}
                style={{ fontSize: 11.5, lineHeight: 1.6 }}
              />
            </div>
            <Button
              type="primary"
              icon={<ThunderboltOutlined />}
              loading={polishing}
              disabled={drafting || planning || polishing || content.trim().length < 20}
              onClick={doPolish}
              style={{ height: 36, fontWeight: 700, flexShrink: 0 }}
            >
              {polishing ? '打磨中…' : '继续打磨'}
            </Button>
            <Button
              icon={<VideoCameraOutlined />}
              loading={planning}
              disabled={drafting || polishing || planning || content.trim().length < 30}
              onClick={handlePlan}
              style={{ height: 36, fontWeight: 650, flexShrink: 0 }}
            >
              拆成视频分镜
            </Button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 6, fontSize: 10, color: 'var(--text-tertiary)' }}>
            <span>建议会先存历史版本；拆成视频后会跳到「视频」页，生成视频仍按次计费。</span>
          </div>
        </div>
      </div>
    </div>
  )
}