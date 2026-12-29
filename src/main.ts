import './ui/theme/theme.css';
import './style.css';
import './ui/combat/cinematic.css';
import './ui/combat/relic-callout.css';
import './ui/endings.css';
import './ui/audio/audio.css';
import './ui/combat/combat.css';
import './ui/combat/stage-presence.css';
import './ui/combat/compact.css';
import './ui/map/map.css';
import './ui/nodes/nodes.css';
import './ui/nodes/places.css';
import './ui/combat/card-art.css';
import { GAME_DATA } from './data';
import { FIXTURES } from './game/types';
import { startApp } from './ui/app';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('Missing #app mount point');

// The only entry is the title screen. `?route=` selects a test-only fixture used by the
// deterministic e2e tests; see ARCHITECTURE.md.
const param = new URLSearchParams(window.location.search).get('route');
startApp(app, GAME_DATA, { route: FIXTURES.find((r) => r === param) });
