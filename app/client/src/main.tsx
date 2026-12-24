import '@ionic/react/css/core.css';
import '@ionic/react/css/normalize.css';
import '@ionic/react/css/structure.css';
import '@ionic/react/css/typography.css';
import '@ionic/react/css/padding.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/shell.css';
import './styles/auth.css';
import './styles/calendar.css';
import './styles/log.css';
import './styles/categories.css';
import './styles/settings.css';
import './styles/reminders.css';
import './styles/insights.css';
import './styles/ask.css';
import './styles/sync.css';
import './styles/motion.css';
import { setupIonicReact } from '@ionic/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { applyUpdate } from './appUpdate';
import { applyPreferences, cachedPreferences } from './preferences';

// Apply the cached language before the first render to avoid a flash.
applyPreferences(cachedPreferences());
setupIonicReact({
  rippleEffect: false,
  // Ionic animates pages and overlays from script, out of reach of the reduced-motion styles.
  animated: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
});

const render = () => {
  const root = document.getElementById('root');
  if (!root) return;
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
};
// An update that arrived last time goes first, while nothing is typed yet.
applyUpdate().then(render, render);
