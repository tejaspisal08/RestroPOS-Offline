import { describe, expect, it, vi } from 'vitest'
import { closeTopLayer, goBack, openLayerCount, pushLayer } from './back'

describe('back button layers', () => {
  it('closes the newest open layer first, then reports nothing open', () => {
    const closed: string[] = []
    const removeA = pushLayer(() => closed.push('payment'))
    const removeB = pushLayer(() => closed.push('weight'))
    expect(closeTopLayer()).toBe(true)
    expect(closed).toEqual(['weight'])
    removeB() // the dialog unmounted after closing
    expect(closeTopLayer()).toBe(true)
    expect(closed).toEqual(['weight', 'payment'])
    removeA()
    expect(openLayerCount()).toBe(0)
    expect(closeTopLayer()).toBe(false)
  })

  it('a layer that closed itself is no longer on the stack', () => {
    const remove = pushLayer(() => {})
    remove()
    remove() // twice is harmless
    expect(closeTopLayer()).toBe(false)
  })
})

describe('going back a page', () => {
  it('uses history when the app navigated here, otherwise goes home without adding history', () => {
    const navigate = vi.fn()
    goBack(navigate, { key: 'abc123', pathname: '/tables/1', search: '', hash: '', state: null })
    expect(navigate).toHaveBeenLastCalledWith(-1)
    goBack(navigate, { key: 'default', pathname: '/tables/1', search: '', hash: '', state: null })
    expect(navigate).toHaveBeenLastCalledWith('/', { replace: true })
  })
})
