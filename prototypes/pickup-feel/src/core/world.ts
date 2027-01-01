import { TUNING, type Mode } from '../data/tuning';
import { SpatialGrid } from './grid';
import { createRandom } from './random';

export const ItemState = { Floor: 0, Pulled: 1, Carried: 2, Unloading: 3, Gone: 4 } as const;

export interface StepInput {
  /** 이동 방향과 세기. 길이는 0~1. */
  readonly moveX: number;
  readonly moveY: number;
  /** 이번 계산에서 손을 뗐는가. '몰아서 담기'에서 담는 신호다. */
  readonly released: boolean;
}

/** 화면과 소리는 이 사건만 보고 반응한다. 규칙은 화면을 모른다. */
export type WorldEvent =
  | { readonly type: 'collect'; readonly x: number; readonly y: number; readonly size: number; readonly rare: boolean }
  | { readonly type: 'attach'; readonly x: number; readonly y: number; readonly rare: boolean }
  | { readonly type: 'scoop'; readonly x: number; readonly y: number; readonly count: number }
  | { readonly type: 'unload'; readonly x: number; readonly y: number; readonly count: number }
  | { readonly type: 'full' };

export interface Point { x: number; y: number }

export class World {
  readonly size = TUNING.world.size;
  readonly count: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly previousX: Float32Array;
  readonly previousY: Float32Array;
  readonly state: Uint8Array;
  readonly sizeIndex: Uint8Array;
  readonly shape: Uint8Array;
  readonly rare: Uint8Array;
  readonly angle: Float32Array;
  readonly grid: SpatialGrid;
  readonly player = { x: 0, y: 0, previousX: 0, previousY: 0, velocityX: 0, velocityY: 0, facing: -Math.PI / 2 };
  readonly depots: readonly Point[];
  /** 바닥을 떠나 매 계산마다 움직이는 물건. */
  readonly active: number[] = [];
  readonly carried: number[] = [];
  collected = 0;
  pileCount = 0;
  pileRadius: number = TUNING.push.zoneBase;

  private readonly velocityX: Float32Array;
  private readonly velocityY: Float32Array;
  private readonly age: Float32Array;
  private readonly goal: Uint8Array;
  private readonly path: Point[] = [];
  private turn = 0;
  private unloadBudget = 0;
  private unloadRun = 0;
  private wasFull = false;
  private pushed: number[] = [];
  private events: WorldEvent[] = [];

  constructor(readonly mode: Mode, seed: number, count: number = TUNING.world.itemCount) {
    this.count = count;
    this.x = new Float32Array(count);
    this.y = new Float32Array(count);
    this.previousX = new Float32Array(count);
    this.previousY = new Float32Array(count);
    this.velocityX = new Float32Array(count);
    this.velocityY = new Float32Array(count);
    this.age = new Float32Array(count);
    this.angle = new Float32Array(count);
    this.state = new Uint8Array(count);
    this.sizeIndex = new Uint8Array(count);
    this.shape = new Uint8Array(count);
    this.rare = new Uint8Array(count);
    this.goal = new Uint8Array(count);
    this.grid = new SpatialGrid(this.size, TUNING.world.cell, count);

    const middle = this.size / 2;
    const near = TUNING.depot.inset;
    const far = this.size - near;
    this.depots = [{ x: middle, y: middle - 150 }, { x: near, y: near }, { x: far, y: near }, { x: near, y: far }, { x: far, y: far }];
    this.player.x = this.player.previousX = middle;
    this.player.y = this.player.previousY = middle;
    this.path.push({ x: middle, y: middle });
    this.scatter(createRandom(seed));
  }

