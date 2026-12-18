// Self-hosted, so the site's content security policy (fonts only from this site) still holds.
// The width-axis build: headings and the counter number use narrower widths of the same family.
import '@fontsource-variable/bricolage-grotesque/wdth.css';

// The one setting that switches the site's look. Each theme is a [data-theme='…'] block in themes.css.
// Planned: 'summer', 'monsoon', 'diwali', 'pongal', 'onam', 'independence-day', 'exam-season'.
export const ACTIVE_THEME = 'winter';

document.documentElement.dataset.theme = ACTIVE_THEME;
