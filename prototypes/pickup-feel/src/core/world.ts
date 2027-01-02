import { KINDS, heaviness } from '../data/kinds';
import { TUNING, noLevels, type Mode } from '../data/tuning';
import { SpatialGrid } from './grid';
import { statsFor, type Stats } from './progress';
import { createRandom } from './random';

export const ItemState = { Floor: 0, Pulled: 1, Carried: 2, Unloading: 3, Gone: 4 } as const;

export interface StepInput {
  /** 이동 방향과 세기. 길이는 0~1. */
  readonly moveX: number;
  readonly moveY: number;
}

/** 화면과 소리는 이 사건만 보고 반응한다. 규칙은 화면을 모른다. */
export type WorldEvent =
  | { readonly type: 'collect'; readonly x: number; readonly y: number; readonly heavy: number; readonly rare: boolean; readonly value: number }
  | { readonly type: 'attach'; readonly x: number; readonly y: number; readonly rare: boolean }
  | { readonly type: 'unload'; readonly x: number; readonly y: number; readonly count: number }
  | { readonly type: 'unlock'; readonly kind: number }
  | { readonly type: 'full' };

export interface Point { x: number; y: number }
export interface Helper extends Point { previousX: number; previousY: number; target: number }

export class World {
  readonly size = TUNING.world.size;
  readonly count: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly previousX: Float32Array;
  readonly previousY: Float32Array;
  readonly state: Uint8Array;
  /** KINDS의 번호. */
  readonly kind: Uint8Array;
  readonly rare: Uint8Array;
  readonly angle: Float32Array;
  readonly grid: SpatialGrid;
  readonly player = { x: 0, y: 0, previousX: 0, previousY: 0, velocityX: 0, velocityY: 0, facing: -Math.PI / 2 };
  readonly depots: readonly Point[];
  /** 바닥을 떠나 매 계산마다 움직이는 물건. */
  readonly active: number[] = [];
  readonly carried: number[] = [];
  readonly helpers: Helper[] = [];
  /** 강화하면 바깥에서 바꿔 끼운다. */
  stats: Stats = statsFor(noLevels());
  collected: number;
  /** 지금까지 나오기 시작한 종류의 수. */
  unlocked = 1;

  private readonly velocityX: Float32Array;
  private readonly velocityY: Float32Array;
  private readonly age: Float32Array;
  private readonly goal: Uint8Array;
  private readonly path: Point[] = [];
  private unloadBudget = 0;
  private unloadRun = 0;
  private wasFull = false;
  private clock = 0;
  private readonly waiting: { readonly id: number; readonly at: number }[] = [];
  private readonly random: () => number;
  private readonly clusters: readonly Point[];
  private events: WorldEvent[] = [];

  constructor(readonly mode: Mode, seed: number, count: number = TUNING.world.itemCount, collected = 0) {
    this.collected = collected;
    while (this.canUnlock()) this.unlocked += 1;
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
    this.kind = new Uint8Array(count);
    this.rare = new Uint8Array(count);
    this.goal = new Uint8Array(count);
    this.grid = new SpatialGrid(this.size, TUNING.world.cell, count);

    const { perSide } = TUNING.depot;
    const gap = this.size / perSide;
    this.depots = mode === 'trail'
      ? Array.from({ length: perSide * perSide }, (_, index) => ({ x: ((index % perSide) + 0.5) * gap, y: (Math.floor(index / perSide) + 0.5) * gap }))
      : [];
    const start = { x: this.size / 2, y: this.size / 2 };
    this.player.x = this.player.previousX = start.x;
    this.player.y = this.player.previousY = start.y;
    this.path.push(start);
    this.random = createRandom(seed);
    this.clusters = Array.from({ length: TUNING.world.clusterCount }, () => ({ x: this.random() * this.size, y: this.random() * this.size }));
    for (let id = 0; id < count; id++) {
      this.pickKind(id);
      this.angle[id] = this.random() * Math.PI * 2;
      this.putOnFloor(id, TUNING.world.startClear);
    }
  }

  private canUnlock(): boolean {
    return this.unlocked < KINDS.length && this.collected >= KINDS[this.unlocked].unlockAt;
  }

  private pickKind(id: number): void {
    const open = KINDS.slice(0, this.unlocked);
    let roll = this.random() * open.reduce((sum, kind) => sum + kind.share, 0);
    const found = open.findIndex((kind) => (roll -= kind.share) < 0);
    this.kind[id] = Math.max(0, found);
    this.rare[id] = this.unlocked >= TUNING.rare.fromKinds && this.random() < TUNING.rare.chance ? 1 : 0;
  }

