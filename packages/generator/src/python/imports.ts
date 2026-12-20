/** Ruff's line length in the generated Python projects (`[tool.ruff] line-length` of `core/pyproject.toml.hbs`). */
export const PY_LINE_LENGTH = 120;

/**
 * `from <module> import <names>` as ruff format and Ruff's isort (I001) print it (plan 9h, QM1-1; the counterpart of
 * `fitImport` in `../render.ts`): on one line when it fits in 120 columns, otherwise one name per line in parentheses
 * with a trailing comma, even for one name (a module path grows with the artifactId). The names keep their order: the
 * templates write them sorted as isort sorts them.
 */
export function fitPythonImport(module: string, names: readonly string[]): string {
  const line = `from ${module} import ${names.join(', ')}`;
  if (line.length <= PY_LINE_LENGTH) return line;
  return [`from ${module} import (`, ...names.map((name) => `    ${name},`), ')'].join('\n');
}

/**
 * The template helper `{{pyImport py.packages.core ".infra.sauce_labs" "Response, sauce_labs_connect_options"}}`: a
 * context function (Handlebars calls it like a helper) whose arguments before the last are joined into the module and
 * whose last argument is the comma-separated names; Handlebars' options object comes last and is dropped.
 */
export function pyImportHelper(...args: unknown[]): string {
  const values = args.slice(0, -1).map(String);
  if (values.length < 2) throw new Error('pyImport needs the module (one or more parts) and the names.');
  const names = values[values.length - 1]!.split(',').map((name) => name.trim()).filter((name) => name !== '');
  return fitPythonImport(values.slice(0, -1).join(''), names);
}
