/**
 * `global.json` of a C# project (plan 10a, 5.1): the SDK feature band of the `build` option with `rollForward`
 * `latestFeature` (any newer patch or feature band of the same major) and no previews, and `test.runner` `VSTest`, the
 * `dotnet test` mode the project is written for (the SDK validates the key, so the mode is pinned explicitly).
 */
export function buildGlobalJson(runtimeVersion: number): string {
  const json = {
    sdk: { version: `${runtimeVersion}.0.100`, rollForward: 'latestFeature', allowPrerelease: false },
    test: { runner: 'VSTest' },
  };
  return `${JSON.stringify(json, null, 2)}\n`;
}
