import { createRoot } from 'react-dom/client';
import '../../frontend/src/styles.css';
import VendorPortal from './VendorPortal.jsx';
import './styles.css';

const settings = await window.zerotray.getSettings();
document.title = `ZeroTray ${settings.version}`;
createRoot(document.getElementById('root')).render(<VendorPortal initialSettings={settings} />);
