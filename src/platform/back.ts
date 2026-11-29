// Back button (Android) and Esc key (PC): close the top-most open layer (dialog, bill
// sheet) first; only when nothing is open does Back change the page.
import { useEffect, useRef } from 'react'
import type { Location, NavigateFunction } from 'react-router-dom'

const stack: { id: number; close: () => void }[] = []
let nextId = 0

/** Registers an open layer; returns the function that unregisters it. */
export function pushLayer(close: () => void): () => void {
  const id = nextId++
  stack.push({ id, close })
  return () => {
    const i = stack.findIndex((e) => e.id === id)
    if (i >= 0) stack.splice(i, 1)
  }
}

/** Closes the most recently opened layer. False when nothing was open. */
export function closeTopLayer(): boolean {
  const top = stack[stack.length - 1]
  if (!top) return false
  top.close()
  return true
}

export const openLayerCount = (): number => stack.length

/** While `open`, Back/Esc calls onClose (the latest one passed). */
export function useBackLayer(open: boolean, onClose: () => void): void {
  const latest = useRef(onClose)
  useEffect(() => {
    latest.current = onClose
  })
  useEffect(() => {
    if (!open) return
    return pushLayer(() => latest.current())
  }, [open])
}

/** Previous screen if the app navigated here, otherwise the home screen (no duplicate history). */
export function goBack(navigate: NavigateFunction, location: Location): void {
  if (location.key !== 'default') navigate(-1)
  else navigate('/', { replace: true })
}
