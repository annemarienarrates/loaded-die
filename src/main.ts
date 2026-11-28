import './style.css';
import { Game } from './game/Game';

const root = document.getElementById('app')!;
new Game(root).start();
