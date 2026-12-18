import { tr } from '../i18n/index.jsx';
import { PDFDocument } from 'pdf-lib';

const A4 = [595.28, 841.89];
const MARGIN = 18;
const MAX_IMAGE_PX = 2480;

const isPdf = (file) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

async function imageToJpeg(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(tr('file.unsupported', { name: file.name }));
  }
  const scale = Math.min(1, MAX_IMAGE_PX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
  canvas.width = 0;
  canvas.height = 0;
  return new Uint8Array(await blob.arrayBuffer());
}

async function addImagePage(out, jpeg) {
  const image = await out.embedJpg(jpeg);
  const size = image.width > image.height ? [A4[1], A4[0]] : A4;
  const fit = Math.min((size[0] - 2 * MARGIN) / image.width, (size[1] - 2 * MARGIN) / image.height);
  const width = image.width * fit;
  const height = image.height * fit;
  out.addPage(size).drawImage(image, { x: (size[0] - width) / 2, y: (size[1] - height) / 2, width, height });
}

async function addPdfPages(out, file) {
  let source;
  try {
    source = await PDFDocument.load(await file.arrayBuffer());
  } catch {
    throw new Error(tr('file.damaged', { name: file.name }));
  }
  const pages = await out.copyPages(source, source.getPageIndices());
  pages.forEach((page) => out.addPage(page));
}

export async function filesToPdf(files) {
  if (files.length === 1 && isPdf(files[0])) return new Uint8Array(await files[0].arrayBuffer());
  const out = await PDFDocument.create();
  const usedUntilSaved = [];
  try {
    for (const file of files) {
      if (isPdf(file)) {
        await addPdfPages(out, file);
      } else {
        const jpeg = await imageToJpeg(file);
        usedUntilSaved.push(jpeg);
        await addImagePage(out, jpeg);
      }
    }
    return await out.save();
  } finally {
    usedUntilSaved.forEach((jpeg) => jpeg.fill(0));
  }
}
