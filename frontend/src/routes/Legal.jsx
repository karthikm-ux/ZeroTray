import { Link } from 'react-router-dom';
import { useLanguage, useT } from '../i18n/index.jsx';
import { EFFECTIVE, OPERATOR } from '../legal/operator.js';

// The legal text is in English, which is the version that applies. Readers who chose another language first see a
// short translated summary of the key points, so a loose translation can't change what the text means.
function Summary({ points }) {
  const t = useT();
  const { lang } = useLanguage();
  if (lang === 'en') return null;
  return (
    <section className="card legal-summary">
      <h2>{t('legal.summaryTitle')}</h2>
      <ul>
        {points.map((key) => (
          <li key={key}>{t(key)}</li>
        ))}
      </ul>
      <p className="hint">{t('legal.englishApplies')}</p>
    </section>
  );
}

function Page({ title, points, children }) {
  const t = useT();
  return (
    <main className="customer legal">
      <Summary points={points} />
      <article className="card" lang="en">
        <h1>{title}</h1>
        <p className="hint">Effective {EFFECTIVE}</p>
        {children}
      </article>
      <p>
        <Link to="/">{t('legal.back')}</Link>
      </p>
    </main>
  );
}

const contact = (
  <a href={`mailto:${OPERATOR.email}`} lang="en">
    {OPERATOR.email}
  </a>
);

export function Privacy() {
  return (
    <Page title="Privacy policy" points={['legal.privacy.p1', 'legal.privacy.p2', 'legal.privacy.p3', 'legal.privacy.p4', 'legal.privacy.p5']}>
      <p>
        ZeroTray is run by {OPERATOR.name} (“we”). This policy explains what ZeroTray collects, why, and for how long. Questions, requests and
        complaints about your data: {contact}.
      </p>

      <h2>If you print a document (customers)</h2>
      <ul>
        <li>
          <strong>We can’t read your documents.</strong> Your document is encrypted on your own phone or computer (AES-256-GCM) before it leaves it,
          and only the ZeroTray app of the shop you chose can unlock it. The page range, watermark text and any areas you blacked out are inside the
          encrypted file, so we can’t see them either.
        </li>
        <li>
          <strong>The encrypted file is deleted quickly.</strong> It is stored on Amazon Web Services only until the shop downloads it, you or the
          shop shred it, or the job’s wait ends (15 minutes), whichever comes first. An automatic rule deletes anything left over within 1 day.
        </li>
        <li>
          <strong>Job details we do see:</strong> which shop, page count, number of copies, colour or black-and-white, single- or double-sided, the
          privacy mode you picked, the job’s status and times, and a short job number. We use them to run the job. They are set to delete themselves
          48 hours after the job’s 15-minute wait ends, and the database removes them within a few days of that.
        </li>
        <li>
          <strong>No account, no name, no phone number.</strong> You don’t give us any personal details to print.
        </li>
        <li>
          <strong>On your own device</strong> the website keeps: a temporary key for your current job, cleared when you close the tab; your language
          choice; and documents you packed before travelling, stored encrypted until you print or delete them, and for at most 30 days.
        </li>
      </ul>

      <h2>If you run a print shop</h2>
      <ul>
        <li>
          <strong>What we collect at signup:</strong> shop name, owner name, email address, phone number and address. We use them to create your
          account, email you your login, contact you about your account, and stop misuse. We keep them while your account exists.
        </li>
        <li>
          <strong>Your login</strong> (email and password) is handled by Amazon Cognito. We never see or store your password.
        </li>
        <li>
          <strong>Limits on signups:</strong> to stop abuse, we keep a one-way scrambled form of the network address a signup came from. It is set to
          delete itself after 2 days, and it can’t be turned back into the address.
        </li>
        <li>
          <strong>The ZeroTray app on your PC</strong> saves only its settings (such as the printer you last used) and a log of its updates.
          Customers’ documents are kept only in memory while you print them and are cleared afterwards.
        </li>
        <li>
          <strong>Backups:</strong> shop records can be restored for up to 35 days after a change, so a deleted record disappears from backups
          within 35 days.
        </li>
      </ul>

      <h2>Technical logs</h2>
      <p>
        Our servers log each request’s type, result, duration, a request reference and a short job reference, to find and fix faults. Logs never
        contain documents, keys or customer tokens, and are deleted after 14 days.
      </p>

      <h2>Who else handles data</h2>
      <p>
        ZeroTray runs on Amazon Web Services in its Sydney, Australia region, which stores the data described above and sends login emails (from
        no-reply@verificationemail.com). We don’t sell or share data with anyone else, and we use no advertising, analytics or tracking.
      </p>

      <h2>Your rights</h2>
      <p>
        Under India’s Digital Personal Data Protection Act, 2023 you can ask us to tell you what personal data we hold about you, correct it, or
        delete it, and you can nominate someone to do this for you. Write to {contact}; we aim to reply within 30 days. If you aren’t satisfied, you
        can complain to the Data Protection Board of India. Shop accounts are for adults (18 or over).
      </p>

      <h2>Changes</h2>
      <p>If we change this policy, we’ll update it here with a new effective date. See also our <Link to="/terms">terms of use</Link>.</p>
    </Page>
  );
}

