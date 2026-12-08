import './ui/theme/theme.css';
import './style.css';
import { titleScreen } from './ui/title';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('Missing #app mount point');
app.append(titleScreen());
