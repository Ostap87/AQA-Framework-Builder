import { faker } from '@faker-js/faker';
import { env } from '../config/env.ts';

/** A test user as the factory creates it (a type alias, so it can be passed where a plain object is expected). */
export type TestUser = {
  /** `<runId>-user-<random>`: unique per call, and every id of one run shares the run id (easy to find and clean up). */
  id: string;
  username: string;
  displayName: string;
  email: string;
};

/** `<runId>-<entity>-<8 random characters>`: unique across the parallel worker processes of a run. */
export function uniqueId(entity: string): string {
  return `${env.runId}-${entity}-${faker.string.alphanumeric({ length: 8, casing: 'lower' })}`;
}

/**
 * A new test user with realistic random data (Faker). The e-mail address starts with the id, so it carries the run id
 * and never clashes with another user's. Pass `overrides` to fix the fields a test cares about.
 */
export function newUser(overrides: Partial<TestUser> = {}): TestUser {
  const id = uniqueId('user');
  const firstName = faker.person.firstName();
  const lastName = faker.person.lastName();
  return {
    id,
    username: faker.internet.username({ firstName, lastName }).toLowerCase(),
    displayName: `${firstName} ${lastName}`,
    email: `${id}@example.test`,
    ...overrides,
  };
}
