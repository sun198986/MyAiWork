import type { ReactNode } from 'react'
import { Alert, Button, Space, Spin, Switch, Tag, TimePicker } from 'antd'
import {
  CheckCircleOutlined, ClockCircleOutlined, EnvironmentOutlined, FileTextOutlined,
  HistoryOutlined, MessageOutlined, ReloadOutlined, SafetyCertificateOutlined,
  ThunderboltOutlined, UserOutlined,
} from '@ant-design/icons'
import dayjs, { Dayjs } from 'dayjs'
import type { DailyKind, DailyPlan } from '../services/dailyPlan'
import { DAILY_KIND_TOPIC } from '../services/dailyPlan'
import type { PublishRecord } from '../services/publishLog'
import type { ArticleReview, RiskLevel } from '../services/review'

export interface DailyPreview {
  kind: DailyKind
  title: string
  excerpt: string
  coverUrl?: string
  imagesCount?: number
}

interface Props {
  plan: DailyPlan
  city: string
  connected: boolean
  running: boolean
  step: string
  error: string
  preview: DailyPreview | null
  review: ArticleReview | null
  prepared: boolean
  preparedKind: 'article' | 'micro' | null
  confirming: boolean
  done: boolean
  autoPublish: boolean
  scheduleEnabled: boolean
  scheduleTime: string
  publishRecords: PublishRecord[]
  onKindChange: (kind: DailyKind) => void
  onReroll: () => void
  onRun: () => void
  onScheduleEnabledChange: (value: boolean) => void
  onScheduleTimeChange: (value: string) => void
  onConfirm: () => void
  onDiscard: () => void
  onOpenAccount: () => void
  onOpenLocal: () => void
}

const KINDS: Array<{ kind: DailyKind; icon: ReactNode }> = [
  { kind: 'change', icon: <EnvironmentOutlined /> },
  { kind: 'experience', icon: <FileTextOutlined /> },
  { kind: 'micro', icon: <MessageOutlined /> },
]

const RISK_COLOR: Record<RiskLevel, string> = { 低: 'green', 中: 'orange', 高: 'red' }
const VERDICT_COLOR: Record<string, string> = {
  可发表: 'green', 修改后可发表: 'orange', 不建议发表: 'red',
}
const PUBLISH_STATUS_COLOR: Record<PublishRecord['status'], string> = {
  已发布: 'green', 待确认: 'orange', 失败: 'red',
}

