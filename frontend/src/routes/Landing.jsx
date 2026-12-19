import { useLayoutEffect } from 'react';
import { ReactLenis } from 'lenis/react';
import { Link } from 'react-router-dom';
import { useT } from '../i18n/index.jsx';
import MagneticButton from './landing/MagneticButton.jsx';
import NavPills from './landing/NavPills.jsx';
import Newspaper from './landing/Newspaper.jsx';
import CounterStory from './landing/CounterStory.jsx';
import { useReducedMotion } from './landing/prefs.js';
import HeroStory from './landing/HeroStory.jsx';
import JobFlow from './landing/JobFlow.jsx';
import RecoveryTest from './landing/RecoveryTest.jsx';
import './landing/acts.css';
import ThemeControls from '../theme/ThemeControls.jsx';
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
  // Open at the top (public/boot.js has already dropped any #section from the address before the page drew).
  useLayoutEffect(() => {
    history.scrollRestoration = 'manual';
    scrollTo(0, 0);
    return () => {
      history.scrollRestoration = 'auto';
    };
  }, []);
  return (
    <div className="lp">
      <SmoothScroll />

      <header className="lp-nav">
        <div className="lp-wrap lp-nav-row">
          <Brand />
          <NavPills
            label={t('lp.nav.label')}
            links={[
              ['why-it-matters', t('lp.nav.why')],
              ['how-it-works', t('lp.nav.how')],
              ['for-print-shops', t('lp.nav.shops')],
              ['security', t('lp.nav.security')],
            ]}
          />
          <ThemeControls />
          <MagneticButton to="/s" className="small">
            {t('lp.print')}
          </MagneticButton>
        </div>
      </header>

      <main>
        <section className="lp-wrap lp-hero">
          <div className="hero-split">
            <div className="hero-copy">
              <p className="lp-pill">{t('lp.hero.eyebrow')}</p>
              <h1 className="hero-title">
                <span>{t('lp.hero.q1')}</span> <span>{t('lp.hero.q2')}</span>
              </h1>
              <div className="lp-actions hero-ctas">
                <MagneticButton to="/s">{t('lp.hero.printNow')}</MagneticButton>
                <MagneticButton to="/early" variant="lp-ghost">
                  {t('lp.hero.pack')}
                </MagneticButton>
              </div>
              <p className="lp-note">{t('lp.hero.micro')}</p>
            </div>
            <CounterStory />
          </div>
        </section>

        <section className="lp-wrap lp-section" id="why-it-matters" aria-labelledby="news-title">
          <Newspaper
            head={
              <div className="press-head">
                <p className="press-eyebrow">{t('lp.press.eyebrow')}</p>
                <h2 id="news-title">{t('lp.press.title')}</h2>
                <p>{t('lp.press.text')}</p>
              </div>
            }
          />
        </section>

        <section className="lp-wrap lp-section" id="how-it-works" aria-labelledby="how-title">
          <div className="act-head">
            <p className="act-eyebrow">{t('lp.how.eyebrow')}</p>
            <h2 id="how-title">{t('lp.how.title')}</h2>
            <p>{t('lp.how.text')}</p>
          </div>
          <HeroStory />
        </section>

        <section className="shops-band" id="for-print-shops" aria-labelledby="shops-title">
          <div className="lp-wrap shops-act">
            <div className="shops-row">
              <div className="shops-text">
                <p className="act-eyebrow">{t('lp.t5.eyebrow')}</p>
                <h2 id="shops-title">{t('lp.t5.title')}</h2>
                <p>{t('lp.t5.text')}</p>
                <div className="lp-actions">
                  <MagneticButton to="/vendor/register">{t('lp.register')}</MagneticButton>
                  <MagneticButton href={INSTALLER} variant="lp-ghost">
                    {t('lp.download')}
                  </MagneticButton>
                </div>
                <p className="fine">{t('lp.t5.loginNote')}</p>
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
            <ul className="shop-wins">
              {[1, 2, 3, 4].map((i) => (
                <li key={i}>
                  <h3>{t(`lp.t5.w${i}t`)}</h3>
                  <p>{t(`lp.t5.w${i}`)}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="lp-wrap lp-section" id="security" aria-labelledby="sec-title">
          <div className="act-head">
            <p className="act-eyebrow">{t('lp.sec.eyebrow')}</p>
            <h2 id="sec-title">{t('lp.sec.title')}</h2>
            <p>{t('lp.sec.text')}</p>
          </div>
          <JobFlow />

          <div className="sec-split">
            {['phone', 'shop'].map((side) => (
              <div key={side} className={`sec-col sec-${side}`}>
                <h3>{t(`lp.sec.${side}`)}</h3>
                <dl>
                  {[1, 2, 3, 4, 5].map((i) => (
                    <div key={i}>
                      <dt>{t(`lp.sec.${side}${i}t`)}</dt>
                      <dd>{t(`lp.sec.${side}${i}`)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>

          <RecoveryTest />

          <h3 className="cmp-title">{t('lp.cmp.title')}</h3>
          <div className="compare">
            <div className="cmp-col usual">
              <h4>{t('lp.cmp.usual')}</h4>
              <ul>
                {[1, 2, 3, 4].map((i) => (
                  <li key={i}>{t(`lp.cmp.u${i}`)}</li>
                ))}
              </ul>
            </div>
            <div className="cmp-col ours">
              <h4>{t('lp.cmp.ours')}</h4>
              <ul>
                {[1, 2, 3, 4].map((i) => (
                  <li key={i}>{t(`lp.cmp.z${i}`)}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="lp-wrap lp-section closing-one" aria-labelledby="close-title">
          <h2 id="close-title">{t('lp.close.title')}</h2>
          <p>{t('lp.close.text')}</p>
          <div className="lp-actions">
            <MagneticButton to="/s">{t('lp.close.shop')}</MagneticButton>
            <MagneticButton to="/early" variant="lp-ghost">
              {t('lp.close.early')}
            </MagneticButton>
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
