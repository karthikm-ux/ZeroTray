import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { LanguagePicker, LanguageProvider } from './i18n/index.jsx';
import CustomerScan from './routes/CustomerScan.jsx';
import CustomerStatus from './routes/CustomerStatus.jsx';
import EarlyUpload from './routes/EarlyUpload.jsx';
import Home from './routes/Home.jsx';
import Landing from './routes/Landing.jsx';
import Pickup from './routes/Pickup.jsx';
import VendorRegister from './routes/VendorRegister.jsx';
import './styles.css';

if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js');

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <LanguageProvider>
    <LanguagePicker />
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/send" element={<Home />} />
        <Route path="/vendor/register" element={<VendorRegister />} />
        <Route path="/s" element={<CustomerScan />} />
        <Route path="/c/:sid" element={<CustomerStatus />} />
        <Route path="/early" element={<EarlyUpload />} />
        <Route path="/pickup/:id" element={<Pickup />} />
      </Routes>
    </BrowserRouter>
    </LanguageProvider>
  </StrictMode>,
);
