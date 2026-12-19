import { lazy, Suspense } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useT } from './i18n/index.jsx';
import Landing from './routes/Landing.jsx';
import Snowfall from './theme/Snowfall.jsx';
import ThemeControls from './theme/ThemeControls.jsx';

// Pages whose BrandBar already shows the theme controls.
const BRAND_BAR = ['/s', '/early', '/vendor/register'];

// The landing page loads at once (and is pre-rendered into index.html at build time); every other page downloads
// its own code when first opened.
const CustomerScan = lazy(() => import('./routes/CustomerScan.jsx'));
const CustomerStatus = lazy(() => import('./routes/CustomerStatus.jsx'));
const EarlyUpload = lazy(() => import('./routes/EarlyUpload.jsx'));
const Pickup = lazy(() => import('./routes/Pickup.jsx'));
const VendorRegister = lazy(() => import('./routes/VendorRegister.jsx'));
const Privacy = lazy(() => import('./routes/Legal.jsx').then((m) => ({ default: m.Privacy })));
const Terms = lazy(() => import('./routes/Legal.jsx').then((m) => ({ default: m.Terms })));

// The footer of every page. Pages other than the landing page (which has it in its navbar) also get the light and
// dark switch here.
function LegalLinks() {
  const t = useT();
  const { pathname } = useLocation();
  return (
    <nav className="legal-links" aria-label={`${t('legal.privacyLink')} · ${t('legal.termsLink')}`}>
      <Link to="/privacy">{t('legal.privacyLink')}</Link> · <Link to="/terms">{t('legal.termsLink')}</Link>
      {pathname !== '/' && !BRAND_BAR.includes(pathname) && <ThemeControls className="compact footer-tc" />}
    </nav>
  );
}

// Every page, inside whichever router the caller provides: BrowserRouter in the browser, StaticRouter when
// pre-rendering.
export default function App() {
  const { pathname } = useLocation();
  return (
    <>
      <Snowfall layer={pathname === '/' ? 'front' : 'back'} />
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<Landing />} />
          {/* The old "Print a document" page: its two choices are now the landing page's two buttons. */}
          <Route path="/send" element={<Navigate to="/s" replace />} />
          <Route path="/vendor/register" element={<VendorRegister />} />
          <Route path="/s" element={<CustomerScan />} />
          <Route path="/c/:sid" element={<CustomerStatus />} />
          <Route path="/early" element={<EarlyUpload />} />
          <Route path="/pickup/:id" element={<Pickup />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
        </Routes>
      </Suspense>
      <LegalLinks />
    </>
  );
}
