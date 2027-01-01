import 'pixi.js/unsafe-eval';
import { Application, Container, Graphics, Rectangle, Sprite, Text, type Texture } from 'pixi.js';
import { ItemState, type World, type WorldEvent } from '../core/world';
import { TUNING } from '../data/tuning';

/** 색은 회색뿐이고, 강조색 하나만 '줍는 순간'과 희귀품에 쓴다. */
const COLOR = { outside: 0xc9c9c5, floor: 0xefeeea, mark: 0xdcdbd6, ink: 0x23231f, accent: 0xff4f1f, paper: 0xffffff } as const;
const ITEM_TINTS = [0x8f8e88, 0x76756f, 0x5c5b56] as const;
const TEXTURE_RADIUS = 24;
const POPS = 90;

interface Pop { readonly view: Sprite; velocityX: number; velocityY: number; life: number; duration: number; grow: number }
interface Label { readonly view: Text; life: number }

class SpritePool {
  private used = 0;
  private readonly sprites: Sprite[] = [];
  readonly layer = new Container();
  begin(): void { this.used = 0; }
  take(texture: Texture): Sprite {
    let sprite = this.sprites[this.used];
    if (sprite === undefined) {
      sprite = new Sprite({ texture, anchor: 0.5 });
      this.sprites.push(sprite);
      this.layer.addChild(sprite);
    }
    this.used += 1;
    sprite.texture = texture;
    sprite.visible = true;
    return sprite;
  }
  end(): void {
    for (let index = this.used; index < this.sprites.length; index++) this.sprites[index].visible = false;
  }
}

export class Stage {
  readonly app = new Application();
  private readonly camera = new Container();
  private readonly ground = new Graphics();
  private readonly range = new Graphics();
  private readonly floorItems = new SpritePool();
  private readonly movingItems = new SpritePool();
  private readonly player = new Container();
  private readonly arrow = new Graphics();
  private readonly pops: Pop[] = [];
  private readonly labels: Label[] = [];
  private textures: Texture[] = [];
  private dot: Texture | undefined;
  private ring: Texture | undefined;
  private popIndex = 0;
  private labelIndex = 0;
  private readonly helpers = new Graphics();
  private readonly gauge = new Graphics();
  private squash = 0;
  private zoom = 0;
  private shownRange = 0;
  private time = 0;
  /** 아래쪽 단추에 가리는 높이. 캐릭터를 남은 영역의 가운데에 둔다. */
  panelHeight = 0;

  async start(parent: HTMLElement): Promise<void> {
    await this.app.init({
      resizeTo: parent, background: COLOR.outside, antialias: true, preference: 'webgl',
      resolution: Math.min(2, window.devicePixelRatio), autoDensity: true, autoStart: false,
    });
    parent.append(this.app.canvas);
    this.textures = this.makeItemTextures();
    this.dot = this.bake(new Graphics().circle(0, 0, 8).fill(0xffffff), 10);
    this.ring = this.bake(new Graphics().circle(0, 0, 40).stroke({ width: 4, color: 0xffffff }), 44);
    this.buildPlayer();
    this.arrow.poly([-9, -11, 13, 0, -9, 11]).fill(0xffffff);
    this.camera.addChild(this.ground, this.floorItems.layer, this.range, this.movingItems.layer, this.helpers, this.player, this.gauge);
    for (let index = 0; index < POPS; index++) {
      const view = new Sprite({ texture: this.dot, anchor: 0.5, visible: false });
      this.camera.addChild(view);
      this.pops.push({ view, velocityX: 0, velocityY: 0, life: 0, duration: 1, grow: 0 });
    }
    for (let index = 0; index < 4; index++) {
      const view = new Text({ text: '', anchor: 0.5, visible: false, style: { fontFamily: 'system-ui, sans-serif', fontWeight: '800', fontSize: 34, fill: COLOR.accent, stroke: { color: COLOR.paper, width: 7, join: 'round' } } });
      this.camera.addChild(view);
      this.labels.push({ view, life: 0 });
    }
    this.app.stage.addChild(this.camera, this.arrow);
  }

