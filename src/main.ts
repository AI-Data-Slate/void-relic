import './ui/theme/theme.css';
import './style.css';
import './ui/combat/cinematic.css';
import './ui/endings.css';
import './ui/audio/audio.css';
import './ui/combat/combat.css';
import './ui/combat/compact.css';
import './ui/map/map.css';
import './ui/nodes/nodes.css';
import { GAME_DATA } from './data';
import { startApp } from './ui/app';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('Missing #app mount point');

// The only entry is the title screen. `?route=short` is a test-only fixture used by the
// deterministic boss/ending e2e tests; see ARCHITECTURE.md.
const short = new URLSearchParams(window.location.search).get('route') === 'short';
startApp(app, GAME_DATA, { short });
