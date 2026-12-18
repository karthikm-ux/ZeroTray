import { useT } from '../i18n/index.jsx';

const STEPS = ['sent', 'accepted', 'printed', 'shredded'];
// How far each job state has got. States that end a job early (rejected, expired…) aren't shown on the track.
const REACHED = { HANDED_OFF: 0, CLAIMED: 1, FETCHED: 2, SHREDDED: 3 };

export const onTrack = (state) => state in REACHED;

// The four steps of a print job. `state` is the job's state; the step it is on is marked current until the next
// one is reached, except Shredded, which is the end.
export default function ShredTrack({ state }) {
  const t = useT();
  const reached = REACHED[state] ?? -1;
  const step = (i) => (i < reached || reached === 3 ? 'done' : i === reached ? 'current' : 'todo');
  return (
    <ol className="track" aria-label={t('track.label')}>
      {STEPS.map((name, i) => (
        <li key={name} data-step={step(i)} aria-current={step(i) === 'current' ? 'step' : undefined}>
          {t(`track.${name}`)}
        </li>
      ))}
    </ol>
  );
}
