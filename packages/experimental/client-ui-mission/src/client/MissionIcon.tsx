/** Decorative occupant for the Missions sidebar entry. */
import { IconSplitOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

/**
 * Render the split-surface glyph at the size the sidebar asks for: one surface
 * divided into the panels a Mission lays its applications out in. The sidebar
 * owns the accessible navigation label; the glyph stays the row's direct icon
 * child, as on every other panel row, so the sidebar's glyph slot centres it.
 * @param props - the sidebar's icon share: the requested edge and whether the panel is selected.
 * @returns decorative split-surface icon.
 */
export function MissionIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return <IconSplitOutlineRegular size={size} />
}
