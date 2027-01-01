import 'pixi.js/unsafe-eval';
import { Application, Color, Container, Graphics, Rectangle, Sprite, Text, Texture, TilingSprite } from 'pixi.js';
import { type World, type WorldEvent } from '../core/world';
import { OBJECTS, RARE, SHOE, TRAINEE, TRUCK, WORKER, type Drawing } from '../data/objects';
import { TUNING } from '../data/tuning';
import { makeCanvas } from './skins/pen';
import { SKINS, TILE, type Skin, type SkinId } from './skins';

/** 그림의 1이 텍스처에서 몇 픽셀인지. 가장 크게 보일 때도 흐려지지 않을 크기다. */
const UNIT = 64;
/** 작은 물건일수록 판정보다 크게 그려야 무엇인지 알아본다. */
const DRAW_SCALE = [1.6, 1.45, 1.35] as const;
const RARE_RADIUS = 21;
/** 집게는 가까운 몇 개에만 그린다. 모두 그리면 후반에 화면이 선으로 덮인다. */
const MAX_TONGS = 7;
const WORKER_SCALE = 2;
/** 주인공 테두리 두께(텍스처 픽셀). */
const HERO_EDGE = 7;
/** 도트는 돌리면 점이 깨지므로 방향마다 새로 굽는다. */
const DIRECTIONS = 16;
const SIZE = { rare: RARE_RADIUS, truck: 74, worker: TUNING.player.radius * WORKER_SCALE, trainee: TUNING.helper.radius * 2, shoe: 7 } as const;
const POPS = 90;

interface Pop { readonly view: Sprite; velocityX: number; velocityY: number; life: number; duration: number; grow: number }
/** scale을 곱하면 게임에서의 크기가 된다. */
interface Picture { readonly texture: Texture; readonly scale: number }
/** 화풍 하나로 구운 그림 한 벌. */
interface Look {
  readonly skin: Skin; readonly ground: Texture;
  readonly items: readonly (readonly Picture[])[]; readonly rare: Picture; readonly truck: Picture;
  /** 방향별 그림. 매끈한 화풍은 한 장을 돌려 쓴다. */
  readonly worker: readonly Picture[]; readonly trainee: readonly Picture[]; readonly shoe: readonly Picture[];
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
  private readonly ground = new TilingSprite({ texture: Texture.EMPTY, width: TUNING.world.size, height: TUNING.world.size });
  private readonly depots = new Container();
  private readonly range = new Graphics();
  private readonly floorItems = new SpritePool();
  private readonly movingItems = new SpritePool();
  private readonly tongs = new Graphics();
  private readonly player = new Container();
  private readonly worker = new Sprite({ anchor: 0.5 });
  private readonly shoes = [new Sprite({ anchor: 0.5 }), new Sprite({ anchor: 0.5 })] as const;
  private readonly arrow = new Graphics();
  private readonly pops: Pop[] = [];
  private readonly labels: Label[] = [];
  private readonly looks = new Map<SkinId, Look>();
  private look: Look | undefined;
  private dot: Texture | undefined;
  private ring: Texture | undefined;
  private popIndex = 0;
  private labelIndex = 0;
  private readonly helpers = new SpritePool();
  private readonly helperAngles: number[] = [];
  private stride = 0;
  private readonly gauge = new Graphics();
  private squash = 0;
  private zoom = 0;
  private shownRange = 0;
  private time = 0;
  /** 아래쪽 단추에 가리는 높이. 캐릭터를 남은 영역의 가운데에 둔다. */
  panelHeight = 0;