  private scatter(random: () => number): void {
    const { clusterCount, clusterShare, clusterSpread, startClear } = TUNING.world;
    const inside = (value: number): number => Math.max(24, Math.min(this.size - 24, value));
    const clusters = Array.from({ length: clusterCount }, () => ({ x: random() * this.size, y: random() * this.size }));
    for (let id = 0; id < this.count; id++) {
      let x = random() * this.size;
      let y = random() * this.size;
      if (random() < clusterShare) {
        const cluster = clusters[Math.floor(random() * clusters.length)];
        const distance = Math.sqrt(-2 * Math.log(1 - random())) * clusterSpread;
        const direction = random() * Math.PI * 2;
        x = cluster.x + Math.cos(direction) * distance;
        y = cluster.y + Math.sin(direction) * distance;
      }
      const fromStartX = x - this.size / 2;
      const fromStartY = y - this.size / 2;
      const fromStart = Math.hypot(fromStartX, fromStartY);
      if (fromStart < startClear) {
        const scale = (startClear + fromStart) / Math.max(1, fromStart);
        x = this.size / 2 + fromStartX * scale;
        y = this.size / 2 + fromStartY * scale;
      }
      this.x[id] = this.previousX[id] = inside(x);
      this.y[id] = this.previousY[id] = inside(y);
      this.grid.place(id, this.x[id], this.y[id]);

      let roll = random();
      let size = 0;
      while (size < TUNING.sizes.length - 1 && roll >= TUNING.sizes[size].share) roll -= TUNING.sizes[size++].share;
      this.sizeIndex[id] = size;
      this.shape[id] = Math.floor(random() * 6);
      this.rare[id] = random() < TUNING.rareChance ? 1 : 0;
      this.angle[id] = random() * Math.PI * 2;
    }
  }

  step(input: StepInput): readonly WorldEvent[] {
    const dt = TUNING.stepSeconds;
    this.events = [];
    this.rememberPositions();
    this.movePlayer(input, dt);
    switch (this.mode) {
      case 'magnet':
        this.pullNearby(TUNING.magnet.range);
        break;
      case 'push':
        this.pushPile(dt);
        if (input.released) this.scoop();
        break;
      case 'trail':
        this.attachNearby();
        this.dragCarried(dt);
        this.unload(dt);
        break;
    }
    this.moveActive(dt);
    return this.events;
  }

  nearestDepot(): Point {
    return this.depots.reduce((best, depot) => (this.distanceTo(depot) < this.distanceTo(best) ? depot : best));
  }

  private distanceTo(point: Point): number {
    return Math.hypot(point.x - this.player.x, point.y - this.player.y);
  }

  private rememberPositions(): void {
    this.player.previousX = this.player.x;
    this.player.previousY = this.player.y;
    for (const list of [this.active, this.carried, this.pushed]) {
      for (const id of list) {
        this.previousX[id] = this.x[id];
        this.previousY[id] = this.y[id];
      }
    }
  }

  private movePlayer(input: StepInput, dt: number): void {
    const { player } = this;
    const length = Math.hypot(input.moveX, input.moveY);
    const limit = length > 1 ? 1 / length : 1;
    const load = this.carried.length / TUNING.trail.capacity;
    const speed = TUNING.player.speed * (1 - TUNING.trail.slowdownAtFull * load) * limit;
    const blend = 1 - Math.exp(-TUNING.player.response * dt);
    player.velocityX += (input.moveX * speed - player.velocityX) * blend;
    player.velocityY += (input.moveY * speed - player.velocityY) * blend;
    const margin = TUNING.player.radius;
    player.x = Math.max(margin, Math.min(this.size - margin, player.x + player.velocityX * dt));
    player.y = Math.max(margin, Math.min(this.size - margin, player.y + player.velocityY * dt));
    if (length > 0.08) {
      const wanted = Math.atan2(input.moveY, input.moveX);
      const turn = Math.atan2(Math.sin(wanted - player.facing), Math.cos(wanted - player.facing));
      const most = this.mode === 'push' ? TUNING.push.turnRate * dt : Math.PI;
      player.facing += Math.max(-most, Math.min(most, turn));
    }
    const last = this.path[0];
    if (Math.hypot(player.x - last.x, player.y - last.y) >= 4) {
      this.path.unshift({ x: player.x, y: player.y });
      if (this.path.length > 220) this.path.pop();
    }
  }

  private forEachFloorItem(x: number, y: number, radius: number, visit: (id: number, distance: number) => void): void {
    this.grid.forEachInRect(x - radius, y - radius, x + radius, y + radius, (id) => {
      const distance = Math.hypot(this.x[id] - x, this.y[id] - y);
      if (distance <= radius) visit(id, distance);
    });
  }

  /** goal 0은 플레이어, 1 이상은 수거함 번호 + 1. */
  private startPull(id: number, goal: number, delay: number): void {
    this.grid.remove(id);
    this.state[id] = goal === 0 ? ItemState.Pulled : ItemState.Unloading;
    this.goal[id] = goal;
    this.age[id] = -delay;
    this.previousX[id] = this.x[id];
    this.previousY[id] = this.y[id];
    const target = goal === 0 ? this.player : this.depots[goal - 1];
    const dx = this.x[id] - target.x;
    const dy = this.y[id] - target.y;
    const distance = Math.max(1, Math.hypot(dx, dy));
    this.velocityX[id] = (dx / distance) * TUNING.pull.recoil;
    this.velocityY[id] = (dy / distance) * TUNING.pull.recoil;
    this.active.push(id);
  }

