import './ui/encounter-dialog.css';
import './styles.css';
import { TacticalController } from './ui/tactical/game';
import './ui/tactical/styles.css';
import './ui/tactical/realm.css';
import './ui/highlights.css';
import './ui/action-dialog.css';
import './ui/event-banner.css';
import './ui/combat-fx.css';
import './ui/art/tokens.css';
import './ui/tactical/navigation.css';
import './ui/tactical/hud.css';
import './ui/tactical/turn-report.css';
import { mountArtFallback } from './ui/art/manifest';
import { mountActionArtFallback, preloadActionArt } from './ui/art/action-art';
import { preloadCityArt } from './ui/art/city-art.generated';
import { mountFullscreen } from './ui/fullscreen';
import type { ScenarioId } from './core/types';

const app = document.getElementById('app');
if (app) {
  mountArtFallback(app);
  mountActionArtFallback(app);
  // 菜单阶段空闲预取场景画与近景城池位图，弹窗打开与镜头推近即有图可用
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(() => { preloadActionArt(); preloadCityArt(); }, { timeout: 5000 });
  else window.setTimeout(() => { preloadActionArt(); preloadCityArt(); }, 1000);
  const params = new URLSearchParams(window.location.search);
  const requested = params.get('scenario');
  const scenario: ScenarioId | undefined = requested === 'classic' || requested === 'heroes'
    ? requested : params.get('heroes') === '1' ? 'heroes' : undefined;
  new TacticalController(app, scenario, 'choose');
  const menu = app.querySelector<HTMLElement>('.tac-menu > div, .top-menu');
  if (menu) mountFullscreen(menu.querySelector<HTMLElement>('[data-display-options]') ?? menu);
}
