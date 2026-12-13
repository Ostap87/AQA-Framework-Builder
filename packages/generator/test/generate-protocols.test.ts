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

type Choices = Record<string, string[]>;

function selectionOf(structure: 'single' | 'multi', choices: Choices, includeExamples = true): Selection {
  const base = defaultSelection(catalog, { ...project, includeExamples });
  return {
    ...base,
    structure,
    choices: { ...base.choices, web: [], api: ['rest-assured'], reports: [], ci: [], ...choices },
  };
}

function treeOf(structure: 'single' | 'multi', choices: Choices, includeExamples = true): FileTree {
  return generate(resolve(catalog, selectionOf(structure, choices, includeExamples)), templates, META);
}

function text(tree: FileTree, path: string): string {
  const file = tree.get(path);
  if (!file) throw new Error(`missing ${path}`);
  return String(file.content);
}

const MAIN = 'src/main/java/com/example/demo';
const TEST = 'src/test/java/com/example/demo';
const ALL = [
  'graphql-rest-assured',
  'soap-rest-assured',
  'grpc-java',
  'protobuf-java',
  'avro',
  'websocket-okhttp',
  'websocket-tyrus',
  'playwright-websocket',
  'kafka-clients',
  'rabbitmq',
  'hapi-fhir',
  'prowide-swift',
  'streaming-manifests',
];
const NO_UI = ALL.filter((id) => id !== 'playwright-websocket');

