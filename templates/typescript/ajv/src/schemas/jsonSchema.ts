import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv } from 'ajv';
import type { ValidateFunction } from 'ajv';

// One Ajv instance and one compiled validator per schema file; allErrors reports every mismatch, not only the first.
const ajv = new Ajv({ allErrors: true, allowUnionTypes: true });
const validators = new Map<string, ValidateFunction>();

/** The compiled validator of a JSON Schema file in src/schemas (for example `user.schema.json`). */
function validatorOf(file: string): ValidateFunction {
  let validate = validators.get(file);
  if (validate === undefined) {
    const schema: unknown = JSON.parse(readFileSync(resolve(import.meta.dirname, file), 'utf8'));
    validate = ajv.compile(schema as object);
    validators.set(file, validate);
  }
  return validate;
}

/** Fails (throws) with Ajv's list of errors when `body` does not match the JSON Schema file `file` of src/schemas. */
export function expectJsonSchema(file: string, body: unknown): void {
  const validate = validatorOf(file);
  if (!validate(body)) {
    throw new Error(`The response does not match ${file}:\n${ajv.errorsText(validate.errors, { separator: '\n' })}`);
  }
}
