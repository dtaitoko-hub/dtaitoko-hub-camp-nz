import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App';

// The old map stored tiles in a form the new map engine can't read, so zoomed-out views stayed blank. Clear it.
if ('caches' in window) caches.delete('map-tiles').catch(() => {});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
