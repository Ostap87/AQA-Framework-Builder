import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import type { TemplateSource } from '@fb/generator';

/** Reads templates from a directory on disk; a folder that does not exist lists as empty. */
export function fsTemplateSource(dir: string): TemplateSource {
  return {
    list(folder) {
      const base = join(dir, folder);
      if (!existsSync(base)) return [];
      return (readdirSync(base, { recursive: true }) as string[])
        .filter((name) => statSync(join(base, name)).isFile())
        .map((name) => `${folder}/${name.split(sep).join('/')}`)
        .sort();
    },
    read(path) {
      return readFileSync(join(dir, path), 'utf8');
    },
  };
}
