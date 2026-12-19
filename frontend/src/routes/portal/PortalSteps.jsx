import { useT } from '../../i18n/index.jsx';

// The step rail at the top of the customer pages. `steps` are i18n keys under flow.*, `at` is the current index.
export default function PortalSteps({ steps, at }) {
  const t = useT();
  return (
    <ol className="flow portal-steps" aria-label={t('flow.label')}>
      {steps.map((name, i) => (
        <li key={name} data-step={i < at ? 'done' : i === at ? 'current' : 'todo'} aria-current={i === at ? 'step' : undefined}>
          <span className="portal-step-n" aria-hidden="true">
            {String(i + 1).padStart(2, '0')}
          </span>
          {t(`flow.${name}`)}
        </li>
      ))}
    </ol>
  );
}
