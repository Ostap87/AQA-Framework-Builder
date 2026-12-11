import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection, resolve, validateSelection } from '@fb/engine';
import type { Catalog, ProjectInfo, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import type { TemplateSource } from '../src/template-source.ts';

const TEMPLATES = join(import.meta.dirname, '../../../templates/java');
const META = { generatorVersion: '0.1.0' };

const project: ProjectInfo = {
  name: 'Demo Tests',
  artifactId: 'demo-tests',
  groupId: 'com.example',
  basePackage: 'com.example.demo',
  version: '0.1.0-SNAPSHOT',
  description: 'Automated tests for the demo product',
  environments: ['dev', 'stage'],
  includeExamples: true,
};

function fsSource(root: string): TemplateSource {
  return {
    list(folder) {
      const dir = join(root, folder);
      if (!existsSync(dir)) return [];
      return (readdirSync(dir, { recursive: true }) as string[])
        .filter((name) => statSync(join(dir, name)).isFile())
        .map((name) => `${folder}/${name.split(sep).join('/')}`)
        .sort();
    },
    read(path) {
      return readFileSync(join(root, path), 'utf8');
    },
  };
}

let catalog: Catalog;
let templates: TemplateSource;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(import.meta.dirname, '../../../catalog/java'));
  templates = fsSource(TEMPLATES);
});

function selectionOf(structure: 'single' | 'multi', choices: Record<string, string[]>): Selection {
  const base = defaultSelection(catalog, project);
  return { ...base, structure, choices: { ...base.choices, web: [], reports: [], ci: [], ...choices } };
}

function treeOf(structure: 'single' | 'multi', choices: Record<string, string[]>): FileTree {
  return generate(resolve(catalog, selectionOf(structure, choices)), templates, META);
}

function text(tree: FileTree, path: string): string {
  const file = tree.get(path);
  if (!file) throw new Error(`missing ${path}`);
  return String(file.content);
}

const MAIN = 'src/main/java/com/example/demo';
const TEST = 'src/test/java/com/example/demo';
const ALL = ['modbus-j2mod', 'mqtt-hivemq', 'opcua-milo', 'snmp-snmp4j', 'serial-jserialcomm', 'scpi-socket'];
const CORE = ['Device', 'DeviceException', 'Limits', 'Measurement', 'Outcome', 'TestRecord', 'TestStation'];