  private pullNearby(range: number): void {
    this.forEachFloorItem(this.player.x, this.player.y, range, (id) => this.startPull(id, 0, 0));
  }

  private moveActive(dt: number): void {
    const { startSpeed, acceleration, maxSpeed, recoilSeconds } = TUNING.pull;
    let kept = 0;
    for (const id of this.active) {
      const age = (this.age[id] += dt);
      const goal = this.goal[id];
      const target = goal === 0 ? this.player : this.depots[goal - 1];
      if (age > 0) {
        const dx = target.x - this.x[id];
        const dy = target.y - this.y[id];
        const distance = Math.hypot(dx, dy);
        if (age > recoilSeconds) {
          const drag = TUNING.sizes[this.sizeIndex[id]].drag;
          const speed = Math.min(maxSpeed, startSpeed + (acceleration * (age - recoilSeconds)) / drag);
          if (distance <= TUNING.player.radius * 0.6 + speed * dt) {
            this.finish(id, target);
            continue;
          }
          this.velocityX[id] = (dx / distance) * speed;
          this.velocityY[id] = (dy / distance) * speed;
        }
        this.x[id] += this.velocityX[id] * dt;
        this.y[id] += this.velocityY[id] * dt;
        this.angle[id] += dt * 9;
      }
      this.active[kept++] = id;
    }
    this.active.length = kept;
  }

  private finish(id: number, at: Point): void {
    this.state[id] = ItemState.Gone;
    this.collected += 1;
    this.events.push({ type: 'collect', x: at.x, y: at.y, size: this.sizeIndex[id], rare: this.rare[id] === 1 });
  }

  /** 앞쪽의 더미를 통째로 옮기고 서로 겹치지 않게 밀어낸다. 더미가 커질수록 밀 수 있는 범위도 넓어진다. */
  private pushPile(dt: number): void {
    const { player } = this;
    const { reach, zoneBase, zonePerRoot, zoneMax, grip, gather } = TUNING.push;
    const radius = Math.min(zoneMax, zoneBase + Math.sqrt(this.pileCount) * zonePerRoot);
    this.pileRadius = radius;
    const ahead = reach + radius * 0.5;
    const centerX = player.x + Math.cos(player.facing) * ahead;
    const centerY = player.y + Math.sin(player.facing) * ahead;
    const moveX = (player.x - player.previousX) * grip;
    const moveY = (player.y - player.previousY) * grip;
    const moving = Math.hypot(moveX, moveY) > 0.05;
    const pile: number[] = [];
    this.forEachFloorItem(centerX, centerY, radius, (id) => pile.push(id));
    this.pileCount = pile.length;
    const before = this.pushed;
    this.pushed = pile;
    for (const id of before) {
      this.previousX[id] = this.x[id];
      this.previousY[id] = this.y[id];
    }
    if (!moving) return;

    for (const id of pile) {
      this.previousX[id] = this.x[id];
      this.previousY[id] = this.y[id];
      this.x[id] += moveX + (centerX - this.x[id]) * gather * dt;
      this.y[id] += moveY + (centerY - this.y[id]) * gather * dt;
      const fromX = this.x[id] - player.x;
      const fromY = this.y[id] - player.y;
      const distance = Math.max(0.01, Math.hypot(fromX, fromY));
      const keep = TUNING.player.radius + this.radiusOf(id);
      if (distance < keep) {
        this.x[id] = player.x + (fromX / distance) * keep;
        this.y[id] = player.y + (fromY / distance) * keep;
      }
    }
    // 큰 더미는 절반씩 번갈아 밀어내 저사양 휴대폰의 계산량을 줄인다.
    this.turn = 1 - this.turn;
    for (let index = this.turn; index < pile.length; index += 2) this.separate(pile[index]);
    for (const id of pile) {
      this.x[id] = Math.max(8, Math.min(this.size - 8, this.x[id]));
      this.y[id] = Math.max(8, Math.min(this.size - 8, this.y[id]));
      this.grid.place(id, this.x[id], this.y[id]);
    }
  }

  private radiusOf(id: number): number {
    return TUNING.sizes[this.sizeIndex[id]].radius;
  }

