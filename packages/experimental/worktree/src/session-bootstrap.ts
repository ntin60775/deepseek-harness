/** Static child program that links the skill entries a fresh checkout does not carry. */

/**
 * The child receives the source and destination as literal argv. An entry the
 * destination already carries is left alone: it is either tracked by the new
 * branch or a link an earlier bootstrap made. Directory entries become
 * junctions on Windows, where plain directory links need a privilege.
 */
export const LINK_SKILLS = `
import fs from 'node:fs/promises';
import path from 'node:path';
async function main() {
  const [source, destination] = process.argv.slice(1);
  await fs.mkdir(destination, { recursive: true });
  for (const entry of await fs.readdir(source, { withFileTypes: true })) {
    const link = path.join(destination, entry.name);
    try {
      await fs.lstat(link);
      continue;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    const type = entry.isDirectory() ? (process.platform === 'win32' ? 'junction' : 'dir') : 'file';
    await fs.symlink(path.join(source, entry.name), link, type);
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
`
