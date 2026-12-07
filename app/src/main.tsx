import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/caprasimo/400.css';
import '@fontsource-variable/figtree/index.css';
import './styles/base.css';
import './styles/components.css';
import './styles/layout.css';
import App from './App';
import { bootstrap } from './data/session';

bootstrap();

if (import.meta.env.DEV) {
  // Dev-only hooks for automated screenshots.
  import('./data/demoSeed').then((m) => Object.assign(window, { __pcSeed: m.seedDemo }));
  import('./data/store').then((m) => Object.assign(window, { __pcApp: m.useApp }));
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
