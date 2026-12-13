import { useContext, useState } from 'react';
import { usesProjectField } from '@fb/engine';
import type { I18n, Language, ProjectInfo } from '@fb/engine';
import { LangContext, useT } from '../i18n/useT.ts';
import type { UiKey } from '../i18n/ui.ts';
import type { ProjectFieldChange } from '../model/state.ts';

/** DOM id of a project field's input; the issue list links to it. */
export const fieldId = (field: keyof ProjectInfo): string => `project-${field}`;
export const fieldLabelKey = (field: keyof ProjectInfo): UiKey => `field.${field}`;

/** "dev, stage,," → ["dev", "stage"]. */
export function parseEnvironments(text: string): string[] {
  return text
    .split(',')
    .map((e) => e.trim())
    .filter((e) => e !== '');
}

type TextField = 'name' | 'artifactId' | 'groupId' | 'basePackage' | 'version' | 'description';
const TEXT_FIELDS: TextField[] = ['name', 'artifactId', 'groupId', 'basePackage', 'version', 'description'];

export interface ProjectFieldsProps {
  project: ProjectInfo;
  /** The selection's language: fields only Java uses (group ID, base package) are not shown for another language. */
  language: Language;
  /** Validation messages per field (from `PROJECT_INVALID` issues). */
  errors: Partial<Record<keyof ProjectInfo, I18n[]>>;
  onChange: (change: ProjectFieldChange) => void;
}

function FieldErrors({ field, messages }: { field: keyof ProjectInfo; messages: I18n[] | undefined }) {
  const lang = useContext(LangContext);
  if (messages === undefined || messages.length === 0) return null;
  return (
    <ul className="field-errors" id={`${fieldId(field)}-error`}>
      {messages.map((m) => (
        <li key={m.en}>{m[lang]}</li>
      ))}
    </ul>
  );
}

/** Environments are typed as text; the list in the state is the trimmed, non-empty parts. */
function EnvironmentsInput({ value, invalid, onChange }: { value: string[]; invalid: boolean; onChange: (list: string[]) => void }) {
  const [text, setText] = useState(() => value.join(', '));
  const [synced, setSynced] = useState(value);
  // The list changed from outside (import, share link): show it instead of the typed text.
  if (synced !== value) {
    setSynced(value);
    if (parseEnvironments(text).join(',') !== value.join(',')) setText(value.join(', '));
  }
  const id = fieldId('environments');
  return (
    <input
      id={id}
      type="text"
      value={text}
      aria-invalid={invalid || undefined}
      aria-describedby={invalid ? `${id}-hint ${id}-error` : `${id}-hint`}
      autoComplete="off"
      spellCheck={false}
      onChange={(event) => {
        const next = parseEnvironments(event.target.value);
        setText(event.target.value);
        setSynced(next);
        onChange(next);
      }}
    />
  );
}

/** Labelled inputs for every project field; each shows its validation errors inline. */
export function ProjectFields({ project, language, errors, onChange }: ProjectFieldsProps) {
  const t = useT();
  const invalid = (field: keyof ProjectInfo) => (errors[field]?.length ?? 0) > 0;
  return (
    <div className="project-fields">
      {TEXT_FIELDS.filter((field) => usesProjectField(language, field)).map((field) => {
        const id = fieldId(field);
        return (
          <div className="field" key={field}>
            <label htmlFor={id}>{t(fieldLabelKey(field))}</label>
            <input
              id={id}
              type="text"
              value={project[field]}
              aria-invalid={invalid(field) || undefined}
              aria-describedby={invalid(field) ? `${id}-error` : undefined}
              autoComplete="off"
              spellCheck={field === 'name' || field === 'description'}
              onChange={(event) => onChange({ field, value: event.target.value })}
            />
            <FieldErrors field={field} messages={errors[field]} />
          </div>
        );
      })}
      <div className="field">
        <label htmlFor={fieldId('environments')}>{t('field.environments')}</label>
        <EnvironmentsInput
          value={project.environments}
          invalid={invalid('environments')}
          onChange={(value) => onChange({ field: 'environments', value })}
        />
        <p className="field-hint" id={`${fieldId('environments')}-hint`}>
          {t('field.environmentsHint')}
        </p>
        <FieldErrors field="environments" messages={errors.environments} />
      </div>
      <div className="field field-check">
        <input
          id={fieldId('includeExamples')}
          type="checkbox"
          checked={project.includeExamples}
          onChange={(event) => onChange({ field: 'includeExamples', value: event.target.checked })}
        />
        <label htmlFor={fieldId('includeExamples')}>{t('field.includeExamples')}</label>
      </div>
    </div>
  );
}
