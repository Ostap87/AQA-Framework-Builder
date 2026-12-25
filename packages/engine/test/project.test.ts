import { describe, expect, it } from 'vitest';
import type { ProjectInfo } from '../src/types.ts';
import { deriveArtifactId, derivePackage, usesProjectField, validateProject } from '../src/project.ts';

const valid: ProjectInfo = {
  name: 'Insurance Portal Tests',
  artifactId: 'insurance-portal-tests',
  groupId: 'com.example',
  basePackage: 'com.example.insurance',
  version: '1.0.0-SNAPSHOT',
  description: '',
  environments: ['dev', 'staging'],
  includeExamples: true,
};

const fields = (p: ProjectInfo) => validateProject(p).map((e) => e.field);

describe('deriveArtifactId', () => {
  it('kebab-cases latin names', () => {
    expect(deriveArtifactId('Insurance Portal Tests')).toBe('insurance-portal-tests');
  });
  it('transliterates Ukrainian (KMU 2010)', () => {
    expect(deriveArtifactId('Тести Порталу')).toBe('testy-portalu');
    expect(deriveArtifactId('Єнот')).toBe('yenot');
    expect(deriveArtifactId('Алушта')).toBe('alushta');
    expect(deriveArtifactId('Борщ')).toBe('borshch');
    expect(deriveArtifactId('Згорани')).toBe('zghorany');
    expect(deriveArtifactId('Гадяч')).toBe('hadiach');
    expect(deriveArtifactId('Ґанок')).toBe('ganok');
    expect(deriveArtifactId('Юрій')).toBe('yurii');
    expect(deriveArtifactId('Київ')).toBe('kyiv');
    expect(deriveArtifactId('Йосип')).toBe('yosyp');
    expect(deriveArtifactId('Мар\u02BCяна')).toBe('mariana');
    expect(deriveArtifactId("Лук'ян")).toBe('lukian');
    expect(deriveArtifactId('Мілієво')).toBe('miliievo');
    expect(deriveArtifactId('Харків Цвіт Чай Щука Жук')).toBe('kharkiv-tsvit-chai-shchuka-zhuk');
  });
  it('maps Russian-only letters instead of dropping them', () => {
    expect(deriveArtifactId('Объем экран цены')).toBe('obem-ekran-tseny');
  });
  it('strips diacritics and drops other non-ascii', () => {
    expect(deriveArtifactId('Café Münster')).toBe('cafe-munster');
    expect(deriveArtifactId('日本 tests')).toBe('tests');
  });
  it('collapses dashes and strips leading digits/dashes', () => {
    expect(deriveArtifactId('2024 class!')).toBe('class');
    expect(deriveArtifactId('  --My   __ App--  ')).toBe('my-app');
    expect(deriveArtifactId('a---b')).toBe('a-b');
  });
  it('returns empty when nothing is left', () => {
    expect(deriveArtifactId('')).toBe('');
    expect(deriveArtifactId('123 !!!')).toBe('');
  });
  it('keeps digits after the first letter and caps length at 64', () => {
    expect(deriveArtifactId('Api v2 tests')).toBe('api-v2-tests');
    const id = deriveArtifactId('a'.repeat(80));
    expect(id).toHaveLength(64);
  });
});

describe('derivePackage', () => {
  it('joins group and artifact without dashes', () => {
    expect(derivePackage('com.example', 'insurance-portal-tests')).toBe('com.example.insuranceportaltests');
  });
  it('prefixes keywords and digit-leading segments with underscore', () => {
    expect(derivePackage('com.acme', 'class')).toBe('com.acme._class');
    expect(derivePackage('com.int', 'app')).toBe('com._int.app');
    expect(derivePackage('com.acme', 'a-1')).toBe('com.acme.a1');
    expect(derivePackage('com.acme', '9x')).toBe('com.acme._9x');
    // "Co N": the artifact ID is fine, the package folder `con` could not be created on Windows.
    expect(derivePackage('com.acme', 'co-n')).toBe('com.acme._con');
    expect(derivePackage('com.acme', 'com-1')).toBe('com.acme._com1');
  });
});