export function DailyWorkspace({
  plan, city, connected, running, step, error, preview, review,
  prepared, preparedKind, confirming, done, autoPublish,
  scheduleEnabled, scheduleTime, publishRecords,
  onKindChange, onReroll, onRun, onScheduleEnabledChange, onScheduleTimeChange,
  onConfirm, onDiscard, onOpenAccount, onOpenLocal,
}: Props) {
  const isArticle = plan.kind !== 'micro'
  const missingCity = isArticle && !city
  const lock = running || prepared
  const canRun = connected && !missingCity && !lock

  return (
    <div className="app-card" style={{ flex: 1, overflow: 'auto', padding: '16px 18px' }}>
      <div style={{ maxWidth: 1120, margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)' }}>今日一键创作</div>
            <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginTop: 4, lineHeight: 1.7 }}>
              每天自动轮换：记录当地变化 / 分享本地生活经验 / 微头条。选一个角度，生成、检查后直接填入发布页。
            </div>
          </div>
          <Space size={6} wrap>
            <Tag color="blue" style={{ marginInlineEnd: 0 }}>{plan.dateKey}</Tag>
            {autoPublish && <Tag color="orange" style={{ marginInlineEnd: 0 }}>自动发布已开启</Tag>}
            {scheduleEnabled && <Tag color="purple" style={{ marginInlineEnd: 0 }}>定时 {scheduleTime}</Tag>}
          </Space>
        </div>

        {autoPublish && (
          <Alert
            style={{ marginTop: 12 }}
            type="warning"
            showIcon
            message="自动发布已开启"
            description="生成并检查通过后会直接填入发布页并点击头条发布，不再弹应用内确认。发布后只能删除或撤回；遇到验证码或页面异常会停下提醒你。"
          />
        )}

        {/* 三类内容切换 */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, marginTop: 14 }}>
          {KINDS.map(item => {
            const active = plan.kind === item.kind
            return (
              <button
                key={item.kind}
                type="button"
                disabled={lock}
                onClick={() => onKindChange(item.kind)}
                style={{
                  textAlign: 'left', cursor: lock ? 'not-allowed' : 'pointer',
                  borderRadius: 10, padding: '10px 12px',
                  background: active ? 'var(--primary-soft)' : 'var(--surface)',
                  border: `1px solid ${active ? 'var(--primary-soft-2)' : 'var(--border)'}`,
                  color: active ? 'var(--primary-ink)' : 'var(--text-secondary)',
                  opacity: lock && !active ? 0.55 : 1,
                  display: 'flex', alignItems: 'center', gap: 8,
                  fontSize: 12.5, fontWeight: active ? 700 : 500,
                  transition: 'all .18s',
                }}
              >
                {item.icon}
                <span>{item.kind === 'change' ? '记录当地变化' : item.kind === 'experience' ? '分享生活经验' : '今日微头条'}</span>
              </button>
            )
          })}
        </div>

        {/* 今日角度 */}
        <div style={{
          marginTop: 12, borderRadius: 12, padding: '15px 17px',
          background: 'linear-gradient(135deg, var(--primary-softer), var(--primary-soft))',
          border: '1px solid var(--primary-soft-2)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: 1, color: 'var(--primary-ink)' }}>
              今日角度 · {plan.label}
            </div>
            <Space size={6} wrap>
              <Tag color="blue" style={{ marginInlineEnd: 0 }}>{DAILY_KIND_TOPIC[plan.kind]}</Tag>
              {isArticle && city && <Tag style={{ marginInlineEnd: 0 }}>{city}</Tag>}
              {plan.kind === 'micro' && plan.insightTopic && (
                <Tag style={{ marginInlineEnd: 0 }}>{plan.insightTopic.category}</Tag>
              )}
            </Space>
          </div>
          <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)', marginTop: 8, lineHeight: 1.45 }}>
            「{plan.angle.title}」
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 6, lineHeight: 1.75 }}>
            {plan.angle.hint}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 13, flexWrap: 'wrap' }}>
            <Button
              type="primary"
              icon={<ThunderboltOutlined />}
              loading={running}
              disabled={!canRun && !running}
              onClick={onRun}
            >
              {autoPublish ? '一键生成并自动发布' : '一键生成并填入发布页'}
            </Button>
            <Button
              icon={<ReloadOutlined />}
              disabled={lock}
              onClick={onReroll}
            >
              换一个角度
            </Button>
            {!connected && (
              <Button icon={<UserOutlined />} onClick={onOpenAccount}>
                先登录头条号
              </Button>
            )}
          </div>

          <div style={{ fontSize: 10, color: 'var(--text-tertiary)', marginTop: 8 }}>
            {autoPublish
              ? '生成 → 查重 / 法律 / 事实检查 → 填入发布页 → 自动点击发布；发布后只能删除/撤回。'
              : '生成 → 查重 / 法律 / 事实检查 → 填入发布页；最后一步始终由你手动确认。'}
          </div>
        </div>

        {missingCity && (
          <Alert
            style={{ marginTop: 14 }}
            type="warning"
            showIcon
            message="还没有设置本地城市"
            description="记录变化和生活经验需要使用你所在的城市。先去「本地」选一个城市，再回来一键生成。"
            action={<Button size="small" onClick={onOpenLocal}>去设置城市</Button>}
          />
        )}

        {!connected && (
          <Alert
            style={{ marginTop: 14 }}
            type="info"
            showIcon
            message="头条号尚未连接"
            description="可以先预览生成效果，但填入发布页前需要先扫码登录头条号。"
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
            action={prepared ? undefined : <Button size="small" onClick={onRun} loading={running}>重试</Button>}
          />
        )}

        {review && (
          <div style={{
            marginTop: 12, borderRadius: 10, border: '1px solid var(--border)',
            background: 'var(--surface)', padding: '12px 14px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text)' }}>
                <SafetyCertificateOutlined /> 发布前检查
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
            {review.verdict === '不建议发表' && (
              <div style={{ fontSize: 11, color: '#cf1322', marginTop: 6 }}>
                这篇没有填入发布页，请按检查建议修改后再重新生成。
              </div>
            )}
          </div>
        )}

        {preview && (
          <div style={{
            marginTop: 12, borderRadius: 12, border: '1px solid var(--border)',
            background: 'var(--surface)', padding: '12px 14px',
          }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
              {preview.coverUrl && (
                <img
                  src={preview.coverUrl}
                  alt="今日封面"
                  style={{ width: 168, height: 130, objectFit: 'cover', borderRadius: 10, border: '1px solid var(--border)', flexShrink: 0 }}
                />
              )}
              <div style={{ flex: 1, minWidth: 220 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Tag color="blue" style={{ marginInlineEnd: 0 }}>
                    {preview.kind === 'micro' ? '微头条' : '本地稿'}
                  </Tag>
                  {typeof preview.imagesCount === 'number' && preview.imagesCount > 0 && (
                    <Tag style={{ marginInlineEnd: 0 }}>{preview.imagesCount} 张正文配图</Tag>
                  )}
                </div>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', marginTop: 7, lineHeight: 1.5 }}>
                  {preview.title}
                </div>
                <div style={{
                  fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 5, lineHeight: 1.8,
                  display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical',
                  overflow: 'hidden', whiteSpace: 'pre-wrap',
                }}>
                  {preview.excerpt}
                </div>
              </div>
            </div>
          </div>
        )}

        {prepared && (
          <div style={{
            marginTop: 14, borderRadius: 12, padding: '14px 16px',
            border: '1px solid var(--primary-soft-2)', background: 'var(--primary-soft)',
          }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
              <CheckCircleOutlined style={{ color: 'var(--primary)', marginRight: 6 }} />
              {preparedKind === 'micro' ? '微头条已填入发布页' : '文章已填入发布页'}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 6, lineHeight: 1.8 }}>
              {autoPublish
                ? '自动发布没有完成，内容仍保留在发布页。请切到头条窗口核对后，手动点下面的「确认发布」。'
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

        {done && !prepared && (
          <Alert
            style={{ marginTop: 14 }}
            type="success"
            showIcon
            message="今天这篇已经发布"
            description="想再写一篇就点「换一个角度」，系统会尽量避开已经用过的选题。"
          />
        )}

        {/* 定时发布 */}
        <div style={{
          marginTop: 14, borderRadius: 12, padding: '13px 15px',
          background: 'var(--surface)', border: '1px solid var(--border)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
              <ClockCircleOutlined /> 定时发布
            </span>
            <Switch size="small" checked={scheduleEnabled} onChange={onScheduleEnabledChange} />
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-tertiary)', lineHeight: 1.7, marginTop: 6 }}>
            每天到点自动生成并直接提交；错过时间会在当天补发一次。需要开启「自动发布」，并且保持应用窗口打开。
          </div>
          {scheduleEnabled && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 10 }}>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>发布时间</span>
              <TimePicker
                size="small"
                value={dayjs(scheduleTime, 'HH:mm')}
                format="HH:mm"
                minuteStep={5}
                onChange={(value: Dayjs | null) => {
                  if (value) onScheduleTimeChange(value.format('HH:mm'))
                }}
                style={{ width: 100 }}
              />
            </div>
          )}
          {scheduleEnabled && !autoPublish && (
            <div style={{ marginTop: 8, fontSize: 11, color: '#cf1322' }}>
              自动发布已关闭，定时任务不会执行。
            </div>
          )}
          {scheduleEnabled && autoPublish && (
            <div style={{ marginTop: 8, background: '#f6ffed', borderRadius: 6, padding: '6px 10px', fontSize: 11, color: '#389e0d' }}>
              ⏰ 每天 {scheduleTime} 自动发布；错过的当天补发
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
          选题会按日期自动轮换，已经生成过的角度会记下来，下次尽量不重复。所有内容都要先过查重、法律和事实检查；结论为「不建议发表」时不会填入发布页。微头条没有预览步骤，发布就是直接提交上线。{autoPublish ? '自动发布只对今日一键创作生效，可随时在设置里关闭。' : ''}{scheduleEnabled ? ' 定时发布需要应用窗口保持打开，关闭窗口后不会执行。' : ''}
        </div>
      </div>
    </div>
  )
}