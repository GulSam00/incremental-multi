import type { StepInput } from '../core/world';

export type Steering = 'follow' | 'drag';

const KEYS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0],
};
/** 손가락이 캐릭터를 덮지 않게, 캐릭터가 손가락보다 위로 향한다. */
const FINGER_LIFT = 58;
const STICK_RADIUS = 46;
const FULL_SPEED_DISTANCE = 34;

/** 손가락 하나, 마우스, 키보드를 이동 방향 하나로 합친다. */
export class Controls {
  steering: Steering = 'follow';
  /** 화면에서 캐릭터가 있는 자리. 매 프레임 바깥에서 갱신한다. */
  playerScreen = { x: 0, y: 0 };
  onFirstTouch: () => void = () => undefined;
  private pointer: { id: number; x: number; y: number; originX: number; originY: number; touch: boolean } | undefined;
  private readonly keys = new Set<string>();
  private released = false;

  constructor(private readonly surface: HTMLElement) {
    surface.addEventListener('pointerdown', (event) => {
      if (this.pointer !== undefined || event.button !== 0) return;
      event.preventDefault();
      surface.setPointerCapture(event.pointerId);
      const { x, y } = this.local(event);
      this.pointer = { id: event.pointerId, x, y, originX: x, originY: y, touch: event.pointerType === 'touch' };
      this.onFirstTouch();
    });
    surface.addEventListener('pointermove', (event) => {
      if (this.pointer?.id !== event.pointerId) return;
      Object.assign(this.pointer, this.local(event));
      this.dragOrigin();
    });
    surface.addEventListener('pointerup', (event) => this.lift(event.pointerId, true));
    // 전화나 알림으로 끊긴 것은 '손을 뗐다'로 치지 않는다.
    surface.addEventListener('pointercancel', (event) => this.lift(event.pointerId, false));
    surface.addEventListener('contextmenu', (event) => event.preventDefault());
    window.addEventListener('keydown', (event) => {
      if (!(event.code in KEYS)) return;
      event.preventDefault();
      if (this.keys.size === 0) this.onFirstTouch();
      this.keys.add(event.code);
    });
    window.addEventListener('keyup', (event) => {
      if (this.keys.delete(event.code) && this.keys.size === 0) this.released = true;
    });
    window.addEventListener('blur', () => this.clear());
  }

  private local(event: PointerEvent): { x: number; y: number } {
    const box = this.surface.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  private lift(id: number, counts: boolean): void {
    if (this.pointer?.id !== id) return;
    this.pointer = undefined;
    if (counts) this.released = true;
  }

  /** 손가락이 조이스틱 반경을 넘으면 중심이 따라와, 방향을 바로 바꿀 수 있다. */
  private dragOrigin(): void {
    const { pointer } = this;
    if (pointer === undefined) return;
    const dx = pointer.x - pointer.originX;
    const dy = pointer.y - pointer.originY;
    const distance = Math.hypot(dx, dy);
    if (distance <= STICK_RADIUS) return;
    pointer.originX = pointer.x - (dx / distance) * STICK_RADIUS;
    pointer.originY = pointer.y - (dy / distance) * STICK_RADIUS;
  }

  clear(): void {
    this.pointer = undefined;
    this.keys.clear();
    this.released = false;
  }

  get active(): boolean {
    return this.pointer !== undefined || this.keys.size > 0;
  }

  read(): StepInput {
    const { released, pointer } = this;
    this.released = false;
    let x = 0;
    let y = 0;
    if (pointer !== undefined && this.steering === 'drag') {
      x = (pointer.x - pointer.originX) / STICK_RADIUS;
      y = (pointer.y - pointer.originY) / STICK_RADIUS;
    } else if (pointer !== undefined) {
      x = (pointer.x - this.playerScreen.x) / FULL_SPEED_DISTANCE;
      y = (pointer.y - (pointer.touch ? FINGER_LIFT : 0) - this.playerScreen.y) / FULL_SPEED_DISTANCE;
    } else {
      for (const code of this.keys) {
        x += KEYS[code][0];
        y += KEYS[code][1];
      }
    }
    const length = Math.max(1, Math.hypot(x, y));
    return { moveX: x / length, moveY: y / length, released };
  }
}
