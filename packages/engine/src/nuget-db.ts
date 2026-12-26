/**
 * The NuGet packages of the C# db step a catalog never offers (plan 10d, licence policy §2.2), by exact id, with the
 * reason. Kept apart from `DENIED_NUGET_PACKAGES` so the stages that extend that list do not conflict;
 * `deniedNuGetPackage` checks both.
 */
export const DENIED_NUGET_DB_PACKAGES: Readonly<Record<string, string>> = {
  'MySql.Data': 'GPL-2.0-only WITH Universal-FOSS-exception-1.0, a copyleft licence the policy excludes (use MySqlConnector)',
  'MySql.EntityFrameworkCore': 'GPL-2.0-only WITH Universal-FOSS-exception-1.0 (the catalog offers no EF Core provider for MySQL or MariaDB)',
  'MySql.Data.EntityFrameworkCore': 'GPL-2.0 (Connector/NET licence), deprecated (the catalog offers no EF Core provider for MySQL or MariaDB)',
};
