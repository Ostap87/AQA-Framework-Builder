/**
 * Read-only access to a template tree. Paths are POSIX, relative to the language template root
 * (e.g. `templates/java`), such as `core/pom/plugins.xml.hbs`.
 */
export interface TemplateSource {
  /** Every file path under `folder` (recursively), relative to the template root. */
  list(folder: string): string[];
  /** The UTF-8 content of a file, by its path relative to the template root. */
  read(path: string): string;
}
