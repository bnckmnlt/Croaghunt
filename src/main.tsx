import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {
  applyDesktopThemeToDom,
  detectSystemPrefersDark,
  loadPreferences,
  resolveDesktopTheme,
} from './types/preferences.ts';

// Synchronously apply saved or system desktop theme before first React render (CSP-safe, zero FOUC)
const initialPrefs = loadPreferences();
applyDesktopThemeToDom(
  resolveDesktopTheme(initialPrefs.themeMode, detectSystemPrefersDark())
);

createRoot(document.getElementById('root')!).render(<App />);
