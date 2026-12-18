import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { LanguagePicker, LanguageProvider, useT } from './i18n/index.jsx';
import Home from './routes/Home.jsx';
import Landing from './routes/Landing.jsx';
import './styles.css';
import './theme/theme.js';

// The landing and start pages load at once; every other page downloads its own code when first opened.
const CustomerScan = lazy(() => import('./routes/CustomerScan.jsx'));
const CustomerStatus = lazy(() => import('./routes/CustomerStatus.jsx'));
const EarlyUpload = lazy(() => import('./routes/EarlyUpload.jsx'));
const Pickup = lazy(() => import('./routes/Pickup.jsx'));
const VendorRegister = lazy(() => import('./routes/VendorRegister.jsx'));
const Privacy = lazy(() => import('./routes/Legal.jsx').then((m) => ({ default: m.Privacy })));
const Terms = lazy(() => import('./routes/Legal.jsx').then((m) => ({ default: m.Terms })));

function LegalLinks() {
  const t = useT();
  return (
    <nav className="legal-links" aria-label={`${t('legal.privacyLink')} · ${t('legal.termsLink')}`}>
      <Link to="/privacy">{t('legal.privacyLink')}</Link> · <Link to="/terms">{t('legal.termsLink')}</Link>
    </nav>
  );
}

if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js');

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <LanguageProvider>
    <LanguagePicker />
    <BrowserRouter>
      <Suspense fallback={null}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/send" element={<Home />} />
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
    </BrowserRouter>
    </LanguageProvider>
  </StrictMode>,
);
