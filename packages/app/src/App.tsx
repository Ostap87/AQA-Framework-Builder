import { bundledCatalog } from './data/catalog-bundle.ts';

/** Placeholder shell: lists the catalog steps until the wizard lands. */
export function App() {
  return (
    <main>
      <h1>AQA Framework Builder</h1>
      <ol>
        {bundledCatalog.steps.map((step) => (
          <li key={step.id}>{step.title.en}</li>
        ))}
      </ol>
    </main>
  );
}
