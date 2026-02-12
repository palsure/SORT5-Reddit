import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

/* ── Theme detection ──
   The Devvit webview iframe may not propagate Reddit's theme to
   prefers-color-scheme. We use multiple strategies:
   1. Check localStorage for user override
   2. Check prefers-color-scheme media query
   3. Poll for changes (iframe color-scheme may update after load)
   4. Listen for matchMedia changes
*/
function getSystemTheme(): 'light' | 'dark' {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme(theme: 'light' | 'dark') {
  document.documentElement.setAttribute('data-theme', theme);
}

// Check for stored preference first, otherwise use system
const stored = localStorage.getItem('sort5-theme') as 'light' | 'dark' | null;
applyTheme(stored ?? getSystemTheme());

// Listen for system changes
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  // Only follow system if user hasn't set a manual preference
  if (!localStorage.getItem('sort5-theme')) {
    applyTheme(getSystemTheme());
  }
});

// Poll to catch iframe color-scheme changes that don't fire events
let lastDetected = getSystemTheme();
setInterval(() => {
  const current = getSystemTheme();
  if (current !== lastDetected) {
    lastDetected = current;
    if (!localStorage.getItem('sort5-theme')) {
      applyTheme(current);
    }
  }
}, 1000);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
