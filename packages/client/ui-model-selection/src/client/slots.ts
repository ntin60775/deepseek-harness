/**
 * fork-patch: composer-model-picker — see docs/reference/fork-composer-model-picker.md
 * and inline label extension. */
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ModelSelection } from '@deepseek-ai/dsh-api-remotes/client'
import type { ModelCatalogModel, ModelProviderGroup } from '@deepseek-ai/dsh-api-settings-controller/types'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { HiddenModelRoute } from '../config.ts'
import type { ModelDirectoryState } from './directory.ts'

/** Catalog data for a model name inside the composer's existing controls. */
export interface ModelLabelOwner {
  /** Provider identity and localized display name; contains no connection configuration. */
  provider: Pick<ModelProviderGroup, 'id' | 'name'>
  /** The exact provider's model catalog entry. */
  model: ModelCatalogModel
  /** Composer chip caption or a selectable model row in the picker. */
  placement: 'trigger' | 'option'
  /** Whether this provider/model pair is the current selection. */
  selected: boolean
}

/** Data identifying a keyed contribution displayed as a detail pane of the model menu. */
export interface ModelMenuPaneRef {
  /** Registration key in conversation.input.model.pane; also marks its root button's data-model-menu-pane. */
  key: string
  /** Localized accessible name of the detail pane. */
  title: string
}

/** Selection state and feedback shared by menu option entries and detail panes. */
export interface ModelMenuControls {
  /** Whether the composer refuses changes, including while a model selection is saving. */
  locked: boolean
  /** Close the menu and focus the composer's draft editor synchronously before opening another overlay. */
  dismiss: () => void
  /** Report a failed selection through the menu owner's persistent toast. */
  reportFailure: (message: string) => void
}

/** Root-menu controls for opening plugin-owned settings panes. */
export type ModelMenuOptions = ModelMenuControls & {
  /** Key of the pane currently unfolded below the entry, or null when every pane is folded. */
  openPaneKey: string | null
  /**
   * Unfold pane.key in conversation.input.model.pane below this entry, or fold it
   * again when it is already open. The pane appears inside the same card; the
   * model list above it stays visible.
   * The root button's data-model-menu-pane must match pane.key for focus return.
   */
  openPane: (pane: ModelMenuPaneRef) => void
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface SlotMap {
    /** Session options shown in the picker's footer, each able to unfold its own pane. */
    'conversation.input.model.options': {
      kind: 'list'
      scope: 'session'
      owner: ModelMenuOptions
    }
    /**
     * Plugin-owned content unfolded below its entry in the picker's footer.
     * The pane places its own initial focus, for example with `autoFocus`; without one,
     * focus stays on the picker surfaces, where Escape folds the pane back.
     */
    'conversation.input.model.pane': {
      kind: 'keyed'
      scope: 'session'
      owner: ModelMenuControls
    }
    /**
     * Non-interactive inline model label; selection controls remain owner-managed.
     * Without a contribution, the badge follows the catalog name in both the
     * composer chip and the picker rows.
     * @example
     * return {
     *   inject: ['slots'],
     *   apply(ctx) {
     *     ctx.slots.inject('conversation.input.model.label', () => ctx.slots.register(
     *       { name: 'conversation.input.model.label' },
     *       ({ provider, model }) => React.createElement('span', { title: provider.name }, model.name),
     *     ))
     *   },
     * }
     */
    'conversation.input.model.label': {
      kind: 'single'
      scope: 'session'
      inline: true
      owner: ModelLabelOwner
    }
  }
}

/** A shortcut's request to open one Session's picker; `seq` distinguishes repeats of the same Session. */
export interface ModelPickerRequest {
  sessionId: SessionId
  seq: number
}

/** Injected business face of the composer model seat. */
export interface ModelSelectInjected {
  /** Whether this session supports Agent-bound model inspection and selection. */
  available: boolean
  /** The session's shared directory store (same instance the /model popup reads). */
  directory: SnapshotStore<ModelDirectoryState>
  /** Ensure the shared advisory catalog is loaded (errors land on the store). */
  load: () => void
  /**
   * Choose a catalog badge's provider-authored text for the active locale.
   * @param text - the badge's literal text or translations.
   * @returns the text to display.
   */
  resolveText: (text: NonNullable<ModelCatalogModel['badge']>['text']) => string
  /**
   * Select a complete provider/model/reasoning selection.
   * @param selection - model selection and optional adapter-owned effort.
   * @returns the Host outcome, or undefined when this Session cannot select a model.
   */
  select: (selection: ModelSelection) => Promise<RemoteResult<void> | undefined>
  /** Session owning this seat; scopes injected requests to the seat they target. */
  sessionId: SessionId
  /** Shortcut-owned open requests and the Host-synced hidden routes, bound as hooks by the renderer. */
  hooks: {
    pickerRequest: HostObservable<ModelPickerRequest | null>
    /** Provider/model routes omitted from the picker rows; bound as `useHiddenModels`. */
    hiddenModels: HostObservable<readonly HiddenModelRoute[] | undefined>
  }
  /**
   * Retire one consumed open request so a later remount does not reopen the picker.
   * @param seq - the request's sequence number.
   */
  clearPickerRequest: (seq: number) => void
}
