import { Alert, AutoComplete, Button, Input, Select, Space, Tag, Typography, Divider } from 'antd'
import {
  EnvironmentOutlined, ReloadOutlined, EditOutlined, LinkOutlined,
  RocketOutlined, TrophyOutlined,
} from '@ant-design/icons'
import { useState } from 'react'
import type { HotTopic } from '../types'
import { LOCAL_CITIES } from '../services/localFeed'
import { LOCAL_ACTIVITY, getLocalActivityTask } from '../services/localActivity'
import { HotTopicPanel } from './HotTopicPanel'

const { Text } = Typography

interface Props {
  city: string
  onCityChange: (city: string) => void
  topics: HotTopic[]
  loading: boolean
  error: string
  selectedTopic: HotTopic | null
  onSelect: (topic: HotTopic) => void
  onRefresh: () => void
  onCustomGenerate: (text: string) => void
  activityTaskId: string
  onActivityTaskChange: (id: string) => void
}

export function LocalPanel({
  city, onCityChange, topics, loading, error,
  selectedTopic, onSelect, onRefresh, onCustomGenerate,
  activityTaskId, onActivityTaskChange,
}: Props) {
  const [custom, setCustom] = useState('')
  const task = activityTaskId === 'none' ? undefined : getLocalActivityTask(activityTaskId)

  const submitCustom = () => {
    const text = custom.trim()
    if (!text) return
    onCustomGenerate(text)
  }

  return (
    <div style={{ flex: 1, overflow: 'auto' }}>
      {/* 活动卡片 */}
      <div style={{
        margin: 12,
        borderRadius: 12,
        padding: 14,
        background: 'linear-gradient(135deg, var(--primary-2) 0%, var(--primary) 100%)',
        color: '#fff',
      }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, fontWeight: 800, lineHeight: 1.4 }}>
            <TrophyOutlined /> {LOCAL_ACTIVITY.name}
          </div>
          <Tag color="gold" style={{ marginInlineEnd: 0, fontSize: 10, flexShrink: 0 }}>进行中</Tag>
        </div>
        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.9)', marginTop: 6, lineHeight: 1.6 }}>
          记录本地生活，瓜分 28.5 万元，优质作品另有 7.5 万元奖励。
        </div>
        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.78)', marginTop: 4 }}>
          活动时间：{LOCAL_ACTIVITY.period} · 奖金总额 {LOCAL_ACTIVITY.reward}
        </div>
        <a
          href={LOCAL_ACTIVITY.url}
          target="_blank"
          rel="noreferrer"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 10, color: '#fff', fontSize: 12, fontWeight: 600 }}
        >
          <LinkOutlined /> 打开活动页看规则
        </a>
      </div>

      {/* 活动任务 */}
      <div style={{ padding: '0 12px 12px' }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6 }}>
          <TrophyOutlined /> 参加任务
        </div>
        <Select
          value={activityTaskId}
          onChange={onActivityTaskChange}
          style={{ width: '100%' }}
          size="small"
          options={[
            { value: 'none', label: '不参加活动（普通本地投稿）' },
            ...LOCAL_ACTIVITY.tasks.map(t => ({
              value: t.id,
              label: `${t.title} · ${t.topic}`,
            })),
          ]}
        />
        {task ? (
          <div style={{
            marginTop: 8, fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.7,
            background: 'var(--surface-soft)', borderRadius: 8, padding: '8px 10px',
          }}>
            <div><b>{task.topic}</b> · 任务要求：{task.requirement}</div>
            <div style={{ color: 'var(--text-tertiary)', marginTop: 2 }}>
              {LOCAL_ACTIVITY.note}（该任务奖池 {task.reward}）
            </div>
          </div>
        ) : (
          <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 6, lineHeight: 1.6 }}>
            当前为普通本地投稿，不会关联创作活动。
          </div>
        )}
      </div>

      {/* 城市选择 */}
      <div style={{ padding: '0 12px 12px' }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6 }}>
          <EnvironmentOutlined /> 选择城市
        </div>
        <Space.Compact style={{ width: '100%' }}>
          <AutoComplete
            value={city}
            options={LOCAL_CITIES.map(c => ({ value: c }))}
            onChange={value => onCityChange(value)}
            onKeyDown={e => { if (e.key === 'Enter') onRefresh() }}
            placeholder="输入城市，如：苏州"
            style={{ flex: 1 }}
            filterOption={(inputValue, option) =>
              String(option?.value || '').includes(inputValue)
            }
          />
          <Button
            icon={<ReloadOutlined />}
            onClick={onRefresh}
            loading={loading}
          >
            抓取
          </Button>
        </Space.Compact>
        <div style={{ fontSize: 11, color: '#bbb', marginTop: 6, lineHeight: 1.6 }}>
          支持中文城市名；活动入口、奖励和投稿要求以头条创作中心页面为准。
        </div>
      </div>

      {error && (
        <Alert
          type="warning"
          showIcon
          message={error}
          style={{ margin: '0 12px 12px', fontSize: 12 }}
          action={<Button size="small" onClick={onRefresh}>重试</Button>}
        />
      )}

      {/* 本地热点 */}
      <div style={{ padding: '0 12px 8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
          {city ? `${city}本地热门` : '本地热门'}
        </span>
        {topics.length > 0 && <Tag color="red" style={{ margin: 0 }}>{topics.length}</Tag>}
      </div>
      <HotTopicPanel
        topics={topics}
        loading={loading}
        selectedTopic={selectedTopic}
        onSelect={onSelect}
        onRefresh={onRefresh}
      />

      <Divider style={{ margin: '12px 0' }} />

      {/* 自定义本地话题 */}
      <div style={{ padding: '0 12px 20px' }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6 }}>
          <EditOutlined /> 没有合适的？直接写本地话题
        </div>
        <Input.TextArea
          value={custom}
          onChange={e => setCustom(e.target.value)}
          placeholder={`例如：${city || '上海'}地铁早高峰为什么越来越挤`}
          rows={2}
          style={{ fontSize: 13 }}
        />
        <Button
          type="primary"
          block
          icon={<RocketOutlined />}
          onClick={submitCustom}
          disabled={!custom.trim()}
          style={{ marginTop: 8 }}
        >
          生成本地投稿
        </Button>
        <div style={{ fontSize: 11, color: '#bbb', marginTop: 8, lineHeight: 1.8 }}>
          <Text type="secondary" style={{ fontSize: 11 }}>
            {task
              ? `活动投稿：生成时会把 ${task.topic} 写进正文，填入发布页时自动关联活动；正文建议 800-1500 字，发布页「添加位置」选 ${city || '本地'}。`
              : '投稿建议：原创、带本地定位或同城话题，正文 800-1500 字；生成后先看发布前检查再发。'}
          </Text>
        </div>
      </div>
    </div>
  )
}