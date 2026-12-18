import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Alert, Button, Drawer, Empty, Image, Input, Modal, Space, Spin, Tag, Tooltip, message,
} from 'antd'
import {
  CheckCircleFilled, EditOutlined, InfoCircleOutlined, PictureOutlined, PlusOutlined,
  ReloadOutlined, SmileOutlined, VideoCameraOutlined,
} from '@ant-design/icons'
import {
  DEFAULT_CHARACTER_STYLE, createCharacter, generateCharacterImages, listCharacters,
  saveCharacter, saveVideoCharacterId,
} from '../services/characters'
import type { Character } from '../services/characters'

interface CharacterDraft {
  id: string
  name: string
  species: string
  personality: string
  appearance: string
  style: string
  scene: string
}

const BLANK_DRAFT: CharacterDraft = {
  id: '',
  name: '',
  species: '',
  personality: '',
  appearance: '',
  style: DEFAULT_CHARACTER_STYLE,
  scene: '',
}

function errText(err: unknown) {
  return (err as any)?.message || '操作失败'
}

function draftOf(character: Character): CharacterDraft {
  return {
    id: character.id,
    name: character.name,
    species: character.species,
    personality: character.personality,
    appearance: character.appearance,
    style: character.style,
    scene: character.scene,
  }
}

function Field({ label, hint, children }: {
  label: string
  hint?: string
  children: ReactNode
}) {
  return (
    <div style={{ marginBottom: 13 }}>
      <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 5 }}>
        {label}
      </div>
      {children}
      {hint && (
        <div style={{ fontSize: 10.5, color: 'var(--text-tertiary)', lineHeight: 1.55, marginTop: 4 }}>
          {hint}
        </div>
      )}
    </div>
  )
}

