/**
 * Experimental packages a shipped bundle names in a `disabled: true` row. The
 * row states a deployment point without loading anything: the package is
 * installed with the bundle and a profile's later patch layer enables it with
 * configuration only that deployment knows. Both isolation checks admit exactly
 * these packages from exactly the bundle that names them, so a dormant row
 * cannot widen into a runtime requirement.
 */
import { globSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { loadOverlayPatches } from '../packages/boot/app-boot/src/index.ts'
import { bundlePatchPaths } from '../packages/boot/app-boot/src/profile.ts'
import type { DshBundleManifest } from '../packages/util/package-manifest/src/types.ts'
import { isExperimentalPackageName } from './experimental-package-policy.ts'

/** One manifest as the checks read it. */
interface BundleManifest {
  readonly name?: string
  readonly dsh?: { readonly bundle?: DshBundleManifest }
}

/** One Loader entry as the patch files declare it. */
interface PatchEntry {
  readonly name?: unknown
  readonly disabled?: unknown
  readonly insert?: readonly PatchEntry[]
}

/**
 * Collect the experimental packages shipped bundles declare dormant.
 * @param root - repository root.
 * @returns package name to the bundle manifest that declares its disabled row.
 */
export function dormantExperimentalRows(root: string): ReadonlyMap<string, string> {
  const dormant = new Map<string, string>()
  for (const manifestPath of globSync('packages/bundle/*/package.json', { cwd: root }).sort()) {
    const manifest = JSON.parse(readFileSync(resolve(root, manifestPath), 'utf8')) as BundleManifest
    const bundle = manifest.dsh?.bundle
    if (manifest.name === undefined || bundle === undefined) continue
    const bundleDir = resolve(root, manifestPath.replace(/\/package\.json$/, ''))
    for (const file of bundlePatchPaths(bundleDir, bundle)) {
      for (const layer of loadOverlayPatches('dormant-experimental-rows', file)) {
        collect(layer, manifest.name, dormant)
      }
    }
  }
  return dormant
}

/**
 * Walk one patch layer for disabled experimental rows.
 * @param entry - entry or insert list to walk.
 * @param owner - bundle manifest that declares the row.
 * @param dormant - destination map.
 */
function collect(entry: unknown, owner: string, dormant: Map<string, string>): void {
  if (Array.isArray(entry)) {
    for (const child of entry) collect(child, owner, dormant)
    return
  }
  if (typeof entry !== 'object' || entry === null) return
  const row = entry as PatchEntry
  if (typeof row.name === 'string' && row.name.startsWith('@') && row.disabled === true
    && isExperimentalPackageName(row.name)) {
    dormant.set(row.name, owner)
  }
  if (Array.isArray(row.insert)) collect(row.insert, owner, dormant)
}
