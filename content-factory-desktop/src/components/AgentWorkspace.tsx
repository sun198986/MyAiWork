import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Alert, Button, Input, Spin, Switch, Tag, TimePicker, message } from 'antd'
import {
  ArrowUpOutlined, CheckCircleFilled, CheckCircleOutlined, ClockCircleOutlined,
  CloseCircleFilled, EnvironmentOutlined, FileTextOutlined, HistoryOutlined,
  MessageOutlined, PlayCircleOutlined, ReloadOutlined, RobotOutlined,
  SafetyCertificateOutlined, ThunderboltOutlined, UserOutlined,
} from '@ant-design/icons'
import dayjs, { Dayjs } from 'dayjs'
import type { DailyBatch, DailyKind } from '../services/dailyPlan'
import { DAILY_KIND_TOPIC } from '../services/dailyPlan'
import type { DailyArtifact } from '../services/dailyArtifacts'
import type { DailySchedule } from '../services/dailySchedule'
import type { DailyTimelineEvent } from '../services/dailyTimeline'
import type { PublishRecord } from '../services/publishLog'
import type { ArticleReview, RiskLevel } from '../services/review'

interface Props {
  batch: DailyBatch
  city: string
  connected: boolean
  running: boolean
  step: string
  error: string
  review: ArticleReview | null
  preparedMode: 'article' | 'micro' | null
  confirming: boolean
  done: boolean
  autoPublish: boolean
  schedule: DailySchedule
  publishRecords: PublishRecord[]
  artifacts: Partial<Record<DailyKind, DailyArtifact>>
  timeline: DailyTimelineEvent[]
  onReroll: (kind: DailyKind) => void
  onRunOne: (kind: DailyKind) => void
  onRunAll: () => void
  onScheduleEnabledChange: (value: boolean) => void
  onScheduleTimeChange: (kind: DailyKind, value: string) => void
  onConfirm: () => void
  onDiscard: () => void
  onOpenAccount: () => void
  onOpenLocal: () => void
}

type Pane = 'topic' | 'review' | 'publish' | 'records'

const TASK_META: Array<{ kind: DailyKind; label: string; short: string; icon: ReactNode }> = [
  { kind: 'change', label: '记录当地变化', short: '记录变化', icon: <EnvironmentOutlined /> },
  { kind: 'experience', label: '分享本地经验', short: '生活经验', icon: <FileTextOutlined /> },
  { kind: 'micro', label: '今日微头条', short: '微头条', icon: <MessageOutlined /> },
]

const PANES: Array<{ key: Pane; label: string }> = [
  { key: 'topic', label: '选题' },
  { key: 'review', label: '检查' },
  { key: 'publish', label: '发布' },
  { key: 'records', label: '记录' },
]

const STATUS_COLOR: Record<PublishRecord['status'], string> = {
  已发布: 'green',
  待确认: 'orange',
  失败: 'red',
}

const RISK_COLOR: Record<RiskLevel, string> = { 低: 'green', 中: 'orange', 高: 'red' }

function kindName(kind: DailyKind) {
  return TASK_META.find(item => item.kind === kind)?.short || '内容'
}

