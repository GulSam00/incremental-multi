import './style.css';
import { World } from './core/world';
import { MODES, TUNING, type Mode } from './data/tuning';
import { Controls } from './platform/controls';
import { loadRecords, saveRecords } from './platform/records';
import { Sound } from './platform/sound';
import { Stage } from './render/stage';

const SEED = 20270101;
const INFO: Readonly<Record<Mode, { name: string; how: string }>> = {
  magnet: { name: '끌어당기기', how: '가까이 지나가면 빨려 들어와요' },
  push: { name: '몰아서 담기', how: '밀어서 모으고, 손을 떼면 한 번에 담아요' },
  trail: { name: '매달고 오기', how: '닿으면 매달려요. 흰 수거함에 쏟으세요' },
};

function need<T extends HTMLElement>(id: string, kind: new () => T): T {
  const found = document.getElementById(id);
  if (!(found instanceof kind)) throw new Error(`화면 요소 #${id}을(를) 찾을 수 없습니다.`);
  return found;
}

async function main(): Promise<void> {
  const field = need('field', HTMLElement);
  const count = need('count', HTMLElement);
  const how = need('how', HTMLElement);
  const held = need('held', HTMLElement);
  const panel = need('panel', HTMLElement);
  const sheet = need('sheet', HTMLDialogElement);
  const table = need('records', HTMLTableSectionElement);
  const frames = need('frames', HTMLElement);
  const soundButton = need('sound', HTMLButtonElement);
  const modeButtons = Object.fromEntries(MODES.map((mode) => [mode, need(`mode-${mode}`, HTMLButtonElement)]));
  const steerButtons = { follow: need('steer-follow', HTMLButtonElement), drag: need('steer-drag', HTMLButtonElement) };

  const stage = new Stage();
  await stage.start(field);
  const controls = new Controls(stage.app.canvas);
  const sound = new Sound();
  controls.onFirstTouch = () => {
    sound.unlock();
    how.classList.add('quiet');
  };
  const records = loadRecords();
  let world = new World('magnet', SEED);
  let countBefore = 0;

  const begin = (mode: Mode): void => {
    // 같은 시드로 다시 깔아 세 방식을 같은 배치에서 비교한다.
    world = new World(mode, SEED);
    countBefore = 0;
    controls.clear();
    stage.reset(world);
    how.textContent = INFO[mode].how;
    how.classList.remove('quiet');
    for (const each of MODES) modeButtons[each].setAttribute('aria-pressed', String(each === mode));
  };
  for (const mode of MODES) modeButtons[mode].addEventListener('click', () => begin(mode));
  need('again', HTMLButtonElement).addEventListener('click', () => { sheet.close(); begin(world.mode); });

  for (const steering of ['follow', 'drag'] as const) {
    steerButtons[steering].addEventListener('click', () => {
      controls.steering = steering;
      steerButtons.follow.setAttribute('aria-pressed', String(steering === 'follow'));
      steerButtons.drag.setAttribute('aria-pressed', String(steering === 'drag'));
    });
  }
  soundButton.addEventListener('click', () => {
    sound.enabled = !sound.enabled;
    soundButton.textContent = sound.enabled ? '소리 켜짐' : '소리 꺼짐';
    soundButton.setAttribute('aria-pressed', String(sound.enabled));
    sound.unlock();
  });

  const times: number[] = [];
  const showRecords = (): void => {
    table.replaceChildren(...MODES.map((mode) => {
      const { seconds, collected } = records[mode];
      const row = document.createElement('tr');
      const cells = [INFO[mode].name, `${Math.floor(seconds / 60)}분 ${Math.floor(seconds % 60)}초`, collected.toLocaleString('ko-KR'), seconds >= 1 ? (collected / seconds).toFixed(1) : '-'];
      row.append(...cells.map((text) => Object.assign(document.createElement('td'), { textContent: text })));
      return row;
    }));
    const sorted = [...times].sort((a, b) => a - b);
    const typical = sorted[Math.floor(sorted.length / 2)];
    const slow = sorted[Math.floor(sorted.length * 0.95)];
    frames.textContent = typical === undefined ? '조금 플레이하면 표시돼요.' : `보통 ${Math.round(1 / typical)}fps, 느릴 때 ${Math.round(1 / slow)}fps`;
  };
  need('open', HTMLButtonElement).addEventListener('click', () => { controls.clear(); showRecords(); sheet.showModal(); });
  need('close', HTMLButtonElement).addEventListener('click', () => sheet.close());

  const measure = (): void => { stage.panelHeight = panel.offsetHeight; };
  new ResizeObserver(measure).observe(panel);
  measure();
  begin('magnet');

  let last = performance.now();
  let debt = 0;
  let unsaved = 0;
  const frame = (now: number): void => {
    const elapsed = (now - last) / 1000;
    last = now;
    // 탭을 떠났다 돌아왔을 때 밀린 시간을 한꺼번에 계산하지 않는다.
    const seconds = Math.min(0.1, elapsed);
    controls.playerScreen = { x: stage.app.screen.width / 2, y: (stage.app.screen.height - stage.panelHeight) / 2 };
    if (!sheet.open) {
      debt += seconds;
      if (controls.active) {
        records[world.mode].seconds += seconds;
        unsaved += seconds;
        if (elapsed < 0.5) times.push(elapsed);
        if (times.length > 900) times.shift();
      }
      while (debt >= TUNING.stepSeconds) {
        const events = world.step(controls.read());
        stage.react(events);
        sound.react(events);
        debt -= TUNING.stepSeconds;
      }
      if (world.collected !== countBefore) {
        records[world.mode].collected += world.collected - countBefore;
        countBefore = world.collected;
      }
      if (unsaved > 3) { saveRecords(records); unsaved = 0; }
    }
    count.textContent = world.collected.toLocaleString('ko-KR');
    held.textContent = world.mode === 'push' && world.pileCount > 0 ? `모은 것 ${world.pileCount}`
      : world.mode === 'trail' ? `매단 것 ${world.carried.length} / ${TUNING.trail.capacity}` : '';
    stage.draw(world, debt / TUNING.stepSeconds, seconds);
    requestAnimationFrame(frame);
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { controls.clear(); saveRecords(records); } });
  requestAnimationFrame(frame);
}

main().catch((error: unknown) => {
  console.error(error);
  const message = document.getElementById('how');
  if (message !== null) message.textContent = '화면을 열지 못했어요. 그래픽 가속(WebGL)이 켜져 있는지 확인하고 새로 고쳐 주세요.';
});