describe('Hardware / QAT step (plan 3h)', () => {
  it('is an optional multi-select step after Database with the six protocol options, none by default', () => {
    const steps = [...catalog.steps].sort((a, b) => a.order - b.order).map((s) => s.id);
    expect(steps.slice(9, 12)).toEqual(['db', 'hardware', 'assertions']);
    expect(catalog.steps.find((s) => s.id === 'hardware')).toMatchObject({ select: 'multi', required: false, order: 11 });
    expect(catalog.options.filter((o) => o.step === 'hardware').map((o) => o.id).sort()).toEqual([...ALL].sort());
    expect(defaultSelection(catalog, project).choices['hardware'] ?? []).toEqual([]);
    expect(validateSelection(catalog, selectionOf('single', { hardware: ALL }))).toEqual([]);
  });

  it('MQTT and OPC UA (Netty 4.2) conflict with the AWS and Google Cloud SDKs, not with the Azure SDK', () => {
    const issues = (hardware: string[], utilities: string[]) =>
      validateSelection(catalog, selectionOf('single', { hardware, utilities }));
    expect(issues(['mqtt-hivemq'], ['aws-sdk'])).not.toEqual([]);
    expect(issues(['opcua-milo'], ['google-cloud'])).not.toEqual([]);
    expect(issues(['modbus-j2mod', 'snmp-snmp4j', 'serial-jserialcomm', 'scpi-socket'], ['aws-sdk'])).toEqual([]);
    expect(issues(['mqtt-hivemq', 'opcua-milo'], ['azure-sdk'])).toEqual([]);
  });

  it('multi-module: the QAT core and clients go to framework-hardware, the procedures only to hardware-tests', () => {
    const tree = treeOf('multi', { hardware: ALL });
    const lib = `framework/framework-hardware/${MAIN}/qat`;
    for (const name of [
      ...CORE,
      'modbus/ModbusDevice', 'modbus/ModbusSimulator', 'mqtt/MqttDevice', 'mqtt/MqttSimulator',
      'opcua/OpcUaDevice', 'opcua/OpcUaSimulator', 'snmp/SnmpDevice', 'snmp/SnmpSimulator',
      'serial/SerialDevice', 'serial/SerialTransport', 'serial/JSerialCommTransport', 'serial/InMemorySerialTransport',
      'scpi/ScpiInstrument', 'scpi/ScpiSimulator',
    ]) {
      expect(tree.has(`${lib}/${name}.java`), name).toBe(true);
    }
    const tests = [...tree.keys()].filter((p) => p.includes('/tests/hardware/')).sort();
    expect(tests).toEqual(
      ['ModbusSimulatorTest', 'MqttSimulatorTest', 'OpcUaSimulatorTest', 'QatCoreTest', 'QatEvidence',
        'ScpiSimulatorTest', 'SerialSimulatorTest', 'SnmpSimulatorTest'].map((n) => `tests/hardware-tests/${TEST}/tests/hardware/${n}.java`),
    );
    expect(text(tree, 'tests/hardware-tests/pom.xml')).toContain('<artifactId>demo-tests-framework-hardware</artifactId>');
    const libPom = text(tree, 'framework/framework-hardware/pom.xml');
    for (const artifact of ['j2mod', 'hivemq-mqtt-client', 'milo-sdk-client', 'milo-sdk-server', 'snmp4j', 'jSerialComm']) {
      expect(libPom, artifact).toContain(`<artifactId>${artifact}</artifactId>`);
    }
  });

  it('single module: one module holds the library and the procedures; only the chosen protocols are generated', () => {
    const tree = treeOf('single', { hardware: ['scpi-socket'] });
    expect(tree.has(`${MAIN}/qat/TestRecord.java`)).toBe(true);
    expect(tree.has(`${MAIN}/qat/scpi/ScpiInstrument.java`)).toBe(true);
    expect(tree.has(`${TEST}/tests/hardware/ScpiSimulatorTest.java`)).toBe(true);
    expect([...tree.keys()].filter((p) => /qat\/(modbus|mqtt|opcua|snmp|serial)\//.test(p))).toEqual([]);
    // SCPI over a raw socket needs no library.
    expect(text(tree, 'pom.xml')).not.toMatch(/j2mod|hivemq|milo|snmp4j|jSerialComm/);
  });

  it('the POM excludes the second SLF4J provider of j2mod and imports the Netty BOM once with the Azure SDK', () => {
    const modbus = text(treeOf('single', { hardware: ['modbus-j2mod'] }), 'pom.xml');
    expect(modbus).toMatch(
      /<artifactId>j2mod<\/artifactId>[\s\S]*?<exclusions>\s*<exclusion>\s*<groupId>org\.slf4j<\/groupId>\s*<artifactId>slf4j-reload4j<\/artifactId>\s*<\/exclusion>\s*<\/exclusions>/,
    );
    const pom = text(treeOf('single', { hardware: ['mqtt-hivemq', 'opcua-milo'], utilities: ['azure-sdk'] }), 'pom.xml');
    expect(pom.match(/<artifactId>netty-bom<\/artifactId>/g)).toHaveLength(1);
    expect(pom).toContain('4.2.19.Final');
  });

  it('procedures attach their JSON record to Allure only when Allure is selected', () => {
    const evidence = (reports: string[]) =>
      text(treeOf('single', { hardware: ['modbus-j2mod'], reports }), `${TEST}/tests/hardware/QatEvidence.java`);
    expect(evidence([])).not.toContain('io.qameta.allure');
    expect(evidence(['allure'])).toContain('io.qameta.allure');
  });

  it('TestNG procedures use smoke groups; JUnit procedures the smoke tag', () => {
    const testng = text(treeOf('single', { runner: ['testng'], hardware: ['snmp-snmp4j'] }), `${TEST}/tests/hardware/SnmpSimulatorTest.java`);
    expect(testng).toContain('@Test(groups = "smoke"');
    expect(testng).toContain('import org.testng.annotations.Test;');
    const junit = text(treeOf('single', { hardware: ['snmp-snmp4j'] }), `${TEST}/tests/hardware/SnmpSimulatorTest.java`);
    expect(junit).toContain('@Tag("smoke")');
  });

  it('with Cucumber only the library and the evidence helper are generated, no procedures', () => {
    const tree = treeOf('single', { hardware: ['modbus-j2mod'], approach: ['cucumber'] });
    expect(tree.has(`${MAIN}/qat/modbus/ModbusDevice.java`)).toBe(true);
    expect([...tree.keys()].filter((p) => p.includes('/tests/hardware/'))).toEqual([`${TEST}/tests/hardware/QatEvidence.java`]);
  });

  it('without a hardware option nothing QAT is generated', () => {
    const tree = treeOf('multi', { api: ['rest-assured'] });
    expect([...tree.keys()].filter((p) => /qat|hardware/i.test(p))).toEqual([]);
    expect(text(tree, 'README.md')).not.toContain('## Hardware and firmware tests (QAT)');
  });

  it('README lists only the chosen protocols and how to run on the bench', () => {
    const readme = text(treeOf('multi', { hardware: ['modbus-j2mod', 'serial-jserialcomm'] }), 'README.md');
    expect(readme).toContain('## Hardware and firmware tests (QAT)');
    expect(readme).toContain('`qat.modbus`');
    expect(readme).toContain('`qat.serial`');
    expect(readme).not.toContain('`qat.mqtt`');
    expect(readme).toContain('**Running on the bench.**');
    expect(readme).toContain('dialout');
  });
});
