import { decryptDocument, encryptDocument } from '../crypto/zfpv.js';
import { b64url, unb64url } from './b64.js';

const DB = 'zerotray-packed';
const STORE = 'jobs';
const MAGIC = new TextEncoder().encode('ZTRPACK1');
const ID_BYTES = 36;
const KEEP_MS = 30 * 24 * 3600 * 1000;

function withStore(mode, action) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE, { keyPath: 'id' });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      tx.oncomplete = () => {
        open.result.close();
        resolve(request.result);
      };
      tx.onabort = () => {
        open.result.close();
        reject(tx.error);
      };
    };
  });
}

const importKey = (raw) => crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['decrypt']);

export async function packJob(envelope, pages) {
  const id = crypto.randomUUID();
  const { dek, blob } = await encryptDocument(envelope, id);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', dek));
  const job = { id, pages, created_at: Date.now(), key: await importKey(raw), blob };
  const secret = b64url(raw);
  raw.fill(0);
  await withStore('readwrite', (s) => s.put(job));
  return { job, secret };
}

export const getPacked = (id) => withStore('readonly', (s) => s.get(id));
export const deletePacked = (id) => withStore('readwrite', (s) => s.delete(id));

export async function listPacked() {
  const jobs = await withStore('readonly', (s) => s.getAll());
  const stale = jobs.filter((j) => Date.now() - j.created_at > KEEP_MS);
  for (const j of stale) await deletePacked(j.id);
  return jobs.filter((j) => !stale.includes(j)).sort((a, b) => b.created_at - a.created_at);
}

export const openPacked = (job) => decryptDocument(job.blob, job.key, job.id);

export const packedFile = (job) => new Blob([MAGIC, job.id, job.blob], { type: 'application/octet-stream' });

export async function readPackedFile(file, id, secret) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length < MAGIC.length + ID_BYTES + 28 || !MAGIC.every((b, i) => bytes[i] === b)) throw new Error('That is not a ZeroTray packed file');
  const fileId = new TextDecoder().decode(bytes.subarray(MAGIC.length, MAGIC.length + ID_BYTES));
  if (fileId !== id) throw new Error('That file belongs to a different pickup link');
  const raw = unb64url(secret);
  if (raw.length !== 32) throw new Error('This pickup link is incomplete');
  return { id, pages: null, created_at: Date.now(), key: await importKey(raw), blob: bytes.slice(MAGIC.length + ID_BYTES) };
}

export async function storageMayVanish() {
  try {
    if (await navigator.storage.persisted()) return false;
    const { quota } = await navigator.storage.estimate();
    const heap = performance.memory?.jsHeapSizeLimit;
    if (heap && quota < heap * 2) return true;
    return !(await navigator.storage.persist()) && !heap;
  } catch {
    return true;
  }
}
