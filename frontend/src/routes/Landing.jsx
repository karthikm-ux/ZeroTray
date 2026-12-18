import { Link } from 'react-router-dom';
import { useT } from '../i18n/index.jsx';
import './landing.css';
import ShredTrack from './ShredTrack.jsx';

const INSTALLER = import.meta.env.VITE_INSTALLER_URL || 'https://github.com/karthikm-ux/ZeroTray/releases/latest/download/ZeroTray-Setup.exe';
const REPO = 'https://github.com/karthikm-ux/ZeroTray';
const SERVICES = 'Amplify, API Gateway, Lambda, S3, KMS, DynamoDB, Cognito, EventBridge, SQS, SNS, CloudWatch, IAM, CloudFormation';

export default function Landing() {
  const t = useT();
  return (
    <div className="landing">
      <header className="wrap">
        <strong>ZeroTray</strong>
        <a href="#shops">{t('landing.forShops')}</a>
      </header>
      <main>
        <div className="wrap hero">
          <div className="hero-text">
            <h1>{t('landing.title')}</h1>
            <p className="lede">{t('landing.intro')}</p>
            <div className="actions">
              <Link className="button primary" to="/send">
                {t('landing.print')}
              </Link>
              <a className="button outline" href={INSTALLER}>
                {t('landing.downloadApp')}
              </a>
            </div>
            <p className="aside">
              {t('landing.ownShop')} <Link to="/vendor/register">{t('landing.register')}</Link>
            </p>
          </div>
          <figure className="ticket-demo">
            {/* An example, played once: the number a customer reads out at the counter, through to shredded. */}
            <div className="ticket" aria-hidden="true">
              <span className="ticket-number">#42</span>
              <ShredTrack state="SHREDDED" />
            </div>
            <figcaption>{t('landing.ticket.caption')}</figcaption>
          </figure>
        </div>

        <section className="band">
          <div className="wrap">
            <h2>{t('landing.how')}</h2>
            <ol className="steps">
              <li>
                <h3>{t('landing.step1.title')}</h3>
                <p>{t('landing.step1.text')}</p>
              </li>
              <li>
                <h3>{t('landing.step2.title')}</h3>
                <p>{t('landing.step2.text')}</p>
              </li>
              <li>
                <h3>{t('landing.step3.title')}</h3>
                <p>{t('landing.step3.text')}</p>
              </li>
            </ol>
          </div>
        </section>

        <div className="wrap plain two">
          <section>
            <h2>{t('landing.atShop.title')}</h2>
            <p>{t('landing.atShop.text')}</p>
            <Link to="/s">{t('landing.atShop.link')}</Link>
          </section>
          <section>
            <h2>{t('landing.pack.title')}</h2>
            <p>{t('landing.pack.text')}</p>
            <Link to="/early">{t('landing.pack.link')}</Link>
          </section>
          <section>
            <h2>{t('landing.limits.title')}</h2>
            <p>{t('landing.limits.text')}</p>
          </section>
        </div>

        <section className="band night" id="shops">
          <div className="wrap">
            <h2>{t('landing.forShops')}</h2>
            <p>{t('landing.shops.text')}</p>
            <div className="actions">
              <Link className="button primary" to="/vendor/register">
                {t('landing.register')}
              </Link>
              <a className="button outline" href={INSTALLER}>
                {t('landing.downloadWindows')}
              </a>
            </div>
          </div>
        </section>
      </main>
      <footer className="wrap">
        <p>
          {t('landing.footer.services', { services: SERVICES })} <a href={REPO}>{t('landing.footer.code')}</a>
        </p>
        <p>{t('landing.footer.hackathon')}</p>
      </footer>
    </div>
  );
}
