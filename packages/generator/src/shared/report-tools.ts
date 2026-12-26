import type { ResolvedProject } from '@fb/engine';

/**
 * The command-line tools the README and the GitHub Actions workflow of a Python (plan 9e) or C# (plan 10e) project run:
 * their versions are the `version` of the options that use them, so the catalog tracks them as it tracks the packages;
 * `''` when the option is not selected. The tools and the option ids are the same in both catalogs.
 */
export interface ReportTools {
  /** The TestRail CLI (PyPI `trcli`) of the testrail option. */
  trcli: string;
  /** allurectl (a GitHub release binary) of the allure-testops option. */
  allurectl: string;
  /** The SHA-256 of `allurectl_linux_amd64` of that release, which the workflow checks before it runs the binary. */
  allurectlSha256: string;
  /** Allure Report 3 (npm `allure`) of the allure3 option. */
  allure3: string;
  /** The lowest Node.js version that release supports (the `engines.node` of its npm package). */
  allure3Node: string;
}

const TOOL_OPTIONS = { trcli: 'testrail', allurectl: 'allure-testops', allure3: 'allure3' } as const;
const VERSION = /^\d+\.\d+\.\d+$/;

/**
 * The SHA-256 of `allurectl_linux_amd64` per allurectl release. The releases publish no checksum file: the value is the
 * asset `digest` of the GitHub release API, checked against a download of the asset. A new allurectl version needs its
 * entry here, or generation fails.
 */
const ALLURECTL_LINUX_AMD64_SHA256: Record<string, string> = {
  '2.24.4': 'c295d3b0a88ad9687abb3a16198eb8e9f145b92427c53c48176ade58411da848',
};

/** `engines.node` of the npm package `allure` per release (`npm view allure@<version> engines`), as the README names it. */
const ALLURE3_NODE: Record<string, string> = {
  '3.34.1': '22.18',
};

export function reportToolsOf(resolved: ResolvedProject): ReportTools {
  const versionOf = (id: string): string => {
    const found = resolved.options.find(({ option }) => option.id === id);
    if (found === undefined) return '';
    if (!VERSION.test(found.variant.version)) {
      throw new Error(`Option "${id}" has version "${found.variant.version}", not the version of its tool (x.y.z).`);
    }
    return found.variant.version;
  };
  const allurectl = versionOf(TOOL_OPTIONS.allurectl);
  const allurectlSha256 = allurectl === '' ? '' : ALLURECTL_LINUX_AMD64_SHA256[allurectl];
  if (allurectlSha256 === undefined) {
    throw new Error(`No SHA-256 of allurectl ${allurectl} (allurectl_linux_amd64) is known; add it to report-tools.ts.`);
  }
  const allure3 = versionOf(TOOL_OPTIONS.allure3);
  const allure3Node = allure3 === '' ? '' : ALLURE3_NODE[allure3];
  if (allure3Node === undefined) {
    throw new Error(`No Node.js requirement of Allure Report ${allure3} (engines.node of npm allure) is known; add it to report-tools.ts.`);
  }
  return {
    trcli: versionOf(TOOL_OPTIONS.trcli),
    allurectl,
    allurectlSha256,
    allure3,
    allure3Node,
  };
}
