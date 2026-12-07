import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { applyThemeToDocument, loadThemePreference, THEMES } from './lib/themes';
import { applyWallpaperToDocument, loadWallpaperConfig } from './lib/wallpaper';

const bootTheme = applyThemeToDocument(loadThemePreference());
applyWallpaperToDocument(
  loadWallpaperConfig(),
  Boolean(THEMES.find((t) => t.id === bootTheme)?.isDark)
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Ignore SW errors inside Capacitor native webview
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
