import { Link } from 'react-router-dom';
import './landing.css';

const INSTALLER = import.meta.env.VITE_INSTALLER_URL || 'https://github.com/karthikm-ux/ZeroTray/releases/latest/download/ZeroTray-Setup.exe';
const REPO = 'https://github.com/karthikm-ux/ZeroTray';

export default function Landing() {
  return (
    <div className="landing">
      <header className="wrap">
        <strong>ZeroTray</strong>
        <a href="#shops">For print shops</a>
      </header>
      <main>
        <div className="wrap hero">
          <h1>Zero-knowledge, burn-after-print document sharing.</h1>
          <p>For travellers printing IDs at hotels and students printing admit cards at cyber cafés. No WhatsApp history, and no file left behind on the shop’s PC.</p>
          <div className="actions">
            <Link className="button primary" to="/send">
              Print a document
            </Link>
            <a className="button outline" href={INSTALLER}>
              Download vendor app (.exe)
            </a>
          </div>
          <p className="aside">
            Own a print shop? <Link to="/vendor/register">Register your print shop</Link>
          </p>
        </div>

        <section className="band">
          <div className="wrap">
            <h2>How it works</h2>
            <ol className="steps">
              <li>
                <h3>Encrypt in the browser</h3>
                <p>Your PDF or photos are prepared and locked on your phone with AES-256-GCM and ECDH P-256, before anything is sent.</p>
              </li>
              <li>
                <h3>Blind AWS handoff</h3>
                <p>AWS holds the locked file briefly, behind links that last 60 seconds to upload and 30 to download. It never has the key.</p>
              </li>
              <li>
                <h3>Print and shred</h3>
                <p>The shop sees only a black card with the page count, or with Safe Preview your pages with the boxes you marked blacked out. It can’t pick a PDF printer or change your copies, and the file is deleted after printing.</p>
              </li>
            </ol>
          </div>
        </section>

        <div className="wrap plain two">
          <section>
            <h2>At the shop</h2>
            <p>Scan the QR on the counter and print in seconds. No account, no app.</p>
            <Link to="/s">Scan a shop QR</Link>
          </section>
          <section>
            <h2>Pack before you travel</h2>
            <p>Prepare and lock documents at home. They stay on your phone until you release them at any ZeroTray shop.</p>
            <Link to="/early">Pack a document</Link>
          </section>
          <section>
            <h2>What it can’t do</h2>
            <p>Nobody can un-print paper. A dishonest shop could still photograph the page, so keep the watermark on for ID cards.</p>
          </section>
        </div>

        <section className="band" id="shops">
          <div className="wrap">
            <h2>For print shops</h2>
            <p>Register your shop and you get a login by email straight away. Install ZeroTray on the Windows PC connected to your printer, and jobs arrive in a queue.</p>
            <div className="actions">
              <Link className="button primary" to="/vendor/register">
                Register your print shop
              </Link>
              <a className="button outline" href={INSTALLER}>
                Download for Windows
              </a>
            </div>
          </div>
        </section>
      </main>
      <footer className="wrap">
        <p>
          Runs on 13 AWS services, none of which can read your documents: Amplify, API Gateway, Lambda, S3, KMS, DynamoDB, Cognito, EventBridge, SQS, SNS, CloudWatch, IAM and
          CloudFormation. <a href={REPO}>See the code on GitHub</a>
        </p>
        <p>ZeroTray is a hackathon project. Try it with sample documents first.</p>
      </footer>
    </div>
  );
}