  async start(parent: HTMLElement): Promise<void> {
    await this.app.init({
      resizeTo: parent, antialias: true, preference: 'webgl',
      resolution: Math.min(2, window.devicePixelRatio), autoDensity: true, autoStart: false,
    });
    parent.append(this.app.canvas);
    this.dot = this.bake(new Graphics().circle(0, 0, 8).fill(0xffffff), 10);
    this.ring = this.bake(new Graphics().circle(0, 0, 40).stroke({ width: 4, color: 0xffffff }), 44);
    this.player.addChild(...this.shoes, this.worker);
    this.arrow.poly([-9, -11, 13, 0, -9, 11]).fill(0xffffff);
    this.camera.addChild(this.ground, this.depots, this.range, this.floorItems.layer, this.tongs, this.movingItems.layer, this.helpers.layer, this.player, this.gauge);
    for (let index = 0; index < POPS; index++) {
      const view = new Sprite({ texture: this.dot, anchor: 0.5, visible: false });
      this.camera.addChild(view);
      this.pops.push({ view, velocityX: 0, velocityY: 0, life: 0, duration: 1, grow: 0 });
    }
    for (let index = 0; index < 4; index++) {
      const view = new Text({ text: '', anchor: 0.5, visible: false, style: { fontFamily: 'system-ui, sans-serif', fontWeight: '800', fontSize: 34, stroke: { width: 8, join: 'round' } } });
      this.camera.addChild(view);
      this.labels.push({ view, life: 0 });
    }
    this.app.stage.addChild(this.camera, this.arrow);
  }

  private bake(shape: Graphics, half: number): Texture {
    return this.app.renderer.generateTexture({ target: shape, frame: new Rectangle(-half, -half, half * 2, half * 2), resolution: 2, antialias: true });
  }

  /** radius는 게임에서 보일 반지름. 도트는 그 크기에 맞춰 점 단위로 굽는다. */
  private draft(drawing: Drawing, skin: Skin, radius: number, seed: number, angle = 0, hero = false): Picture {
    const unit = skin.dot === undefined ? UNIT : radius / skin.dot;
    const size = 2 * Math.ceil(unit * 1.35 + 3);
    const body = makeCanvas(size);
    body.pen.translate(size / 2, size / 2);
    skin.paint(body.pen, drawing, unit, seed, angle);
    return { texture: this.upload(hero ? this.outline(body.canvas, skin) : body.canvas, skin), scale: radius / unit };
  }

  /** 물건이 빽빽해도 주인공을 놓치지 않게, 주인공에게만 종이색 테두리를 두른다. */
  private outline(body: HTMLCanvasElement, skin: Skin): HTMLCanvasElement {
    const edge = makeCanvas(body.width);
    edge.pen.drawImage(body, 0, 0);
    edge.pen.globalCompositeOperation = 'source-in';
    edge.pen.fillStyle = new Color(skin.paper).toHex();
    edge.pen.fillRect(0, 0, body.width, body.width);
    const { canvas, pen } = makeCanvas(body.width);
    for (let turn = 0; turn < 16; turn++) {
      const x = Math.cos((turn / 8) * Math.PI);
      const y = Math.sin((turn / 8) * Math.PI);
      if (skin.dot === undefined) pen.drawImage(edge.canvas, x * HERO_EDGE, y * HERO_EDGE);
      else pen.drawImage(edge.canvas, Math.round(x), Math.round(y));
    }
    pen.drawImage(body, 0, 0);
    return canvas;
  }

  /** 매끈한 화풍은 축소본을 만들어 지글거림을 막고, 도트는 점이 번지지 않게 그대로 확대한다. */
  private upload(canvas: HTMLCanvasElement, skin: Skin): Texture {
    const texture = Texture.from(canvas);
    texture.source.autoGenerateMipmaps = skin.dot === undefined;
    texture.source.scaleMode = skin.dot === undefined ? 'linear' : 'nearest';
    return texture;
  }

  private makeLook(skin: Skin): Look {
    const draft = (drawing: Drawing, radius: number, seed: number): Picture => this.draft(drawing, skin, radius, seed);
    const turns = (drawing: Drawing, radius: number, seed: number, hero = false): Picture[] => Array.from(
      { length: skin.dot === undefined ? 1 : DIRECTIONS },
      (_, index) => this.draft(drawing, skin, radius, seed, (index / DIRECTIONS) * Math.PI * 2, hero),
    );
    const ground = makeCanvas(TILE / (skin.dot ?? 1));
    skin.paintGround(ground.pen);
    return {
      skin, ground: this.upload(ground.canvas, skin),
      items: OBJECTS.map((row, size) => row.map((drawing, shape) => draft(drawing, TUNING.sizes[size].radius * DRAW_SCALE[size], size * 10 + shape))),
      rare: draft(RARE, SIZE.rare, 90), truck: draft(TRUCK, SIZE.truck, 94),
      worker: turns(WORKER, SIZE.worker, 91, true), trainee: turns(TRAINEE, SIZE.trainee, 92), shoe: turns(SHOE, SIZE.shoe, 93),
    };
  }