  private separate(id: number): void {
    const own = this.radiusOf(id);
    const reach = own + TUNING.sizes[TUNING.sizes.length - 1].radius;
    this.grid.forEachInRect(this.x[id] - reach, this.y[id] - reach, this.x[id] + reach, this.y[id] + reach, (other) => {
      if (other === id) return;
      const dx = this.x[other] - this.x[id];
      const dy = this.y[other] - this.y[id];
      const distance = Math.hypot(dx, dy);
      // 조금 겹치게 두어야 쌓인 느낌이 난다.
      const overlap = (own + this.radiusOf(other)) * 0.82 - distance;
      if (overlap <= 0 || distance < 0.01) return;
      const shift = (overlap * TUNING.push.spread) / distance;
      this.x[id] -= dx * shift;
      this.y[id] -= dy * shift;
      this.x[other] += dx * shift;
      this.y[other] += dy * shift;
    });
  }

  private scoop(): void {
    const { player } = this;
    const ahead = TUNING.push.reach + this.pileRadius * 0.5;
    const radius = Math.max(TUNING.push.minScoop, this.pileRadius + TUNING.push.scoopMargin);
    const centerX = player.x + Math.cos(player.facing) * ahead;
    const centerY = player.y + Math.sin(player.facing) * ahead;
    let count = 0;
    this.forEachFloorItem(centerX, centerY, radius, (id) => {
      const fromPlayer = Math.hypot(this.x[id] - player.x, this.y[id] - player.y);
      this.startPull(id, 0, fromPlayer * 0.0012);
      count += 1;
    });
    this.pushed = [];
    this.pileCount = 0;
    if (count > 0) this.events.push({ type: 'scoop', x: centerX, y: centerY, count });
  }

  private attachNearby(): void {
    const { range, capacity } = TUNING.trail;
    let blocked = false;
    this.forEachFloorItem(this.player.x, this.player.y, range, (id) => {
      if (this.carried.length >= capacity) {
        blocked = true;
        return;
      }
      this.grid.remove(id);
      this.state[id] = ItemState.Carried;
      this.previousX[id] = this.x[id];
      this.previousY[id] = this.y[id];
      this.carried.push(id);
      this.events.push({ type: 'attach', x: this.x[id], y: this.y[id], rare: this.rare[id] === 1 });
    });
    if (blocked && !this.wasFull) this.events.push({ type: 'full' });
    this.wasFull = blocked || (this.wasFull && this.carried.length >= capacity);
  }

  private dragCarried(dt: number): void {
    const { perRow, spacing, lead, follow } = TUNING.trail;
    const blend = 1 - Math.exp(-follow * dt);
    let segment = 0;
    let walked = 0;
    for (let index = 0; index < this.carried.length; index++) {
      const id = this.carried[index];
      const wanted = lead + Math.floor(index / perRow) * spacing;
      while (segment < this.path.length - 1) {
        const a = this.path[segment];
        const b = this.path[segment + 1];
        const length = Math.hypot(a.x - b.x, a.y - b.y);
        if (walked + length >= wanted) break;
        walked += length;
        segment += 1;
      }
      const from = this.path[segment];
      const to = this.path[Math.min(segment + 1, this.path.length - 1)];
      const length = Math.max(0.01, Math.hypot(from.x - to.x, from.y - to.y));
      // 아직 걸어온 길이 짧으면 마지막 점에 겹쳐 모인다.
      const along = Math.min(1, Math.max(0, (wanted - walked) / length));
      const side = ((index % perRow) - (perRow - 1) / 2) * spacing;
      const normalX = (to.y - from.y) / length;
      const normalY = (from.x - to.x) / length;
      const targetX = from.x + (to.x - from.x) * along + normalX * side;
      const targetY = from.y + (to.y - from.y) * along + normalY * side;
      this.x[id] += (targetX - this.x[id]) * blend;
      this.y[id] += (targetY - this.y[id]) * blend;
    }
  }

  private unload(dt: number): void {
    const depot = this.nearestDepot();
    if (this.carried.length === 0 || this.distanceTo(depot) > TUNING.depot.reach) {
      if (this.unloadRun > 0) this.events.push({ type: 'unload', x: depot.x, y: depot.y, count: this.unloadRun });
      this.unloadRun = 0;
      this.unloadBudget = 0;
      return;
    }
    this.unloadBudget += TUNING.trail.unloadPerSecond * dt;
    while (this.unloadBudget >= 1) {
      const id = this.carried.shift();
      if (id === undefined) break;
      this.unloadBudget -= 1;
      this.unloadRun += 1;
      this.startPull(id, this.depots.indexOf(depot) + 1, 0);
    }
  }
}