export function Terms() {
  return (
    <Page title="Terms of use" points={['legal.terms.p1', 'legal.terms.p2', 'legal.terms.p3', 'legal.terms.p4']}>
      <p>
        These terms apply to everyone who uses ZeroTray, which is run by {OPERATOR.name} (“we”). By using ZeroTray you agree to them. How we handle
        data is described in our <Link to="/privacy">privacy policy</Link>.
      </p>

      <h2>The service</h2>
      <p>
        ZeroTray lets customers send a document, encrypted, to a print shop that uses the ZeroTray app, and deletes it after printing. ZeroTray is a
        young service: we may change, pause or stop it, and we provide it “as is”, without guarantees that it will always be available or free of
        faults.
      </p>

      <h2>Customers</h2>
      <ul>
        <li>Only send documents you have the right to print.</li>
        <li>Check that the shop code and key check on your phone match the shop’s screen before you send.</li>
        <li>The price and payment for printing are agreed between you and the shop. ZeroTray isn’t part of that.</li>
        <li>
          Software can’t protect paper: a dishonest shop could still photograph printed pages. Keep the watermark on for identity documents.
        </li>
      </ul>

      <h2>Print shops</h2>
      <ul>
        <li>Give accurate details when you sign up, keep your login to yourself, and tell us if you think someone else has used it.</li>
        <li>Print only what the customer asked for, in the copies and pages they chose.</li>
        <li>
          Don’t try to copy, capture, keep or read customers’ documents beyond what printing needs, and don’t try to get around ZeroTray’s
          protections.
        </li>
        <li>Follow the law that applies to your shop.</li>
        <li>
          We may block an account that breaks these terms or puts customers at risk, at once where that is needed to protect customers.
        </li>
      </ul>

      <h2>Everyone</h2>
      <ul>
        <li>Don’t use ZeroTray for anything illegal, or to attack, overload or interfere with the service or its users.</li>
        <li>
          Found a security problem? Please report it privately as described in our security policy on GitHub; good-faith research reported that
          way is welcome.
        </li>
      </ul>

      <h2>Responsibility</h2>
      <p>
        As far as the law allows, we aren’t liable for indirect or consequential losses, or for what a shop does with pages it has printed. Nothing
        in these terms limits rights you have under law that can’t be limited.
      </p>

      <h2>Law and contact</h2>
      <p>
        These terms are governed by the laws of India, and the courts of {OPERATOR.city} have jurisdiction. Questions: {contact}. If we change
        these terms, we’ll update them here with a new effective date.
      </p>
    </Page>
  );
}
