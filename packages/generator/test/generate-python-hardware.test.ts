import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { resolve } from '@fb/engine';
import type { Catalog, ResolvedProject, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { coreSelection, readCombo } from '../../../harness/combo.mjs';
import type { FileTree } from '../src/generate.ts';
import { generatePython } from '../src/python/generate-py.ts';
import { pyLayoutOf } from '../src/python/layout.ts';

// Plan 9f, stream K1: the hardware / QAT step of the Python catalog.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'python'));

let catalog: Catalog;
let defaults: Selection;
beforeAll(async () => {
  const loaded = await loadCatalogFromDir(join(ROOT, 'catalog', 'python'));
  // catalog/python offers only `single` until the coordinator enables `multi` (plan 9b).
  catalog = { ...loaded, structures: ['single', 'multi'] };
  defaults = coreSelection(readCombo(join(ROOT, 'harness', 'combos', 'py-defaults-single.json')).selection as Selection);
});

const ALL = ['modbus', 'mqtt', 'opcua', 'scpi-socket', 'serial', 'snmp'];
const select = (choices: Record<string, string[]>, extra: Partial<Selection> = {}): Selection => ({
  ...defaults,
  ...extra,
  project: { ...defaults.project, ...(extra.project ?? {}) },
  choices: { ...defaults.choices, ...choices },
});
const resolvePy = (selection: Selection): ResolvedProject => resolve(catalog, selection);
const generatePy = (selection: Selection): FileTree =>
  generatePython(resolvePy(selection), TEMPLATES, { generatorVersion: '0.1.0' });
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const PKG = 'py_defaults_single';

describe('Python hardware layout (plan 9f, K1)', () => {
  it('single: the hardware package is the framework package, and only with a hardware option', () => {
    expect(pyLayoutOf(resolvePy(select({ hardware: ['modbus'] }))).packages.hardware).toBe(PKG);
    expect(pyLayoutOf(resolvePy(defaults)).packages.hardware).toBeUndefined();
  });

  it('multi: a framework-hardware module and a hardware-tests module with their own import packages', () => {
    const layout = pyLayoutOf(resolvePy(select({ hardware: ['modbus'] }, { structure: 'multi' })));
    const hardware = layout.modules.filter((m) => m.kind === 'hardware' || m.kind === 'tests-hardware');
    expect(hardware.map((m) => [m.name, m.package, m.library, m.importRoot])).toEqual([
      ['framework-hardware', `${PKG}_hardware`, true, 'framework/framework-hardware/src'],
      ['hardware-tests', `${PKG}_hardware_tests`, false, 'tests/hardware-tests'],
    ]);
    expect(layout.packages.hardware).toBe(`${PKG}_hardware`);
    expect(layout.place(`src/${PKG}/hardware/qat/limits.py`)).toBe(
      `framework/framework-hardware/src/${PKG}_hardware/hardware/qat/limits.py`,
    );
    expect(layout.place('tests/hardware/test_modbus.py')).toBe(`tests/hardware-tests/${PKG}_hardware_tests/test_modbus.py`);
  });
});

describe('Python hardware step (plan 9f, K1)', () => {
  it('generates the QAT core, every device client and simulator, and an example test per protocol', () => {
    const tree = generatePy(select({ hardware: ALL }));
    for (const path of ['device.py', 'limits.py', 'record.py', 'evidence.py']) {
      expect(tree.has(`src/${PKG}/hardware/qat/${path}`), path).toBe(true);
    }
    for (const protocol of ['modbus', 'mqtt', 'opcua', 'scpi', 'serial', 'snmp']) {
      expect(tree.has(`tests/hardware/test_${protocol}.py`), protocol).toBe(true);
      expect([...tree.keys()].filter((p) => p.startsWith(`src/${PKG}/hardware/${protocol}/`)).length, protocol).toBeGreaterThan(1);
    }
    expect(text(tree, 'tests/hardware/test_qat_core.py')).toContain(`from ${PKG}.hardware.qat.limits import Limits`);
    expect(text(tree, '.gitignore')).toContain('test-results/');
  });

  it('without the examples: the framework code only, no hardware tests', () => {
    const tree = generatePy(select({ hardware: ALL }, { project: { ...defaults.project, includeExamples: false } }));
    expect(tree.has(`src/${PKG}/hardware/modbus/device.py`)).toBe(true);
    expect([...tree.keys()].filter((p) => p.startsWith('tests/hardware/') && p.includes('test_'))).toEqual([]);
  });

  it('multi: the hardware tests import the hardware module, its pyproject depends on the core module', () => {
    const tree = generatePy(select({ hardware: ['serial'] }, { structure: 'multi' }));
    const test = text(tree, `tests/hardware-tests/${PKG}_hardware_tests/test_serial.py`);
    expect(test).toContain(`from ${PKG}_hardware.hardware.serial.device import SerialDevice`);
    expect(text(tree, 'framework/framework-hardware/pyproject.toml')).toContain('"py-defaults-single-framework-core",');
    expect(text(tree, 'README.md')).toContain('framework-hardware/');
  });

  it('mypy: the untyped hardware libraries are allowed only with the options that use them', () => {
    const typed = (choices: Record<string, string[]>): string =>
      text(generatePy(select({ quality: ['mypy'], ...choices })), 'pyproject.toml');
    const all = typed({ hardware: ALL, reports: ['allure-pytest'] });
    expect(all).toContain('untyped_calls_exclude = [\n    "pymodbus",\n    "allure_commons",\n]');
    expect(all).toContain('module = ["pysnmp.*", "pyasn1.*"]\nignore_missing_imports = true');
    const mqtt = typed({ hardware: ['mqtt'] });
    expect(mqtt).not.toContain('untyped_calls_exclude');
    expect(mqtt).not.toContain('[[tool.mypy.overrides]]');
    // allure-pytest alone (no hardware code calls it) keeps the strict default.
    expect(typed({ reports: ['allure-pytest'] })).not.toContain('untyped_calls_exclude');
  });

  it('README: a QAT section with a row per selected protocol, and none without hardware', () => {
    const readme = text(generatePy(select({ hardware: ['opcua', 'scpi-socket'] })), 'README.md');
    expect(readme).toContain('## Hardware and firmware tests (QAT)');
    expect(readme).toContain('| `hardware.opcua` | OPC UA (asyncua) |');
    expect(readme).toContain('| `hardware.scpi` |');
    expect(readme).not.toContain('`hardware.modbus`');
    expect(readme).toContain('│   ├── hardware/          QAT core');
    expect(text(generatePy(defaults), 'README.md')).not.toContain('QAT');
  });

  it('README and .env.example without web or API tests: the hardware example and the QAT keys', () => {
    const tree = generatePy(select({ web: [], api: [], hardware: ['serial'] }));
    expect(text(tree, 'README.md')).toContain('`uv run pytest tests/hardware/test_qat_core.py`');
    expect(tree.has('tests/hardware/test_qat_core.py')).toBe(true);
    const env = text(tree, '.env.example');
    expect(env).toContain('# QAT_STATION=\n# QAT_OPERATOR=\n# QAT_RECORDS_DIR=\n');
    expect(env).toContain('read straight from the environment variables by the QAT\n# records (env.py copies');
    expect(text(generatePy(defaults), '.env.example')).not.toContain('QAT_');
  });
});
