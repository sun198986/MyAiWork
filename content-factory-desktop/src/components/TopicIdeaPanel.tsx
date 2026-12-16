import { Input, Tag, Empty, Spin, Divider, Button } from 'antd'
import { ArrowRightOutlined } from '@ant-design/icons'
import type { ReactNode } from 'react'
import type { HotTopic } from '../types'
import type { Recommendation } from '../services/recommend'

interface Props {
  keyword: string
  onKeywordChange: (v: string) => void
  onSearch: (kw?: string) => void
  loading: boolean
  searched: boolean
  suggestions: HotTopic[]
  platformHits: HotTopic[]
  recent: string[]
  selectedTopic: HotTopic | null
  onSelect: (topic: HotTopic) => void
  recommendations: Recommendation[]
  recIndex: number
  recLoading: boolean
  onNextRecommendation: () => void
  onUseRecommendation: (topic: HotTopic) => void
}

const fmtHot = (v: number) => (v > 10000 ? `${(v / 10000).toFixed(0)}万` : String(v))

const PLATFORM_COLOR: Record<string, string> = {
  '头条': 'red', '微博': 'orange', '抖音': 'volcano', '知乎': 'blue', 'B站': 'cyan',
}

function IdeaRow({
  topic, selected, onSelect, showPlatform,
}: {
  topic: HotTopic
  selected: boolean
  onSelect: (t: HotTopic) => void
  showPlatform?: boolean
}) {
  const platform = topic.platform || ''
  const color = showPlatform
    ? (PLATFORM_COLOR[platform] || 'red')
    : (topic.source === 'B站联想' ? 'cyan' : 'blue')
  const label = showPlatform ? (platform || '热榜') : topic.source.replace('联想', '')

  return (
    <div
      onClick={() => onSelect(topic)}
      style={{
        padding: '9px 12px',
        cursor: 'pointer',
        borderBottom: '1px solid var(--line)',
        background: selected ? 'var(--primary-soft)' : 'transparent',
        borderLeft: selected ? '3px solid var(--primary)' : '3px solid transparent',
        transition: 'all 0.15s',
      }}
      onMouseEnter={e => { if (!selected) e.currentTarget.style.background = 'var(--surface-soft)' }}
      onMouseLeave={e => { if (!selected) e.currentTarget.style.background = 'transparent' }}
    >
      <div style={{ fontSize: 12.5, lineHeight: 1.5, color: selected ? 'var(--primary-ink)' : '#444' }}>
        {topic.title}
      </div>
      <div style={{ marginTop: 3, display: 'flex', gap: 5, alignItems: 'center', flexWrap: 'wrap' }}>
        <Tag color={color} style={{ fontSize: 10.5, lineHeight: '16px', margin: 0 }}>{label}</Tag>
        {topic.hotValue > 0 && (
          <span style={{ fontSize: 10.5, color: 'var(--text-tertiary)' }}>🔥 {fmtHot(topic.hotValue)}</span>
        )}
        {selected && <ArrowRightOutlined style={{ color: 'var(--primary)', fontSize: 10 }} />}
      </div>
    </div>
  )
}

