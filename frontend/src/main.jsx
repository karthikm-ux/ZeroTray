import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { LanguagePicker, LanguageProvider } from './i18n/index.jsx';
import './styles.css';
import './theme/theme.js';

if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js');

// index.html may already hold the pre-rendered landing page (for search engines, link previews and slow
// connections). React replaces it rather than hydrating: the visitor's language and the headline animation can
// differ from the English, motionless copy that was pre-rendered.
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <LanguageProvider>
      <LanguagePicker />
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </LanguageProvider>
  </StrictMode>,
);
