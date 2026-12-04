import { createContext } from 'react'

export const dashboardThemes = ['Navy', 'Graphite', 'Plum', 'Evergreen'] as const
export type DashboardTheme = typeof dashboardThemes[number]

const themeKey = 'soly:color-theme'
const defaultTheme: DashboardTheme = 'Navy'

export const DashboardThemeContext = createContext<DashboardTheme>(defaultTheme)

export function readDashboardTheme(): DashboardTheme {
  try {
    const saved = window.localStorage.getItem(themeKey)
    return dashboardThemes.find(theme => theme === saved) ?? defaultTheme
  } catch {
    return defaultTheme
  }
}

export function saveDashboardTheme(theme: DashboardTheme) {
  try {
    window.localStorage.setItem(themeKey, theme)
  } catch {
    // The current dashboard can still use the theme when storage is disabled.
  }
}
