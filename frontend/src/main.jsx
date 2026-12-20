import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import CustomerScan from './routes/CustomerScan.jsx';
import CustomerStatus from './routes/CustomerStatus.jsx';
import EarlyUpload from './routes/EarlyUpload.jsx';
import Home from './routes/Home.jsx';
import Pickup from './routes/Pickup.jsx';
import './styles.css';

if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js');

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/s" element={<CustomerScan />} />
        <Route path="/c/:sid" element={<CustomerStatus />} />
        <Route path="/early" element={<EarlyUpload />} />
        <Route path="/pickup/:id" element={<Pickup />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
