import Handlebars from 'handlebars';
import type { ModuleNode, OptionId, ProjectInfo } from '@fb/engine';

export interface TemplateContext {
  project: ProjectInfo;
  javaVersion: number;
  runner: string;
  /** Resolved option ids map to `true`; an absent id is falsy in `{{#if has.x}}`. */
  has: Record<OptionId, boolean>;
  module: ModuleNode;
  root: ModuleNode;
  /** Version property name (as in the root POM `<properties>`, see `versionProperties`) → version. */
  versions: Record<string, string>;
  /** `project.basePackage` with `/` separators. */
  packagePath: string;
}

const XML_ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };

/** Escapes a value for XML text or attribute content. */
export function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => XML_ENTITIES[c] ?? c);
}

const JAVA_ESCAPES: Record<string, string> = { '\\': '\\\\', '"': '\\"', '\n': '\\n', '\r': '\\r', '\t': '\\t' };

/** Escapes a value for use inside a Java string literal. */
export function escapeJava(value: string): string {
  return value.replace(/[\\"\n\r\t]/g, (c) => JAVA_ESCAPES[c] ?? c);
}

// An isolated instance so the helpers never leak into the global Handlebars object.
const hbs = Handlebars.create();
hbs.registerHelper('xml', (value: unknown) => escapeXml(String(value)));
hbs.registerHelper('java', (value: unknown) => escapeJava(String(value)));

/**
 * Renders a Handlebars template. Strict mode: a missing variable throws. No automatic escaping:
 * use the `xml` / `java` helpers where a value needs it.
 */
export function renderTemplate(source: string, ctx: TemplateContext): string {
  return hbs.compile(source, { strict: true, noEscape: true })(ctx);
}
