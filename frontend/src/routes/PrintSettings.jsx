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
  const set = (k, parse = (v) => v) => (e) => onChange({ ...settings, [k]: parse(e.target.type === 'checkbox' ? e.target.checked : e.target.value) });
  return (
    <>
      <h2>Print settings</h2>
      <div className="grid">
        <label className="check">
          <input type="checkbox" checked={settings.add_watermark} onChange={set('add_watermark')} /> Watermark printed pages
        </label>
        {!settings.add_watermark && <p className="warn">Without it, a copied print can’t be traced to this shop, date or purpose. Keep it on for ID cards and bank papers.</p>}
        {settings.add_watermark && (
          <label>
            Purpose (printed across every page)
            <input required list="purposes" maxLength={48} value={settings.watermark} onChange={set('watermark')} />
            <datalist id="purposes">
              {PURPOSES.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </label>
        )}
        <label>
          Pages
          <input required value={settings.page_range} onChange={set('page_range')} pattern="\d{1,2}(-\d{1,2})?(,\d{1,2}(-\d{1,2})?)*" />
        </label>
        <label>
          Copies
          <input type="number" min={1} max={20} value={settings.copies} onChange={set('copies', Number)} />
        </label>
        <label>
          Colour
          <select value={settings.color_mode} onChange={set('color_mode')}>
            <option value="bw">Black & white</option>
            <option value="color">Colour</option>
          </select>
        </label>
        <label>
          Shop screen shows
          <select value={settings.privacy_mode} onChange={set('privacy_mode')}>
            <option value="full_blind">Nothing readable (Full Blind)</option>
            <option value="safe_preview">Page with boxes blacked out (Safe Preview)</option>
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.duplex} onChange={set('duplex')} /> Double-sided
        </label>
      </div>
    </>
  );
}
