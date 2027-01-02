import './style.css';
import { KINDS } from './data/kinds';
import { Progress, statsFor } from './core/progress';
import { World } from './core/world';
import { MODES, PRESETS, TUNING, type Mode, type PresetName } from './data/tuning';
import { Controls } from './platform/controls';
import { Sound } from './platform/sound';
import { loadFont } from './platform/font';
import { Stage } from './render/stage';
import { UpgradeCards, formatNumber, setText, upgradeName } from './ui/cards';

const SEED = 20270101;
const HOW: Readonly<Record<Mode, string>> = {
  direct: '화면을 누른 채 움직이면 집게가 알아서 집어요',
  trail: '움직이면 줄에 매달려요. 수거차에 들르면 수당을 받아요',
};
const PRESET_NAMES: readonly PresetName[] = ['start', 'middle', 'late'];

function need<T extends HTMLElement>(id: string, kind: new () => T): T {
  const found = document.getElementById(id);
  if (!(found instanceof kind)) throw new Error(`화면 요소 #${id}을(를) 찾을 수 없습니다.`);
  return found;
}

function press(buttons: Readonly<Record<string, HTMLButtonElement>>, chosen: string): void {
  for (const [key, button] of Object.entries(buttons)) button.setAttribute('aria-pressed', String(key === chosen));
}