  private bake(shape: Graphics, half: number): Texture {
    return this.app.renderer.generateTexture({ target: shape, frame: new Rectangle(-half, -half, half * 2, half * 2), resolution: 2, antialias: true });
  }

  private makeItemTextures(): Texture[] {
    const r = TEXTURE_RADIUS;
    const white = 0xffffff;
    const shapes = [
      new Graphics().circle(0, 0, r).fill(white),
      new Graphics().roundRect(-r * 0.86, -r * 0.86, r * 1.72, r * 1.72, 7).fill(white),
      new Graphics().poly([0, -r, r * 0.95, r * 0.72, -r * 0.95, r * 0.72]).fill(white),
      new Graphics().circle(0, 0, r * 0.74).stroke({ width: r * 0.5, color: white }),
      new Graphics().roundRect(-r, -r * 0.42, r * 2, r * 0.84, 8).fill(white),
      new Graphics().regularPoly(0, 0, r, 6).fill(white),
    ];
    return shapes.map((shape) => this.bake(shape, r + 2));
  }

  private buildPlayer(): void {
    const r = TUNING.player.radius;
    this.player.addChild(
      new Graphics().circle(0, 0, r * 1.22).fill({ color: COLOR.ink, alpha: 0.2 }),
      new Graphics().circle(0, 0, r).fill(COLOR.ink).circle(r * 0.42, -5, 3.4).circle(r * 0.42, 5, 3.4).fill(COLOR.paper),
    );
  }

  /** 강화한 순간 범위가 튀어나오듯 커져, 무엇이 달라졌는지 보인다. */
  upgraded(text: string): void {
    this.shock(this.player.x, this.player.y, 2.6);
    this.say(this.player.x, this.player.y - 60, text, 0.75);
  }

  reset(world: World): void {
    this.shownRange = world.stats.range;
    this.zoom = 0;
    this.ground.clear().rect(0, 0, world.size, world.size).fill(COLOR.floor);
    // 바닥 표시는 움직이는 속도를 느끼게 하는 용도뿐이다.
    for (let x = 95; x < world.size; x += 190) for (let y = 95; y < world.size; y += 190) this.ground.rect(x - 5, y - 1, 10, 2).rect(x - 1, y - 5, 2, 10);
    this.ground.fill(COLOR.mark);
    if (world.mode === 'trail') {
      for (const depot of world.depots) {
        this.ground.circle(depot.x, depot.y, TUNING.depot.reach).fill({ color: COLOR.ink, alpha: 0.07 });
        this.ground.circle(depot.x, depot.y, TUNING.depot.radius).fill(COLOR.paper).stroke({ width: 5, color: COLOR.ink });
        this.ground.poly([depot.x - 15, depot.y - 8, depot.x + 15, depot.y - 8, depot.x, depot.y + 15]).fill(COLOR.ink);
      }
    }
    for (const pop of this.pops) { pop.life = 0; pop.view.visible = false; }
    for (const label of this.labels) { label.life = 0; label.view.visible = false; }
  }

  react(events: readonly WorldEvent[]): void {
    for (const event of events) {
      if (event.type === 'collect') {
        this.squash = Math.min(1, this.squash + 0.28 + event.size * 0.2);
        this.burst(event.x, event.y, event.rare ? 12 : 1 + event.size * 2, event.rare);
        if (event.rare) this.shock(event.x, event.y, 1.6);
      } else if (event.type === 'attach') {
        this.squash = Math.min(1, this.squash + 0.16);
        this.burst(event.x, event.y, 1, event.rare);
      } else if (event.type === 'unload') {
        this.shock(event.x, event.y, 1 + Math.min(2, event.count / 60));
        if (event.count >= 5) this.say(event.x, event.y - 46, `+${event.count}`, Math.min(1.7, 0.8 + event.count / 130));
      } else {
        this.say(this.player.x, this.player.y - 46, '가득 찼어요', 0.7);
      }
    }
  }

