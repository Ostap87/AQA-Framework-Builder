/**
 * Where the files of a C# project go (plan 10a, `single` only; `multi` with a framework class library comes in 10b).
 *
 * The C# name of the project is the PascalCase of its artifact id (`cs-defaults-single` → `CsDefaultsSingle`): the
 * solution file, the test project and the root namespace use it. The test project lives in `tests/<Name>.Tests/`, and
 * its `RootNamespace` is `<Name>`, so the namespace of every class follows its folder (`<Name>.Pages`,
 * `<Name>.Tests.Web`).
 */
import type { ResolvedProject } from '@fb/engine';

export interface CsLayout {
  /** The PascalCase name: the root namespace and the prefix of the solution and project names. */
  name: string;
  /** The solution file (`<Name>.slnx`). */
  solution: string;
  /** The test project's name (`<Name>.Tests`), its folder (`tests/<Name>.Tests`) and its project file. */
  testsProject: string;
  testsDir: string;
  testsCsproj: string;
}

/** `cs-defaults-single` → `CsDefaultsSingle`; a part that starts with a digit keeps it (`web-2-api` → `Web2Api`). */
export function csNameOf(artifactId: string): string {
  const name = artifactId
    .split(/[^A-Za-z0-9]+/)
    .filter((part) => part !== '')
    .map((part) => part[0]!.toUpperCase() + part.slice(1))
    .join('');
  // A namespace cannot start with a digit; the artifact id pattern already forbids it, this keeps the helper total.
  return /^[A-Za-z]/.test(name) ? name : `Project${name}`;
}

export function csLayoutOf(resolved: ResolvedProject): CsLayout {
  const name = csNameOf(resolved.project.artifactId);
  const testsProject = `${name}.Tests`;
  const testsDir = `tests/${testsProject}`;
  return { name, solution: `${name}.slnx`, testsProject, testsDir, testsCsproj: `${testsDir}/${testsProject}.csproj` };
}
