import { useEffect, useRef, useState } from 'react';
import { tr, useT } from '../i18n/index.jsx';
import { parseScannedQr } from '../lib/qr.js';

const SCAN_EVERY_MS = 120;
const MAX_SIDE = 900;

async function openCamera() {
  const video = { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } };
  try {
    return await navigator.mediaDevices.getUserMedia({ video, audio: false });
  } catch (e) {
    if (e.name === 'NotAllowedError') throw e;
    return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
  }
}

function cameraProblem(e) {
  if (e.name === 'NotAllowedError') return tr('qr.blocked');
  if (e.name === 'NotFoundError') return tr('qr.noCamera');
  return tr('qr.cantStart', { reason: e.message });
}

const stop = (stream) => stream.getTracks().forEach((track) => track.stop());

export default function QrScanner({ onShop }) {
  const t = useT();
  const videoRef = useRef(null);
  const mounted = useRef(false);
  const [stream, setStream] = useState(null);
  const [starting, setStarting] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function start() {
    setNotice('');
    setStarting(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error(tr('qr.needsHttps'));
      const opened = await openCamera();
      if (mounted.current) setStream(opened);
      else stop(opened);
    } catch (e) {
      setNotice(cameraProblem(e));
    } finally {
      setStarting(false);
    }
  }

  useEffect(() => {
    if (!stream) return undefined;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let timer;
    let done = false;
    const fail = (e) => {
      if (done) return;
      setNotice(cameraProblem(e));
      setStream(null);
    };
    const scan = (jsQR) => {
      if (done) return;
      const side = Math.min(video.videoWidth, video.videoHeight);
      if (side > 0) {
        const size = Math.min(side, MAX_SIDE);
        canvas.width = size;
        canvas.height = size;
        ctx.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, size, size);
        const found = jsQR(ctx.getImageData(0, 0, size, size).data, size, size, { inversionAttempts: 'dontInvert' });
        const qr = found && parseScannedQr(found.data);
        if (qr) return onShop(qr);
        if (found?.data) setNotice(tr('qr.notOurs'));
      }
      timer = setTimeout(scan, SCAN_EVERY_MS, jsQR);
    };
    video.srcObject = stream;
    Promise.all([import('jsqr'), video.play()]).then(([module]) => scan(module.default), fail);
    return () => {
      done = true;
      clearTimeout(timer);
      stop(stream);
    };
  }, [stream, onShop]);

  return (
    <div className="scanner">
      {stream ? (
        <>
          <video ref={videoRef} playsInline autoPlay muted aria-label={t('qr.cameraView')} />
          <button type="button" className="secondary" onClick={() => setStream(null)}>
            {t('qr.stop')}
          </button>
        </>
      ) : (
        <button type="button" className="primary big" disabled={starting} onClick={start}>
          {t('qr.scan')}
        </button>
      )}
      {notice && (
        <p className="warn" role="status">
          {notice}
        </p>
      )}
    </div>
  );
}