  private nextPop(): Pop {
    const pop = this.pops[this.popIndex];
    this.popIndex = (this.popIndex + 1) % this.pops.length;
    return pop;
  }

  private burst(x: number, y: number, count: number, rare: boolean): void {
    if (this.dot === undefined) return;
    for (let index = 0; index < count; index++) {
      const pop = this.nextPop();
      const direction = Math.random() * Math.PI * 2;
      const speed = 90 + Math.random() * 130;
      pop.view.texture = this.dot;
      pop.view.position.set(x, y);
      pop.view.scale.set(rare ? 0.6 : 0.34);
      pop.view.tint = rare ? COLOR.accent : COLOR.ink;
      pop.view.visible = true;
      Object.assign(pop, { velocityX: Math.cos(direction) * speed, velocityY: Math.sin(direction) * speed, life: 0.32, duration: 0.32, grow: 0 });
    }
  }

  private shock(x: number, y: number, strength: number): void {
    if (this.ring === undefined) return;
    const pop = this.nextPop();
    pop.view.texture = this.ring;
    pop.view.position.set(x, y);
    pop.view.scale.set(0.3);
    pop.view.tint = COLOR.accent;
    pop.view.visible = true;
    Object.assign(pop, { velocityX: 0, velocityY: 0, life: 0.35, duration: 0.35, grow: strength });
  }

  private say(x: number, y: number, text: string, scale: number): void {
    const label = this.labels[this.labelIndex];
    this.labelIndex = (this.labelIndex + 1) % this.labels.length;
    label.view.text = text;
    label.view.position.set(x, y);
    label.view.scale.set(scale);
    label.view.visible = true;
    label.life = 0.9;
  }

  /** mix는 직전 계산과 이번 계산 사이의 위치(0~1). */
  draw(world: World, mix: number, seconds: number): void {
    this.time += seconds;
    const { width, height } = this.app.screen;
    const viewHeight = height - this.panelHeight;
    // 넓은 화면에서도 휴대폰과 비슷한 범위가 보이게 확대한다.
    const base = Math.max(1, Math.min(1.9, Math.min(width / 520, viewHeight / 620)));
    // 강해질수록 조금씩 멀리서 본다. 너무 줄이면 물건 윤곽이 뭉개져 62%에서 멈춘다.
    const wanted = base * Math.max(0.62, 1.12 - world.stats.range / 230);
    const ease = 1 - Math.exp(-5 * seconds);
    this.zoom = this.zoom === 0 ? wanted : this.zoom + (wanted - this.zoom) * ease;
    this.shownRange += (world.stats.range - this.shownRange) * (1 - Math.exp(-12 * seconds));
    const { zoom } = this;
    const { player } = world;
    const x = player.previousX + (player.x - player.previousX) * mix;
    const y = player.previousY + (player.y - player.previousY) * mix;
    this.camera.scale.set(zoom);
    this.camera.position.set(width / 2 - x * zoom, viewHeight / 2 - y * zoom);
    const halfWidth = width / 2 / zoom + 24;
    const above = viewHeight / 2 / zoom + 24;
    const below = above + this.panelHeight / zoom;

    this.floorItems.begin();
    this.movingItems.begin();
    world.grid.forEachInRect(x - halfWidth, y - above, x + halfWidth, y + below, (id) => this.drawItem(world, id, mix, this.floorItems));
    for (let index = world.carried.length - 1; index >= 0; index--) this.drawItem(world, world.carried[index], mix, this.movingItems);
    for (const id of world.active) this.drawItem(world, id, mix, this.movingItems);
    this.floorItems.end();
    this.movingItems.end();

    this.squash = Math.max(0, this.squash - seconds * 7);
    this.player.position.set(x, y);
    this.player.rotation = player.facing;
    this.player.scale.set(1 + this.squash * 0.2);
    this.drawRange(x, y);
    this.drawHelpers(world, mix);
    this.drawGauge(world, x, y);
    this.drawArrow(world, x, y, width, viewHeight);
    this.moveEffects(seconds);
    this.app.render();
  }