  /** 새 종류를 연다. 다시 채워질 때까지 기다리면 늦으므로, 화면 밖 물건 일부를 새 종류로 바꾼다. */
  private unlockKinds(): void {
    while (this.canUnlock()) {
      const added = this.unlocked++;
      const share = KINDS[added].share / KINDS.slice(0, this.unlocked).reduce((sum, kind) => sum + kind.share, 0);
      for (let id = 0; id < this.count; id++) {
        if (this.state[id] !== ItemState.Floor || this.random() >= share) continue;
        if (Math.hypot(this.x[id] - this.player.x, this.y[id] - this.player.y) < TUNING.world.mixDistance) continue;
        this.kind[id] = added;
        this.rare[id] = 0;
      }
      this.events.push({ type: 'unlock', kind: added });
    }
  }

  /** 무리 지어 놓되, 플레이어에게서 clear보다 가까우면 다시 뽑는다. */
  private putOnFloor(id: number, clear: number): void {
    const { clusterShare, clusterSpread } = TUNING.world;
    const inside = (value: number): number => Math.max(24, Math.min(this.size - 24, value));
    let x = 0;
    let y = 0;
    for (let attempt = 0; attempt < 12; attempt++) {
      x = this.random() * this.size;
      y = this.random() * this.size;
      if (this.random() < clusterShare) {
        const cluster = this.clusters[Math.floor(this.random() * this.clusters.length)];
        const distance = Math.sqrt(-2 * Math.log(1 - this.random())) * clusterSpread;
        const direction = this.random() * Math.PI * 2;
        x = inside(cluster.x + Math.cos(direction) * distance);
        y = inside(cluster.y + Math.sin(direction) * distance);
      }
      if (Math.hypot(x - this.player.x, y - this.player.y) > clear) break;
    }
    this.x[id] = this.previousX[id] = inside(x);
    this.y[id] = this.previousY[id] = inside(y);
    this.state[id] = ItemState.Floor;
    this.grid.place(id, this.x[id], this.y[id]);
  }

  /** 주운 자리는 비워 두지 않는다. 화면 밖에서 새 물건이 나타나 바닥 정리가 되지 않게 한다. */
  private refill(dt: number): void {
    this.clock += dt;
    while (this.waiting.length > 0 && this.waiting[0].at <= this.clock) {
      const next = this.waiting.shift();
      if (next === undefined) return;
      this.pickKind(next.id);
      this.putOnFloor(next.id, TUNING.world.respawnDistance);
    }
  }

  step(input: StepInput): readonly WorldEvent[] {
    const dt = TUNING.stepSeconds;
    this.events = [];
    this.rememberPositions();
    this.movePlayer(input, dt);
    this.takeNearby(this.player.x, this.player.y, this.stats.range);
    this.moveHelpers(input, dt);
    if (this.mode === 'trail') {
      this.dragCarried(dt);
      this.unload(dt);
    }
    this.moveActive(dt);
    this.unlockKinds();
    this.refill(dt);
    return this.events;
  }

  nearestDepot(): Point | undefined {
    return this.depots.reduce<Point | undefined>((best, depot) => (best === undefined || this.distanceTo(depot) < this.distanceTo(best) ? depot : best), undefined);
  }

  private distanceTo(point: Point): number {
    return Math.hypot(point.x - this.player.x, point.y - this.player.y);
  }

