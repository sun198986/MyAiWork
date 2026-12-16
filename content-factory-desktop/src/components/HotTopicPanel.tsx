import { List, Tag, Typography, Empty, Spin, Button } from 'antd'
import { FireOutlined, ArrowRightOutlined } from '@ant-design/icons'
import type { HotTopic } from '../types'

const { Text } = Typography

interface Props {
  topics: HotTopic[]
  loading: boolean
  selectedTopic: HotTopic | null
  onSelect: (topic: HotTopic) => void
  onRefresh: () => void
}

export function HotTopicPanel({ topics, loading, selectedTopic, onSelect, onRefresh }: Props) {
  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
        <Spin tip="正在抓取热点..." />
      </div>
    )
  }

  if (topics.length === 0) {
    return (
      <Empty
        description="暂无热点数据"
        style={{ padding: 60 }}
      >
        <Button onClick={onRefresh}>点击获取热点</Button>
      </Empty>
    )
  }

  const fmtHot = (v: number) => v > 10000 ? `${(v / 10000).toFixed(0)}万` : String(v)

  const tagColor = (t: HotTopic) => {
    switch (t.platform) {
      case '微博': return 'orange'
      case '抖音': return 'volcano'
      case '知乎': return 'blue'
      case 'B站': return 'cyan'
      default: return 'red'
    }
  }
  const tagText = (t: HotTopic) => t.platform || '头条'

  return (
    <List
      dataSource={topics}
      renderItem={(topic, i) => {
        const isSelected = selectedTopic?.title === topic.title
        const isTop3 = i < 3

        return (
          <div
            onClick={() => onSelect(topic)}
            style={{
              padding: '9px 12px',
              cursor: 'pointer',
              borderBottom: '1px solid var(--line)',
              background: isSelected ? 'var(--primary-soft)' : isTop3 ? 'var(--primary-softer)' : 'transparent',
              transition: 'all 0.15s',
              borderLeft: isSelected ? '3px solid var(--primary)' : '3px solid transparent',
            }}
            onMouseEnter={e => { if (!isSelected) e.currentTarget.style.background = 'var(--surface-soft)' }}
            onMouseLeave={e => { if (!isSelected) e.currentTarget.style.background = isTop3 ? 'var(--primary-softer)' : 'transparent' }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
              <span style={{
                fontWeight: 700, fontSize: 12, minWidth: 18, textAlign: 'center', lineHeight: '19px',
                color: isTop3 ? 'var(--primary)' : '#b9c2d2',
              }}>
                {i + 1}
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <Text style={{
                  fontSize: 12.5, lineHeight: 1.5,
                  fontWeight: isTop3 ? 600 : 400,
                  color: isTop3 ? '#333' : '#555',
                }}>
                  {isTop3 && <FireOutlined style={{ color: '#ff4757', marginRight: 4, fontSize: 11 }} />}
                  {topic.title}
                </Text>
                <div style={{ marginTop: 3, display: 'flex', gap: 5, alignItems: 'center' }}>
                  <Tag color={tagColor(topic)} style={{ fontSize: 10.5, lineHeight: '17px', margin: 0 }}>
                    {tagText(topic)}
                  </Tag>
                  {topic.hotValue > 0 && (
                    <span style={{ fontSize: 10.5, color: 'var(--text-tertiary)' }}>🔥 {fmtHot(topic.hotValue)}</span>
                  )}
                  {isSelected && <ArrowRightOutlined style={{ color: 'var(--primary)', fontSize: 10 }} />}
                </div>
              </div>
            </div>
          </div>
        )
      }}
    />
  )
}