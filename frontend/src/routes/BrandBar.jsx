import { Link } from 'react-router-dom';
import { useT } from '../i18n/index.jsx';
import ThemeControls from '../theme/ThemeControls.jsx';
import './brandbar.css';

// The top row of the customer pages: the logo, and a way back to the landing page.
// named: false when the page heading already says ZeroTray.
export default function BrandBar({ named = true }) {
  const t = useT();
  return (
    <nav className="brandbar" aria-label="ZeroTray">
      <Link to="/" className="brandbar-logo" aria-label={named ? undefined : 'ZeroTray'}>
        <img src="/logo.png" alt="" width="32" height="32" />
        {named && 'ZeroTray'}
      </Link>
      <span className="brandbar-end">
        <ThemeControls className="compact" />
        <Link to="/" className="brandbar-home">
          <span aria-hidden="true">←</span> {t('common.home')}
        </Link>
      </span>
    </nav>
  );
}