export function AgentWorkspace({
  batch, city, connected, running, step, error, review, preparedMode, confirming, done,
  autoPublish, schedule, publishRecords, artifacts, timeline,
  onReroll, onRunOne, onRunAll, onScheduleEnabledChange, onScheduleTimeChange,
  onConfirm, onDiscard, onOpenAccount, onOpenLocal,
}: Props) {
  const [selectedKind, setSelectedKind] = useState<DailyKind>('change')
  const [pane, setPane] = useState<Pane>('topic')
  const [command, setCommand] = useState('')
  const [showSchedule, setShowSchedule] = useState(false)
  const [artifactExpanded, setArtifactExpanded] = useState(false)
  const timelineEndRef = useRef<HTMLDivElement | null>(null)

  const lock = running || Boolean(preparedMode)
  const missingCity = !city
  const selected = batch.items.find(item => item.kind === selectedKind) || batch.items[0]
  const selectedRecord = selected ? recordFor(selected.kind) : null
  const artifact = selected && artifacts[selected.kind]?.dateKey === batch.dateKey
    ? artifacts[selected.kind]
    : null

  function recordFor(kind: DailyKind): PublishRecord | null {
    return publishRecords.find(record =>
      record.dateKey === batch.dateKey &&
      record.dailyKind === kind &&
      (record.source === '今日' || record.source === '定时'),
    ) || null
  }

  const records = TASK_META.map(meta => ({
    ...meta,
    plan: batch.items.find(item => item.kind === meta.kind),
    record: recordFor(meta.kind),
  }))
  const remaining = records.filter(item => !item.record || item.record.status === '失败')
  const publishedCount = records.filter(item => item.record?.status === '已发布').length
  const canRun = connected && !missingCity && !lock
  const selectedLocked = Boolean(selectedRecord && selectedRecord.status !== '失败')
  const showSingleAction = !selectedRecord || selectedRecord.status === '失败'
  const canRunSingle = Boolean(selected) &&
    !lock &&
    connected &&
    (selected.kind === 'micro' || !missingCity) &&
    showSingleAction
  const singleLabel = selectedRecord?.status === '失败' ? '重试这条' : '生成并发布这条'
  const now = dayjs()

  useEffect(() => {
    if (preparedMode) setPane('publish')
  }, [preparedMode])

  useEffect(() => {
    setArtifactExpanded(false)
  }, [selectedKind])

  useEffect(() => {
    if (running && timeline.length) {
      timelineEndRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [timeline.length, running])

  const statusOf = (record: PublishRecord | null, kind: DailyKind) => {
    if (record) return { text: record.status, color: STATUS_COLOR[record.status] }
    if (!schedule.enabled) return { text: '待开始', color: 'default' }
    const time = schedule.times[kind]
    return now.format('HH:mm') >= time
      ? { text: '等待补发', color: 'gold' }
      : { text: `等待 ${time}`, color: 'blue' }
  }

  const runLabel = useMemo(() => {
    if (remaining.length === 0) return '今日已全部发布'
    return schedule.enabled
      ? `补发剩余 ${remaining.length} 条`
      : `生成并发布剩余 ${remaining.length} 条`
  }, [remaining.length, schedule.enabled])

  const sendCommand = () => {
    const text = command.trim()
    if (!text) return
    if (running) {
      message.info('智能体正在执行，请稍等')
      return
    }
    setCommand('')
    if (/发布|开始|继续|做完/.test(text)) {
      onRunAll()
      return
    }
    if (/生成/.test(text)) {
      onRunOne(selected.kind)
      return
    }
    if (/换|刷新|选题/.test(text)) {
      onReroll(selected.kind)
      return
    }
    if (/登录|头条号/.test(text)) {
      onOpenAccount()
      return
    }
    if (/城市|本地/.test(text)) {
      onOpenLocal()
      return
    }
    message.info('当前是界面原型：自然语言执行还没接入，可以先用下方快捷操作。')
  }

  const goRun = () => {
    setPane('publish')
    onRunAll()
  }

  const selectedStatus = selected ? statusOf(selectedRecord, selected.kind) : null

  return (
    <div className="agent-shell">
      <aside className="agent-rail">
        <div className="agent-rail-head">
          <div>
            <div className="agent-rail-title">今日任务</div>
            <div className="agent-rail-sub">{batch.dateKey} · 3 条内容</div>
          </div>
          <Tag color="blue" className="agent-tag">{publishedCount}/3 已发布</Tag>
        </div>

        <div className="agent-task-list">
          {records.map(item => {
            if (!item.plan) return null
            const status = statusOf(item.record, item.kind)
            const locked = lock || Boolean(item.record && item.record.status !== '失败')
            return (
              <div className={`agent-task${selectedKind === item.kind ? ' active' : ''}`} key={item.kind}>
                <button
                  type="button"
                  className="agent-task-select"
                  onClick={() => setSelectedKind(item.kind)}
                >
                  <span className="agent-task-top">
                    <span className={`agent-task-icon ${item.kind}`}>{item.icon}</span>
                    <span className="agent-task-kind">{item.short}</span>
                    <Tag color={status.color} className="agent-tag">{status.text}</Tag>
                  </span>
                  <span className="agent-task-title">「{item.plan.angle.title}」</span>
                  <span className="agent-task-meta">
                    <ClockCircleOutlined /> {schedule.times[item.kind]}
                    <span className="agent-task-dot">·</span>
                    {DAILY_KIND_TOPIC[item.kind]}
                  </span>
                </button>
                <span className="agent-task-actions">
                  {(!item.record || item.record.status === '失败') && (
                    <button
                      type="button"
                      className="agent-task-run"
                      disabled={lock || !connected || (item.kind !== 'micro' && !city)}
                      title={item.record?.status === '失败' ? '只重试这一条' : '只生成并发布这一条'}
                      onClick={() => {
                        setSelectedKind(item.kind)
                        onRunOne(item.kind)
                      }}
                    >
                      <PlayCircleOutlined />
                    </button>
                  )}
                  <button
                    type="button"
                    className="agent-task-reroll"
                    disabled={locked}
                    title={locked ? '这条已生成并等待确认/发布，不能再换选题' : '只换这一条的选题'}
                    onClick={() => onReroll(item.kind)}
                  >
                    <ReloadOutlined />
                  </button>
                </span>
              </div>
            )
          })}
        </div>

        <div className="agent-rail-foot">
          <div className="agent-schedule-line">
            <span><ClockCircleOutlined /> 定时发布</span>
            <Switch size="small" checked={schedule.enabled} onChange={onScheduleEnabledChange} />
          </div>
          <div className="agent-schedule-summary">
            {schedule.enabled
              ? `${schedule.times.change} / ${schedule.times.experience} / ${schedule.times.micro}`
              : '未开启，到点不会自动执行'}
          </div>
          <button type="button" className="agent-link" onClick={() => setShowSchedule(value => !value)}>
            {showSchedule ? '收起时间设置' : '调整时间'}
          </button>
          {showSchedule && (
            <div className="agent-time-list">
              {TASK_META.map(meta => (
                <div className="agent-time-row" key={meta.kind}>
                  <span>{meta.short}</span>
                  <TimePicker
                    size="small"
                    value={dayjs(schedule.times[meta.kind], 'HH:mm')}
                    format="HH:mm"
                    minuteStep={1}
                    allowClear={false}
                    needConfirm={false}
                    onChange={(value: Dayjs | null) => {
                      if (value) onScheduleTimeChange(meta.kind, value.format('HH:mm'))
                    }}
                    style={{ width: 78 }}
                  />
                </div>
              ))}
            </div>
          )}
          {schedule.enabled && !autoPublish && (
            <div className="agent-rail-warning">自动发布关闭时，定时任务不会执行</div>
          )}
        </div>
      </aside>

      <main className="agent-main">
        <div className="agent-main-head">
          <div className="agent-identity">
            <div className="agent-avatar"><RobotOutlined /></div>
            <div>
              <div className="agent-name">内容智能体</div>
              <div className="agent-presence">
                <span className={`agent-online${connected ? '' : ' off'}`} />
                {connected ? '头条号已连接' : '头条号未连接'}
                <span className="agent-sep">·</span>
                {autoPublish ? '自动发布已开启' : '发布前等你确认'}
              </div>
            </div>
          </div>
          <Tag color={autoPublish ? 'orange' : 'default'} className="agent-tag">
            {autoPublish ? '自动发布' : '人工确认'}
          </Tag>
        </div>

        <div className="agent-conversation">
          <div className="agent-goal">
            <span className="agent-goal-label">今日目标</span>
            <p>把今天 3 条内容做完：记录当地变化、分享本地生活经验、发一条微头条。生成、检查、填入发布页后，发布前等你确认。</p>
          </div>

          <div className="agent-message">
            <div className="agent-avatar small"><RobotOutlined /></div>
            <div className="agent-bubble">
              已准备好 3 个选题。{city ? `今天会结合 ${city} 的本地活动来写。` : '还缺一个城市，设置后我才能写本地稿。'}
              在左侧选一条，右侧查看选题、检查结果和发布状态。
            </div>
          </div>

          <div className="agent-plan">
            <div className="agent-plan-head">
              <span>执行计划</span>
              <span>{remaining.length ? `${remaining.length} 条待处理` : '全部完成'}</span>
            </div>
            {records.map(item => {
              if (!item.plan) return null
              const status = statusOf(item.record, item.kind)
              return (
                <button
                  type="button"
                  className={`agent-plan-row${selectedKind === item.kind ? ' active' : ''}`}
                  key={item.kind}
                  onClick={() => setSelectedKind(item.kind)}
                >
                  <span className={`agent-plan-dot ${item.record?.status === '已发布' ? 'done' : item.record?.status === '失败' ? 'failed' : ''}`}>
                    {item.record?.status === '已发布'
                      ? <CheckCircleFilled />
                      : item.record?.status === '失败'
                        ? <CloseCircleFilled />
                        : item.icon}
                  </span>
                  <span className="agent-plan-copy">
                    <span className="agent-plan-label">{item.label}</span>
                    <span className="agent-plan-title">「{item.plan.angle.title}」</span>
                  </span>
                  <Tag color={status.color} className="agent-tag">{status.text}</Tag>
                </button>
              )
            })}
          </div>

          <div className="agent-timeline">
            <div className="agent-timeline-head">
              <span>执行时间线</span>
              <span>{timeline.length ? `${timeline.length} 条` : '等待开始'}</span>
            </div>
            {timeline.length ? (
              <div className="agent-timeline-list">
                {timeline.map(event => (
                  <div className={`agent-timeline-item ${event.tone}`} key={event.id}>
                    <span className="agent-timeline-time">{dayjs(event.at).format('HH:mm:ss')}</span>
                    <span className="agent-timeline-dot" />
                    <div className="agent-timeline-copy">
                      <div className="agent-timeline-title">{event.title}</div>
                      {event.detail && <div className="agent-timeline-detail">{event.detail}</div>}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="agent-timeline-empty">
                开始执行后，读取素材、生成、检查、填入发布页这些步骤会按时间出现在这里。
              </div>
            )}
            <div ref={timelineEndRef} />
          </div>

          {running && (
            <div className="agent-running">
              <Spin size="small" />
              <div>
                <div className="agent-running-title">正在执行</div>
                <div className="agent-running-step">{step || '正在处理…'}</div>
              </div>
            </div>
          )}

          {error && (
            <Alert
              type="error"
              showIcon
              message={error}
              action={preparedMode ? undefined : <Button size="small" onClick={onRunAll} loading={running}>继续</Button>}
            />
          )}

          {missingCity && (
            <Alert
              type="warning"
              showIcon
              message="还缺本地城市"
              description="记录变化和生活经验需要用你所在的城市。"
              action={<Button size="small" onClick={onOpenLocal}>去设置</Button>}
            />
          )}

          {!connected && (
            <Alert
              type="info"
              showIcon
              message="头条号尚未连接"
              description="发布前需要先扫码登录，发布动作不会由智能体替你跳过。"
              action={<Button size="small" icon={<UserOutlined />} onClick={onOpenAccount}>去登录</Button>}
            />
          )}

          {autoPublish && (
            <div className="agent-warning">
              <ThunderboltOutlined /> 自动发布已开启：发布时会直接点击头条发布，不再逐条等你确认。
            </div>
          )}

          {preparedMode && (
            <div className="agent-confirm">
              <div className="agent-confirm-title">
                <CheckCircleOutlined /> {preparedMode === 'micro' ? '微头条已填入发布页' : '文章已填入发布页'}
              </div>
              <div className="agent-confirm-text">
                {autoPublish
                  ? '自动发布没有完成，内容仍在发布页。请到头条窗口核对后手动确认。'
                  : '请先到头条窗口核对标题、正文、封面、配图和话题标签，确认无误后再提交。'}
              </div>
              <div className="agent-confirm-actions">
                <Button type="primary" danger icon={<CheckCircleOutlined />} loading={confirming} onClick={onConfirm}>
                  确认发布
                </Button>
                <Button type="text" size="small" onClick={onDiscard} disabled={confirming}>
                  放弃本次
                </Button>
              </div>
            </div>
          )}

          {done && !preparedMode && (
            <Alert
              type="success"
              showIcon
              message="今天 3 条已经全部发布"
              description="明天会自动换一组新角度；时间可以在左侧调整。"
            />
          )}
        </div>

        <div className="agent-composer">
          <div className="agent-quick-row">
            <button
              type="button"
              className="agent-chip"
              disabled={lock || selectedLocked}
              onClick={() => onReroll(selected.kind)}
            >
              <ReloadOutlined /> 换一题
            </button>
            <button type="button" className="agent-chip" onClick={() => setPane('review')}>
              <SafetyCertificateOutlined /> 看检查
            </button>
            <button type="button" className="agent-chip" onClick={() => setPane('records')}>
              <HistoryOutlined /> 发布记录
            </button>
          </div>
          <Input
            className="agent-command"
            value={command}
            onChange={event => setCommand(event.target.value)}
            onPressEnter={sendCommand}
            placeholder="告诉智能体你想做什么，比如：开始今天的 3 条；换一个生活经验选题"
            suffix={
              <button type="button" className="agent-send" onClick={sendCommand} title="发送">
                <ArrowUpOutlined />
              </button>
            }
          />
          <div className="agent-composer-foot">
            <span>Enter 发送 · 生成后仍需检查，发布前仍需确认</span>
            <Button
              type="primary"
              icon={<ThunderboltOutlined />}
              loading={running}
              disabled={!canRun && !running}
              onClick={goRun}
            >
              {runLabel}
            </Button>
          </div>
        </div>
      </main>

      <aside className="agent-artifact">
        <div className="agent-pane-tabs">
          {PANES.map(item => (
            <button
              type="button"
              key={item.key}
              className={`agent-pane-tab${pane === item.key ? ' active' : ''}`}
              onClick={() => setPane(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="agent-pane-body">
          {selected && pane === 'topic' && (
            <>
              <div className="agent-pane-kicker">当前选题 · {kindName(selected.kind)}</div>
              <div className="agent-pane-title">「{selected.angle.title}」</div>
              <div className="agent-pane-tags">
                <Tag color="blue" className="agent-tag">{DAILY_KIND_TOPIC[selected.kind]}</Tag>
                {selected.kind !== 'micro' && city && <Tag className="agent-tag">{city}</Tag>}
                {selected.insightTopic && <Tag className="agent-tag">{selected.insightTopic.category}</Tag>}
                {selectedStatus && <Tag color={selectedStatus.color} className="agent-tag">{selectedStatus.text}</Tag>}
              </div>
              <div className="agent-pane-hint">{selected.angle.hint}</div>
              <div className="agent-pane-actions">
                {showSingleAction ? (
                  <Button
                    size="small"
                    type="primary"
                    icon={<ThunderboltOutlined />}
                    disabled={!canRunSingle}
                    loading={running}
                    onClick={() => onRunOne(selected.kind)}
                  >
                    {singleLabel}
                  </Button>
                ) : (
                  <span className="agent-pane-action-note">
                    {selectedRecord?.status === '待确认' ? '这条已填入发布页，等待确认' : '这条已经发布'}
                  </span>
                )}
                <Button
                  size="small"
                  type="text"
                  icon={<ReloadOutlined />}
                  disabled={lock || selectedLocked}
                  onClick={() => onReroll(selected.kind)}
                >
                  换一题
                </Button>
              </div>
              <div className="agent-pane-block">
                <div className="agent-block-label">创作要求</div>
                <div className="agent-block-text">{selected.angle.prompt}</div>
              </div>

              {artifact ? (
                <div className="agent-artifact-doc">
                  <div className="agent-artifact-doc-head">
                    <span>{artifact.format === 'markdown' ? '已生成正文' : '已生成微头条'}</span>
                    <button type="button" className="agent-link" onClick={() => setArtifactExpanded(value => !value)}>
                      {artifactExpanded ? '收起' : '展开全文'}
                    </button>
                  </div>
                  <div className="agent-artifact-doc-title">{artifact.title}</div>
                  <div className={`agent-artifact-doc-body${artifactExpanded ? ' expanded' : ''}`}>
                    {artifact.content}
                  </div>
                </div>
              ) : (
                <div className="agent-empty">
                  <FileTextOutlined />
                  <span>这条还没有生成正文。生成后正文会显示在这里，刷新页面也不会丢。</span>
                </div>
              )}
            </>
          )}

          {pane === 'review' && (
            <>
              <div className="agent-pane-kicker">发布前检查</div>
              <div className="agent-pane-title">查重 · 法律 · 事实</div>
              {review ? (
                <>
                  <div className="agent-pane-tags">
                    <Tag color={RISK_COLOR[review.plagiarism.risk]} className="agent-tag">查重 {review.plagiarism.risk}</Tag>
                    <Tag color={RISK_COLOR[review.legal.risk]} className="agent-tag">法律 {review.legal.risk}</Tag>
                    <Tag color={RISK_COLOR[review.facts.risk]} className="agent-tag">事实 {review.facts.risk}</Tag>
                    <Tag color={review.verdict === '可发表' ? 'green' : review.verdict === '不建议发表' ? 'red' : 'orange'} className="agent-tag">
                      {review.verdict}
                    </Tag>
                  </div>
                  <div className="agent-pane-block">
                    <div className="agent-block-label">最近一次检查结论</div>
                    <div className="agent-block-text">{review.summary}</div>
                  </div>
                  <div className="agent-pane-footnote">检查按生成顺序执行，这里展示最近一条的结果。</div>
                </>
              ) : (
                <div className="agent-empty">
                  <SafetyCertificateOutlined />
                  <span>还没有检查结果。智能体生成内容后会自动过查重、法律和事实检查。</span>
                </div>
              )}
            </>
          )}

          {selected && pane === 'publish' && (
            <>
              <div className="agent-pane-kicker">发布状态 · {kindName(selected.kind)}</div>
              <div className="agent-pane-title">
                {selectedRecord ? selectedRecord.title : `「${selected.angle.title}」`}
              </div>
              <div className="agent-pane-tags">
                {selectedRecord
                  ? <Tag color={STATUS_COLOR[selectedRecord.status]} className="agent-tag">{selectedRecord.status}</Tag>
                  : <Tag className="agent-tag">未发布</Tag>}
                <Tag className="agent-tag">定时 {schedule.times[selected.kind]}</Tag>
                {selectedRecord?.source === '定时' && <Tag color="purple" className="agent-tag">定时执行</Tag>}
              </div>
              {selectedRecord?.note && <div className="agent-pane-note">{selectedRecord.note}</div>}
              <div className="agent-pane-block">
                <div className="agent-block-label">接下来</div>
                <div className="agent-block-text">
                  {preparedMode
                    ? '内容已经填入发布页，请到中间的确认卡核对后提交。'
                    : remaining.length
                      ? `还有 ${remaining.length} 条未完成。点击下方按钮会依次生成、检查并填入发布页。`
                      : '今天的 3 条都已发布，明天会自动换一组新角度。'}
                </div>
              </div>
              {showSingleAction ? (
                <Button
                  type="primary"
                  block
                  icon={<ThunderboltOutlined />}
                  loading={running}
                  disabled={!canRunSingle && !running}
                  onClick={() => onRunOne(selected.kind)}
                >
                  {singleLabel}
                </Button>
              ) : (
                <Button
                  type="primary"
                  block
                  icon={<ThunderboltOutlined />}
                  loading={running}
                  disabled={!canRun && !running}
                  onClick={goRun}
                >
                  {runLabel}
                </Button>
              )}
              {remaining.length > 1 && (
                <Button
                  type="text"
                  block
                  size="small"
                  style={{ marginTop: 4 }}
                  disabled={!canRun && !running}
                  onClick={goRun}
                >
                  或处理全部剩余 {remaining.length} 条
                </Button>
              )}
              <div className="agent-pane-footnote">
                {autoPublish
                  ? '自动发布已开启：填入后会直接提交，发布后只能删除或撤回。'
                  : '未开启自动发布：填入发布页后会停下来，等你确认。'}
              </div>
            </>
          )}

          {pane === 'records' && (
            <>
              <div className="agent-pane-kicker">发布记录</div>
              <div className="agent-pane-title">最近 {Math.min(publishRecords.length, 20)} 条</div>
              {publishRecords.length === 0 ? (
                <div className="agent-empty">
                  <HistoryOutlined />
                  <span>还没有发布记录。发布后会自动记在这里。</span>
                </div>
              ) : (
                <div className="agent-record-list">
                  {publishRecords.slice(0, 20).map(record => (
                    <div className="agent-record" key={record.id}>
                      <div className="agent-record-top">
                        <Tag color={STATUS_COLOR[record.status]} className="agent-tag">{record.status}</Tag>
                        <span className="agent-record-kind">{record.platform} · {record.kind}</span>
                        <span className="agent-record-time">{dayjs(record.at).format('MM-DD HH:mm')}</span>
                      </div>
                      <div className="agent-record-title">{record.title}</div>
                      {record.note && <div className="agent-record-note">{record.note}</div>}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  )
}