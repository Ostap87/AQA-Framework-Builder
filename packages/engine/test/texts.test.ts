import { describe, expect, it } from 'vitest';
import type { Catalog, Option, ResolvedProject, Step } from '../src/index.ts';
import { applyTexts, displayProject } from '../src/index.ts';

const i18n = (s: string) => ({ en: s, uk: `${s} (uk)` });

const tool: Step = { id: 'tool', order: 0, title: i18n('Build tool'), select: 'single', required: false };
const checks: Step = {
  id: 'checks',
  order: 1,
  title: i18n('Checks'),
  learn: i18n('Checks run in the Maven build.'),
  select: 'multi',
  required: false,
  groups: [
    { id: 'build', title: i18n('Build checks (mvnw verify)') },
    { id: 'other', title: i18n('Other') },
  ],
  textsWith: { gradle: { learn: i18n('Checks run in the Gradle build.'), groups: { build: i18n('Build checks (gradlew check)') } } },
};

function option(over: Partial<Option>): Option {
  return {
    id: 'x',
    step: 'checks',
    name: 'X',
    summary: i18n('summary'),
    details: i18n('details'),
    status: 'active',
    pricing: { model: 'free' },
    license: { spdx: 'MIT' },
    depth: 'full',
    module: 'root',
    versions: [{ label: 'current', version: '1.0', artifacts: [] }],
    verifiedAt: '2026-12-12',
    sourceUrls: ['https://example.com'],
    ...over,
  };
}

const gradle = option({ id: 'gradle', step: 'tool', name: 'Gradle' });
const scanner = option({
  id: 'scanner',
  name: 'Scanner',
  group: 'build',
  summary: i18n('Scanner for Maven 5.9.0.'),
  details: i18n('Runs as mvnw verify sonar:sonar.'),
  docsUrl: 'https://example.com/maven',
  license: { spdx: 'LGPL-3.0-only', note: i18n('The Maven plugin is LGPL.') },
  pricing: { model: 'freemium', note: i18n('Free on the Maven side.') },
  constraints: [
    { type: 'warnWith', options: ['other'], reason: i18n('Maven caveat.'), textsWith: { gradle: { reason: i18n('Gradle caveat {gradlePlugin:org.scan}.') } } },
    { type: 'warnWith', options: ['third'], reason: i18n('Shared caveat.') },
  ],
  versions: [
    {
      label: 'current',
      version: '5.9.0',
      gradlePlugins: [{ id: 'org.scan', version: '7.6.0' }],
      artifacts: [{ groupId: 'org.scan', artifactId: 'scan-maven-plugin', plugin: true }, { groupId: 'g', artifactId: 'own', version: '2.0' }],
    },
    { label: 'previous', version: '5.8.0', gradlePlugins: [{ id: 'org.scan', version: '7.5.0' }], artifacts: [] },
  ],
  textsWith: {
    gradle: {
      name: 'Scanner (Gradle)',
      summary: i18n('Scanner for Gradle {gradlePlugin:org.scan}.'),
      details: i18n('Runs as ./gradlew check sonar.'),
      docsUrl: 'https://example.com/gradle',
      licenseNote: i18n('The Gradle plugin is LGPL.'),
      pricingNote: i18n('Free on the Gradle side.'),
      version: '{gradlePlugin:org.scan}',
    },
  },
});
const plain = option({ id: 'plain', name: 'Plain', group: 'other' });

const catalog: Catalog = { catalogVersion: '1', language: 'java', steps: [tool, checks], options: [gradle, scanner, plain] };

