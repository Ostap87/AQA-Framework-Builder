import { test } from '@playwright/test';
import type { TestRecord } from './testRecord.ts';

/**
 * Finishes a record, stores it as JSON evidence (attached to the Playwright report) and fails the test when the record
 * failed, listing every failed measurement. Returns the path of the JSON file.
 */
export async function finishAndAssert(record: TestRecord): Promise<string> {
  const file = await store(record.finish());
  record.assertPassed();
  return file;
}

/** Writes the record to `test-results/qat-records/` and attaches the file to the test in the report. */
export async function store(record: TestRecord): Promise<string> {
  const file = await record.write();
  await test.info().attach(`QAT record ${record.procedure}`, { path: file, contentType: 'application/json' });
  return file;
}