  /** 한 장뿐이면 돌리고, 방향별 그림이 있으면 가장 가까운 것을 고른다. */
  private face(sprite: Sprite, pictures: readonly Picture[], angle: number): void {
    const turn = Math.round((angle / (Math.PI * 2)) * pictures.length);
    const picture = pictures[((turn % pictures.length) + pictures.length) % pictures.length];
    sprite.texture = picture.texture;
    sprite.scale.set(picture.scale);
    sprite.rotation = pictures.length === 1 ? angle : 0;
  }

  /** 진행은 그대로 두고 그림만 바꾼다. 같은 순간을 두 화풍으로 비교하기 위해서다. */
  wear(id: SkinId, world: World): void {
    const look = this.looks.get(id) ?? this.makeLook(SKINS[id]);
    this.looks.set(id, look);
    this.look = look;
    const { skin } = look;
    this.app.renderer.background.color = skin.outside;
    this.ground.texture = look.ground;
    this.ground.tileScale.set(skin.dot ?? 1);
    for (const label of this.labels) {
      label.view.style.fill = skin.paper;
      label.view.style.stroke = { color: skin.ink, width: 8, join: 'round' };
    }
    this.placeDepots(world);
  }

  private placeDepots(world: World): void {
    for (const old of this.depots.removeChildren()) old.destroy();
    const { look } = this;
    if (look === undefined) return;
    for (const depot of world.depots) {
      const zone = new Graphics().circle(0, 0, TUNING.depot.reach).fill({ color: look.skin.accent, alpha: 0.14 }).stroke({ width: 3, color: look.skin.accent, alpha: 0.8 });
      zone.position.set(depot.x, depot.y);
      const truck = new Sprite({ texture: look.truck.texture, anchor: 0.5, x: depot.x, y: depot.y });
      truck.scale.set(look.truck.scale);
      this.depots.addChild(zone, truck);
    }
  }

  /** 강화한 순간 범위가 튀어나오듯 커져, 무엇이 달라졌는지 보인다. */
  upgraded(text: string): void {
    this.shock(this.player.x, this.player.y, 2.6);
    this.say(this.player.x, this.player.y - 60, text, 0.75);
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
    if (this.dot === undefined || this.look === undefined) return;
    for (let index = 0; index < count; index++) {
      const pop = this.nextPop();
      const direction = Math.random() * Math.PI * 2;
      const speed = 90 + Math.random() * 130;
      pop.view.texture = this.look.skin.dot === undefined ? this.dot : Texture.WHITE;
      pop.view.position.set(x, y);
      if (this.look.skin.dot === undefined) pop.view.scale.set(rare ? 0.6 : 0.34);
      else pop.view.setSize(this.look.skin.dot * (rare ? 3 : 2));
      pop.view.tint = rare ? this.look.skin.accent : this.look.skin.paper;
      pop.view.visible = true;
      Object.assign(pop, { velocityX: Math.cos(direction) * speed, velocityY: Math.sin(direction) * speed, life: 0.32, duration: 0.32, grow: 0 });
    }
  }

