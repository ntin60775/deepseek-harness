/**
 * Missions page, browser half: the sidebar entry and the main-panel page that
 * lists stored Missions, shows the selected Mission's design card, confirms its
 * design gate, changes the role routes, shows the executor cards with their
 * last lines, reviews each executor pass against the edge-ordered merge card,
 * opens an executor Session, creates a Mission from a title and a task
 * description, and registers the Mission row's Configure page on the Plugins
 * page while the Host serves that row's configuration.
 *
 * The Host side is an opt-in plugin and is not part of the default Remote
 * assembly, so this face mounts the generated `mission` Remote contribution
 * itself before registering anything that calls it. Both contributions share
 * one panel id and one locale namespace; all of them live in the carrier
 * fiber's scope, so disposing the face removes the entry and the page.
 */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent-preset-registry/remote'
import missionRemote from '@deepseek-ai/dsh-mission/remote'
import type { MissionConfigInput } from '@deepseek-ai/dsh-mission'
import type {} from '@deepseek-ai/dsh-api-session-controller/remote'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import { createMissionSource } from './mission-source.ts'
import { MissionIcon } from './MissionIcon.tsx'
import { MissionPage, type MissionPageInjected } from './MissionPage.tsx'
import { MissionSettings } from './MissionSettings.tsx'
import { MissionSettingsForm } from './mission-settings-form.ts'
import { de, en, es, fr, ja, NS, pt, ru, zh, type MissionPageKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Missions page and sidebar entry copy. */
    'mission.page': MissionPageKey
  }
}

/**
 * Required browser services: slot registration, dictionaries, the Remote carrier,
 * the Session namespace the route picker reads its catalog from, the preset
 * roster the configuration page validates against, the settings forms the
 * row's Configure page writes through, and the workspace navigation the
 * executor cards open a Session with.
 */
export const inject = ['slots', 'locale', 'remote', 'remote.session', 'remote.agentPresets', 'uiWorkspace', 'configForms']

const PANEL_ID = 'missions' as MainPanelId

/** `plugins.row.config` key of the Mission mode row: `<bundle package>#<row id>`. */
export const MISSION_ROW_KEY = '@deepseek-ai/dsh-mission-bundle#mission'

/**
 * Register the Missions dictionary, mount the `mission` Remote, and add the
 * page and its sidebar entry while that Remote is available.
 * @param ctx - browser context carrying the slot, locale, and Remote services.
 * @returns Resolution after the Remote contribution mounted and both entries registered.
 */
export async function apply(ctx: ClientContext): Promise<void> {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'client-ui-mission: dictionaries')
  const t = ctx.locale.bind(NS)
  const settings = new MissionSettingsForm(
    ctx.configForms.get<MissionConfigInput>('mission'),
    async () => {
      const result = await ctx.remote.agentPresets.list()
      if (!result.ok) throw result.error
      return result.value.presets.map(preset => preset.id)
    },
    (message, cause) => { ctx.logger.warn(message, cause) },
  )
  ctx.effect(() => () => { settings.dispose() }, 'client-ui-mission: settings form')
  // The row's page exists only while the Host serves the `mission` namespace,
  // which the loader does while the bundle's `mission` row is switched on.
  ctx.effect(() => ctx.configForms.whileServed(['mission'], () => ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
    name: 'plugins.row.config', key: MISSION_ROW_KEY, locale: NS, inject: () => settings.inject(),
  }, MissionSettings))), 'client-ui-mission: row configuration')
  const carrier = ctx.plugin(async (owner) => {
    await owner.remote.$mount(missionRemote)
    // The generated namespace exists only after this fiber's own mount, so the
    // page waits for it on a child scope instead of making the face depend on a
    // service it creates itself.
    owner.inject(['remote.mission'], (scope) => {
      const source = createMissionSource({
        list: () => scope.remote.mission.list(),
        create: request => scope.remote.mission.create(request),
        detail: id => scope.remote.mission.detail(id),
        confirmDesign: id => scope.remote.mission.confirmDesign(id),
        modelCatalog: () => scope.remote.session.modelCatalog(),
        setArchitectRoute: request => scope.remote.mission.setArchitectRoute(request),
        setLeadRoute: request => scope.remote.mission.setLeadRoute(request),
        acceptTicket: request => scope.remote.mission.acceptTicket(request),
        reviewPass: request => scope.remote.mission.reviewPass(request),
        executorLines: id => scope.remote.mission.executorLines(id),
        deleteMission: id => scope.remote.mission.delete(id),
      })
      scope.slots.inject('main', () => scope.slots.register({
        name: 'main',
        key: PANEL_ID,
        locale: NS,
        inject: (): MissionPageInjected => ({
          hooks: source.hooks,
          onCreate: source.create,
          onRetry: source.refresh,
          onClearFailure: source.clearFailure,
          onSelect: source.select,
          onConfirmDesign: source.confirmDesign,
          onLoadCatalog: source.loadCatalog,
          onSetArchitectRoute: source.setArchitectRoute,
          onSetLeadRoute: source.setLeadRoute,
          onAcceptTicket: source.acceptTicket,
          onReviewPass: source.reviewPass,
          onOpenSession: (session) => { scope.uiWorkspace.openSession(session) },
          onDelete: source.deleteMission,
        }),
      }, MissionPage))
      scope.slots.inject('sidebar.panellist', () => scope.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 20,
        locale: NS,
        label: () => t('panel'),
      }, MissionIcon))
    })
  })
  await carrier
}
