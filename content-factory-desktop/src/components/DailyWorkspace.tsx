import type { ReactNode } from 'react'
import { Alert, Button, Space, Spin, Switch, Tag, TimePicker } from 'antd'
import {
  CheckCircleOutlined, ClockCircleOutlined, EnvironmentOutlined, FileTextOutlined,
  HistoryOutlined, MessageOutlined, ReloadOutlined, SafetyCertificateOutlined,
  ThunderboltOutlined, UserOutlined,
} from '@ant-design/icons'
import dayjs, { Dayjs } from 'dayjs'
import type { DailyBatch, DailyKind } from '../services/dailyPlan'
import { DAILY_KIND_TOPIC } from '../services/dailyPlan'
import type { DailySchedule } from '../services/dailySchedule'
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
  onReroll: (kind: DailyKind) => void
  onRunAll: () => void
  onScheduleEnabledChange: (value: boolean) => void
  onScheduleTimeChange: (kind: DailyKind, value: string) => void
  onConfirm: () => void
  onDiscard: () => void
  onOpenAccount: () => void
  onOpenLocal: () => void
}

const KIND_META: Array<{ kind: DailyKind; label: string; icon: ReactNode }> = [
  { kind: 'change', label: '记录当地变化', icon: <EnvironmentOutlined /> },
  { kind: 'experience', label: '分享生活经验', icon: <FileTextOutlined /> },
  { kind: 'micro', label: '今日微头条', icon: <MessageOutlined /> },
]

const RISK_COLOR: Record<RiskLevel, string> = { 低: 'green', 中: 'orange', 高: 'red' }
const VERDICT_COLOR: Record<string, string> = {
  可发表: 'green', 修改后可发表: 'orange', 不建议发表: 'red',
}
const PUBLISH_STATUS_COLOR: Record<PublishRecord['status'], string> = {
  已发布: 'green', 待确认: 'orange', 失败: 'red',
}

function kindName(kind: DailyKind) {
  if (kind === 'change') return '记录变化'
  if (kind === 'experience') return '生活经验'
  return '微头条'
}

