import { Alert, Button, Divider, Space, Spin, Switch, Tag, TimePicker } from 'antd'
import {
  CheckCircleOutlined, ClockCircleOutlined, LoginOutlined,
  LogoutOutlined, ReloadOutlined, SafetyCertificateOutlined, UserOutlined,
} from '@ant-design/icons'
import dayjs, { Dayjs } from 'dayjs'
import type { Article } from '../types'
import type { PublishStatus } from '../services/publisher'

interface Props {
  status: PublishStatus | null
  loading: boolean
  onRefresh: () => void
  onLogin: () => void
  onLogout: () => void
  article: Article | null
  coverReady: boolean
  imageCount: number
  reviewReady: boolean
  publishPrepared: boolean
  publishReady: boolean
  scheduleEnabled: boolean
  scheduleTime: string
  onScheduleEnabledChange: (value: boolean) => void
  onScheduleTimeChange: (value: string) => void
}

function CheckItem({ done, label }: { done: boolean; label: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: done ? '#389e0d' : '#999' }}>
      <span style={{
        width: 16, height: 16, borderRadius: '50%', flexShrink: 0,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        background: done ? '#f6ffed' : '#fafafa',
        border: `1px solid ${done ? '#b7eb8f' : '#e8e8e8'}`,
        fontSize: 10,
      }}>
        {done ? '✓' : ''}
      </span>
      <span style={{ textDecoration: done ? 'none' : 'none' }}>{label}</span>
    </div>
  )
}

