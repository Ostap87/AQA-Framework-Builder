import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { RESTRICTIVE_LICENCE_OPTIONS } from '../src/nuget-licence.ts';
import { registryText } from '../src/registry-text.ts';

describe('registry texts in the reports (plan 10i)', () => {
  it('stay one harmless line: no HTML comment, heading, code span or mention', () => {
    expect(registryText('Legacy; old\r\n\n# Heading @someone <!-- hidden `x`')).toBe("Legacy; old # Heading @\u200bsomeone &lt;!-- hidden 'x'");
    expect(registryText('Use A & B')).toBe('Use A &amp; B');
    expect(registryText('[update](https://a.example) ![x](https://a.example/x.png)')).toBe('&#91;update](https://a.example) !&#91;x](https://a.example/x.png)');
    expect(registryText(undefined)).toBe('');
    expect(registryText('a'.repeat(2000))).toHaveLength(500);
  });
});

describe('the options of the restrictive licences (R-C410)', () => {
  it('exist in the C# catalog: a renamed option would deny its package for good', () => {
    const options = fileURLToPath(new URL('../../../catalog/csharp/options', import.meta.url));
    const files = readdirSync(options, { recursive: true }).map((f) => String(f).replaceAll('\\', '/').split('/').pop());
    expect(existsSync(options)).toBe(true);
    for (const id of Object.values(RESTRICTIVE_LICENCE_OPTIONS)) expect(files, id).toContain(`${id}.yaml`);
  });
});
