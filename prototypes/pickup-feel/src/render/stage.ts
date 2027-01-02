import 'pixi.js/unsafe-eval';
import { Application, Color, Container, Graphics, Sprite, Text, Texture, TilingSprite } from 'pixi.js';
import { type World, type WorldEvent } from '../core/world';
import { KINDS } from '../data/kinds';
import { ARROW, RARE, SHOE, TRAINEE, TRUCK, WORKER, type Drawing } from '../data/objects';
import { TUNING } from '../data/tuning';
import { DOT, TILE, UI_COLOR, paintAlley, paintDots } from './dots';
import { makeCanvas } from './pen';

/** 집게는 가까운 몇 개에만 그린다. 모두 그리면 후반에 화면이 선으로 덮인다. */
const MAX_TONGS = 7;
/** 도트는 돌리면 점이 깨지므로 방향마다 새로 굽는다. */
const DIRECTIONS = 16;
const SIZE = { rare: 21, truck: 74, worker: TUNING.player.radius * 2, trainee: TUNING.helper.radius * 2, shoe: 7, arrow: 15 } as const;
const POPS = 160;
/** 글꼴의 점이 게임의 점과 같은 크기가 되는 값. 갈무리14는 15px일 때 점 하나가 1px이다. */
const LABEL_SIZE = 15 * DOT;
const QUARTER = Math.PI / 2;

interface Pop { readonly view: Sprite; velocityX: number; velocityY: number; life: number }
interface Pictures {
  readonly kinds: readonly Texture[]; readonly rare: Texture; readonly truck: Texture;
  /** 방향별 그림. */
  readonly worker: readonly Texture[]; readonly trainee: readonly Texture[]; readonly shoe: readonly Texture[]; readonly arrow: readonly Texture[];
}
interface Label { readonly view: Text; life: number }

