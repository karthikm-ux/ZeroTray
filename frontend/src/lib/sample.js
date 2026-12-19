// A clearly fake one-page document, so anyone can try the whole flow without uploading a real ID. Its number, phone
// and email match the patterns ZeroTray looks for, so the automatic blackout boxes show up on it.
export async function sampleFile() {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.08, 0.09, 0.11);
  const muted = rgb(0.38, 0.4, 0.44);
  const text = (s, x, y, size = 12, f = font, color = ink) => page.drawText(s, { x, y, size, font: f, color });

  text('SAMPLE DOCUMENT FOR TRYING ZEROTRAY', 56, 770, 16, bold);
  text('This is not a real ID. Every detail below is made up.', 56, 748, 11, font, muted);

  page.drawRectangle({
    x: 56,
    y: 520,
    width: 483,
    height: 190,
    borderColor: rgb(0.75, 0.77, 0.8),
    borderWidth: 1.2,
    color: rgb(0.97, 0.97, 0.96),
  });
  page.drawRectangle({
    x: 76,
    y: 560,
    width: 96,
    height: 120,
    color: rgb(0.8, 0.82, 0.85),
  });
  text('SAMPLE ID CARD', 196, 680, 11, bold, muted);
  text('Name: A. SAMPLE', 196, 652, 14, bold);
  text('Date of birth: 01-01-2000', 196, 628);
  text('Phone: 98765 43210', 196, 606);
  text('Email: a.sample@example.com', 196, 584);
  text('4821 7730 2196', 196, 545, 22, bold);

  text('Try it: check the black boxes ZeroTray found, add your own, then send or pack it.', 56, 480, 11, font, muted);
  const bytes = await doc.save();
  return new File([bytes], 'zerotray-sample.pdf', { type: 'application/pdf' });
}
