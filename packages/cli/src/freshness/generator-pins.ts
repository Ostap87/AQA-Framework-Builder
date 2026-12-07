import { PLUGIN_VERSIONS } from '@fb/generator';
import type { GeneratorPin } from './check.ts';

type PinSource = { groupId: string; artifactId: string } | { notOnCentral: string };

/** Where each generator constant comes from (R-P12); a new `PLUGIN_VERSIONS` key fails the type check here. */
export const GENERATOR_PIN_SOURCES: Record<keyof typeof PLUGIN_VERSIONS, PinSource> = {
  compiler: { groupId: 'org.apache.maven.plugins', artifactId: 'maven-compiler-plugin' },
  surefire: { groupId: 'org.apache.maven.plugins', artifactId: 'maven-surefire-plugin' },
  enforcer: { groupId: 'org.apache.maven.plugins', artifactId: 'maven-enforcer-plugin' },
  resources: { groupId: 'org.apache.maven.plugins', artifactId: 'maven-resources-plugin' },
  allureMaven: { groupId: 'io.qameta.allure', artifactId: 'allure-maven' },
  allureReport2: { groupId: 'io.qameta.allure', artifactId: 'allure-commandline' },
  allureReport3: { notOnCentral: 'Allure Report 3 is an npm package (allure); check https://www.npmjs.com/package/allure' },
};

export function generatorPins(): GeneratorPin[] {
  return (Object.keys(PLUGIN_VERSIONS) as (keyof typeof PLUGIN_VERSIONS)[]).sort().map((key) => ({
    key,
    version: PLUGIN_VERSIONS[key],
    ...GENERATOR_PIN_SOURCES[key],
  }));
}
