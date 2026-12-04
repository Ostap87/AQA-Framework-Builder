import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

interface Job {
  if?: string;
  permissions?: Record<string, string>;
  steps: { name?: string; if?: string; uses?: string; with?: Record<string, unknown> }[];
}
interface Workflow {
  permissions?: Record<string, string>;
  jobs: Record<string, Job>;
}

const workflow = (name: string): Workflow =>
  parse(readFileSync(new URL(`../../../.github/workflows/${name}`, import.meta.url), 'utf8')) as Workflow;

describe('pages workflow', () => {
  const pages = workflow('pages.yml');

  it('grants only contents: read at the workflow level', () => {
    expect(pages.permissions).toEqual({ contents: 'read' });
    expect(pages.jobs['build']?.permissions).toBeUndefined();
  });

  it('gives the Pages permissions to the deploy job only, and deploys only from main', () => {
    const deploy = pages.jobs['deploy'];
    expect(deploy?.permissions).toEqual({ pages: 'write', 'id-token': 'write' });
    expect(deploy?.if).toBe("github.ref == 'refs/heads/main'");
  });
});
