import { createContext, Fragment, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import en from './en.js';
import hi from './hi.js';
import ta from './ta.js';

// Every phrase is written in advance for each language and shipped with the site: nothing is sent anywhere to be
// translated, and the customer's document is never translated or read.
export const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'hi', name: 'हिन्दी' },
  { code: 'ta', name: 'தமிழ்' },
];
const DICTIONARIES = { en, hi, ta };
const STORAGE_KEY = 'zerotray.lang';

function startingLanguage() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (DICTIONARIES[saved]) return saved;
  } catch {
    // Storage can be blocked; fall back to the phone's language.
  }
  if (typeof navigator === 'undefined') return 'en'; // pre-rendering at build time
  for (const tag of navigator.languages ?? [navigator.language]) {
    const code = tag?.slice(0, 2).toLowerCase();
    if (DICTIONARIES[code]) return code;
  }
  return 'en';
}

let current = startingLanguage();

const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (whole, name) => (vars && name in vars ? String(vars[name]) : whole));

// For code outside React (progress steps, file errors). A missing phrase falls back to English, then to the key.
export function tr(key, vars) {
  return fill(DICTIONARIES[current][key] ?? en[key] ?? key, vars);
}

// Plural-aware page count: "1 page", "3 pages".
export const pageCount = (n) => tr(n === 1 ? 'pages.one' : 'pages.many', { n });

const LanguageContext = createContext({ lang: current, setLang: () => {} });

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(current);
  const setLang = useCallback((code) => {
    if (!DICTIONARIES[code]) return;
    current = code;
    try {
      localStorage.setItem(STORAGE_KEY, code);
    } catch {
      // The choice then lasts only for this visit.
    }
    setLangState(code);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

// Re-renders the component when the language changes.
export const useLanguage = () => useContext(LanguageContext);

export function useT() {
  const { lang } = useContext(LanguageContext);
  return useCallback((key, vars) => tr(key, vars), [lang]); // eslint-disable-line react-hooks/exhaustive-deps
}

// A phrase with React elements in it, such as a bold shop name: <T k="scan.connected" shop={<strong>…</strong>} />.
export function T({ k, ...vars }) {
  useContext(LanguageContext);
  const text = DICTIONARIES[current][k] ?? en[k] ?? k;
  return text.split(/(\{\w+\})/).map((part, i) => {
    const name = part.match(/^\{(\w+)\}$/)?.[1];
    return <Fragment key={i}>{name && name in vars ? vars[name] : part}</Fragment>;
  });
}

export function LanguagePicker() {
  const { lang, setLang } = useContext(LanguageContext);
  return (
    <nav className="lang-bar" aria-label={tr('lang.label')}>
      <select aria-label={tr('lang.label')} value={lang} onChange={(e) => setLang(e.target.value)}>
        {LANGUAGES.map(({ code, name }) => (
          <option key={code} value={code} lang={code}>
            {name}
          </option>
        ))}
      </select>
    </nav>
  );
}
