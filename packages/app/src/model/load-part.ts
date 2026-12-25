/** A part of the app (a script or a catalog) that did not load: a site update removed the file, or there is no connection. */
export class LoadError extends Error {
  constructor(cause: unknown) {
    super('A part of the app could not be loaded.', { cause });
    this.name = 'LoadError';
  }
}

/**
 * Runs `load`, usually an `import()`, and reports its failure as a `LoadError`, so that the message can tell it from an
 * error of the loaded code (plan w1, R-U202). Browsers word a failed `import()` differently, so the text is not read.
 */
export async function loadPart<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    throw error instanceof LoadError ? error : new LoadError(error);
  }
}
