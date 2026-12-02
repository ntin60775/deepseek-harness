/** Decorative occupant for the Missions sidebar entry. */
import { IconGoalOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

/**
 * Render the goal glyph at the size the sidebar asks for; the sidebar owns its
 * accessible navigation label. The glyph stays the row's direct icon child, as
 * on every other panel row, so the sidebar's glyph slot centres it.
 * @param props - the sidebar's icon share: the requested edge and whether the panel is selected.
 * @returns decorative goal icon.
 */
export function MissionIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return <IconGoalOutlineRegular size={size} />
}
