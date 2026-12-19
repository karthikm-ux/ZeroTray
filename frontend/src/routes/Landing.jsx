import { ReactLenis } from 'lenis/react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../i18n/index.jsx';
import MagneticButton from './landing/MagneticButton.jsx';
import { IdCard } from './landing/Paper.jsx';
import Clippings from './landing/Clippings.jsx';
import { useReducedMotion } from './landing/prefs.js';
import HeroStory from './landing/HeroStory.jsx';
import ThemeSwitch from './landing/ThemeSwitch.jsx';
import './landing.css';

const INSTALLER = import.meta.env.VITE_INSTALLER_URL || 'https://github.com/karthikm-ux/ZeroTray/releases/latest/download/ZeroTray-Setup.exe';
const REPO = 'https://github.com/karthikm-ux/ZeroTray';
const SERVICES = 'Amplify, API Gateway, Lambda, S3, KMS, DynamoDB, Cognito, EventBridge, SQS, SNS, CloudWatch, IAM, CloudFormation';

// Weighted, inertial scrolling for the landing page only. Left out for visitors who ask for reduced motion.
function SmoothScroll() {
  const reduced = useReducedMotion();
  if (reduced) return null;
  return <ReactLenis root options={{ lerp: 0.1, anchors: { offset: -80 } }} />;
}

function Brand() {
  return (
    <Link to="/" className="lp-brand">
      <img className="lp-mark" src="/logo.png" alt="" width="34" height="34" />
      ZeroTray
    </Link>
  );
}