describe('validateProject', () => {
  it('accepts a valid project', () => {
    expect(validateProject(valid)).toEqual([]);
  });
  it('flags invalid groupId', () => {
    expect(fields({ ...valid, groupId: 'Com.Acme' })).toEqual(['groupId']);
    expect(fields({ ...valid, groupId: 'acme' })).toEqual(['groupId']);
  });
  it('flags basePackage with a keyword segment', () => {
    expect(fields({ ...valid, basePackage: 'com.int.x' })).toEqual(['basePackage']);
    expect(fields({ ...valid, basePackage: 'com.1x' })).toEqual(['basePackage']);
    expect(fields({ ...valid, basePackage: '' })).toEqual(['basePackage']);
  });
  it('flags non-semver version and accepts SNAPSHOT', () => {
    expect(fields({ ...valid, version: '1.0' })).toEqual(['version']);
    expect(validateProject({ ...valid, version: '2.3.4' })).toEqual([]);
  });
  it('flags empty, duplicate and malformed environments', () => {
    expect(fields({ ...valid, environments: [] })).toEqual(['environments']);
    expect(fields({ ...valid, environments: ['dev', 'dev'] })).toEqual(['environments']);
    expect(fields({ ...valid, environments: ['Dev'] })).toEqual(['environments']);
  });
  it('flags bad artifactId and blank name; description may be empty', () => {
    expect(fields({ ...valid, artifactId: 'A' })).toEqual(['artifactId']);
    expect(fields({ ...valid, artifactId: '1abc' })).toEqual(['artifactId']);
    expect(fields({ ...valid, name: '   ' })).toEqual(['name']);
    expect(validateProject({ ...valid, description: '' })).toEqual([]);
  });
  it('rejects control characters that could escape a comment in a generated CI file', () => {
    expect(fields({ ...valid, name: "Shop\nnode { sh 'x' }\n//" })).toEqual(['name']);
    expect(fields({ ...valid, name: 'Shop\u2028x' })).toEqual(['name']);
    expect(fields({ ...valid, description: 'a\r\nb' })).toEqual(['description']);
    expect(fields({ ...valid, name: 'Shop – тести', description: 'UI і API' })).toEqual([]);
  });
  it('flags a non-boolean includeExamples for every language', () => {
    for (const value of [['x'], 'yes', 1, null, undefined]) {
      const p = { ...valid, includeExamples: value } as unknown as ProjectInfo;
      for (const language of ['java', 'typescript', 'python', 'csharp'] as const) {
        expect(validateProject(p, language).map((e) => e.field)).toEqual(['includeExamples']);
      }
    }
    expect(fields({ ...valid, includeExamples: false })).toEqual([]);
  });
  it('gives natural en and uk messages', () => {
    const e = validateProject({ ...valid, groupId: 'X' })[0]!;
    expect(e.message.en).toMatch(/group/i);
    expect(e.message.uk).toMatch(/[іїєа-я]/);
    expect(e.message.uk).not.toBe(e.message.en);
  });
});

describe('Java-only project fields (plan 7b)', () => {
  const javaOnly = { ...valid, groupId: 'X', basePackage: 'com.class' };

  it('TypeScript neither uses nor validates the group ID and the base package', () => {
    expect(fields(javaOnly)).toEqual(['groupId', 'basePackage']);
    expect(validateProject(javaOnly, 'java').map((e) => e.field)).toEqual(['groupId', 'basePackage']);
    expect(validateProject(javaOnly, 'typescript')).toEqual([]);
    expect(validateProject({ ...javaOnly, version: 'x' }, 'typescript').map((e) => e.field)).toEqual(['version']);
    expect(usesProjectField('typescript', 'groupId')).toBe(false);
    expect(usesProjectField('typescript', 'artifactId')).toBe(true);
    expect(usesProjectField('java', 'basePackage')).toBe(true);
  });
});
