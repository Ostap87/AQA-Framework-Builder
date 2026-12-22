/**
 * The options whose example tests need a server or a tool in a container (plan 10f): they carry
 * `[Category("Docker")]`, the run settings of the project leave them out of `dotnet test` (`cat != Docker`) and
 * `dotnet test --filter Category=Docker` runs them.
 */
export const CS_DOCKER_TEST_OPTIONS: readonly string[] = [
  'aws-sdk', 'azure-sdk', 'google-cloud', 'minio', 'mailpit', 'ssh-net', 'opcua', 'k6', 'zap', 'toxiproxy',
];

/** The project has Docker tests: one of {@link CS_DOCKER_TEST_OPTIONS} with the example tests. */
export function csDockerTestsOf(chosen: readonly string[], examples: boolean): boolean {
  return examples && chosen.some((id) => CS_DOCKER_TEST_OPTIONS.includes(id));
}

/** The non-functional options with files in `Nonfunctional/` (NuGetAudit has none): the README names the folder. */
export const CS_NONFUNCTIONAL_FOLDER_OPTIONS: readonly string[] = [
  'axe-playwright', 'visual-comparator', 'k6', 'zap', 'toxiproxy',
];

/** The checks of the README section "Code quality" beyond dotnet format (plan 10f). */
export const CS_EXTRA_QUALITY_OPTIONS: readonly string[] = [
  'stylecop', 'roslynator', 'net-analyzers', 'nuget-audit', 'renovate', 'sonar',
];
