import { useEffect, useState } from 'react';
import { zero } from '../crypto/zfpv.js';
import { packJob, packedFile, storageMayVanish } from '../lib/packed.js';
import DocumentForm from './DocumentForm.jsx';

function SaveBackup({ job, secret, vanishes }) {
  const [copied, setCopied] = useState(false);
  const [fileUrl] = useState(() => URL.createObjectURL(packedFile(job)));
  const link = `${window.location.origin}/pickup/${job.id}#${secret}`;
  useEffect(() => () => URL.revokeObjectURL(fileUrl), [fileUrl]);
  return (
    <section className="card">
      <h2>Packed and ready</h2>
      <p>At any ZeroTray shop, scan the QR with this phone and tap “Print packed document”.</p>
      <p className={vanishes ? 'error' : 'hint'}>
        {vanishes
          ? 'This looks like a private tab, or a browser that may clear its storage. Closing it can delete the packed document, so save both the link and the file below.'
          : 'It is stored only in this browser. Save both the link and the file if you might use another phone or clear your browser.'}
      </p>
      <div className="grid">
        <button
          className="secondary"
          onClick={async () => {
            await navigator.clipboard.writeText(link);
            setCopied(true);
          }}
        >
          {copied ? 'Link copied' : '1. Copy pickup link'}
        </button>
        <a className="button secondary" href={fileUrl} download={`zerotray-${job.id.slice(0, 8)}.zerotray`}>
          2. Save encrypted file
        </a>
      </div>
      <p className="hint">The link holds the key and the file holds the locked document. Anyone with both can open it, so keep them apart.</p>
      <input readOnly aria-label="Pickup link" value={link} onFocus={(e) => e.target.select()} />
    </section>
  );
}

export default function EarlyUpload() {
  const [packed, setPacked] = useState(null);
  const [vanishes, setVanishes] = useState(false);
  useEffect(() => {
    storageMayVanish().then(setVanishes);
  }, []);
  return (
    <main className="customer">
      <header className="brand">
        <h1>Pack before you travel</h1>
        <p>Prepare and encrypt now. Nothing is uploaded until you reach a shop.</p>
      </header>
      {packed ? (
        <SaveBackup {...packed} vanishes={vanishes} />
      ) : (
        <>
          {vanishes && <p className="card error">This looks like a private tab, or a browser that may clear its storage. Keep this tab open until you print, or save the link and file at the end.</p>}
          <DocumentForm
            submitLabel="Encrypt & pack"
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
    </main>
  );
}
