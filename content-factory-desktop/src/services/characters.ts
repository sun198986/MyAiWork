export interface CharacterImage {
  file: string
  label: string
  url: string
  primary: boolean
}

export interface Character {
  id: string
  name: string
  species: string
  personality: string
  appearance: string
  style: string
  scene: string
  primaryImage: string
  primaryUrl: string
  images: CharacterImage[]
  prompt: string
  updatedAt: string
}

export const DEFAULT_CHARACTER_STYLE = '真实生活纪实摄影，浅景深，毛发细节清晰。竖版 9:16 构图。'
  + '画面中不要出现任何文字、字母、数字、招牌、logo、水印；不要出现人物；不要出现其他动物。'

export interface CharacterSaveInput {
  id: string
  name?: string
  species?: string
  personality?: string
  appearance?: string
  style?: string
  scene?: string
  primaryImage?: string
}

async function readJson(resp: Response) {
  const text = await resp.text()
  let data: any = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    // non-JSON error body
  }
  if (!resp.ok) {
    throw new Error(data?.error?.message || data?.error || `请求失败（HTTP ${resp.status}）`)
  }
  if (!data) throw new Error('接口没有返回数据')
  return data
}

export async function listCharacters(): Promise<Character[]> {
  const resp = await fetch('/api/characters')
  const data = await readJson(resp)
  return Array.isArray(data.characters) ? data.characters : []
}

export async function createCharacter(input: {
  name: string
  species?: string
  personality?: string
  appearance: string
  style?: string
  scene?: string
}): Promise<Character> {
  const resp = await fetch('/api/characters/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const data = await readJson(resp)
  return data.character
}

export async function saveCharacter(input: CharacterSaveInput): Promise<Character> {
  const resp = await fetch('/api/characters/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const data = await readJson(resp)
  return data.character
}

export async function generateCharacterImages(input: {
  id: string
  views?: Array<'front' | 'side' | 'full'>
}): Promise<{ character: Character; generated: string[]; errors: string[] }> {
  const resp = await fetch('/api/characters/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  return readJson(resp)
}

export const VIDEO_CHARACTER_KEY = 'cf_video_character'

export function readVideoCharacterId(): string {
  try {
    return localStorage.getItem(VIDEO_CHARACTER_KEY) || ''
  } catch {
    return ''
  }
}

export function saveVideoCharacterId(id: string) {
  try {
    if (id) localStorage.setItem(VIDEO_CHARACTER_KEY, id)
    else localStorage.removeItem(VIDEO_CHARACTER_KEY)
  } catch {
    // localStorage 不可用时只影响记忆
  }
}