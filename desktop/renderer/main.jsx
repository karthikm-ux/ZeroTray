import { createRoot } from 'react-dom/client';
import '../../frontend/src/styles.css';
// Season and light/dark, shared with the website: applied before the first render.
import Snowfall from '../../frontend/src/theme/Snowfall.jsx';
import { onThemeChange, setMode } from '../../frontend/src/theme/theme.js';
import VendorPortal from './VendorPortal.jsx';
import './styles.css';

const settings = await window.zerotray.getSettings();
document.title = `ZeroTray ${settings.version}`;
// The window's storage is cleared when the app closes, so the shop's light/dark choice lives in the settings file.
// The season is set in code (theme.js), the same as on the website.
if (settings.mode) setMode(settings.mode);
onThemeChange(({ mode }) => window.zerotray.saveSettings({ mode }).catch(() => {}));
createRoot(document.getElementById('root')).render(
  <>
    <Snowfall layer="back" />
    <VendorPortal initialSettings={settings} />
  </>,
);
