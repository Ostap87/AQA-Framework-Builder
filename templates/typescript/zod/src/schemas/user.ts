import { z } from 'zod';

/** The user resource of the API under test; the TypeScript type below is derived from it, so they cannot drift apart. */
export const UserSchema = z.object({
  id: z.union([z.number().int(), z.string()]),
  username: z.string().min(1),
  displayName: z.string().optional(),
  active: z.boolean().optional(),
});

export type User = z.infer<typeof UserSchema>;

/**
 * Checks a JSON body against a Zod schema and returns it typed. A mismatch throws an error that lists every field that
 * does not match, which fails the test with a readable message.
 */
export function parseWith<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new Error(`The response does not match the schema:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
