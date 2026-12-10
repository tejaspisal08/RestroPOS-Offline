import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from './locales/en.json'
import hi from './locales/hi.json'
import mr from './locales/mr.json'

export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिंदी' },
  { code: 'mr', label: 'मराठी' },
] as const

// `window` first: in tests (Node), even looking at localStorage prints a warning
const saved = typeof window !== 'undefined' ? window.localStorage.getItem('restropos-language') : null

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, hi: { translation: hi }, mr: { translation: mr } },
  lng: saved ?? 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
})

export function setLanguage(code: string): void {
  localStorage.setItem('restropos-language', code)
  void i18n.changeLanguage(code)
}

export default i18n
