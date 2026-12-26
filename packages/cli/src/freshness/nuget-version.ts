/**
 * NuGet versions (plan 10i): one to four numbers, an optional SemVer 2.0.0 pre-release part and build metadata.
 * https://learn.microsoft.com/nuget/concepts/package-versioning
 */

const NUGET_VERSION = /^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

interface ParsedNugetVersion {
  numbers: [number, number, number, number];
  pre: string[];
}

function parseNugetVersion(version: string): ParsedNugetVersion | undefined {
  const m = NUGET_VERSION.exec(version.trim());
  if (m === null) return undefined;
  const n = (i: number): number => Number(m[i] ?? 0);
  return { numbers: [n(1), n(2), n(3), n(4)], pre: m[5] === undefined ? [] : m[5].toLowerCase().split('.') };
}

/**
 * The normalised version nuget.org uses in its URLs: three numbers, a fourth one only when it is not zero, no leading
 * zeros and no build metadata (`6.0.3+sha` → `6.0.3`, `4.2` → `4.2.0`). A text that is no version is returned as is.
 */
export function normalizeNugetVersion(version: string): string {
  const parsed = parseNugetVersion(version);
  if (parsed === undefined) return version;
  const [a, b, c, d] = parsed.numbers;
  const pre = NUGET_VERSION.exec(version.trim())![5];
  return `${a}.${b}.${c}${d === 0 ? '' : `.${d}`}${pre === undefined ? '' : `-${pre}`}`;
}

/** Whether `version` is a pre-release, or no NuGet version at all (never proposed). */
export function isNugetPreRelease(version: string): boolean {
  const parsed = parseNugetVersion(version);
  return parsed === undefined || parsed.pre.length > 0;
}

/** NuGet order: the four numbers, a pre-release before its release, then the pre-release identifiers without case. */
export function compareNugetVersions(a: string, b: string): number {
  const pa = parseNugetVersion(a);
  const pb = parseNugetVersion(b);
  if (pa === undefined || pb === undefined) return pa === pb ? (a < b ? -1 : a > b ? 1 : 0) : pa === undefined ? -1 : 1;
  for (let i = 0; i < 4; i++) {
    const diff = pa.numbers[i]! - pb.numbers[i]!;
    if (diff !== 0) return diff;
  }
  if (pa.pre.length === 0 || pb.pre.length === 0) return pb.pre.length - pa.pre.length;
  for (let i = 0; i < Math.max(pa.pre.length, pb.pre.length); i++) {
    const [x, y] = [pa.pre[i], pb.pre[i]];
    if (x === undefined || y === undefined) return x === undefined ? -1 : 1;
    const [nx, ny] = [/^\d+$/.test(x), /^\d+$/.test(y)];
    if (nx && ny && Number(x) !== Number(y)) return Number(x) - Number(y);
    if (nx !== ny) return nx ? -1 : 1;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

/** The lowest version of a dependency range (`[2.16.0, )`, `[1.2.3]`, `2.0.0`), the one NuGet resolves; undefined when open. */
export function rangeMinimum(range: string): string | undefined {
  const m = /^\s*(?:\[\s*([^,\]\s]+)\s*(?:\]|,)|([0-9][^,\s]*)\s*$)/.exec(range);
  const version = m?.[1] ?? m?.[2];
  return version === undefined || parseNugetVersion(version) === undefined ? undefined : normalizeNugetVersion(version);
}

/** The .NET number of a target framework moniker: `net10.0` → 10, `net8.0-windows7.0` → undefined (one platform only). */
const netNumber = (framework: string): number | undefined => {
  const m = /^(?:net|\.?NETCoreApp,?(?:Version=v)?)(\d+)\.(\d+)$/i.exec(framework);
  return m === null || Number(m[1]) < 5 ? undefined : Number(m[1]);
};

/**
 * The dependency group NuGet takes for a project of `net<major>.0`, as the frameworks of a package name them in the
 * registration (`net10.0`, `.NETCoreApp3.1`, `.NETStandard2.0`, empty for any framework); undefined when none fits.
 */
export function nearestFramework(frameworks: string[], major: number): string | undefined {
  const net = frameworks.map((f) => [f, netNumber(f)] as const).filter((e): e is readonly [string, number] => e[1] !== undefined && e[1] <= major);
  if (net.length > 0) return net.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  const newest = (pattern: RegExp): string | undefined => {
    const found = frameworks.flatMap((f) => {
      const m = pattern.exec(f);
      return m === null ? [] : [[f, `${m[1]}.${m[2] ?? 0}`] as const];
    });
    return found.length === 0 ? undefined : found.reduce((a, b) => (compareNugetVersions(b[1], a[1]) > 0 ? b : a))[0];
  };
  return (
    newest(/^\.?NETCoreApp,?(?:Version=v)?([1-3])\.?(\d+)$/i) ??
    newest(/^\.?NETStandard,?(?:Version=v)?(\d)\.?(\d+)$/i) ??
    frameworks.find((f) => f === '' || /^any$/i.test(f))
  );
}
