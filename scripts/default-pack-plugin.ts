/**
 * The character pack the app ships with (Story 3.10): a plugin of the main
 * process's Vite build (vite.main.config.mts), so `npm start` and the
 * packaged app both get the same file, DEFAULT_PACK_FILE, next to main.cjs
 * in `.vite/build/`, where main/packs' default-pack.ts installs it from.
 *
 * The source is the one folder in `resources/default-pack/` (the pack
 * folder, named after the pack's id). It is zipped the way main/packs
 * exports a pack: sorted by path, with one fixed time and mode, so the same
 * sources give the same bytes. Finder's `.DS_Store` stays out.
 *
 * The app installs it once only, so a userData that has it already does not
 * take up a change of the sources: import `.vite/build/default-pack.awpet`
 * on the 角色包 page to see one.
 */
import type { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { readFiles, zipOf } from '../src/main/packs/export';
import { DEFAULT_PACK_FILE } from '../src/shared/constants';

/** What one build of the pack gives. */
export interface DefaultPackBuild {
  /** The `.awpet`. */
  readonly awpet: Buffer;
  /** The source files it was made from (for watch mode). */
  readonly watchFiles: readonly string[];
}

/**
 * Zips the pack in `resources/default-pack/` under `root`. Throws when
 * there is not exactly one folder in it.
 */
export async function buildDefaultPack(
  root: string,
): Promise<DefaultPackBuild> {
  const source = path.join(root, 'resources', 'default-pack');
  const folders = fs
    .readdirSync(source, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  const [packId] = folders;
  if (packId === undefined || folders.length > 1) {
    throw new Error(
      `resources/default-pack/ holds ${folders.length} folders; it must hold one, the pack's`,
    );
  }
  const packDir = path.join(source, packId);
  const files = readFiles(fs, packDir).filter(
    ([name]) => path.posix.basename(name) !== '.DS_Store',
  );
  return {
    awpet: await zipOf(packId, files),
    watchFiles: files.map(([name]) => path.join(packDir, ...name.split('/'))),
  };
}

/**
 * The plugin: at each build start (each rebuild too, under `npm start`) it
 * zips the pack and emits it into the main build's output folder. A failure
 * fails the build.
 */
export function defaultPackPlugin(): Plugin {
  let root = process.cwd();
  return {
    name: 'awp-default-pack',
    apply: 'build',
    configResolved(config) {
      root = config.root;
    },
    async buildStart() {
      const { awpet, watchFiles } = await buildDefaultPack(root);
      for (const file of watchFiles) {
        this.addWatchFile(file);
      }
      this.emitFile({
        type: 'asset',
        fileName: DEFAULT_PACK_FILE,
        source: awpet,
      });
    },
  };
}