export default function Landing() {
  const t = useT();
  const [cue, setCue] = useState(false);
  return (
    <div className="lp">
      <SmoothScroll />

      <header className="lp-nav">
        <div className="lp-wrap lp-nav-row">
          <Brand />
          <nav className="lp-links" aria-label={t('lp.nav.label')}>
            <a href="#how">{t('lp.nav.how')}</a>
            <a href="#security">{t('lp.nav.security')}</a>
            <a href="#shops">{t('lp.nav.shops')}</a>
          </nav>
          <ThemeSwitch />
          <MagneticButton to="/send" className="small">
            {t('lp.print')}
          </MagneticButton>
        </div>
      </header>

      <main>
        <section className="lp-wrap lp-hero">
          <div className="hero-top">
            <div className="hero-head">
              <p className="lp-pill">AES-256-GCM • ZERO RETENTION</p>
              <h1 className="hero-title">
                <span>{t('lp.hero.line1')}</span> <span>{t('lp.hero.line2')}</span>
              </h1>
            </div>
            <div className="hero-copy">
              <p className="lp-lede">{t('lp.hero.text')}</p>
              <div className="lp-actions">
                <MagneticButton to="/send">{t('lp.print')}</MagneticButton>
                <MagneticButton to="/vendor/register" variant="lp-ghost">
                  {t('lp.register')}
                </MagneticButton>
              </div>
              <p className="lp-note">{t('lp.hero.note')}</p>
            </div>
          </div>
          <HeroStory onCue={setCue} />
          {/* Scroll cue: lights up as each loop ends, and leads to the news clippings. */}
          <a href="#news" className={`scroll-cue${cue ? ' lit' : ''}`}>
            {t('lp.story.cue')} <span aria-hidden="true">↓</span>
          </a>
        </section>

        <section className="lp-wrap lp-section" id="news" aria-labelledby="news-title">
          <Clippings
            head={
              <div className="press-head">
                <p className="press-eyebrow">{t('lp.press.eyebrow')}</p>
                <h2 id="news-title">{t('lp.press.title')}</h2>
                <p>{t('lp.press.text')}</p>
              </div>
            }
          />
        </section>

        <section className="lp-wrap lp-section" id="how" aria-labelledby="redact-title">
          <div className="section-head">
            <h2 id="redact-title">{t('lp.t1.title')}</h2>
            <p>{t('lp.t1.text')}</p>
          </div>
          <div className="copies">
            <figure>
              <IdCard mode="plain" />
              <figcaption>{t('lp.t1.yours')}</figcaption>
            </figure>
            <figure className="copy-bad">
              <IdCard mode="blurred" />
              <figcaption>{t('lp.t1.blur')}</figcaption>
            </figure>
            <figure className="copy-good">
              <IdCard mode="masked" />
              <figcaption>
                <strong>{t('lp.t1.shop')}</strong>
                {t('lp.t1.solid')}
              </figcaption>
            </figure>
          </div>
        </section>

        <section className="lp-wrap lp-section" id="security" aria-labelledby="cmp-title">
          <h2 id="cmp-title">{t('lp.cmp.title')}</h2>
          <div className="compare">
            <div className="cmp-col usual">
              <h3>{t('lp.cmp.usual')}</h3>
              <ul>
                {[1, 2, 3, 4].map((i) => (
                  <li key={i}>{t(`lp.cmp.u${i}`)}</li>
                ))}
              </ul>
            </div>
            <div className="cmp-col ours">
              <h3>{t('lp.cmp.ours')}</h3>
              <ul>
                {[1, 2, 3, 4].map((i) => (
                  <li key={i}>{t(`lp.cmp.z${i}`)}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="shops-band" id="shops" aria-labelledby="shops-title">
          <div className="lp-wrap shops-row">
            <div className="shops-text">
              <h2 id="shops-title">{t('lp.t5.title')}</h2>
              <p>{t('lp.t5.text')}</p>
              <p className="fine">{t('lp.t5.updates')}</p>
              <div className="liability">
                <h3>{t('lp.t5.liabilityTitle')}</h3>
                <p>{t('lp.t5.liability')}</p>
              </div>
              <div className="lp-actions">
                <MagneticButton to="/vendor/register">{t('lp.register')}</MagneticButton>
                <MagneticButton href={INSTALLER} variant="lp-ghost">
                  {t('lp.download')}
                </MagneticButton>
              </div>
            </div>
            {/* The shop's queue, numbered like counter tokens. */}
            <ul className="token-board" aria-hidden="true">
              <li className="done">
                <b>41</b>
                <span>{t('lp.t5.printed')}</span>
              </li>
              <li className="now">
                <b>42</b>
                <span>
                  <i className="lock" />
                  {t('lp.t5.locked')}, {t('pages.many', { n: 2 })}
                </span>
                <span className="progress">
                  <i />
                </span>
              </li>
              <li>
                <b>43</b>
                <span>{t('lp.t5.waiting')}</span>
              </li>
            </ul>
          </div>
        </section>

        <section className="lp-wrap lp-section closing" aria-label={t('lp.close.label')}>
          <div>
            <p className="audience">{t('lp.close.customers.eyebrow')}</p>
            <h2>{t('lp.close.customers.title')}</h2>
            <p>{t('lp.close.customers.text')}</p>
            <div className="lp-actions">
              <MagneticButton to="/send">{t('lp.print')}</MagneticButton>
              <MagneticButton to="/s" variant="lp-ghost">
                {t('lp.scan')}
              </MagneticButton>
            </div>
          </div>
          <div>
            <p className="audience">{t('lp.close.shops.eyebrow')}</p>
            <h2>{t('lp.close.shops.title')}</h2>
            <p>{t('lp.close.shops.text')}</p>
            <div className="lp-actions">
              <MagneticButton to="/vendor/register">{t('lp.register')}</MagneticButton>
              <MagneticButton href={INSTALLER} variant="lp-ghost">
                {t('lp.download')}
              </MagneticButton>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-wrap lp-footer">
        <div className="footer-cols">
          <div>
            <Brand />
            <p>{t('lp.footer.hackathon')}</p>
          </div>
          <nav aria-label={t('lp.footer.customers')}>
            <h4>{t('lp.footer.customers')}</h4>
            <Link to="/send">{t('lp.print')}</Link>
            <Link to="/s">{t('lp.scan')}</Link>
            <Link to="/early">{t('lp.pack')}</Link>
          </nav>
          <nav aria-label={t('lp.nav.shops')}>
            <h4>{t('lp.nav.shops')}</h4>
            <Link to="/vendor/register">{t('lp.register')}</Link>
            <a href={INSTALLER}>{t('lp.download')}</a>
          </nav>
          <nav aria-label={t('lp.footer.project')}>
            <h4>{t('lp.footer.project')}</h4>
            <a href={REPO}>{t('lp.footer.code')}</a>
            <a href="#security">{t('lp.nav.security')}</a>
          </nav>
        </div>
        <p className="lp-fine">{t('lp.footer.services', { services: SERVICES })}</p>
      </footer>
    </div>
  );
}
