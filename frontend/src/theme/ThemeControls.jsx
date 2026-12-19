// The light/dark toggle, used on the website and in the shop app (the season is set in code, in theme.js). Every copy on a page stays
// in step (theme.js announces each change), and the choice is remembered on this device.
import { useEffect, useState } from 'react';
import { useT } from '../i18n/index.jsx';
import { currentMode, currentSeason, onThemeChange, setMode } from './theme.js';
import './theme-controls.css';

export default function ThemeControls({ className = '' }) {
  const t = useT();
  // Pre-rendered with the defaults; the saved choice is read once the page is running.
  const [state, setState] = useState({ season: 'winter', mode: 'dark' });
  useEffect(() => {
    setState({ season: currentSeason(), mode: currentMode() });
    return onThemeChange(setState);
  }, []);
  const dark = state.mode === 'dark';

  return (
    <div className={`tc ${className}`}>
      <button
        type="button"
        className={`tc-mode${dark ? ' dark' : ''}`}
        aria-pressed={dark}
        aria-label={t('theme.dark')}
        title={dark ? t('theme.toLight') : t('theme.toDark')}
        onClick={(e) => setMode(dark ? 'light' : 'dark', e.currentTarget)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <g className="sun">
            <circle cx="12" cy="12" r="4.2" />
            <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" />
          </g>
          <path className="moon" d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5a8.5 8.5 0 1 0 11.1 11.1Z" />
        </svg>
      </button>
    </div>
  );
}