  private drawItem(world: World, id: number, mix: number, pool: SpritePool): void {
    const sprite = pool.take(this.textures[world.shape[id]]);
    const size = world.sizeIndex[id];
    const rare = world.rare[id] === 1;
    sprite.x = world.previousX[id] + (world.x[id] - world.previousX[id]) * mix;
    sprite.y = world.previousY[id] + (world.y[id] - world.previousY[id]) * mix;
    sprite.rotation = world.angle[id];
    const flying = world.state[id] === ItemState.Pulled || world.state[id] === ItemState.Unloading;
    const pulse = rare ? 1.25 + Math.sin(this.time * 6 + id) * 0.12 : 1;
    sprite.scale.set((TUNING.sizes[size].radius / TEXTURE_RADIUS) * pulse);
    sprite.tint = rare || flying ? COLOR.accent : ITEM_TINTS[(id + size) % ITEM_TINTS.length];
  }

  private drawRange(x: number, y: number): void {
    this.range.clear().circle(x, y, this.shownRange).fill({ color: COLOR.accent, alpha: 0.08 }).stroke({ width: 2 / this.zoom, color: COLOR.accent, alpha: 0.7 });
  }

  private drawHelpers(world: World, mix: number): void {
    this.helpers.clear();
    const { radius } = TUNING.helper;
    for (const helper of world.helpers) {
      const x = helper.previousX + (helper.x - helper.previousX) * mix;
      const y = helper.previousY + (helper.y - helper.previousY) * mix;
      this.helpers.circle(x, y, radius + 5).fill(COLOR.paper).circle(x, y, radius + 1).fill(COLOR.ink).circle(x, y, 3.5).fill(COLOR.accent);
    }
  }

  /** 매단 양은 구석의 숫자 대신 캐릭터 옆에서 보인다. */
  private drawGauge(world: World, x: number, y: number): void {
    this.gauge.clear();
    if (world.mode !== 'trail' || world.carried.length === 0) return;
    const ratio = Math.min(1, world.carried.length / world.stats.capacity);
    const radius = TUNING.player.radius + 9;
    const from = -Math.PI / 2;
    this.gauge.moveTo(x, y - radius).arc(x, y, radius, from, from + Math.PI * 2 * ratio).stroke({ width: 5, color: ratio >= 1 ? COLOR.accent : COLOR.ink });
  }

  private drawArrow(world: World, x: number, y: number, width: number, viewHeight: number): void {
    const depot = world.nearestDepot();
    this.arrow.visible = false;
    if (depot === undefined) return;
    const dx = depot.x - x;
    const dy = depot.y - y;
    const zoom = this.camera.scale.x;
    const limitX = width / 2 - 26;
    const limitY = viewHeight / 2 - 26;
    const ratio = Math.max(Math.abs(dx * zoom) / limitX, Math.abs(dy * zoom) / limitY);
    this.arrow.visible = world.carried.length > 0 && ratio > 1;
    // 가득 찼을 때만 강조한다.
    this.arrow.tint = world.carried.length >= world.stats.capacity ? COLOR.accent : COLOR.ink;
    if (!this.arrow.visible) return;
    this.arrow.position.set(width / 2 + (dx * zoom) / ratio, Math.max(96, viewHeight / 2 + (dy * zoom) / ratio));
    this.arrow.rotation = Math.atan2(dy, dx);
  }

  private moveEffects(seconds: number): void {
    for (const pop of this.pops) {
      if (pop.life <= 0) continue;
      pop.life -= seconds;
      const left = Math.max(0, pop.life / pop.duration);
      pop.view.visible = left > 0;
      pop.view.alpha = left;
      pop.view.x += pop.velocityX * seconds;
      pop.view.y += pop.velocityY * seconds;
      if (pop.grow > 0) pop.view.scale.set(0.3 + (1 - left * left) * pop.grow);
    }
    for (const label of this.labels) {
      if (label.life <= 0) continue;
      label.life -= seconds;
      label.view.visible = label.life > 0;
      label.view.alpha = Math.min(1, label.life * 3);
      label.view.y -= seconds * 42;
    }
  }
}
