import { DENIED_NUGET_DB_PACKAGES } from './nuget-db.ts';

/**
 * The NuGet packages a C# catalog never offers (plan 10a, licence policy §2.2), by exact id (NuGet ids are
 * case-insensitive), with the reason. `packages/cli/src/nuget-licence.ts` (the harness audit, `fb freshness`) denies the same ids in the resolved graph.
 */
export const DENIED_NUGET_PACKAGES: Readonly<Record<string, string>> = {
  'FluentAssertions': 'Xceed Community License, non-commercial use only (use AwesomeAssertions or Shouldly)',
  'NBomber': 'NBomber License Agreement, a commercial subscription (use k6 in Docker)',
  'NBomber.Http': 'NBomber License Agreement, a commercial subscription (use k6 in Docker)',
  'EPPlus': 'Polyform Noncommercial (use MiniExcel)',
  'ClosedXML': 'depends on SixLabors.Fonts 2.x under the Six Labors Split License (use MiniExcel)',
  'SixLabors.ImageSharp': 'Six Labors Split License (use Magick.NET)',
  'SixLabors.Fonts': 'Six Labors Split License',
  'Codeuctivity.ImageSharpCompare': 'depends on SixLabors.ImageSharp under the Six Labors Split License',
  'AutoMapper': 'a commercial licence (use Mapster)',
  'JsonSchema.Net': 'Open Source Maintenance Fee EULA (use NJsonSchema)',
  'Verify': 'Open Source Maintenance Fee EULA from 33.0.0 (use Snapshooter)',
  'Verify.NUnit': 'Open Source Maintenance Fee EULA from 33.0.0 (use Snapshooter)',
  'Verify.XunitV3': 'Open Source Maintenance Fee EULA from 33.0.0 (use Snapshooter)',
  'Verify.MSTest': 'Open Source Maintenance Fee EULA from 33.0.0 (use Snapshooter)',
  'Verify.Playwright': 'Open Source Maintenance Fee EULA from 33.0.0 (use Snapshooter)',
  'Newtonsoft.Json.Schema': 'AGPL-3.0 or a commercial licence (use NJsonSchema)',
  'Microsoft.Testing.Extensions.Retry': 'a proprietary licence (use the runner\'s [Retry])',
  'Microsoft.Testing.Extensions.CodeCoverage': 'a proprietary licence (MICROSOFT SOFTWARE LICENSE TERMS)',
  'Moq': 'the SponsorLink history (use NSubstitute)',
  'MSTest': 'the metapackage brings Microsoft.Testing.Extensions.CodeCoverage (use MSTest.TestFramework and MSTest.TestAdapter)',
  'MSTest.Sdk': 'the Microsoft.Testing.Platform profile, against the VSTest runner of the catalog (use MSTest.TestFramework and MSTest.TestAdapter)',
};

const denied = new Map(
  [...Object.entries(DENIED_NUGET_PACKAGES), ...Object.entries(DENIED_NUGET_DB_PACKAGES)].map(([id, reason]) => [id.toLowerCase(), reason]),
);

/** Why the NuGet package `id` is denied (exact id, any case), or `undefined` when it is allowed. */
export function deniedNuGetPackage(id: string): string | undefined {
  return denied.get(id.toLowerCase());
}
