import { QR_GRACE } from '../../../frontend/src/lib/qr.js';

const CUSTOMER_WAIT_S = 15 * 60;
const MARGIN_S = 60;

export class QrKeys {
  #keys = new Map();

  add(shopSessionId, privateKey, pub, qrExpiresAt) {
    this.#keys.set(shopSessionId, { privateKey, pub, keepUntil: (qrExpiresAt + QR_GRACE + CUSTOMER_WAIT_S + MARGIN_S) * 1000 });
  }

  get = (shopSessionId) => this.#keys.get(shopSessionId);
  delete = (shopSessionId) => this.#keys.delete(shopSessionId);
  clear = () => this.#keys.clear();

  prune(waitingIds, now = Date.now()) {
    for (const [shopSessionId, key] of this.#keys) if (now > key.keepUntil && !waitingIds.has(shopSessionId)) this.#keys.delete(shopSessionId);
  }
}