describe('applyTexts (plan 6c)', () => {
  it('returns the catalog itself when no textsWith key is selected', () => {
    expect(applyTexts(catalog, new Set(['scanner', 'plain']))).toBe(catalog);
  });

  it('shows the texts of the selected key with the Gradle plugin version, without changing the catalog', () => {
    const before = JSON.stringify(catalog);
    const display = applyTexts(catalog, new Set(['gradle', 'scanner']));
    const shown = display.options.find((o) => o.id === 'scanner')!;
    expect(shown.name).toBe('Scanner (Gradle)');
    expect(shown.summary).toEqual({ en: 'Scanner for Gradle 7.6.0.', uk: 'Scanner for Gradle 7.6.0. (uk)' });
    expect(shown.details.en).toBe('Runs as ./gradlew check sonar.');
    expect(shown.docsUrl).toBe('https://example.com/gradle');
    expect(shown.license).toEqual({ spdx: 'LGPL-3.0-only', note: i18n('The Gradle plugin is LGPL.') });
    expect(shown.pricing).toEqual({ model: 'freemium', note: i18n('Free on the Gradle side.') });
    expect(shown.constraints!.map((c) => c.reason.en)).toEqual(['Gradle caveat 7.6.0.', 'Shared caveat.']);
    expect(display.options.find((o) => o.id === 'plain')).toBe(plain);
    expect(JSON.stringify(catalog)).toBe(before);
  });

  it('shows each variant with its own plugin version and keeps the artifact versions it had', () => {
    const shown = applyTexts(catalog, new Set(['gradle'])).options.find((o) => o.id === 'scanner')!;
    expect(shown.versions.map((v) => v.version)).toEqual(['7.6.0', '7.5.0']);
    // An artifact without its own version showed the variant version; it still does.
    expect(shown.versions[0]!.artifacts).toEqual([
      { groupId: 'org.scan', artifactId: 'scan-maven-plugin', plugin: true, version: '5.9.0' },
      { groupId: 'g', artifactId: 'own', version: '2.0' },
    ]);
  });

  it('resolves the option texts against the variant the caller chose', () => {
    const shown = applyTexts(catalog, new Set(['gradle']), (o) => o.versions[1]).options.find((o) => o.id === 'scanner')!;
    expect(shown.summary.en).toBe('Scanner for Gradle 7.5.0.');
  });

  it('replaces the step learn text and group titles', () => {
    const shown = applyTexts(catalog, new Set(['gradle'])).steps.find((s) => s.id === 'checks')!;
    expect(shown.learn!.en).toBe('Checks run in the Gradle build.');
    expect(shown.groups!.map((g) => g.title.en)).toEqual(['Build checks (gradlew check)', 'Other']);
  });

  it('finds the display variant of one whose conditional artifacts were left out (R-J670)', () => {
    const [current, previous] = scanner.versions;
    const pin = { groupId: 'g', artifactId: 'pin', version: '1', managedOnly: true, ifSelected: ['absent'] };
    const option = { ...scanner, versions: [{ ...current!, artifacts: [...current!.artifacts, pin] }, previous!] };
    const options = [
      { option: gradle, variant: gradle.versions[0]!, auto: false },
      { option, variant: { ...option.versions[0]!, artifacts: current!.artifacts }, auto: false },
    ];
    const resolved = { catalog: { ...catalog, options: [gradle, option] }, options } as unknown as ResolvedProject;
    const { variant } = displayProject(resolved).options[1]!;
    expect(variant.version).toBe('7.6.0');
    expect(variant.artifacts.map((a) => a.artifactId)).toEqual(['scan-maven-plugin', 'own']);
  });

  it('maps a resolved project onto the display catalog, variant by variant', () => {
    const resolved = {
      catalog,
      options: [
        { option: gradle, variant: gradle.versions[0]!, auto: false },
        { option: scanner, variant: scanner.versions[1]!, auto: true },
      ],
    } as unknown as ResolvedProject;
    const display = displayProject(resolved);
    expect(display.catalog.options.find((o) => o.id === 'scanner')!.name).toBe('Scanner (Gradle)');
    expect(display.options[1]!.option.summary.en).toBe('Scanner for Gradle 7.5.0.');
    expect(display.options[1]!.variant.version).toBe('7.5.0');
    expect(display.options[1]!.auto).toBe(true);
    expect(displayProject({ ...resolved, options: [resolved.options[1]!] })).toEqual({ ...resolved, options: [resolved.options[1]!] });
  });
});
