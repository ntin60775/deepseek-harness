/** Shared inline title editor: Enter/blur commits, Escape cancels, IME Enter is ignored. */
import { useEffect, useRef, useState } from 'react'

interface InlineTitleEditorProps<Target> {
  target: Target
  initial: string
  label: string
  className: string | undefined
  maxLength?: number | undefined
  clamp?: ((value: string) => string) | undefined
  commit: (target: Target, value: string) => void
  cancel: () => void
}

/**
 * Render one inline title input seeded from the current title.
 * @param props - target identity, initial draft, label, styling, optional clamp, and settlement callbacks.
 * @returns the title input.
 */
export function InlineTitleEditor<Target>({
  target, initial, label, className, maxLength, clamp, commit, cancel,
}: InlineTitleEditorProps<Target>) {
  const [value, setValue] = useState(initial)
  const ref = useRef<HTMLInputElement>(null)
  const finished = useRef(false)
  useEffect(() => {
    ref.current?.focus()
    ref.current?.select()
  }, [])
  const finish = (save: boolean): void => {
    if (finished.current) return
    finished.current = true
    if (save) commit(target, value)
    else cancel()
  }
  return (
    <input
      ref={ref}
      className={className}
      value={value}
      maxLength={maxLength}
      aria-label={label}
      onClick={(event) => { event.stopPropagation() }}
      onDoubleClick={(event) => { event.stopPropagation() }}
      onChange={(event) => { setValue(clamp === undefined ? event.target.value : clamp(event.target.value)) }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return
          event.preventDefault()
          finish(true)
        } else if (event.key === 'Escape') {
          event.preventDefault()
          finish(false)
        }
      }}
      onBlur={() => { finish(true) }}
    />
  )
}
