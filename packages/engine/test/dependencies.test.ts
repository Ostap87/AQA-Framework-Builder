import { describe, expect, it } from 'vitest';
import type { VersionVariant } from '../src/types.ts';
import { directDependencies, variantDependencies } from '../src/dependencies.ts';

const variant = (v: Partial<VersionVariant>): VersionVariant => ({ version: '1.0.0', artifacts: [], ...v }) as VersionVariant;

describe('variantDependencies / directDependencies (audit P1-3)', () => {
  it('maven: tags plugins and version pins, and keys by groupId:artifactId', () => {
    const v = variant({
      artifacts: [
        { groupId: 'org.junit.jupiter', artifactId: 'junit-jupiter', version: '6.0.0', scope: 'test' },
        { groupId: 'org.apache.maven.plugins', artifactId: 'maven-surefire-plugin', version: '3.5.0', plugin: true },
        { groupId: 'io.netty', artifactId: 'netty-bom', version: '4.2.0', managedOnly: true },
      ],
    } as Partial<VersionVariant>);
    expect(variantDependencies(v, 'java').map((d) => [d.ecosystem, d.key, d.role])).toEqual([
      ['maven', 'org.junit.jupiter:junit-jupiter', 'dependency'],
      ['maven', 'org.apache.maven.plugins:maven-surefire-plugin', 'plugin'],
      ['maven', 'io.netty:netty-bom', 'pin'],
    ]);
    expect(directDependencies(v, 'java').map((d) => d.key)).toEqual(['org.junit.jupiter:junit-jupiter']);
  });

  it('npm: every package, dev packages included, is a dependency keyed by its name', () => {
    const v = variant({ packages: [{ name: '@faker-js/faker', version: '10.1.0', dev: true }, { name: 'pino', version: '10.0.0' }] } as Partial<VersionVariant>);
    expect(directDependencies(v, 'typescript').map((d) => [d.ecosystem, d.key])).toEqual([
      ['npm', '@faker-js/faker'],
      ['npm', 'pino'],
    ]);
  });

  it('pypi: keys by the PEP 503 normalized name, so Foo_Bar and foo-bar are one project', () => {
    const v = variant({ packages: [{ name: 'Allure_Pytest', version: '2.15.0', dev: true }, { name: 'zope.interface', version: '7.0' }] } as Partial<VersionVariant>);
    expect(directDependencies(v, 'python').map((d) => [d.ecosystem, d.key, d.role])).toEqual([
      ['pypi', 'allure-pytest', 'dependency'],
      ['pypi', 'zope-interface', 'dependency'],
    ]);
  });

  it('nuget: every package of the test project is a dependency keyed by its id in lower case (ids are case-insensitive)', () => {
    const v = variant({ nuget: [{ id: 'NUnit', version: '4.6.1' }, { id: 'Microsoft.Playwright.NUnit', version: '1.57.0' }] } as Partial<VersionVariant>);
    expect(directDependencies(v, 'csharp').map((d) => [d.ecosystem, d.key, d.role])).toEqual([
      ['nuget', 'nunit', 'dependency'],
      ['nuget', 'microsoft.playwright.nunit', 'dependency'],
    ]);
  });

  it('a variant without packages has no npm, PyPI or NuGet dependencies', () => {
    expect(directDependencies(variant({}), 'typescript')).toEqual([]);
    expect(directDependencies(variant({}), 'python')).toEqual([]);
    expect(directDependencies(variant({}), 'csharp')).toEqual([]);
  });
});
