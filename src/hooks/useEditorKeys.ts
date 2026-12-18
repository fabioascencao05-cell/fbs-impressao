import { useEffect, useLayoutEffect, useRef } from 'react'

// Keep one listener while dragging and always dispatch to the current selection.
export function useEditorKeys(handler: (event: KeyboardEvent) => void) {
  const latest = useRef(handler)
  useLayoutEffect(() => { latest.current = handler }, [handler])
  useEffect(() => {
    const key = (event: KeyboardEvent) => latest.current(event)
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
}
