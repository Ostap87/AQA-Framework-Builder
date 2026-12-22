/**
 * The solution file in the XML `.slnx` format (plan 10a, R-C14), written by the generator: `dotnet sln add` would write
 * CRLF line endings. Visual Studio 2022 17.13+, Rider and C# Dev Kit open it.
 */
import type { CsLayout } from './layout.ts';

export function buildSlnx(layout: CsLayout): string {
  return [
    '<Solution>',
    '  <Folder Name="/tests/">',
    `    <Project Path="${layout.testsCsproj}" />`,
    '  </Folder>',
    '</Solution>',
    '',
  ].join('\n');
}