function Section({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div>
      <div style={{ padding: '10px 14px 7px', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-secondary)' }}>{title}</span>
        <span style={{ fontSize: 10, color: 'var(--text-tertiary)' }}>{hint}</span>
      </div>
      {children}
    </div>
  )
}

export function TopicIdeaPanel({
  keyword, onKeywordChange, onSearch, loading, searched,
  suggestions, platformHits, recent, selectedTopic, onSelect,
  recommendations, recIndex, recLoading, onNextRecommendation, onUseRecommendation,
}: Props) {
  const total = suggestions.length + platformHits.length
  const recom = recommendations[recIndex] || recommendations[0] || null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      {/* 搜索区 */}
      <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--border)' }}>
        <Input.Search
          value={keyword}
          onChange={e => onKeywordChange(e.target.value)}
          onSearch={v => onSearch(v)}
          placeholder="输入关键词，如：减肥 / 王菲 / 高考"
          enterButton="联想"
          loading={loading}
          allowClear
        />
        <div style={{ fontSize: 11, color: '#bbb', marginTop: 6 }}>
          来源：百度联想、B站联想 + 五大平台热榜命中
        </div>
        {recent.length > 0 && (
          <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>最近：</span>
            {recent.map(k => (
              <Tag
                key={k}
                style={{ cursor: 'pointer', margin: 0, fontSize: 11 }}
                onClick={() => onSearch(k)}
              >
                {k}
              </Tag>
            ))}
          </div>
        )}
      </div>

      {/* 系统推荐选题 */}
      <div style={{ padding: '12px 16px 0' }}>
        <div style={{
          background: 'linear-gradient(135deg, var(--primary-2) 0%, var(--primary) 100%)',
          borderRadius: 10, padding: '12px 14px',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.85)' }}>✨ 系统推荐选题</span>
            {recommendations.length > 1 && (
              <Button
                type="text"
                size="small"
                onClick={onNextRecommendation}
                style={{ color: 'rgba(255,255,255,0.9)', fontSize: 11, height: 'auto', padding: 0 }}
              >
                换一个
              </Button>
            )}
          </div>
          {recLoading ? (
            <div style={{ color: 'rgba(255,255,255,0.9)', fontSize: 13, padding: '6px 0' }}>
              正在为你挑选...
            </div>
          ) : recom ? (
            <>
              <div style={{ fontSize: 14, color: '#fff', fontWeight: 700, lineHeight: 1.4 }}>
                {recom.topic.title}
              </div>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.78)', marginTop: 4 }}>
                {recom.reason}
              </div>
              <Button
                block
                size="small"
                onClick={() => onUseRecommendation(recom.topic)}
                style={{ marginTop: 8, background: 'var(--surface)', color: 'var(--primary-ink)', border: 'none', fontWeight: 700 }}
              >
                {selectedTopic?.title === recom.topic.title ? '✓ 已采用' : '采用这个选题'}
              </Button>
            </>
          ) : (
            <div style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12 }}>
              暂无推荐，稍后再试
            </div>
          )}
        </div>
      </div>

      {/* 结果区 */}
      <div style={{ flex: 1, overflow: 'auto' }}>
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
            <Spin tip="正在联想..." />
          </div>
        ) : !searched ? (
          <div style={{ padding: '18px 16px', fontSize: 12, color: 'var(--text-tertiary)', lineHeight: 2 }}>
            <div style={{ fontWeight: 700, color: 'var(--text-secondary)', fontSize: 13, marginBottom: 6 }}>选题四大来源</div>
            <div>💬 评论区：爆款内容下用户问得最多的问题</div>
            <div>
              🔍 搜索联想：输入关键词看下拉推荐{' '}
              <Tag color="green" style={{ fontSize: 10, lineHeight: '16px', margin: 0 }}>当前</Tag>
            </div>
            <div>📈 同行爆款：拆解同类账号点赞最高的内容</div>
            <div>👤 自身经历：你踩过的坑、解决过的问题</div>
            <Divider style={{ margin: '12px 0' }} />
            <div>输入一个关键词，从「大家都在搜什么」开始找选题。</div>
          </div>
        ) : total === 0 ? (
          <Empty description="没有找到相关联想，换个关键词试试" style={{ padding: 60 }} />
        ) : (
          <>
            {suggestions.length > 0 && (
              <Section title={`🔍 搜索联想 · ${suggestions.length}`} hint="百度 / B站">
                {suggestions.map(t => (
                  <IdeaRow
                    key={`${t.source}-${t.title}`}
                    topic={t}
                    selected={selectedTopic?.title === t.title}
                    onSelect={onSelect}
                  />
                ))}
              </Section>
            )}
            {platformHits.length > 0 && (
              <Section title={`🔥 平台热榜命中 · ${platformHits.length}`} hint="五大平台实时热榜">
                {platformHits.map(t => (
                  <IdeaRow
                    key={`${t.platform}-${t.title}`}
                    topic={t}
                    selected={selectedTopic?.title === t.title}
                    onSelect={onSelect}
                    showPlatform
                  />
                ))}
              </Section>
            )}
          </>
        )}
      </div>
    </div>
  )
}