export function CharacterPanel({ onOpenVideo }: { onOpenVideo?: () => void }) {
  const [characters, setCharacters] = useState<Character[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [generatingId, setGeneratingId] = useState('')
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState<CharacterDraft | null>(null)

  useEffect(() => {
    let alive = true
    listCharacters()
      .then(items => { if (alive) setCharacters(items) })
      .catch(err => { if (alive) setError(errText(err)) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [])

  const replaceCharacter = (next: Character) => {
    setCharacters(prev => prev.map(item => item.id === next.id ? next : item))
  }

  const setPrimary = async (character: Character, file: string) => {
    if (character.primaryImage === file) return
    try {
      const next = await saveCharacter({ id: character.id, primaryImage: file })
      replaceCharacter(next)
    } catch (err) {
      message.error(errText(err))
    }
  }

  const generate = (character: Character) => {
    Modal.confirm({
      title: `重新生成 ${character.name} 的定妆照？`,
      content: '会按当前形象描述生成正面、侧面、全身 3 张，产生生图费用。生成后可以在缩略图里点选新的主参考。',
      okText: '开始生成',
      cancelText: '先不改',
      onOk: async () => {
        setGeneratingId(character.id)
        try {
          const result = await generateCharacterImages({ id: character.id })
          replaceCharacter(result.character)
          if (result.errors?.length) {
            message.warning(`生成了 ${result.generated.length} 张，${result.errors.length} 张失败：${result.errors[0]}`)
          } else {
            message.success(`已生成 ${result.generated.length} 张新定妆照`)
          }
        } catch (err) {
          message.error(errText(err))
        } finally {
          setGeneratingId('')
        }
      },
    })
  }

  const useInVideo = (character: Character) => {
    saveVideoCharacterId(character.id)
    message.success(`已把 ${character.name} 设为视频默认角色`)
    onOpenVideo?.()
  }

  const saveDraft = async () => {
    if (!editing || saving) return
    if (!editing.name.trim()) {
      message.warning('先给角色起个名字')
      return
    }
    if (!editing.appearance.trim()) {
      message.warning('形象描述不能为空')
      return
    }
    setSaving(true)
    try {
      const isNew = !editing.id
      const next = isNew
        ? await createCharacter({
          name: editing.name,
          species: editing.species,
          personality: editing.personality,
          appearance: editing.appearance,
          style: editing.style,
          scene: editing.scene,
        })
        : await saveCharacter({
          id: editing.id,
          name: editing.name,
          species: editing.species,
          personality: editing.personality,
          appearance: editing.appearance,
          style: editing.style,
          scene: editing.scene,
        })
      if (isNew) {
        setCharacters(prev => [...prev, next])
        message.success('角色已创建，接下来可以点「生成三视图」出定妆照')
      } else {
        replaceCharacter(next)
        message.success('角色设定已保存，视频分镜会使用新的形象描述')
      }
      setEditing(null)
    } catch (err) {
      message.error(errText(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ flex: 1, minHeight: 0, width: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="app-card" style={{ padding: '14px 16px', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
          <span style={{
            width: 30, height: 30, borderRadius: 10,
            background: 'linear-gradient(140deg, #8b7bff, #6d5df0)',
            color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 5px 14px rgba(109,93,240,.22)',
          }}><SmileOutlined /></span>
          <div style={{ flex: 1, minWidth: 200 }}>
            <div style={{ fontSize: 14.5, fontWeight: 750, color: 'var(--text)' }}>固定角色</div>
            <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', lineHeight: 1.55, marginTop: 2 }}>
              形象描述会直接接进视频分镜，定妆照用来对照；改完描述重新生成，就能换形象。
            </div>
          </div>
          <Tag style={{ margin: 0, fontSize: 10.5, border: 'none', background: 'var(--primary-soft)', color: 'var(--primary)' }}>
            本地参考图 · 不提交
          </Tag>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing({ ...BLANK_DRAFT })}>
            新建角色
          </Button>
        </div>
      </div>

      {error && (
        <Alert type="error" showIcon closable onClose={() => setError('')} message={error} />
      )}

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', paddingBottom: 8 }}>
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}><Spin /></div>
        ) : characters.length === 0 ? (
          <Empty description="还没有角色">
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing({ ...BLANK_DRAFT })}>
              新建第一个角色
            </Button>
          </Empty>
        ) : (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(520px, 1fr))',
            gap: 14,
            alignItems: 'start',
          }}>
            {characters.map(character => {
              const busy = generatingId === character.id
              return (
                <div key={character.id} className="app-card" style={{ padding: 0, overflow: 'hidden' }}>
                  <div style={{ display: 'flex', alignItems: 'stretch', minHeight: 360 }}>
                    <div style={{
                      width: 230, flexShrink: 0, position: 'relative', background: '#101827',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      overflow: 'hidden',
                    }}>
                      {character.primaryUrl ? (
                        <Image
                          src={character.primaryUrl}
                          alt={`${character.name} 定妆照`}
                          width="100%"
                          height={360}
                          wrapperStyle={{ width: '100%', display: 'block' }}
                          style={{ width: '100%', height: 360, objectFit: 'contain', display: 'block' }}
                        />
                      ) : (
                        <div style={{
                          height: 360, display: 'flex', flexDirection: 'column',
                          alignItems: 'center', justifyContent: 'center', gap: 8,
                          color: 'rgba(255,255,255,.55)', padding: 16, textAlign: 'center',
                        }}>
                          <PictureOutlined style={{ fontSize: 30 }} />
                          <span style={{ fontSize: 12 }}>还没有定妆照</span>
                        </div>
                      )}
                      {character.primaryUrl && (
                        <Tag color="purple" style={{
                          position: 'absolute', top: 10, left: 10, margin: 0,
                          fontSize: 10.5, border: 'none', backdropFilter: 'blur(6px)',
                        }}>主参考</Tag>
                      )}
                      {busy && (
                        <div style={{
                          position: 'absolute', inset: 0, background: 'rgba(15,23,42,.55)',
                          display: 'flex', flexDirection: 'column', alignItems: 'center',
                          justifyContent: 'center', color: '#fff', gap: 8, fontSize: 12,
                          padding: 12, textAlign: 'center',
                        }}>
                          <Spin size="small" /> 正在按新描述生成三视图…
                        </div>
                      )}
                    </div>

                    <div style={{
                      padding: '14px 14px 12px', flex: 1, minWidth: 0,
                      display: 'flex', flexDirection: 'column',
                    }}>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 17, fontWeight: 800, color: 'var(--text)' }}>{character.name}</span>
                        <span style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>{character.species}</span>
                        <Tag style={{ marginLeft: 'auto', margin: 0, fontSize: 10.5 }}>{character.scene || '未设置场景'}</Tag>
                      </div>
                      <div style={{
                        fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.7,
                        marginBottom: 9,
                      }}>
                        {character.personality || '还没写性格'}
                      </div>

                      <div style={{
                        fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)',
                        marginBottom: 4, display: 'flex', alignItems: 'center', gap: 5,
                      }}>
                        形象描述
                        <Tooltip title="这段文字会原样进入分镜和视频提示词；改完再生成定妆照即可换形象。">
                          <InfoCircleOutlined style={{ color: 'var(--text-tertiary)', fontSize: 11 }} />
                        </Tooltip>
                      </div>
                      <div style={{
                        fontSize: 11.5, color: 'var(--text-tertiary)', lineHeight: 1.65,
                        maxHeight: 60, overflow: 'hidden', marginBottom: 10,
                      }}>
                        {character.appearance}
                      </div>

                      {character.images.length > 0 ? (
                        <div style={{
                          display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 3,
                          marginBottom: 11,
                        }}>
                          {character.images.map(image => (
                            <button
                              key={image.file}
                              type="button"
                              title={`${image.label}${image.primary ? '（当前主参考）' : '，点击设为主参考'}`}
                              onClick={() => setPrimary(character, image.file)}
                              style={{
                                flexShrink: 0, padding: 0, cursor: 'pointer', background: 'none',
                                borderRadius: 8, overflow: 'hidden',
                                border: image.primary ? '2px solid #6d5df0' : '1px solid var(--border)',
                                boxShadow: image.primary ? '0 0 0 2px rgba(109,93,240,.12)' : 'none',
                              }}
                            >
                              <img
                                src={image.url}
                                alt={image.label}
                                style={{ width: 50, height: 64, objectFit: 'cover', display: 'block' }}
                              />
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div style={{
                          fontSize: 10.5, color: 'var(--text-tertiary)', marginBottom: 11,
                        }}>
                          还没有定妆照，保存后点「生成三视图」按形象描述出图。
                        </div>
                      )}

                      <Space size={7} style={{ width: '100%', marginTop: 'auto' }} wrap>
                        <Button size="small" icon={<EditOutlined />} onClick={() => setEditing(draftOf(character))}>
                          编辑形象
                        </Button>
                        <Button
                          size="small"
                          icon={<ReloadOutlined />}
                          loading={busy}
                          onClick={() => generate(character)}
                        >
                          生成三视图
                        </Button>
                        <Button
                          size="small"
                          type="primary"
                          icon={<VideoCameraOutlined />}
                          onClick={() => useInVideo(character)}
                        >
                          设为视频角色
                        </Button>
                      </Space>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <Drawer
        title={editing?.id ? `编辑 ${editing.name}` : '新建角色'}
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        width={460}
        destroyOnClose
        extra={(
          <Button type="primary" loading={saving} onClick={saveDraft}>
            {editing?.id ? '保存设定' : '创建角色'}
          </Button>
        )}
      >
        {editing && (
          <div>
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 14, fontSize: 11.5 }}
              message={editing.id
                ? '改完形象描述后，点「生成三视图」让模型按新描述重画；视频分镜会自动使用这段描述。'
                : '先写死形象描述，创建后再点「生成三视图」出定妆照；视频分镜会自动使用这段描述。'}
            />
            <Field label="角色名（必填）">
              <Input
                value={editing.name}
                maxLength={40}
                placeholder="比如：煤球"
                onChange={e => setEditing({ ...editing, name: e.target.value })}
              />
            </Field>
            <Field label="品种 / 类型">
              <Input
                value={editing.species}
                maxLength={60}
                placeholder="比如：全黑小型梗犬串串幼犬"
                onChange={e => setEditing({ ...editing, species: e.target.value })}
              />
            </Field>
            <Field label="性格与说话方式" hint="会进入分镜的口吻要求，影响旁白和选题。">
              <Input.TextArea
                value={editing.personality}
                autoSize={{ minRows: 3, maxRows: 6 }}
                maxLength={600}
                placeholder="比如：毒舌、高冷、嫌弃脸，但离不开主人"
                onChange={e => setEditing({ ...editing, personality: e.target.value })}
              />
            </Field>
            <Field
              label="形象描述（必填）"
              hint="固定毛色、体型、项圈、耳朵等识别点；这段会原样拼进每一条视频画面提示词。"
            >
              <Input.TextArea
                value={editing.appearance}
                autoSize={{ minRows: 5, maxRows: 9 }}
                maxLength={1200}
                placeholder="比如：一只全黑的小型梗犬串串幼犬，粗糙微卷的黑毛，胸口一小撮白毛……"
                onChange={e => setEditing({ ...editing, appearance: e.target.value })}
              />
            </Field>
            <Field
              label="画面风格与限制"
              hint="写实风格、光线、比例，以及不要出现文字/水印/人物等限制。"
            >
              <Input.TextArea
                value={editing.style}
                autoSize={{ minRows: 4, maxRows: 8 }}
                maxLength={1200}
                onChange={e => setEditing({ ...editing, style: e.target.value })}
              />
            </Field>
            <Field label="常驻场景" hint="给分镜模型参考，不会强行锁死每个镜头。">
              <Input
                value={editing.scene}
                maxLength={200}
                placeholder="比如：老巷子、修车铺、夜宵摊"
                onChange={e => setEditing({ ...editing, scene: e.target.value })}
              />
            </Field>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10.5, color: 'var(--text-tertiary)' }}>
              <CheckCircleFilled style={{ color: '#22c55e' }} />
              保存后立即生效，不需要重启应用。
            </div>
          </div>
        )}
      </Drawer>
    </div>
  )
}