import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { ConfigProvider, theme as antdTheme } from 'antd'
import zhCN from 'antd/locale/zh_CN'

export type ThemeKey = 'blue' | 'purple' | 'green' | 'orange' | 'custom'

export interface ThemePreset {
  key: ThemeKey
  label: string
  primary: string
}

export const THEME_PRESETS: Record<ThemeKey, ThemePreset> = {
  blue: { key: 'blue', label: '经典蓝', primary: '#3b6cf6' },
  purple: { key: 'purple', label: '葡萄紫', primary: '#7c5cfc' },
  green: { key: 'green', label: '薄荷绿', primary: '#16a36a' },
  orange: { key: 'orange', label: '暖阳橙', primary: '#f97316' },
  custom: { key: 'custom', label: '自定义', primary: '#3b6cf6' },
}

interface ThemeContextValue {
  themeKey: ThemeKey
  setThemeKey: (key: ThemeKey) => void
  preset: ThemePreset
  customColor: string
  setCustomColor: (color: string) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

export function AppThemeProvider({ children }: { children: ReactNode }) {
  const [themeKey, setThemeKeyState] = useState<ThemeKey>(() => {
    const saved = localStorage.getItem('cf_theme') as ThemeKey
    return saved && THEME_PRESETS[saved] ? saved : 'blue'
  })
  const [customColor, setCustomColorState] = useState(() =>
    localStorage.getItem('cf_theme_custom') || '#3b6cf6'
  )

  const preset = useMemo(
    () => (themeKey === 'custom'
      ? { ...THEME_PRESETS.custom, primary: customColor }
      : THEME_PRESETS[themeKey]),
    [themeKey, customColor],
  )

  const setThemeKey = useCallback((key: ThemeKey) => {
    setThemeKeyState(key)
    localStorage.setItem('cf_theme', key)
  }, [])

  const setCustomColor = useCallback((color: string) => {
    setCustomColorState(color)
    setThemeKeyState('custom')
    localStorage.setItem('cf_theme_custom', color)
    localStorage.setItem('cf_theme', 'custom')
  }, [])

  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = themeKey
    root.style.setProperty('--primary', preset.primary)
    // 用主题色自动调出浅色背景，自定义颜色也能保持协调
    root.style.setProperty('--app-bg', `color-mix(in srgb, ${preset.primary} 7%, #fff)`)
    root.style.setProperty('--sidebar-bg', `color-mix(in srgb, ${preset.primary} 10%, #fff)`)
    root.style.setProperty('--primary-soft', `color-mix(in srgb, ${preset.primary} 13%, #fff)`)
  }, [themeKey, preset])

  const ctx = useMemo(
    () => ({ themeKey, setThemeKey, preset, customColor, setCustomColor }),
    [themeKey, setThemeKey, preset, customColor, setCustomColor],
  )

  return (
    <ThemeContext.Provider value={ctx}>
      <ConfigProvider
        locale={zhCN}
        theme={{
          algorithm: antdTheme.defaultAlgorithm,
          token: {
            colorPrimary: preset.primary,
            borderRadius: 10,
            fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif',
          },
          components: {
            Button: { borderRadius: 10 },
            Segmented: { borderRadius: 10 },
            Modal: { borderRadiusLG: 16 },
            Drawer: { borderRadiusLG: 16 },
          },
        }}
      >
        {children}
      </ConfigProvider>
    </ThemeContext.Provider>
  )
}

export function useAppTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useAppTheme must be used inside AppThemeProvider')
  return ctx
}