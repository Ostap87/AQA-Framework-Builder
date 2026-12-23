/**
 * The solution file in the XML `.slnx` format (plan 10a, R-C14), written by the generator: `dotnet sln add` would write
 * CRLF line endings. Visual Studio 2022 17.13+, Rider and C# Dev Kit open it. The projects are grouped in the solution
 * folders `/src/` (the framework library of `multi`) and `/tests/`.
 */
import type { CsLayout } from './layout.ts';

export function buildSlnx(layout: CsLayout): string {
  const lines = ['<Solution>'];
  for (const folder of ['src', 'tests']) {
    const projects = layout.projects.filter((p) => p.dir.startsWith(`${folder}/`));
    if (projects.length === 0) continue;
    lines.push(`  <Folder Name="/${folder}/">`);
    for (const p of projects) lines.push(`    <Project Path="${p.csproj}" />`);
    lines.push('  </Folder>');
  }
  lines.push('</Solution>', '');
  return lines.join('\n');
}