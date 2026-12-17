// Jest's TypeScript transform: Node's own type stripping (node:module stripTypeScriptTypes), the rule the rest of the
// project follows. Types become whitespace, so line and column numbers stay those of the .ts file. Files that use enum,
// namespace, parameter properties or decorators are not supported (Node rejects them).
import { stripTypeScriptTypes } from 'node:module';

export default {
  process(sourceText) {
    return { code: stripTypeScriptTypes(sourceText) };
  },
};
