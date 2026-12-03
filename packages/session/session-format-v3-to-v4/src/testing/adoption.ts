import { SESSION_FORMAT_VERSION, SessionId } from '@deepseek-ai/dsh-session'
import type { SessionHeader } from '@deepseek-ai/dsh-session'
import type { SessionFormatArtifact } from '@deepseek-ai/dsh-session-format'

/**
 * Convert one released logical header into the installed Session header that
 * `Session.fromRestore` requires. The artifact under test keeps its recorded
 * generation; only adoption is stamped with the installed version.
 * @param artifact - detached released artifact whose events are adopted as-is.
 * @returns the same metadata in the installed Session header representation.
 */
export function adoptedSessionHeader(artifact: SessionFormatArtifact): SessionHeader {
  const { id, createdAt, cwd, parentSession, isSeeded, origin, delegationDepth, agentPreset } = artifact.header
  return {
    version: SESSION_FORMAT_VERSION,
    id: SessionId(id),
    createdAt,
    isSeeded,
    ...(cwd === undefined ? {} : { cwd }),
    ...(parentSession === undefined ? {} : { parentSession: SessionId(parentSession) }),
    ...(origin === undefined ? {} : { origin }),
    delegationDepth,
    ...(agentPreset === undefined ? {} : { agentPreset }),
  }
}