export function DailyWorkspace({
  batch, city, connected, running, step, error, review,
  preparedMode, confirming, done, autoPublish, schedule, publishRecords,
  onReroll, onRunAll, onScheduleEnabledChange, onScheduleTimeChange,
  onConfirm, onDiscard, onOpenAccount, onOpenLocal,
}: Props) {
  const lock = running || Boolean(preparedMode)
  const missingCity = !city

  const recordFor = (kind: DailyKind): PublishRecord | null => {
    return publishRecords.find(record =>
      record.dateKey === batch.dateKey &&
      record.dailyKind === kind &&
      (record.source === '今日' || record.source === '定时'),
    ) || null
  }

  const records = KIND_META.map(meta => ({ ...meta, record: recordFor(meta.kind) }))
  const remaining = records.filter(item => !item.record || item.record.status === '失败')
  const publishedCount = records.filter(item => item.record?.status === '已发布').length
  const canRun = connected && !missingCity && !lock
  const dueLabel = (kind: DailyKind) => schedule.times[kind]
  const now = dayjs()

  return (
    <div className="app-card" style={{ flex: 1, overflow: 'auto', padding: '16px 18px' }}>
      <div style={{ maxWidth: 1180, margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)' }}>今日一键创作</div>
            <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginTop: 4, lineHeight: 1.7 }}>
              每天 3 条：记录当地变化、分享本地生活经验、今日微头条。定时开启后按各自时间自动发布，错过当天补发。
            </div>
          </div>
          <Space size={6} wrap>
            <Tag color="blue" style={{ marginInlineEnd: 0 }}>{batch.dateKey}</Tag>
            {autoPublish && <Tag color="orange" style={{ marginInlineEnd: 0 }}>自动发布已开启</Tag>}
            {schedule.enabled
              ? <Tag color="purple" style={{ marginInlineEnd: 0 }}>定时 {schedule.times.change} / {schedule.times.experience} / {schedule.times.micro}</Tag>
              : <Tag style={{ marginInlineEnd: 0 }}>定时已关闭</Tag>}
          </Space>
        </div>

        {autoPublish && (
          <Alert
            style={{ marginTop: 12 }}
            type="warning"
            showIcon
            message="自动发布已开启"
            description="定时或手动发布时会直接填入发布页并点击头条发布，不再逐条弹应用内确认。发布后只能删除或撤回；遇到验证码或页面异常会停下提醒你。"
          />
        )}

        {/* 三条内容 */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 10, marginTop: 14 }}>
          {records.map(({ kind, label, icon, record }) => {
            const plan = batch.items.find(item => item.kind === kind)
            if (!plan) return null
            const isMicro = kind === 'micro'
            const time = dueLabel(kind)
            const pastDue = now.format('HH:mm') >= time
            let statusText = '未发布'
            let statusColor = 'default'
            if (record) {
              statusText = record.status
              statusColor = PUBLISH_STATUS_COLOR[record.status]
            } else if (schedule.enabled) {
              statusText = pastDue ? '等待补发' : `等待 ${time}`
              statusColor = pastDue ? 'orange' : 'blue'
            }

            return (
              <div
                key={kind}
                style={{
                  borderRadius: 12, padding: '13px 15px',
                  background: 'linear-gradient(135deg, var(--primary-softer), var(--primary-soft))',
                  border: `1px solid ${record?.status === '失败' ? '#ffa39e' : 'var(--primary-soft-2)'}`,
                  display: 'flex', flexDirection: 'column', gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--primary-ink)' }}>
                    {icon} {label}
                  </span>
                  <Tag color={statusColor} style={{ marginInlineEnd: 0, marginLeft: 'auto' }}>{statusText}</Tag>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <Tag color="blue" style={{ marginInlineEnd: 0 }}>{DAILY_KIND_TOPIC[kind]}</Tag>
                  {!isMicro && city && <Tag style={{ marginInlineEnd: 0 }}>{city}</Tag>}
                  {isMicro && plan.insightTopic && <Tag style={{ marginInlineEnd: 0 }}>{plan.insightTopic.category}</Tag>}
                  <span
                    title="定时发布时间，可自行设置"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--text-tertiary)' }}
                  >
                    <ClockCircleOutlined />
                    <TimePicker
                      size="small"
                      value={dayjs(time, 'HH:mm')}
                      format="HH:mm"
                      minuteStep={1}
                      allowClear={false}
                      needConfirm={false}
                      onChange={(value: Dayjs | null) => {
                        if (value) onScheduleTimeChange(kind, value.format('HH:mm'))
                      }}
                      style={{ width: 78 }}
                    />
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                  <div style={{ flex: 1, fontSize: 14, fontWeight: 700, color: 'var(--text)', lineHeight: 1.5 }}>
                    「{plan.angle.title}」
                  </div>
                  <Button
                    size="small"
                    type="text"
                    icon={<ReloadOutlined />}
                    disabled={lock || Boolean(record && record.status !== '失败')}
                    onClick={() => onReroll(kind)}
                    title={record && record.status !== '失败'
                      ? '这条已生成并等待确认/发布，不能再刷新选题'
                      : '只换这一条的选题'}
                    style={{ flexShrink: 0, marginTop: -2 }}
                  >
                    换一题
                  </Button>
                </div>
                <div style={{
                  fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.7,
                  display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden',
                }}>
                  {plan.angle.hint}
                </div>
                {record?.note && (
                  <div style={{
                    fontSize: 10.5, lineHeight: 1.6,
                    color: record.status === '失败' ? '#cf1322' : 'var(--text-tertiary)',
                  }}>
                    {record.note}
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {/* 总控 */}
        <div style={{
          marginTop: 12, borderRadius: 12, padding: '13px 15px',
          background: 'var(--surface)', border: '1px solid var(--border)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Button
              type={schedule.enabled ? 'default' : 'primary'}
              icon={<ThunderboltOutlined />}
              loading={running}
              disabled={!canRun && !running}
              onClick={onRunAll}
            >
              {remaining.length === 0
                ? '今日 3 条已全部发布'
                : schedule.enabled
                  ? `立即补发剩余 ${remaining.length} 条`
                  : `一键发布今日 ${remaining.length} 条`}
            </Button>
            {!connected && (
              <Button icon={<UserOutlined />} onClick={onOpenAccount}>先登录头条号</Button>
            )}
            <span style={{ fontSize: 10.5, color: 'var(--text-tertiary)' }}>
              已发布 {publishedCount}/3
            </span>
          </div>
          <div style={{ fontSize: 10.5, color: 'var(--text-tertiary)', marginTop: 7, lineHeight: 1.8 }}>
            {schedule.enabled
              ? `定时已开启：${schedule.times.change} 记录变化、${schedule.times.experience} 生活经验、${schedule.times.micro} 微头条，到点自动发布；按钮可手动补发未完成/失败的条目。`
              : '定时关闭时，点上面的按钮会依次生成并发布 3 条（已发布/待确认的会跳过，失败的会重试）。'}
            {autoPublish ? '' : ' 当前未开启「自动发布」，首次点击会让你确认并开启。'}
          </div>
        </div>

        {missingCity && (
          <Alert
            style={{ marginTop: 14 }}
            type="warning"
            showIcon
            message="还没有设置本地城市"
            description="记录变化和生活经验需要使用你所在的城市。先去「本地」选一个城市，再回来发布。"
            action={<Button size="small" onClick={onOpenLocal}>去设置城市</Button>}
          />
        )}

        {!connected && (
          <Alert
            style={{ marginTop: 14 }}
            type="info"
            showIcon
            message="头条号尚未连接"
            description="发布前需要先扫码登录头条号。"
          />
        )}

        {running && (
          <div style={{
            marginTop: 12, borderRadius: 10, border: '1px solid var(--border)',
            background: 'var(--surface)', padding: '12px 14px', fontSize: 12.5, color: 'var(--primary)',
          }}>
            <Spin size="small" />
            <span style={{ marginLeft: 10 }}>{step || '正在处理…'}</span>
          </div>
        )}

        {error && (
          <Alert
            style={{ marginTop: 14 }}
            type="error"
            showIcon
            message={error}
            action={preparedMode ? undefined : <Button size="small" onClick={onRunAll} loading={running}>继续发布</Button>}
          />
        )}

        {review && (
          <div style={{
            marginTop: 12, borderRadius: 10, border: '1px solid var(--border)',
            background: 'var(--surface)', padding: '12px 14px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text)' }}>
                <SafetyCertificateOutlined /> 最近一条的发布前检查
              </span>
              <Space size={6} wrap>
                <Tag color={RISK_COLOR[review.plagiarism.risk]} style={{ marginInlineEnd: 0 }}>查重 {review.plagiarism.risk}</Tag>
                <Tag color={RISK_COLOR[review.legal.risk]} style={{ marginInlineEnd: 0 }}>法律 {review.legal.risk}</Tag>
                <Tag color={RISK_COLOR[review.facts.risk]} style={{ marginInlineEnd: 0 }}>事实 {review.facts.risk}</Tag>
                <Tag color={VERDICT_COLOR[review.verdict] || 'default'} style={{ marginInlineEnd: 0 }}>{review.verdict}</Tag>
              </Space>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 8, lineHeight: 1.75 }}>
              {review.summary}
            </div>
          </div>
        )}

        {preparedMode && (
          <div style={{
            marginTop: 14, borderRadius: 12, padding: '14px 16px',
            border: '1px solid var(--primary-soft-2)', background: 'var(--primary-soft)',
          }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
              <CheckCircleOutlined style={{ color: 'var(--primary)', marginRight: 6 }} />
              {preparedMode === 'micro' ? '微头条已填入发布页' : '文章已填入发布页'}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 6, lineHeight: 1.8 }}>
              {autoPublish
                ? '自动发布没有完成，内容仍保留在发布页。请切到头条窗口核对后，手动点下面的「确认发布」。确认后可以继续发布剩下的条目。'
                : '请切到头条窗口核对标题、正文、封面、配图和话题标签。确认无误后点下面的「确认发布」，再完成一次确认，程序才会点击头条的发布按钮。'}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
              <Button
                type="primary"
                danger
                icon={<CheckCircleOutlined />}
                loading={confirming}
                onClick={onConfirm}
              >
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
            style={{ marginTop: 14 }}
            type="success"
            showIcon
            message="今天 3 条已经全部发布"
            description="明天会自动换一组新角度；想调整时间可以直接在上面改。"
          />
        )}

        {/* 定时发布总开关 */}
        <div style={{
          marginTop: 14, borderRadius: 12, padding: '13px 15px',
          background: 'var(--surface)', border: '1px solid var(--border)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
              <ClockCircleOutlined /> 定时发布
            </span>
            <Switch size="small" checked={schedule.enabled} onChange={onScheduleEnabledChange} />
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-tertiary)', lineHeight: 1.7, marginTop: 6 }}>
            每天按各自时间自动生成并直接提交：{schedule.times.change} 记录变化、{schedule.times.experience} 生活经验、{schedule.times.micro} 微头条。
            错过时间会在当天补发一次；需要开启「自动发布」，并且保持应用窗口打开。
          </div>
          {schedule.enabled && !autoPublish && (
            <div style={{ marginTop: 8, fontSize: 11, color: '#cf1322' }}>
              自动发布已关闭，定时任务不会执行。
            </div>
          )}
          {schedule.enabled && autoPublish && (
            <div style={{ marginTop: 8, background: '#f6ffed', borderRadius: 6, padding: '6px 10px', fontSize: 11, color: '#389e0d' }}>
              ⏰ 每天 {schedule.times.change} / {schedule.times.experience} / {schedule.times.micro} 自动发布；错过的当天补发
            </div>
          )}
        </div>

        {/* 发布记录 */}
        <div style={{
          marginTop: 12, borderRadius: 12, padding: '13px 15px',
          background: 'var(--surface)', border: '1px solid var(--border)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
              <HistoryOutlined /> 发布记录
            </span>
            <span style={{ fontSize: 10.5, color: 'var(--text-tertiary)' }}>最近 10 条</span>
          </div>
          {publishRecords.length === 0 ? (
            <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginTop: 8 }}>
              还没有发布记录。定时或手动发布后会自动记在这里。
            </div>
          ) : (
            <div style={{ marginTop: 6 }}>
              {publishRecords.slice(0, 10).map(record => (
                <div key={record.id} style={{ padding: '8px 0', borderTop: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <Tag color="blue" style={{ marginInlineEnd: 0 }}>{record.platform}</Tag>
                    <Tag style={{ marginInlineEnd: 0 }}>{record.kind}</Tag>
                    {record.dailyKind && <Tag style={{ marginInlineEnd: 0 }}>{kindName(record.dailyKind)}</Tag>}
                    <Tag color={PUBLISH_STATUS_COLOR[record.status]} style={{ marginInlineEnd: 0 }}>{record.status}</Tag>
                    {record.source === '定时' && <Tag color="purple" style={{ marginInlineEnd: 0 }}>定时</Tag>}
                    <span style={{ marginLeft: 'auto', fontSize: 10.5, color: 'var(--text-tertiary)' }}>
                      {dayjs(record.at).format('MM-DD HH:mm')}
                    </span>
                  </div>
                  <div
                    title={record.title}
                    style={{
                      fontSize: 12, fontWeight: 600, color: 'var(--text)', marginTop: 4,
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }}
                  >
                    {record.title}
                  </div>
                  {record.note && (
                    <div style={{
                      fontSize: 10.5, marginTop: 2, lineHeight: 1.6,
                      color: record.status === '失败' ? '#cf1322' : 'var(--text-tertiary)',
                    }}>
                      {record.note}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ marginTop: 14, fontSize: 10.5, color: 'var(--text-tertiary)', lineHeight: 1.8 }}>
          选题会按日期自动轮换，已经生成过的角度会记下来，下次尽量不重复。所有内容都要先过查重、法律和事实检查；结论为「不建议发表」的那条不会填入发布页，其余条目会继续。微头条发布就是直接提交上线。
          {schedule.enabled ? ' 定时发布需要应用窗口保持打开，关闭窗口后不会执行。' : ''}
        </div>
      </div>
    </div>
  )
}