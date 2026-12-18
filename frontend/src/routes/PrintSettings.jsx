import { useT } from '../i18n/index.jsx';

// Printed on the paper, so kept in English, the language official forms use.
const PURPOSES = ['FOR SIM KYC ONLY', 'FOR COLLEGE ADMISSION', 'FOR BANK KYC ONLY', 'FOR TRAVEL ID ONLY', 'FOR JOB APPLICATION ONLY'];

export const DEFAULT_SETTINGS = {
  add_watermark: true,
  watermark: PURPOSES[0],
  copies: 1,
  duplex: false,
  color_mode: 'bw',
  page_range: '1',
  privacy_mode: 'full_blind',
};

export default function PrintSettings({ settings, onChange }) {
  const t = useT();
  const set = (k, parse = (v) => v) => (e) => onChange({ ...settings, [k]: parse(e.target.type === 'checkbox' ? e.target.checked : e.target.value) });
  return (
    <>
      <h2>{t('settings.title')}</h2>
      <div className="grid">
        <label className="check">
          <input type="checkbox" checked={settings.add_watermark} onChange={set('add_watermark')} /> {t('settings.watermark')}
        </label>
        {!settings.add_watermark && <p className="warn">{t('settings.noWatermark')}</p>}
        {settings.add_watermark && (
          <label>
            {t('settings.purpose')}
            <input required list="purposes" maxLength={48} value={settings.watermark} onChange={set('watermark')} />
            <datalist id="purposes">
              {PURPOSES.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </label>
        )}
        <label>
          {t('settings.pages')}
          <input required value={settings.page_range} onChange={set('page_range')} pattern="\d{1,2}(-\d{1,2})?(,\d{1,2}(-\d{1,2})?)*" />
        </label>
        <label>
          {t('settings.copies')}
          <input type="number" min={1} max={20} value={settings.copies} onChange={set('copies', Number)} />
        </label>
        <label>
          {t('settings.colour')}
          <select value={settings.color_mode} onChange={set('color_mode')}>
            <option value="bw">{t('settings.bw')}</option>
            <option value="color">{t('settings.color')}</option>
          </select>
        </label>
        <label>
          {t('settings.shopShows')}
          <select value={settings.privacy_mode} onChange={set('privacy_mode')}>
            <option value="full_blind">{t('settings.fullBlind')}</option>
            <option value="safe_preview">{t('settings.safePreview')}</option>
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.duplex} onChange={set('duplex')} /> {t('settings.duplex')}
        </label>
      </div>
    </>
  );
}
