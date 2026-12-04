// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { allowAllAccess, contextMenuHook } from '@deepseek-ai/dsh-client-test-runtime'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { MissionIcon } from '../src/client/MissionIcon.tsx'

/** A runtime hook the glyph must never read; every call is a defect. */
function unused(): never {
  throw new Error('The mission icon must not read application state')
}

/**
 * Sidebar owner share with every framework hook present and inert.
 * @param size - edge the sidebar requests for the row.
 * @returns the props of one sidebar panellist glyph.
 */
function iconProps(size: number): PropsRuntime<'sidebar.panellist'> {
  return {
    size,
    active: false,
    usePanelInfo: unused,
    useSessions: unused,
    useWorkspaces: unused,
    useSessionStatus: unused,
    useSessionRetainInfo: unused,
    useResource: unused,
    useContextMenu: contextMenuHook(),
    ...allowAllAccess,
  }
}

describe('Mission icon', () => {
  it('renders the requested glyph edge as a decorative sidebar child', () => {
    const view = render(<MissionIcon {...iconProps(18)} />)
    const glyph = view.container.firstElementChild
    expect(glyph?.tagName.toLowerCase()).toBe('svg')
    expect(glyph?.getAttribute('width')).toBe('18')
    expect(glyph?.getAttribute('height')).toBe('18')
    expect(glyph?.getAttribute('aria-hidden')).toBe('true')
    expect(view.container.textContent).toBe('')
  })

  it('draws the split-surface product glyph, not another sidebar row icon', () => {
    const view = render(<MissionIcon {...iconProps(16)} />)
    expect(view.container.querySelector('svg')?.getAttribute('data-icon')).toBe('dsw-icon-split-outline-regular')
  })

  it('renders no interactive or labelled content of its own', () => {
    const view = render(<MissionIcon {...iconProps(16)} />)
    expect(view.container.querySelector('button')).toBeNull()
    expect(view.container.querySelector('[aria-label]')).toBeNull()
  })
})
