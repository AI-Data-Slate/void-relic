import './ui/theme/theme.css';
import './style.css';
import './ui/combat/cinematic.css';
import './ui/endings.css';
import './ui/combat/combat.css';
import './ui/map/map.css';
import './ui/nodes/nodes.css';
import { GAME_DATA } from './data';
import { startApp } from './ui/app';
import { newCombat } from './ui/combat/controller';
import { mountCombat, type CombatScreen } from './ui/combat/screen';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('Missing #app mount point');
const mount = app;

const params = new URLSearchParams(window.location.search);
const fight = params.get('fight');

if (fight) {
  // Debug entry for a single fight: /?fight=<encounterId>&seed=<seed>
  const seed = params.get('seed') ?? 'debug';
  let screen: CombatScreen | undefined;
  const start = (): void => {
    screen?.destroy();
    const ctl = newCombat(GAME_DATA.content, GAME_DATA.encounters, fight, seed);
    screen = mountCombat(mount, ctl, start);
  };
  start();
} else {
  startApp(mount, GAME_DATA, { short: params.get('route') === 'short' });
}
