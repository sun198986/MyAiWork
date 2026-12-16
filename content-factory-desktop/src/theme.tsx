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
  blue: { key: 'blue', label: '经典蓝', primary: '#2f6fed' },
  purple: { key: 'purple', label: '葡萄紫', primary: '#7c5cfc' },
  green: { key: 'green', label: '薄荷绿', primary: '#16a36a' },
  orange: { key: 'orange', label: '暖阳橙', primary: '#f97316' },
  custom: { key: 'custom', label: '自定义', primary: '#2f6fed' },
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
    localStorage.getItem('cf_theme_custom') || '#2f6fed'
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
    // 用主题色自动调出背景、浅色面和阴影，自定义颜色也能保持协调
    root.style.setProperty('--primary-2', `color-mix(in srgb, ${preset.primary} 76%, #fff)`)
    root.style.setProperty('--primary-dark', `color-mix(in srgb, ${preset.primary} 82%, #000)`)
    root.style.setProperty('--primary-ink', `color-mix(in srgb, ${preset.primary} 76%, #000)`)
    root.style.setProperty('--primary-soft', `color-mix(in srgb, ${preset.primary} 9%, #fff)`)
    root.style.setProperty('--primary-soft-2', `color-mix(in srgb, ${preset.primary} 17%, #fff)`)
    root.style.setProperty('--primary-softer', `color-mix(in srgb, ${preset.primary} 4%, #fff)`)
    root.style.setProperty('--primary-shadow', `color-mix(in srgb, ${preset.primary} 24%, transparent)`)
    root.style.setProperty('--primary-shadow-soft', `color-mix(in srgb, ${preset.primary} 9%, transparent)`)
    root.style.setProperty('--app-bg', `color-mix(in srgb, ${preset.primary} 6%, #fff)`)
    root.style.setProperty('--bg-glow', `color-mix(in srgb, ${preset.primary} 16%, #fff)`)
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
            colorText: '#1d2030',
            colorTextSecondary: '#6b7484',
            colorTextTertiary: '#8a93a6',
            colorBorder: '#e6edf7',
            colorBorderSecondary: '#eef3fa',
            colorBgContainer: '#ffffff',
            colorBgElevated: '#ffffff',
            borderRadius: 9,
            borderRadiusLG: 14,
            borderRadiusSM: 7,
            fontSize: 13,
            fontSizeSM: 12,
            fontSizeLG: 14,
            controlHeight: 32,
            controlHeightSM: 26,
            lineHeight: 1.6,
            fontFamily: '"Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Segoe UI", system-ui, sans-serif',
            boxShadowTertiary: '0 2px 8px rgba(60, 80, 120, .06)',
          },
          components: {
            Button: {
              borderRadius: 9,
              controlHeight: 32,
              fontWeight: 500,
              primaryShadow: `0 4px 12px color-mix(in srgb, ${preset.primary} 22%, transparent)`,
              defaultShadow: '0 1px 3px rgba(60, 80, 120, .05)',
            },
            Input: {
              borderRadius: 8,
              activeShadow: '0 0 0 2px rgba(47, 111, 237, .12)',
            },
            InputNumber: {
              borderRadius: 8,
              activeShadow: '0 0 0 2px rgba(47, 111, 237, .12)',
            },
            Select: {
              borderRadius: 8,
              optionSelectedBg: 'var(--primary-soft)',
            },
            Segmented: {
              borderRadius: 999,
              itemSelectedBg: '#ffffff',
              itemSelectedColor: `color-mix(in srgb, ${preset.primary} 76%, #000)`,
              itemColor: '#8a93a6',
              itemHoverColor: `color-mix(in srgb, ${preset.primary} 76%, #000)`,
              trackBg: 'rgba(255, 255, 255, .66)',
              trackPadding: 2,
            },
            Modal: {
              borderRadiusLG: 14,
            },
            Drawer: {
              borderRadiusLG: 14,
            },
            Table: {
              headerBg: '#f7f9fd',
              headerColor: '#8a93a6',
              headerSplitColor: 'transparent',
              borderColor: '#eef3fa',
              cellPaddingBlock: 10,
              cellPaddingInline: 12,
            },
            Tabs: {
              itemSelectedColor: `color-mix(in srgb, ${preset.primary} 76%, #000)`,
              inkBarColor: preset.primary,
              horizontalItemPadding: '8px 0',
            },
            Tag: {
              borderRadiusSM: 6,
            },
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