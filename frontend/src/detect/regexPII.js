export const PII_PATTERNS = [
  { kind: 'Aadhaar', re: /(?<![\d])[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}(?![\d])/g },
  { kind: 'PAN', re: /\b[A-Z]{5}\d{4}[A-Z]\b/g },
  { kind: 'Phone', re: /(?:\+91[\s-]?)?(?<![\d])[6-9]\d{4}[\s-]?\d{5}(?![\d])/g },
  { kind: 'Email', re: /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g },
  { kind: 'IFSC', re: /\b[A-Z]{4}0[A-Z0-9]{6}\b/g },
  { kind: 'Account', re: /(?<![\d])\d{9,18}(?![\d])/g },
];

export function findPII(text) {
  const hits = [];
  PII_PATTERNS.forEach(({ kind, re }) => {
    for (const m of text.matchAll(re)) hits.push({ kind, start: m.index, end: m.index + m[0].length, text: m[0] });
  });
  return hits;
}