  private shock(x: number, y: number, strength: number): void {
    if (this.ring === undefined || this.look === undefined) return;
    const pop = this.nextPop();
    pop.view.texture = this.ring;
    pop.view.position.set(x, y);
    pop.view.scale.set(0.3);
    pop.view.tint = this.look.skin.accent;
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
    const { look } = this;
    if (look === undefined) return;
    this.time += seconds;
    const { width, height } = this.app.screen;
    const viewHeight = height - this.panelHeight;
    // 넓은 화면에서도 휴대폰과 비슷한 범위가 보이게 확대한다.
    const base = Math.max(1, Math.min(1.9, Math.min(width / 520, viewHeight / 620)));
    // 강해질수록 조금씩 멀리서 본다. 너무 줄이면 물건 윤곽이 뭉개져 62%에서 멈춘다.
    const smooth = base * Math.max(0.62, 1.12 - world.stats.range / 230);
    // 도트는 점 하나가 화면 픽셀의 정수배일 때만 고르게 보인다.
    const perDot = (look.skin.dot ?? 0) * this.app.renderer.resolution;
    const wanted = perDot === 0 ? smooth : Math.max(1, Math.round(smooth * perDot)) / perDot;
    const ease = 1 - Math.exp(-5 * seconds);
    this.zoom = this.zoom === 0 ? wanted : this.zoom + (wanted - this.zoom) * ease;
    if (Math.abs(wanted - this.zoom) < 0.003) this.zoom = wanted;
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
    world.grid.forEachInRect(x - halfWidth, y - above, x + halfWidth, y + below, (id) => this.drawItem(look, world, id, mix, this.floorItems));
    for (let index = world.carried.length - 1; index >= 0; index--) this.drawItem(look, world, world.carried[index], mix, this.movingItems);
    for (const id of world.active) this.drawItem(look, world, id, mix, this.movingItems);
    this.floorItems.end();
    this.movingItems.end();

    this.squash = Math.max(0, this.squash - seconds * 7);
    this.player.position.set(x, y);
    this.player.scale.set(look.skin.dot === undefined ? 1 + this.squash * 0.12 : 1);
    this.walk(look, player.facing, Math.hypot(player.velocityX, player.velocityY), seconds);
    this.drawRange(look.skin, x, y);
    this.drawTongs(look.skin, world, x, y, mix);
    this.drawHelpers(look, world, mix, seconds);
    this.drawGauge(look.skin, world, x, y);
    this.drawArrow(look.skin, world, x, y, width, viewHeight);
    this.moveEffects(seconds);
    this.app.render();
  }

  private drawItem(look: Look, world: World, id: number, mix: number, pool: SpritePool): void {
    const size = world.sizeIndex[id];
    const rare = world.rare[id] === 1;
    const picture = rare ? look.rare : look.items[size][world.shape[id]];
    const sprite = pool.take(picture.texture);
    sprite.x = world.previousX[id] + (world.x[id] - world.previousX[id]) * mix;
    sprite.y = world.previousY[id] + (world.y[id] - world.previousY[id]) * mix;
    const dotted = look.skin.dot !== undefined;
    const angle = rare ? Math.sin(this.time * 4 + id) * 0.25 : world.angle[id];
    // 도트는 직각으로만 돌려야 점이 깨지지 않는다.
    sprite.rotation = dotted ? (rare ? 0 : Math.round(angle / (Math.PI / 2)) * (Math.PI / 2)) : angle;
    sprite.scale.set(picture.scale * (rare && !dotted ? 1 + Math.sin(this.time * 6 + id) * 0.08 : 1));
  }

  /** 발을 번갈아 내디뎌, 미끄러지지 않고 걷는 것처럼 보이게 한다. */
  private walk(look: Look, facing: number, speed: number, seconds: number): void {
    this.stride += speed * seconds * 0.075;
    const swing = Math.sin(this.stride) * Math.min(1, speed / 60);
    const cos = Math.cos(facing);
    const sin = Math.sin(facing);
    this.shoes.forEach((shoe, index) => {
      const side = index === 0 ? -1 : 1;
      const forward = 3 - swing * 12 * side;
      shoe.position.set(forward * cos - side * 7 * sin, forward * sin + side * 7 * cos);
      this.face(shoe, look.shoe, facing);
    });
    this.face(this.worker, look.worker, facing + (look.skin.dot === undefined ? swing * 0.1 : 0));
  }

  /** 도트 화풍의 선. 점을 격자에 맞춰 찍는다. */
  private dotLine(view: Graphics, fromX: number, fromY: number, toX: number, toY: number, dot: number, thick: number): void {
    const steps = Math.ceil(Math.max(Math.abs(toX - fromX), Math.abs(toY - fromY)) / dot);
    for (let step = 0; step <= steps; step++) {
      const ratio = steps === 0 ? 0 : step / steps;
      view.rect(Math.round((fromX + (toX - fromX) * ratio) / dot) * dot - (thick * dot) / 2, Math.round((fromY + (toY - fromY) * ratio) / dot) * dot - (thick * dot) / 2, thick * dot, thick * dot);
    }
  }

