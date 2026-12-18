import { lazy, Suspense } from 'react';
import { useT } from '../i18n/index.jsx';

// The document form brings the PDF reader and writer (most of the site's code). Load it only on the pages that
// need it; preloadDocumentForm() starts the download early, e.g. while the customer is still scanning the QR.
const load = () => import('./DocumentForm.jsx');
const DocumentForm = lazy(load);

export function preloadDocumentForm() {
  load().catch(() => {});
}

export default function LazyDocumentForm(props) {
  const t = useT();
  return (
    <Suspense fallback={<p className="busy">{t('common.loading')}</p>}>
      <DocumentForm {...props} />
    </Suspense>
  );
}