async function main(): Promise<void> {
  const field = need('field', HTMLElement);
  const count = need('count', HTMLElement);
  const next = need('next', HTMLElement);
  const coins = need('coins', HTMLElement);
  const how = need('how', HTMLElement);
  const panel = need('panel', HTMLElement);
  const sheet = need('sheet', HTMLDialogElement);
  const stats = need('stats', HTMLElement);
  const soundButton = need('sound', HTMLButtonElement);
  const modeButtons = Object.fromEntries(MODES.map((mode) => [mode, need(`mode-${mode}`, HTMLButtonElement)]));
  const presetButtons = Object.fromEntries(PRESET_NAMES.map((name) => [name, need(`preset-${name}`, HTMLButtonElement)]));
  const amountButtons = { normal: need('amount-normal', HTMLButtonElement), triple: need('amount-triple', HTMLButtonElement) };
  const steerButtons = { follow: need('steer-follow', HTMLButtonElement), drag: need('steer-drag', HTMLButtonElement) };

  await loadFont();
  const stage = new Stage();
  await stage.start(field);
  const controls = new Controls(stage.app.canvas);
  const sound = new Sound();
  controls.onFirstTouch = () => {
    sound.unlock();
    how.hidden = true;
  };

  let mode: Mode = 'direct';
  let preset: PresetName = 'start';
  let amount: 'normal' | 'triple' = 'normal';
  let world = new World(mode, SEED);
  let progress = new Progress(mode);
  let head = 0;
  let playing = 0;
  let done = false;

  const cards = new UpgradeCards(need('cards', HTMLElement), (upgrade) => {
    sound.unlock();
    if (!progress.buy(upgrade)) return;
    world.stats = statsFor(progress.levels);
    stage.upgraded(`${upgradeName(upgrade)} 강화!`);
    sound.upgraded();
    refresh();
  });

  const refresh = (): void => {
    setText(count, `${world.collected.toLocaleString('ko-KR')} / ${formatNumber(TUNING.goal)}`);
    const coming = KINDS[world.unlocked];
    setText(next, coming === undefined ? '모든 물건이 나왔어요' : `${coming.drawing.name}까지 ${(coming.unlockAt - world.collected).toLocaleString('ko-KR')}개`);
    setText(coins, formatNumber(progress.coins));
    cards.show(progress, mode);
  };
  const begin = (): void => {
    const from = PRESETS[preset];
    head = from.collected;
    world = new World(mode, SEED, TUNING.world.itemCount * (amount === 'triple' ? 3 : 1), head);
    progress = new Progress(mode, { ...from.levels });
    progress.coins = from.coins;
    world.stats = statsFor(progress.levels);
    playing = 0;
    done = false;
    controls.clear();
    stage.reset(world);
    how.textContent = HOW[mode];
    how.hidden = false;
    press(modeButtons, mode);
    press(presetButtons, preset);
    press(amountButtons, amount);
    refresh();
  };
  for (const each of MODES) modeButtons[each].addEventListener('click', () => { mode = each; begin(); sheet.close(); });
  for (const each of PRESET_NAMES) presetButtons[each].addEventListener('click', () => { preset = each; begin(); sheet.close(); });
  for (const each of ['normal', 'triple'] as const) amountButtons[each].addEventListener('click', () => { amount = each; begin(); sheet.close(); });
  for (const steering of ['follow', 'drag'] as const) {
    steerButtons[steering].addEventListener('click', () => {
      controls.steering = steering;
      press(steerButtons, steering);
    });
  }
  soundButton.addEventListener('click', () => {
    sound.enabled = !sound.enabled;
    soundButton.textContent = sound.enabled ? '소리 켜짐' : '소리 꺼짐';
    soundButton.setAttribute('aria-pressed', String(sound.enabled));
    sound.unlock();
  });

  const times: number[] = [];
  need('open', HTMLButtonElement).addEventListener('click', () => {
    controls.clear();
    const sorted = [...times].sort((a, b) => a - b);
    const typical = sorted[Math.floor(sorted.length / 2)];
    const slow = sorted[Math.floor(sorted.length * 0.95)];
    stats.textContent = typical === undefined || playing < 1 ? '조금 플레이하면 표시돼요.'
      : `움직인 시간 ${Math.floor(playing / 60)}분 ${Math.floor(playing % 60)}초, 초당 ${((world.collected - head) / playing).toFixed(1)}개. 화면은 보통 ${Math.round(1 / typical)}fps, 느릴 때 ${Math.round(1 / slow)}fps`;
    sheet.showModal();
  });
  need('close', HTMLButtonElement).addEventListener('click', () => sheet.close());

  // 그림 화면을 강화 카드 위까지만 둔다. 가려질 곳을 그리지 않고, 카드와 겹쳐 생기는 표시 오류도 막는다.
  const measure = (): void => {
    field.style.bottom = `${panel.offsetHeight}px`;
    stage.app.resize();
  };
  new ResizeObserver(measure).observe(panel);
  begin();
  measure();

  let last = performance.now();
  let debt = 0;
  let sinceRefresh = 0;
  const frame = (now: number): void => {
    const elapsed = (now - last) / 1000;
    last = now;
    // 탭을 떠났다 돌아왔을 때 밀린 시간을 한꺼번에 계산하지 않는다.
    const seconds = Math.min(0.1, elapsed);
    controls.playerScreen = { x: stage.app.screen.width / 2, y: stage.app.screen.height / 2 };
    if (!sheet.open) {
      debt += seconds;
      if (controls.active) {
        playing += seconds;
        if (elapsed < 0.5) times.push(elapsed);
        if (times.length > 900) times.shift();
      }
      while (debt >= TUNING.stepSeconds) {
        const events = world.step(controls.read());
        for (const event of events) if (event.type === 'collect') progress.coins += event.value;
        stage.react(events);
        sound.react(events);
        debt -= TUNING.stepSeconds;
      }
      if (!done && world.collected >= TUNING.goal) {
        done = true;
        how.textContent = `작업 완료! ${TUNING.goal.toLocaleString('ko-KR')}개를 수거했어요. 계속 일해도 돼요`;
        how.hidden = false;
      }
    }
    // 숫자와 카드는 1초에 10번만 바꾼다.
    sinceRefresh += seconds;
    if (sinceRefresh >= 0.1) {
      refresh();
      sinceRefresh = 0;
    }
    stage.draw(world, debt / TUNING.stepSeconds, seconds);
    requestAnimationFrame(frame);
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) controls.clear(); });
  requestAnimationFrame(frame);
}

main().catch((error: unknown) => {
  console.error(error);
  const message = document.getElementById('how');
  if (message !== null) message.textContent = '화면을 열지 못했어요. 그래픽 가속(WebGL)이 켜져 있는지 확인하고 새로 고쳐 주세요.';
});
