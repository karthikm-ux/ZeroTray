import { useEffect, useState } from 'react';
import { zero } from '../crypto/zfpv.js';
import { useT } from '../i18n/index.jsx';
import { packJob, packedFile, storageMayVanish } from '../lib/packed.js';
import DocumentForm from './LazyDocumentForm.jsx';
import BrandBar from './BrandBar.jsx';
import PortalSteps from './portal/PortalSteps.jsx';
import SecurityRail from './portal/SecurityRail.jsx';
import './portal/portal.css';

const FLOW = ['select', 'pack', 'ready'];

function SaveBackup({ job, secret, vanishes }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const [fileUrl] = useState(() => URL.createObjectURL(packedFile(job)));
  const link = `${window.location.origin}/pickup/${job.id}#${secret}`;
  useEffect(() => () => URL.revokeObjectURL(fileUrl), [fileUrl]);
  return (
    <section className="card">
      <h2>{t('early.ready')}</h2>
      <p>{t('early.howTo')}</p>
      <p className={vanishes ? 'error' : 'hint'}>{vanishes ? t('early.vanishes') : t('early.stored')}</p>
      <div className="grid">
        <button
          className="secondary"
          onClick={async () => {
            await navigator.clipboard.writeText(link);
            setCopied(true);
          }}
        >
          {copied ? t('early.copied') : t('early.copy')}
        </button>
        <a className="button secondary" href={fileUrl} download={`zerotray-${job.id.slice(0, 8)}.zerotray`}>
          {t('early.save')}
        </a>
      </div>
      <p className="hint">{t('early.keepApart')}</p>
      <input readOnly aria-label={t('early.linkLabel')} value={link} onFocus={(e) => e.target.select()} />
    </section>
  );
}

export default function EarlyUpload() {
  const t = useT();
  const [packed, setPacked] = useState(null);
  const [vanishes, setVanishes] = useState(false);
  const [stage, setStage] = useState({ doc: false, marks: 0, locking: false });
  useEffect(() => {
    storageMayVanish().then(setVanishes);
  }, []);
  return (
    <main className="customer portal">
      <BrandBar />
      <header className="brand">
        <h1>{t('early.title')}</h1>
        <p>{t('early.tagline')}</p>
      </header>
      <PortalSteps steps={FLOW} at={packed ? 2 : stage.doc ? 1 : 0} />
      <div className="portal-grid">
        <div className="portal-main">
          {packed ? (
            <SaveBackup {...packed} vanishes={vanishes} />
          ) : (
            <>
              {vanishes && <p className="card error">{t('early.privateTab')}</p>}
              <DocumentForm
                submitLabel={t('early.pack')}
                onStage={setStage}
                onEnvelope={async (envelope, meta) => {
                  try {
                    setPacked(await packJob(envelope, meta.pages));
                  } finally {
                    zero(envelope);
                  }
                }}
              />
            </>
          )}
        </div>
        <SecurityRail mode="pack" doc={stage.doc || Boolean(packed)} marks={stage.marks} locking={stage.locking} done={Boolean(packed)} />
      </div>
    </main>
  );
}
