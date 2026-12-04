import { useState } from 'react';
import { validateModuleName } from '@fb/engine';
import type { ModuleNode } from '@fb/engine';
import { useT } from '../i18n/useT.ts';
import type { UiKey } from '../i18n/ui.ts';
import type { Vars } from '../i18n/useT.ts';

/** DOM id of the module editor; the issue list links to it. */
export const MODULES_ID = 'project-modules';

export interface ModuleNameError {
  key: UiKey;
  vars?: Vars;
}

/**
 * The engine's `validateModuleName` decides whether a name is valid. Its message is English only, so
 * the UI picks a translated message for the rule that failed (checked in the engine's order).
 * `taken` holds the names of the other modules, including the root.
 */
export function moduleNameError(name: string, taken: string[]): ModuleNameError | null {
  if (validateModuleName(name) !== null) {
    if (name === '') return { key: 'modules.error.empty' };
    if (name.length > 64) return { key: 'modules.error.tooLong' };
    if (name.includes('/') || name.includes('\\') || name.includes('..')) return { key: 'modules.error.path' };
    // Only the reserved-name rule can reject a lowercase name that passes the character rule.
    const lower = name.toLowerCase();
    if (/^[a-z0-9-]+$/.test(lower) && validateModuleName(lower) !== null) {
      return { key: 'modules.error.reserved', vars: { name } };
    }
    return { key: 'modules.error.chars' };
  }
  if (taken.includes(name)) return { key: 'modules.error.duplicate', vars: { name } };
  return null;
}

/** Default module names (the rename keys) of `tree`, root excluded, in tree order. */
export function moduleKeys(tree: ModuleNode): string[] {
  return tree.children.flatMap((c) => [c.name, ...moduleKeys(c)]);
}

export interface ModuleEditorProps {
  /** The module tree with default names (no renames applied); default names are the rename keys. */
  tree: ModuleNode;
  /** The root module's name: the project's artifact ID. */
  rootName: string;
  renames: Record<string, string>;
  onRename: (from: string, to: string) => void;
}

/**
 * Renames the modules of a multi-module project (rename only; moving modules is a later plan).
 * Every typed name is stored, so an invalid one blocks Build through the project's issue list.
 * An emptied field is the exception: it stays local (the reducer would reset the name to its default
 * on every keystroke) and shows the stored name again on blur.
 */
export function ModuleEditor({ tree, rootName, renames, onRename }: ModuleEditorProps) {
  const t = useT();
  const [empty, setEmpty] = useState<string | null>(null);
  const keys = moduleKeys(tree);
  const stored = (key: string) => renames[key] ?? key;
  const taken = (key: string) => [rootName, ...keys.filter((k) => k !== key).map(stored)];

  const renderNode = (node: ModuleNode) => {
    const key = node.name;
    const value = empty === key ? '' : stored(key);
    const error = moduleNameError(value, taken(key));
    const id = `module-${key}`;
    return (
      <li key={key}>
        <div className="field module-field">
          <label htmlFor={id}>{key}</label>
          <input
            id={id}
            type="text"
            value={value}
            aria-invalid={error !== null || undefined}
            aria-describedby={error !== null ? `${id}-error` : undefined}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              const next = event.target.value;
              setEmpty(next === '' ? key : null);
              if (next !== '') onRename(key, next);
            }}
            onBlur={() => setEmpty(null)}
          />
          {error !== null && (
            <p className="field-errors" id={`${id}-error`}>
              {t(error.key, error.vars)}
            </p>
          )}
        </div>
        {node.children.length > 0 && <ul>{node.children.map(renderNode)}</ul>}
      </li>
    );
  };

  return (
    <>
      <p className="field-hint">{t('modules.hint')}</p>
      <ul className="module-tree">
        <li>
          <span className="module-root">{t('modules.root', { name: rootName })}</span>
          <ul>{tree.children.map(renderNode)}</ul>
        </li>
      </ul>
    </>
  );
}