  private rememberPositions(): void {
    this.player.previousX = this.player.x;
    this.player.previousY = this.player.y;
    for (const list of [this.active, this.carried]) {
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
    const load = this.carried.length / this.stats.capacity;
    const speed = this.stats.speed * (1 - TUNING.trail.slowdownAtFull * load) * limit;
    const blend = 1 - Math.exp(-TUNING.player.response * dt);
    player.velocityX += (input.moveX * speed - player.velocityX) * blend;
    player.velocityY += (input.moveY * speed - player.velocityY) * blend;
    const margin = TUNING.player.radius;
    player.x = Math.max(margin, Math.min(this.size - margin, player.x + player.velocityX * dt));
    player.y = Math.max(margin, Math.min(this.size - margin, player.y + player.velocityY * dt));
    if (length > 0.08) player.facing = Math.atan2(input.moveY, input.moveX);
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
  private startPull(id: number, goal: number): void {
    this.grid.remove(id);
    this.state[id] = goal === 0 ? ItemState.Pulled : ItemState.Unloading;
    this.goal[id] = goal;
    this.age[id] = 0;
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

  /** 두 방식의 차이는 여기뿐이다. 바로 획득하거나, 꼬리에 매단다. */
  private take(id: number): boolean {
    if (this.mode === 'direct') {
      this.startPull(id, 0);
      return true;
    }
    if (this.carried.length >= this.stats.capacity) return false;
    this.grid.remove(id);
    this.state[id] = ItemState.Carried;
    this.previousX[id] = this.x[id];
    this.previousY[id] = this.y[id];
    this.carried.push(id);
    this.events.push({ type: 'attach', x: this.x[id], y: this.y[id], rare: this.rare[id] === 1 });
    return true;
  }

  private takeNearby(x: number, y: number, range: number): void {
    let blocked = false;
    this.forEachFloorItem(x, y, range, (id) => {
      if (!this.take(id)) blocked = true;
    });
    if (blocked && !this.wasFull) this.events.push({ type: 'full' });
    this.wasFull = blocked || (this.wasFull && this.carried.length >= this.stats.capacity);
  }

  /** 도우미도 플레이어가 움직일 때만 일한다. '이동하면 수집'이라는 틀을 지키기 위해서다. */
  private moveHelpers(input: StepInput, dt: number): void {
    const { player, helpers } = this;
    while (helpers.length < this.stats.helper) helpers.push({ x: player.x, y: player.y, previousX: player.x, previousY: player.y, target: -1 });
    const moving = Math.hypot(input.moveX, input.moveY) > 0.08;
    const { leash, reach, speedRatio } = TUNING.helper;
    helpers.forEach((helper, index) => {
      helper.previousX = helper.x;
      helper.previousY = helper.y;
      const free = this.mode === 'direct' || this.carried.length < this.stats.capacity;
      const valid = helper.target >= 0 && this.state[helper.target] === ItemState.Floor
        && Math.hypot(this.x[helper.target] - player.x, this.y[helper.target] - player.y) < leash + this.stats.range;
      if (!valid) helper.target = moving && free ? this.findFor(index) : -1;
      const around = (index / helpers.length) * Math.PI * 2 + this.clock * 0.8;
      const goalX = helper.target >= 0 && moving ? this.x[helper.target] : player.x + Math.cos(around) * 40;
      const goalY = helper.target >= 0 && moving ? this.y[helper.target] : player.y + Math.sin(around) * 40;
      const distance = Math.hypot(goalX - helper.x, goalY - helper.y);
      const pace = Math.min(distance, this.stats.speed * speedRatio * dt);
      if (distance > 0.01) {
        helper.x += ((goalX - helper.x) / distance) * pace;
        helper.y += ((goalY - helper.y) / distance) * pace;
      }
      if (moving) this.forEachFloorItem(helper.x, helper.y, reach, (id) => { this.take(id); });
    });
  }

  /** 도우미마다 맡는 방향을 나눠, 같은 물건으로 몰리지 않게 한다. */
  private findFor(index: number): number {
    const { player, helpers, stats } = this;
    const direction = player.facing + ((index + 0.5) / helpers.length - 0.5) * Math.PI * 1.4;
    const away = stats.range + TUNING.helper.leash * 0.5;
    const centerX = player.x + Math.cos(direction) * away;
    const centerY = player.y + Math.sin(direction) * away;
    let best = -1;
    let bestDistance = Infinity;
    this.forEachFloorItem(centerX, centerY, TUNING.helper.leash * 0.5, (id, distance) => {
      if (distance < bestDistance) {
        best = id;
        bestDistance = distance;
      }
    });
    return best;
  }

  private moveActive(dt: number): void {
    const { startSpeed, acceleration, maxSpeed, recoilSeconds, heavyDrag } = TUNING.pull;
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
          const drag = 1 + heaviness(KINDS[this.kind[id]]) * heavyDrag;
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
    this.waiting.push({ id, at: this.clock + TUNING.world.respawnSeconds });
    const rare = this.rare[id] === 1;
    const value = rare ? TUNING.rare.value : KINDS[this.kind[id]].value;
    this.events.push({ type: 'collect', x: at.x, y: at.y, heavy: heaviness(KINDS[this.kind[id]]), rare, value });
  }

  private dragCarried(dt: number): void {
    const { spacing, lead, follow, rowsAtFull } = TUNING.trail;
    // 많이 매달수록 길이보다 폭이 늘어, 꼬리 끝이 화면 밖으로 사라지지 않는다.
    const perRow = Math.max(4, Math.ceil(this.stats.capacity / rowsAtFull));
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
    if (depot === undefined) return;
    if (this.carried.length === 0 || this.distanceTo(depot) > TUNING.depot.reach) {
      if (this.unloadRun > 0) this.events.push({ type: 'unload', x: depot.x, y: depot.y, count: this.unloadRun });
      this.unloadRun = 0;
      this.unloadBudget = 0;
      return;
    }
    this.unloadBudget += Math.max(TUNING.trail.unloadPerSecond, this.stats.capacity) * dt;
    while (this.unloadBudget >= 1) {
      const id = this.carried.shift();
      if (id === undefined) break;
      this.unloadBudget -= 1;
      this.unloadRun += 1;
      this.startPull(id, this.depots.indexOf(depot) + 1);
    }
  }
}
