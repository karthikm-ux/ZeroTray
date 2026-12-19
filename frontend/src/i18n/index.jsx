import { createContext, Fragment, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import en from './en.js';

// Every phrase is written in advance for each language and shipped with the site: nothing is sent anywhere to be
// translated, and the customer's document is never translated or read.
//
// English and India's ten most spoken languages, each named in its own script, in order of native speakers. English is
// built in; every other language downloads only when it is chosen. A phrase missing from a language shows in English.
// glyph: a letter of the language's script, shown large in the picker.
export const LANGUAGES = [
  { code: 'en', name: 'English', en: 'English', glyph: 'A' },
  { code: 'hi', name: 'हिन्दी', en: 'Hindi', glyph: 'अ' },
  { code: 'bn', name: 'বাংলা', en: 'Bengali', glyph: 'অ' },
  { code: 'mr', name: 'मराठी', en: 'Marathi', glyph: 'ळ' },
  { code: 'te', name: 'తెలుగు', en: 'Telugu', glyph: 'తె' },
  { code: 'ta', name: 'தமிழ்', en: 'Tamil', glyph: 'த' },
  { code: 'gu', name: 'ગુજરાતી', en: 'Gujarati', glyph: 'ગ' },
  { code: 'ur', name: 'اردو', en: 'Urdu', glyph: 'ا' },
  { code: 'kn', name: 'ಕನ್ನಡ', en: 'Kannada', glyph: 'ಕ' },
  { code: 'or', name: 'ଓଡ଼ିଆ', en: 'Odia', glyph: 'ଓ' },
  { code: 'ml', name: 'മലയാളം', en: 'Malayalam', glyph: 'മ' },
];
// Written right to left.
const RTL = new Set(['ur']);
// Vite splits each of these into its own small file.
const LOADERS = import.meta.glob(['./*.js', '!./en.js', '!./*.test.js']);
const loaderFor = (code) => LOADERS[`./${code}.js`];
const DICTIONARIES = { en };
const STORAGE_KEY = 'zerotray.lang';
const known = (code) => LANGUAGES.some((l) => l.code === code) && (code === 'en' || Boolean(loaderFor(code)));

function startingLanguage() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (known(saved)) return saved;
  } catch {
    // Storage can be blocked; fall back to the phone's language.
  }
  if (typeof navigator === 'undefined') return 'en'; // pre-rendering at build time
  for (const tag of navigator.languages ?? [navigator.language]) {
    const code = tag?.split('-')[0].toLowerCase();
    if (code && known(code)) return code;
  }
  return 'en';
}

let current = startingLanguage();

// Downloads a language's phrases once. English is always there.
export async function loadLanguage(code) {
  if (!DICTIONARIES[code]) DICTIONARIES[code] = (await loaderFor(code)()).default;
}

function markPage(code) {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = code;
  document.documentElement.dir = RTL.has(code) ? 'rtl' : 'ltr';
}

// The page waits for this before its first render, so a visitor who chose a language never sees English first.
// If the download fails, the page shows in English.
export const languageReady = (current === 'en' ? Promise.resolve() : loadLanguage(current)).then(
  () => markPage(current),
  () => {
    current = 'en';
    markPage('en');
  },
);

const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (whole, name) => (vars && name in vars ? String(vars[name]) : whole));

// For code outside React (progress steps, file errors). A missing phrase falls back to English, then to the key.
export function tr(key, vars) {
  return fill(DICTIONARIES[current]?.[key] ?? en[key] ?? key, vars);
}

// Plural-aware page count: "1 page", "3 pages".
export const pageCount = (n) => tr(n === 1 ? 'pages.one' : 'pages.many', { n });

const LanguageContext = createContext({ lang: current, setLang: () => {} });

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(current);
  const setLang = useCallback(async (code) => {
    if (!known(code)) return;
    try {
      await loadLanguage(code);
    } catch {
      return; // offline: stay in the current language
    }
    current = code;
    try {
      localStorage.setItem(STORAGE_KEY, code);
    } catch {
      // The choice then lasts only for this visit.
    }
    setLangState(code);
  }, []);
  useEffect(() => {
    markPage(lang);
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
  const text = DICTIONARIES[current]?.[k] ?? en[k] ?? k;
  return text.split(/(\{\w+\})/).map((part, i) => {
    const name = part.match(/^\{(\w+)\}$/)?.[1];
    return <Fragment key={i}>{name && name in vars ? vars[name] : part}</Fragment>;
  });
}

// English and Hindi sit side by side; the other nine open in a small panel of script tiles, so the bar stays short.
const PINNED = ['en', 'hi'];
export function LanguagePicker() {
  const { lang, setLang } = useContext(LanguageContext);
  const [open, setOpen] = useState(false);
  const barRef = useRef(null);
  const moreRef = useRef(null);
  const more = LANGUAGES.filter((l) => !PINNED.includes(l.code));
  const chosenMore = more.find((l) => l.code === lang);
  useEffect(() => {
    if (!open) return;
    const away = (e) => !barRef.current?.contains(e.target) && setOpen(false);
    const esc = (e) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      moreRef.current?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  const choose = (code) => {
    setLang(code);
    setOpen(false);
  };
  return (
    <nav className="lang-bar" aria-label={tr('lang.label')} ref={barRef}>
      <div className="lang-pills">
        {PINNED.map((code) => {
          const l = LANGUAGES.find((x) => x.code === code);
          return (
            <button
              key={code}
              type="button"
              className="lang-pill"
              lang={code}
              aria-pressed={lang === code}
              aria-label={l.name}
              title={l.name}
              onClick={() => choose(code)}
            >
              {code === 'en' ? 'EN' : 'हि'}
            </button>
          );
        })}
        <button
          ref={moreRef}
          type="button"
          className={`lang-pill lang-more${chosenMore ? ' on' : ''}`}
          aria-expanded={open}
          aria-controls="lang-panel"
          aria-label={chosenMore ? `${chosenMore.name}, ${tr('lang.more')}` : tr('lang.more')}
          title={tr('lang.more')}
          onClick={() => setOpen((o) => !o)}
        >
          <span lang={chosenMore?.code}>{chosenMore ? chosenMore.glyph : `+${more.length}`}</span>
          <svg viewBox="0 0 10 6" aria-hidden="true">
            <path d="M1 1l4 4 4-4" />
          </svg>
        </button>
      </div>
      {open && (
        <div id="lang-panel" className="lang-panel" role="group" aria-label={tr('lang.more')}>
          {more.map((l) => (
            <button key={l.code} type="button" className="lang-tile" aria-pressed={lang === l.code} onClick={() => choose(l.code)}>
              <span className="lang-glyph" lang={l.code} aria-hidden="true">
                {l.glyph}
              </span>
              <span className="lang-name" lang={l.code}>
                {l.name}
              </span>
              <span className="lang-en">{l.en}</span>
            </button>
          ))}
        </div>
      )}
    </nav>
  );
}