  private drawRange(skin: Skin, x: number, y: number): void {
    this.range.clear();
    const { dot } = skin;
    if (dot !== undefined) {
      const count = Math.round((this.shownRange * Math.PI) / (dot * 2.5));
      for (let index = 0; index < count; index++) {
        const angle = (index / count) * Math.PI * 2;
        this.range.rect(Math.round((x + Math.cos(angle) * this.shownRange) / dot) * dot, Math.round((y + Math.sin(angle) * this.shownRange) / dot) * dot, dot, dot);
      }
      this.range.fill({ color: skin.reach, alpha: 0.85 });
      return;
    }
    this.range.circle(x, y, this.shownRange).fill({ color: skin.reach, alpha: 0.1 }).stroke({ width: 2 / this.zoom, color: skin.reach, alpha: 0.6 });
  }

  /** 왜 움직이기만 해도 모이는지를 보여 준다. 집게가 물건을 집어 등에 멘 통으로 가져온다. */
  private drawTongs(skin: Skin, world: World, x: number, y: number, mix: number): void {
    this.tongs.clear();
    if (world.mode !== 'direct') return;
    // 후임이 멀리서 주운 것은 청소부의 집게로 그리지 않는다.
    const length = this.shownRange * 1.2;
    const near = world.active.map((id) => ({
      x: world.previousX[id] + (world.x[id] - world.previousX[id]) * mix,
      y: world.previousY[id] + (world.y[id] - world.previousY[id]) * mix,
    })).filter((item) => Math.hypot(item.x - x, item.y - y) <= length).slice(-MAX_TONGS);
    if (near.length === 0) return;
    const { dot } = skin;
    if (dot !== undefined) {
      for (const [thick, color] of [[3, skin.ink], [1, skin.paper]] as const) {
        for (const item of near) this.dotLine(this.tongs, x, y, item.x, item.y, dot, thick);
        this.tongs.fill(color);
      }
      return;
    }
    for (const [width, color] of [[5, skin.ink], [2, skin.paper]] as const) {
      for (const item of near) this.tongs.moveTo(x, y).lineTo(item.x, item.y);
      this.tongs.stroke({ width, color, cap: 'round' });
    }
  }

  private drawHelpers(look: Look, world: World, mix: number, seconds: number): void {
    this.helpers.begin();
    const turn = 1 - Math.exp(-10 * seconds);
    world.helpers.forEach((helper, index) => {
      const dx = helper.x - helper.previousX;
      const dy = helper.y - helper.previousY;
      const before = this.helperAngles[index] ?? 0;
      const wanted = Math.hypot(dx, dy) > 0.2 ? Math.atan2(dy, dx) : before;
      const angle = before + Math.atan2(Math.sin(wanted - before), Math.cos(wanted - before)) * turn;
      this.helperAngles[index] = angle;
      const sprite = this.helpers.take(look.trainee[0].texture);
      sprite.position.set(helper.previousX + dx * mix, helper.previousY + dy * mix);
      this.face(sprite, look.trainee, angle);
    });
    this.helpers.end();
  }

  /** 매단 양은 구석의 숫자 대신 캐릭터 옆에서 보인다. */
  private drawGauge(skin: Skin, world: World, x: number, y: number): void {
    this.gauge.clear();
    if (world.mode !== 'trail' || world.carried.length === 0) return;
    const ratio = Math.min(1, world.carried.length / world.stats.capacity);
    const radius = TUNING.player.radius * WORKER_SCALE + 7;
    const from = -Math.PI / 2;
    this.gauge.moveTo(x, y - radius).arc(x, y, radius, from, from + Math.PI * 2 * ratio).stroke({ width: 5, color: ratio >= 1 ? skin.accent : skin.paper });
  }

  private drawArrow(skin: Skin, world: World, x: number, y: number, width: number, viewHeight: number): void {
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
    this.arrow.tint = world.carried.length >= world.stats.capacity ? skin.accent : skin.paper;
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