class SpritePool {
  private used = 0;
  private readonly sprites: Sprite[] = [];
  readonly layer = new Container();
  begin(): void { this.used = 0; }
  take(texture: Texture): Sprite {
    let sprite = this.sprites[this.used];
    if (sprite === undefined) {
      sprite = new Sprite({ texture, anchor: 0.5, scale: DOT });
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
  private readonly ground = new TilingSprite({ texture: Texture.EMPTY, width: TUNING.world.size, height: TUNING.world.size });
  private readonly depots = new Container();
  private readonly range = new Graphics();
  private readonly floorItems = new SpritePool();
  private readonly movingItems = new SpritePool();
  private readonly tongs = new Graphics();
  private readonly player = new Container();
  private readonly worker = new Sprite({ anchor: 0.5, scale: DOT });
  private readonly shoes = [new Sprite({ anchor: 0.5, scale: DOT }), new Sprite({ anchor: 0.5, scale: DOT })] as const;
  private readonly arrow = new Sprite({ anchor: 0.5 });
  private readonly pops: Pop[] = [];
  private readonly labels: Label[] = [];
  private pictures: Pictures | undefined;
  private popIndex = 0;
  private labelIndex = 0;
  private readonly helpers = new SpritePool();
  private readonly helperAngles: number[] = [];
  private stride = 0;
  private readonly gauge = new Graphics();
  private zoom = 0;
  private shownRange = 0;
  private time = 0;

  async start(parent: HTMLElement): Promise<void> {
    await this.app.init({
      resizeTo: parent, background: UI_COLOR.outside, antialias: true, preference: 'webgl',
      resolution: Math.min(2, window.devicePixelRatio), autoDensity: true, autoStart: false,
    });
    parent.append(this.app.canvas);
    this.pictures = this.drawAll();
    this.player.addChild(...this.shoes, this.worker);
    this.camera.addChild(this.ground, this.depots, this.range, this.floorItems.layer, this.tongs, this.movingItems.layer, this.helpers.layer);
    for (let index = 0; index < POPS; index++) {
      const view = new Sprite({ texture: Texture.WHITE, anchor: 0.5, visible: false });
      this.camera.addChild(view);
      this.pops.push({ view, velocityX: 0, velocityY: 0, life: 0 });
    }
    // 줍는 조각이 주인공을 가리지 않게, 주인공을 조각 위에 둔다.
    this.camera.addChild(this.player, this.gauge);
    for (let index = 0; index < 4; index++) {
      const view = new Text({ text: '', anchor: 0.5, visible: false, resolution: 1, textureStyle: { scaleMode: 'nearest' }, style: { fontFamily: 'Galmuri14', fontSize: LABEL_SIZE, fill: UI_COLOR.accent, stroke: { color: UI_COLOR.ink, width: DOT * 4, join: 'miter' } } });
      this.camera.addChild(view);
      this.labels.push({ view, life: 0 });
    }
    this.app.stage.addChild(this.camera, this.arrow);
  }

  /** radius는 게임에서 보일 반지름. 그 크기에 맞는 점 수로 굽고, 언제나 DOT배로만 확대한다. */
  private draft(drawing: Drawing, radius: number, angle = 0, hero = false): Texture {
    const unit = radius / DOT;
    const body = makeCanvas(2 * Math.ceil(unit * 1.35 + 3));
    body.pen.translate(body.canvas.width / 2, body.canvas.width / 2);
    paintDots(body.pen, drawing, unit, angle);
    return this.upload(hero ? this.outline(body.canvas) : body.canvas);
  }

  /** 물건이 빽빽해도 주인공을 놓치지 않게, 주인공에게만 밝은 테두리를 한 점 두른다. */
  private outline(body: HTMLCanvasElement): HTMLCanvasElement {
    const edge = makeCanvas(body.width);
    edge.pen.drawImage(body, 0, 0);
    edge.pen.globalCompositeOperation = 'source-in';
    edge.pen.fillStyle = new Color(UI_COLOR.paper).toHex();
    edge.pen.fillRect(0, 0, body.width, body.width);
    const { canvas, pen } = makeCanvas(body.width);
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) pen.drawImage(edge.canvas, x, y);
    pen.drawImage(body, 0, 0);
    return canvas;
  }

  /** 점이 번지지 않게 그대로 확대한다. */
  private upload(canvas: HTMLCanvasElement): Texture {
    const texture = Texture.from(canvas);
    texture.source.scaleMode = 'nearest';
    return texture;
  }

  private drawAll(): Pictures {
    const turns = (drawing: Drawing, radius: number, hero = false): Texture[] => Array.from(
      { length: DIRECTIONS }, (_, index) => this.draft(drawing, radius, (index / DIRECTIONS) * Math.PI * 2, hero),
    );
    const ground = makeCanvas(TILE / DOT);
    paintAlley(ground.pen);
    this.ground.texture = this.upload(ground.canvas);
    this.ground.tileScale.set(DOT);
    return {
      kinds: KINDS.map((kind) => this.draft(kind.drawing, kind.radius)), rare: this.draft(RARE, SIZE.rare), truck: this.draft(TRUCK, SIZE.truck),
      worker: turns(WORKER, SIZE.worker, true), trainee: turns(TRAINEE, SIZE.trainee), shoe: turns(SHOE, SIZE.shoe), arrow: turns(ARROW, SIZE.arrow),
    };
  }

  /** 가장 가까운 방향의 그림을 고른다. */
  private face(sprite: Sprite, pictures: readonly Texture[], angle: number): void {
    const turn = Math.round((angle / (Math.PI * 2)) * pictures.length) % pictures.length;
    sprite.texture = pictures[turn < 0 ? turn + pictures.length : turn];
  }

  private placeDepots(world: World): void {
    for (const old of this.depots.removeChildren()) old.destroy();
    if (this.pictures === undefined) return;
    for (const depot of world.depots) {
      const zone = new Graphics();
      this.dotRing(zone, depot.x, depot.y, TUNING.depot.reach, 2, 1);
      zone.fill(UI_COLOR.accent);
      this.depots.addChild(zone, new Sprite({ texture: this.pictures.truck, anchor: 0.5, scale: DOT, x: depot.x, y: depot.y }));
    }
  }

  /** 점을 격자에 맞춰 원으로 찍는다. thick은 점 몇 개 굵기인지, part는 채울 비율이다. */
  private dotRing(view: Graphics, x: number, y: number, radius: number, thick: number, part: number): void {
    const count = Math.round((radius * Math.PI) / (DOT * thick * 1.3));
    for (let index = 0; index < count * part; index++) {
      const angle = (index / count) * Math.PI * 2 - QUARTER;
      view.rect(Math.round((x + Math.cos(angle) * radius) / DOT) * DOT, Math.round((y + Math.sin(angle) * radius) / DOT) * DOT, thick * DOT, thick * DOT);
    }
  }

  /** 강화한 순간 점이 둥글게 퍼져, 무엇이 달라졌는지 눈이 간다. */
  upgraded(text: string): void {
    this.shock(this.player.x, this.player.y, 1.5);
    this.say(this.player.x, this.player.y - 60, text);
  }

  reset(world: World): void {
    this.shownRange = world.stats.range;
    this.zoom = 0;
    this.placeDepots(world);
    for (const pop of this.pops) { pop.life = 0; pop.view.visible = false; }
    for (const label of this.labels) { label.life = 0; label.view.visible = false; }
  }

  react(events: readonly WorldEvent[]): void {
    for (const event of events) {
      if (event.type === 'collect') {
        this.burst(event.x, event.y, event.rare ? 12 : 1 + Math.round(event.heavy * 3), event.rare);
        if (event.rare) this.shock(event.x, event.y, 1);
      } else if (event.type === 'attach') {
        this.burst(event.x, event.y, 1, event.rare);
      } else if (event.type === 'unload') {
        this.shock(event.x, event.y, 1 + Math.min(1, event.count / 100));
        if (event.count >= 5) this.say(event.x, event.y - 46, `+${event.count}`);
      } else if (event.type === 'unlock') {
        this.shock(this.player.x, this.player.y, 2);
        this.say(this.player.x, this.player.y - 60, `새 물건: ${KINDS[event.kind].drawing.name}`);
      } else {
        this.say(this.player.x, this.player.y - 46, '가득 찼어요');
      }
    }
  }

  private nextPop(): Pop {
    const pop = this.pops[this.popIndex];
    this.popIndex = (this.popIndex + 1) % this.pops.length;
    return pop;
  }

  private throwDot(x: number, y: number, direction: number, speed: number, dots: number, bright: boolean, seconds: number): void {
    const pop = this.nextPop();
    pop.view.position.set(x, y);
    pop.view.setSize(DOT * dots);
    pop.view.tint = bright ? UI_COLOR.accent : UI_COLOR.paper;
    pop.view.visible = true;
    Object.assign(pop, { velocityX: Math.cos(direction) * speed, velocityY: Math.sin(direction) * speed, life: seconds });
  }

  private burst(x: number, y: number, count: number, rare: boolean): void {
    for (let index = 0; index < count; index++) this.throwDot(x, y, Math.random() * Math.PI * 2, 90 + Math.random() * 130, rare ? 3 : 2, rare, 0.32);
  }

  private shock(x: number, y: number, strength: number): void {
    for (let index = 0; index < 20; index++) this.throwDot(x, y, (index / 20) * Math.PI * 2, 190 * strength, 2, true, 0.35);
  }

  private say(x: number, y: number, text: string): void {
    const label = this.labels[this.labelIndex];
    this.labelIndex = (this.labelIndex + 1) % this.labels.length;
    label.view.text = text;
    label.view.position.set(x, y);
    label.view.visible = true;
    label.life = 1.1;
  }

  /** mix는 직전 계산과 이번 계산 사이의 위치(0~1). */
  draw(world: World, mix: number, seconds: number): void {
    const { pictures } = this;
    if (pictures === undefined) return;
    this.time += seconds;
    const { width, height } = this.app.screen;
    // 넓은 화면에서도 휴대폰과 비슷한 범위가 보이게 확대한다.
    const base = Math.max(1, Math.min(1.9, Math.min(width / 520, height / 620)));
    // 강해질수록 조금씩 멀리서 본다. 너무 줄이면 물건 윤곽이 뭉개져 62%에서 멈춘다.
    const smooth = base * Math.max(0.62, 1.12 - world.stats.range / 230);
    // 도트는 점 하나가 화면 픽셀의 정수배일 때만 고르게 보인다.
    const perDot = DOT * this.app.renderer.resolution;
    const wanted = Math.max(1, Math.round(smooth * perDot)) / perDot;
    const ease = 1 - Math.exp(-5 * seconds);
    this.zoom = this.zoom === 0 ? wanted : this.zoom + (wanted - this.zoom) * ease;
    if (Math.abs(wanted - this.zoom) < 0.003) this.zoom = wanted;
    this.shownRange += (world.stats.range - this.shownRange) * (1 - Math.exp(-12 * seconds));
    const { zoom } = this;
    const { player } = world;
    const x = player.previousX + (player.x - player.previousX) * mix;
    const y = player.previousY + (player.y - player.previousY) * mix;
    this.camera.scale.set(zoom);
    this.camera.position.set(width / 2 - x * zoom, height / 2 - y * zoom);
    const halfWidth = width / 2 / zoom + 24;
    const above = height / 2 / zoom + 24;

    this.floorItems.begin();
    this.movingItems.begin();
    world.grid.forEachInRect(x - halfWidth, y - above, x + halfWidth, y + above, (id) => this.drawItem(pictures, world, id, mix, this.floorItems));
    for (let index = world.carried.length - 1; index >= 0; index--) this.drawItem(pictures, world, world.carried[index], mix, this.movingItems);
    for (const id of world.active) this.drawItem(pictures, world, id, mix, this.movingItems);
    this.floorItems.end();
    this.movingItems.end();

    this.player.position.set(x, y);
    this.walk(pictures, player.facing, Math.hypot(player.velocityX, player.velocityY), seconds);
    this.drawRange(x, y);
    this.drawTongs(world, x, y, mix);
    this.drawHelpers(pictures, world, mix, seconds);
    this.drawGauge(world, x, y);
    this.drawArrow(pictures, world, x, y, width, height);
    this.moveEffects(seconds);
    this.app.render();
  }

  private drawItem(pictures: Pictures, world: World, id: number, mix: number, pool: SpritePool): void {
    const rare = world.rare[id] === 1;
    const sprite = pool.take(rare ? pictures.rare : pictures.kinds[world.kind[id]]);
    sprite.x = world.previousX[id] + (world.x[id] - world.previousX[id]) * mix;
    sprite.y = world.previousY[id] + (world.y[id] - world.previousY[id]) * mix;
    // 직각으로만 돌려야 점이 깨지지 않는다.
    sprite.rotation = rare ? 0 : Math.round(world.angle[id] / QUARTER) * QUARTER;
  }

  /** 발을 번갈아 내디뎌, 미끄러지지 않고 걷는 것처럼 보이게 한다. */
  private walk(pictures: Pictures, facing: number, speed: number, seconds: number): void {
    this.stride += speed * seconds * 0.075;
    const swing = Math.sin(this.stride) * Math.min(1, speed / 60);
    const cos = Math.cos(facing);
    const sin = Math.sin(facing);
    this.shoes.forEach((shoe, index) => {
      const side = index === 0 ? -1 : 1;
      const forward = 3 - swing * 12 * side;
      shoe.position.set(forward * cos - side * 7 * sin, forward * sin + side * 7 * cos);
      this.face(shoe, pictures.shoe, facing);
    });
    this.face(this.worker, pictures.worker, facing);
  }

  /** 도트 화풍의 선. 점을 격자에 맞춰 찍는다. */
  private dotLine(view: Graphics, fromX: number, fromY: number, toX: number, toY: number, thick: number): void {
    const steps = Math.ceil(Math.max(Math.abs(toX - fromX), Math.abs(toY - fromY)) / DOT);
    for (let step = 0; step <= steps; step++) {
      const ratio = steps === 0 ? 0 : step / steps;
      view.rect(Math.round((fromX + (toX - fromX) * ratio) / DOT) * DOT - (thick * DOT) / 2, Math.round((fromY + (toY - fromY) * ratio) / DOT) * DOT - (thick * DOT) / 2, thick * DOT, thick * DOT);
    }
  }

  private drawRange(x: number, y: number): void {
    this.range.clear();
    this.dotRing(this.range, x, y, this.shownRange, 1, 1);
    this.range.fill({ color: UI_COLOR.paper, alpha: 0.85 });
  }

  /** 왜 움직이기만 해도 모이는지를 보여 준다. 집게가 물건을 집어 등에 멘 통으로 가져온다. */
  private drawTongs(world: World, x: number, y: number, mix: number): void {
    this.tongs.clear();
    if (world.mode !== 'direct') return;
    // 후임이 멀리서 주운 것은 청소부의 집게로 그리지 않는다.
    const length = this.shownRange * 1.2;
    const near = world.active.map((id) => ({
      x: world.previousX[id] + (world.x[id] - world.previousX[id]) * mix,
      y: world.previousY[id] + (world.y[id] - world.previousY[id]) * mix,
    })).filter((item) => Math.hypot(item.x - x, item.y - y) <= length).slice(-MAX_TONGS);
    if (near.length === 0) return;
    for (const [thick, color] of [[3, UI_COLOR.ink], [1, UI_COLOR.paper]] as const) {
      for (const item of near) this.dotLine(this.tongs, x, y, item.x, item.y, thick);
      this.tongs.fill(color);
    }
  }

  private drawHelpers(pictures: Pictures, world: World, mix: number, seconds: number): void {
    this.helpers.begin();
    const turn = 1 - Math.exp(-10 * seconds);
    world.helpers.forEach((helper, index) => {
      const dx = helper.x - helper.previousX;
      const dy = helper.y - helper.previousY;
      const before = this.helperAngles[index] ?? 0;
      const wanted = Math.hypot(dx, dy) > 0.2 ? Math.atan2(dy, dx) : before;
      const angle = before + Math.atan2(Math.sin(wanted - before), Math.cos(wanted - before)) * turn;
      this.helperAngles[index] = angle;
      const sprite = this.helpers.take(pictures.trainee[0]);
      sprite.position.set(helper.previousX + dx * mix, helper.previousY + dy * mix);
      this.face(sprite, pictures.trainee, angle);
    });
    this.helpers.end();
  }

  /** 매단 양은 구석의 숫자 대신 캐릭터 옆에서 보인다. */
  private drawGauge(world: World, x: number, y: number): void {
    this.gauge.clear();
    if (world.mode !== 'trail' || world.carried.length === 0) return;
    const ratio = Math.min(1, world.carried.length / world.stats.capacity);
    this.dotRing(this.gauge, x, y, SIZE.worker + 8, 2, ratio);
    this.gauge.fill(ratio >= 1 ? UI_COLOR.accent : UI_COLOR.paper);
  }

  private drawArrow(pictures: Pictures, world: World, x: number, y: number, width: number, height: number): void {
    const depot = world.nearestDepot();
    this.arrow.visible = false;
    if (depot === undefined) return;
    const dx = depot.x - x;
    const dy = depot.y - y;
    const limitX = width / 2 - 26;
    const limitY = height / 2 - 26;
    const ratio = Math.max(Math.abs(dx * this.zoom) / limitX, Math.abs(dy * this.zoom) / limitY);
    this.arrow.visible = world.carried.length > 0 && ratio > 1;
    if (!this.arrow.visible) return;
    // 가득 찼을 때만 강조한다.
    this.arrow.alpha = world.carried.length >= world.stats.capacity ? 1 : 0.55;
    this.arrow.scale.set(DOT * this.zoom);
    this.arrow.position.set(width / 2 + (dx * this.zoom) / ratio, Math.max(96, height / 2 + (dy * this.zoom) / ratio));
    this.face(this.arrow, pictures.arrow, Math.atan2(dy, dx));
  }

  private moveEffects(seconds: number): void {
    for (const pop of this.pops) {
      if (pop.life <= 0) continue;
      pop.life -= seconds;
      pop.view.visible = pop.life > 0;
      pop.view.x += pop.velocityX * seconds;
      pop.view.y += pop.velocityY * seconds;
    }
    for (const label of this.labels) {
      if (label.life <= 0) continue;
      label.life -= seconds;
      label.view.visible = label.life > 0;
      label.view.y -= seconds * 42;
    }
  }
}