describe('Other protocols step (plan 3i)', () => {
  it('is an optional multi-select step between API and Database with thirteen options, none by default', () => {
    const steps = [...catalog.steps].sort((a, b) => a.order - b.order).map((s) => s.id);
    expect(steps.slice(7, 10)).toEqual(['api', 'protocols', 'db']);
    expect(catalog.steps.find((s) => s.id === 'protocols')).toMatchObject({ select: 'multi', required: false, order: 9 });
    expect(catalog.options.filter((o) => o.step === 'protocols').map((o) => o.id).sort()).toEqual([...ALL].sort());
    expect(defaultSelection(catalog, project).choices['protocols'] ?? []).toEqual([]);
    expect(validateSelection(catalog, selectionOf('single', { web: ['playwright'], protocols: ALL }))).toEqual([]);
  });

  it('GraphQL and SOAP need REST Assured, the browser WebSocket test Playwright, gRPC/Protobuf refuse Google Cloud', () => {
    const issues = (choices: Choices) => validateSelection(catalog, selectionOf('single', choices));
    expect(issues({ api: [], protocols: ['graphql-rest-assured'] })).not.toEqual([]);
    expect(issues({ api: [], protocols: ['soap-rest-assured'] })).not.toEqual([]);
    expect(issues({ protocols: ['playwright-websocket'] })).not.toEqual([]);
    expect(issues({ protocols: ['grpc-java'], utilities: ['google-cloud'] })).not.toEqual([]);
    expect(issues({ protocols: ['protobuf-java'], utilities: ['google-cloud'] })).not.toEqual([]);
    expect(issues({ protocols: ['kafka-clients', 'rabbitmq'], utilities: ['azure-sdk'] })).toEqual([]);
  });

  it('multi-module: helpers go to framework-protocols, GraphQL/SOAP to the API modules, contracts to protocols-tests', () => {
    const tree = treeOf('multi', { web: ['playwright'], protocols: ALL });
    const lib = 'framework/framework-protocols/src/main/java/com/example/demo';
    for (const name of [
      'grpc/GrpcChannels',
      'protobuf/ProtoJson',
      'avro/AvroCodec',
      'websocket/WebSocketEchoServer',
      'websocket/OkHttpWsClient',
      'websocket/TyrusWsClient',
      'messaging/KafkaClients',
      'messaging/RabbitMqClient',
      'fhir/FhirResources',
      'swift/SwiftMessages',
      'streaming/StreamingManifests',
    ]) {
      expect(tree.has(`${lib}/${name}.java`), name).toBe(true);
    }
    const api = 'framework/framework-api/src/main';
    expect(tree.has(`${api}/java/com/example/demo/api/graphql/GraphQlClient.java`)).toBe(true);
    expect(tree.has(`${api}/java/com/example/demo/api/soap/SoapClient.java`)).toBe(true);
    expect(tree.has(`${api}/resources/graphql/user.graphql`)).toBe(true);
    expect(tree.has(`${api}/resources/wsdl/calculator.wsdl`)).toBe(true);

    const tests = 'tests/protocols-tests/src/test';
    expect(tree.has(`${tests}/proto/greeter.proto`)).toBe(true);
    expect(tree.has(`${tests}/proto/order.proto`)).toBe(true);
    expect(tree.has(`${tests}/avro/order-event.avsc`)).toBe(true);
    const protocolTests = [...tree.keys()].filter((p) => p.endsWith('ProtocolTest.java')).map((p) => p.split('/')[1]);
    expect(protocolTests.sort()).toEqual([
      'api-tests',
      'api-tests',
      ...Array<string>(10).fill('protocols-tests'),
      'ui-tests',
    ]);
    expect(tree.has(`${tests}/java/com/example/demo/tests/protocols/docker/KafkaContainerTest.java`)).toBe(true);
    expect(tree.has(`${tests}/java/com/example/demo/tests/protocols/docker/RabbitMqContainerTest.java`)).toBe(true);
    expect(text(tree, 'tests/protocols-tests/pom.xml')).toContain('<artifactId>demo-tests-framework-protocols</artifactId>');
    expect(text(tree, 'tests/protocols-tests/pom.xml')).toContain('<artifactId>protobuf-maven-plugin</artifactId>');
    expect(text(tree, 'tests/protocols-tests/pom.xml')).toContain('<artifactId>avro-maven-plugin</artifactId>');
  });

  it('single module: only the chosen protocols are generated', () => {
    const tree = treeOf('single', { protocols: ['websocket-okhttp'] });
    expect(tree.has(`${MAIN}/websocket/OkHttpWsClient.java`)).toBe(true);
    expect(tree.has(`${MAIN}/websocket/WebSocketEchoServer.java`)).toBe(true);
    expect(tree.has(`${TEST}/tests/protocols/OkHttpWebSocketProtocolTest.java`)).toBe(true);
    expect([...tree.keys()].filter((p) => /grpc|protobuf|avro|messaging|graphql|soap|wsdl|Tyrus|\.proto$/.test(p))).toEqual([]);
    const pom = text(tree, 'pom.xml');
    expect(pom).toContain('<artifactId>okhttp</artifactId>');
    expect(pom).not.toMatch(/grpc|protobuf|avro|kafka|amqp-client|tyrus/);
    expect(pom).not.toContain('<id>docker</id>');
  });

  it('gRPC brings Protobuf: one protoc/runtime line, generated code excluded from SpotBugs', () => {
    const tree = treeOf('single', { protocols: ['grpc-java'], quality: ['spotbugs'] });
    const pom = text(tree, 'pom.xml');
    expect(pom).toContain('<artifactId>protobuf-java</artifactId>');
    expect(pom).toContain('<artifactId>grpc-inprocess</artifactId>');
    expect(pom).toContain('<protobuf-java.version>4.36.2</protobuf-java.version>');
    expect(tree.has('src/test/proto/greeter.proto')).toBe(true);
    expect(text(tree, 'config/spotbugs/exclude.xml')).toContain('<Class name="~.*\\.generated\\..*"/>');
    const plain = treeOf('single', { protocols: ['websocket-okhttp'], quality: ['spotbugs'] });
    expect(text(plain, 'config/spotbugs/exclude.xml')).not.toContain('generated');
  });

  it('without examples the clients and the .proto/.avsc contracts stay; examples and docker tests go', () => {
    const tree = treeOf('single', { protocols: NO_UI }, false);
    expect(tree.has(`${MAIN}/messaging/KafkaClients.java`)).toBe(true);
    expect(tree.has(`${MAIN}/api/graphql/GraphQlClient.java`)).toBe(true);
    expect(tree.has('src/test/proto/greeter.proto')).toBe(true);
    expect(tree.has('src/test/avro/order-event.avsc')).toBe(true);
    expect([...tree.keys()].filter((p) => /ProtocolTest|ContainerTest|\.graphql$|\.wsdl$/.test(p))).toEqual([]);
  });

  it('Kafka and RabbitMQ add the docker profile; their container tests are tagged docker', () => {
    const junit = treeOf('single', { protocols: ['kafka-clients', 'rabbitmq'] });
    expect(text(junit, 'pom.xml')).toContain('<id>docker</id>');
    const kafka = text(junit, `${TEST}/tests/protocols/docker/KafkaContainerTest.java`);
    expect(kafka).toContain('@Tag("docker")');
    expect(kafka).toContain('pollInSameThread()');
    expect(text(junit, `${TEST}/tests/protocols/KafkaProtocolTest.java`)).toContain('MockProducer');
    const testng = treeOf('single', { runner: ['testng'], protocols: ['rabbitmq'] });
    expect(text(testng, `${TEST}/tests/protocols/docker/RabbitMqContainerTest.java`)).toContain('groups = "docker"');
  });

  it('the Testcontainers modules of the brokers keep 2.0.5 next to the previous Testcontainers BOM', () => {
    const selection = selectionOf('single', { db: ['postgresql', 'jdbc', 'testcontainers'], protocols: ['kafka-clients'] });
    expect(validateSelection(catalog, selection)).toEqual([]);
    const tree = generate(resolve(catalog, selection, { testcontainers: 'previous' }), templates, META);
    const pom = text(tree, 'pom.xml');
    expect(pom).toContain('<testcontainers.version>1.21.4</testcontainers.version>');
    expect(pom).toContain('<testcontainers-kafka.version>2.0.5</testcontainers-kafka.version>');
  });

  it('ApiStubs gains the GraphQL and SOAP stubs only with those options', () => {
    const stubs = (protocols: string[]) => text(treeOf('single', { protocols }), `${MAIN}/core/ApiStubs.java`);
    const plain = stubs([]);
    expect(stubs(['kafka-clients'])).toBe(plain);
    expect(plain).not.toMatch(/graphql|soap/i);
    expect(stubs(['graphql-rest-assured'])).toContain('/graphql');
    expect(stubs(['soap-rest-assured'])).toContain('/soap/calculator');
  });

  it('without a protocols option nothing of the step is generated', () => {
    const tree = treeOf('multi', {});
    expect([...tree.keys()].filter((p) => /protocols|grpc|messaging|websocket|\.proto$|\.avsc$/.test(p))).toEqual([]);
    expect(text(tree, 'README.md')).not.toContain('## Other protocols and formats');
  });

  it('HAPI FHIR and Prowide SWIFT (plan 3l): offline helpers and tests, no HAPI BOM import', () => {
    const tree = treeOf('single', { protocols: ['hapi-fhir', 'prowide-swift'] });
    expect(text(tree, `${MAIN}/fhir/FhirResources.java`)).toContain('FhirContext.forR4');
    expect(text(tree, `${MAIN}/swift/SwiftMessages.java`)).toContain('MT103');
    expect(tree.has(`${TEST}/tests/protocols/FhirProtocolTest.java`)).toBe(true);
    expect(tree.has(`${TEST}/tests/protocols/SwiftProtocolTest.java`)).toBe(true);
    expect(tree.has('src/test/resources/fhir/patient-bundle.json')).toBe(true);
    const pom = text(tree, 'pom.xml');
    expect(pom).toContain('<artifactId>hapi-fhir-structures-r4</artifactId>');
    expect(pom).toContain('<artifactId>pw-swift-core</artifactId>');
    expect(pom).not.toContain('<artifactId>hapi-fhir-bom</artifactId>');
    const readme = text(tree, 'README.md');
    expect(readme).toContain('| `fhir` | HL7 FHIR R4 (HAPI FHIR) |');
    expect(readme).toContain('| `swift` | SWIFT MT (Prowide Core) |');
    expect(readme).toContain('the FHIR and SWIFT tests only parse and write messages');
    const bare = treeOf('single', { protocols: ['hapi-fhir', 'prowide-swift'] }, false);
    expect(bare.has(`${MAIN}/fhir/FhirResources.java`)).toBe(true);
    expect(bare.has('src/test/resources/fhir/patient-bundle.json')).toBe(true);
    expect([...bare.keys()].filter((p) => /ProtocolTest/.test(p))).toEqual([]);
  });

  it('Streaming manifests (plan 3m): m3u8-parser and the JDK XML parser, offline tests on sample HLS and DASH files', () => {
    const tree = treeOf('single', { protocols: ['streaming-manifests'] });
    const helper = text(tree, `${MAIN}/streaming/StreamingManifests.java`);
    expect(helper).toContain('new MultivariantPlaylistParser(ParsingMode.STRICT)');
    expect(helper).toContain('disallow-doctype-decl');
    expect(text(tree, `${TEST}/tests/protocols/StreamingProtocolTest.java`)).toContain('@Tag("smoke")');
    for (const file of ['multivariant.m3u8', 'media-720p.m3u8', 'manifest.mpd']) {
      expect(tree.has(`src/test/resources/streaming/${file}`), file).toBe(true);
    }
    expect(text(tree, 'src/test/resources/streaming/multivariant.m3u8')).toMatch(/^#EXTM3U\n/);
    const pom = text(tree, 'pom.xml');
    expect(pom).toContain('<streaming-manifests.version>0.30</streaming-manifests.version>');
    expect(pom).toMatch(/<groupId>io\.lindstrom<\/groupId>\s*<artifactId>m3u8-parser<\/artifactId>\s*<version>\$\{streaming-manifests\.version\}<\/version>/);
    expect(pom).not.toContain('<id>docker</id>');
    const readme = text(tree, 'README.md');
    expect(readme).toContain('| `streaming` | HLS and DASH manifests (m3u8-parser, JDK XML) |');
    expect(readme).toContain('the streaming tests read the sample HLS and DASH manifests');
    expect(readme).not.toContain('the FHIR and SWIFT tests');

    const testng = text(treeOf('single', { runner: ['testng'], protocols: ['streaming-manifests'] }), `${TEST}/tests/protocols/StreamingProtocolTest.java`);
    expect(testng).toContain('@Test(groups = "smoke"');
    expect(testng).toContain('import static org.testng.Assert.assertThrows;');
    const gradle = treeOf('single', { buildtool: ['gradle'], protocols: ['streaming-manifests'] });
    expect(text(gradle, 'gradle/libs.versions.toml')).toMatch(/module = "io\.lindstrom:m3u8-parser", version(\.ref)? = "(0\.30|streaming-manifests)"/);
    const bare = treeOf('single', { protocols: ['streaming-manifests'] }, false);
    expect(bare.has(`${MAIN}/streaming/StreamingManifests.java`)).toBe(true);
    expect([...bare.keys()].filter((p) => /ProtocolTest/.test(p))).toEqual([]);
  });

  it('README describes the chosen protocols and what runs in CI', () => {
    const readme = text(treeOf('single', { protocols: ['grpc-java', 'kafka-clients'] }), 'README.md');
    expect(readme).toContain('## Other protocols and formats');
    expect(readme).toContain('-Pdocker');
  });
});
