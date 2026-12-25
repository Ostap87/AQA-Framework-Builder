import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { CatalogLoader } from './components/CatalogLoader.tsx';
import { catalogSource } from './data/catalog-source.ts';

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element.');
createRoot(container).render(
  <StrictMode>
    <CatalogLoader source={catalogSource} />
  </StrictMode>,
);
