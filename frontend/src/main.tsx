import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Cleanly redirect any stray or unknown path (e.g., /%20i) back to the polished app root '/'
if (typeof window !== 'undefined' && window.location.pathname !== '/') {
  window.history.replaceState({}, '', '/');
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
