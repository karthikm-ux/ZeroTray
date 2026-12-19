// Build-time only (scripts/prerender.mjs): the landing page as HTML, in English, for index.html.
import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router';
import App from './App.jsx';
import { LanguagePicker, LanguageProvider } from './i18n/index.jsx';

export function render() {
  return renderToString(
    <StrictMode>
      <LanguageProvider>
        <LanguagePicker />
        <StaticRouter location="/">
          <App />
        </StaticRouter>
      </LanguageProvider>
    </StrictMode>,
  );
}
