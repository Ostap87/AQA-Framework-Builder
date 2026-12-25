import { describe, expect, it } from 'vitest';
import { isReservedWindowsName } from '../src/windows-names.ts';
import { deriveArtifactId, validateProject } from '../src/project.ts';
import type { ProjectInfo } from '../src/types.ts';

const valid: ProjectInfo = {
  name: 'Demo', artifactId: 'demo-tests', groupId: 'com.example', basePackage: 'com.example.demo', version: '1.0.0',
  description: '', environments: ['dev'], includeExamples: true,
};

describe('isReservedWindowsName', () => {
  it('knows the device names in any case, with an extension, with trailing dots and spaces', () => {
    for (const name of ['con', 'PRN', 'Aux', 'nul', 'com1', 'COM9', 'lpt1', 'Lpt9', 'nul.txt', 'CON.tar.gz', 'con .txt', ' nul ', 'nul.', 'com¹', 'LPT³.log', 'conin$', 'CONOUT$']) {
      expect(isReservedWindowsName(name), name).toBe(true);
    }
  });

  it('accepts names that only contain or resemble one', () => {
    for (const name of ['console', 'nul-tests', 'my.nul', 'com', 'com0', 'com10', 'lpt', 'auxiliary', 'con tests', '']) {
      expect(isReservedWindowsName(name), name).toBe(false);
    }
  });
});

describe('validateProject and the reserved Windows names', () => {
  const errors = (over: Partial<ProjectInfo>, language: 'java' | 'typescript' | 'python' | 'csharp' = 'java') =>
    validateProject({ ...valid, ...over }, language);

  it('rejects a reserved artifact ID for every language, naming the word and the way out in both languages', () => {
    for (const language of ['java', 'typescript', 'python', 'csharp'] as const) {
      const [error, ...rest] = errors({ artifactId: 'nul' }, language);
      expect(rest).toEqual([]);
      expect(error?.field).toBe('artifactId');
      expect(error?.message.en).toBe('Artifact ID "nul" is a reserved device name on Windows, so the project folder could not be created there. Choose another one, for example nul-tests.');
      expect(error?.message.uk).toMatch(/^Artifact ID "nul" — зарезервоване ім’я пристрою у Windows.*наприклад nul-tests\.$/);
    }
  });

  it('rejects a reserved project name with an extension or in another case', () => {
    for (const name of ['NUL', 'con.txt', 'Com1', 'Lpt9.tests']) expect(errors({ name }).map((e) => e.field), name).toEqual(['name']);
    expect(errors({ name: 'Console tests' })).toEqual([]);
  });

  it('rejects the artifact ID the wizard derives from a reserved name', () => {
    expect(errors({ name: 'Nul', artifactId: deriveArtifactId('Nul') }).map((e) => e.field)).toEqual(['name', 'artifactId']);
  });

  it('rejects a reserved environment and a reserved package segment, which become a file and a folder', () => {
    expect(errors({ environments: ['dev', 'aux'] }).map((e) => e.field)).toEqual(['environments']);
    expect(errors({ basePackage: 'com.example.con' }).map((e) => e.field)).toEqual(['basePackage']);
    expect(errors({ basePackage: 'com.example.con' }, 'typescript')).toEqual([]);
  });
});