export function ToutiaoAccountPanel({
  status, loading, onRefresh, onLogin, onLogout,
  article, coverReady, imageCount, reviewReady, publishPrepared, publishReady,
  scheduleEnabled, scheduleTime, onScheduleEnabledChange, onScheduleTimeChange,
}: Props) {
  const connected = Boolean(status?.hasSession)
  const waiting = status?.login.status === 'waiting'

  return (
    <div style={{ flex: 1, overflow: 'auto', padding: 12 }}>
      {/* 账号状态 */}
      <div style={{
        borderRadius: 12, padding: 14,
        background: connected
          ? 'linear-gradient(135deg, #f6ffed 0%, #e6f7e6 100%)'
          : 'linear-gradient(135deg, #fff7e6 0%, #fff1f0 100%)',
        border: `1px solid ${connected ? '#b7eb8f' : '#ffe0b2'}`,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>
            <UserOutlined /> 头条号
          </span>
          <Tag color={connected ? 'green' : waiting ? 'blue' : 'orange'} style={{ marginInlineEnd: 0 }}>
            {connected ? '已连接' : waiting ? '等待扫码' : '未连接'}
          </Tag>
        </div>
        <div style={{ fontSize: 12, color: '#888', lineHeight: 1.7, marginTop: 8 }}>
          {connected
            ? '登录态只保存在本机。发布时程序会打开页面并填入内容，最终由你确认。'
            : '扫码登录一次后，程序会记住本机登录态，之后可以半自动发布。'}
        </div>

        {waiting && (
          <div style={{ marginTop: 10, fontSize: 12, color: '#4d6bfe' }}>
            <Spin size="small" /> 请在弹出的窗口中用今日头条 App 扫码
          </div>
        )}

        {status?.lastPublish?.at && (
          <div style={{ marginTop: 8, fontSize: 11, color: 'var(--text-tertiary)' }}>
            上次操作：{new Date(status.lastPublish.at).toLocaleString('zh-CN')}
            {status.lastPublish.message ? ` · ${status.lastPublish.message}` : ''}
          </div>
        )}

        <Space style={{ marginTop: 12 }} size={8} wrap>
          {!connected && (
            <Button type="primary" size="small" icon={<LoginOutlined />} onClick={onLogin} loading={loading}>
              扫码登录
            </Button>
          )}
          {connected && (
            <Button size="small" icon={<LoginOutlined />} onClick={onLogin} loading={loading}>
              重新登录
            </Button>
          )}
          <Button size="small" icon={<ReloadOutlined />} onClick={onRefresh} loading={loading}>
            刷新状态
          </Button>
          {connected && (
            <Button size="small" danger icon={<LogoutOutlined />} onClick={onLogout} loading={loading}>
              退出登录
            </Button>
          )}
        </Space>
      </div>

      {/* 发布进度 */}
      <div style={{
        marginTop: 12, borderRadius: 12, padding: 14,
        background: 'var(--surface)', border: '1px solid var(--border)',
      }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', marginBottom: 10 }}>
          <SafetyCertificateOutlined /> 发布进度
        </div>
        {article ? (
          <div style={{
            fontSize: 12, color: '#555', lineHeight: 1.7, marginBottom: 10,
            background: 'var(--surface-soft)', borderRadius: 8, padding: '8px 10px',
          }}>
            <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginBottom: 2 }}>当前文章</div>
            <div style={{ fontWeight: 600, color: 'var(--text)' }}>{article.title}</div>
          </div>
        ) : (
          <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginBottom: 10 }}>
            还没有文章。先从左侧「热榜」或「头条」模块里的头条热榜 / 本地投稿选一个话题生成。
          </div>
        )}
        <Space direction="vertical" size={6} style={{ width: '100%' }}>
          <CheckItem done={publishReady} label="头条号已登录" />
          <CheckItem done={Boolean(article)} label="文章已生成" />
          <CheckItem done={coverReady} label="主题封面已生成" />
          <CheckItem done={imageCount > 0} label={`正文配图已生成${imageCount ? `（${imageCount} 张）` : ''}`} />
          <CheckItem done={reviewReady} label="发布前检查完成" />
          <CheckItem done={publishPrepared} label="内容已填入头条发布页" />
        </Space>
        {publishPrepared && (
          <div style={{
            marginTop: 10, fontSize: 11, color: '#d46b08', background: '#fffbe6',
            border: '1px solid #ffe58f', borderRadius: 6, padding: '6px 8px', lineHeight: 1.6,
          }}>
            发布页已填入，请在头条窗口检查标题、正文、封面和配图，再回到右侧点「确认发布」。
          </div>
        )}
      </div>

      {/* 定时写稿 */}
      <div style={{
        marginTop: 12, borderRadius: 12, padding: 14,
        background: 'var(--surface)', border: '1px solid var(--border)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>
            <ClockCircleOutlined /> 定时写稿
          </span>
          <Switch size="small" checked={scheduleEnabled} onChange={onScheduleEnabledChange} />
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-tertiary)', lineHeight: 1.7, marginBottom: scheduleEnabled ? 10 : 0 }}>
          每天自动抓取娱乐热点并生成一篇头条稿；不会自动发布。
        </div>
        {scheduleEnabled && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>执行时间</span>
            <TimePicker
              size="small"
              value={dayjs(scheduleTime, 'HH:mm')}
              format="HH:mm"
              minuteStep={5}
              onChange={(v: Dayjs | null) => {
                if (v) onScheduleTimeChange(v.format('HH:mm'))
              }}
              style={{ width: 100 }}
            />
          </div>
        )}
        {scheduleEnabled && (
          <div style={{ marginTop: 8, background: '#f6ffed', borderRadius: 6, padding: '6px 10px', fontSize: 11, color: '#52c41a' }}>
            ⏰ 每天 {scheduleTime} 自动写娱乐热稿
          </div>
        )}
      </div>

      <Divider style={{ margin: '14px 0 10px' }} />
      <div style={{ fontSize: 11, color: '#bbb', lineHeight: 1.8 }}>
        <div><CheckCircleOutlined /> 登录态文件仅保存在本机用户目录，不上传服务器。</div>
        <div>发布为半自动：程序负责打开页面和填入内容，最终「确认发布」由你点击。</div>
      </div>
    </div>
  )
}