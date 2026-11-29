import { describe, expect, it } from 'vitest'
import en from './locales/en.json'
import hi from './locales/hi.json'
import mr from './locales/mr.json'

const keys = (o: object, prefix = ''): string[] =>
  Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]))

const placeholders = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort()
const get = (o: object, path: string): string => path.split('.').reduce<any>((a, k) => a?.[k], o) // eslint-disable-line @typescript-eslint/no-explicit-any

describe('translations', () => {
  const all = keys(en)
  for (const [name, locale] of [['hi', hi], ['mr', mr]] as const) {
    it(`${name} has exactly the English keys`, () => {
      expect(keys(locale).sort()).toEqual([...all].sort())
    })
    it(`${name} keeps every {{placeholder}}`, () => {
      for (const k of all) expect(placeholders(get(locale, k)), k).toEqual(placeholders(get(en, k)))
    })
  }
})
