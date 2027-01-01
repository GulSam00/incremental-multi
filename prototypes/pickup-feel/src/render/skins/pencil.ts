import type { ColorSlot } from '../../data/objects';
import { createRandom } from '../../core/random';
import { trace, traceLine } from './pen';
import { TILE, type Skin } from './skin';

/** 청소부가 수첩에 그린 출장 일지. 종이 위의 색연필 빗금과 두 번 그은 연필선. */
const WASH: Readonly<Record<ColorSlot, string>> = {
  red: '#f3a08f', blue: '#9fc4df', yellow: '#f8dc83', green: '#a9cd9c', cream: '#fffdf5', dark: '#85827f', metal: '#d3d6d8', gold: '#ffe16b',
};
const LINE: Readonly<Record<ColorSlot, string>> = {
  red: '#cf3f2e', blue: '#2f72a8', yellow: '#dd9a12', green: '#3f8547', cream: '#d9cfb8', dark: '#3a3735', metal: '#8f979c', gold: '#e39a00',
};
const GRAPHITE = '#3a3735';
type Random = () => number;

/** 색연필로 한 방향으로 칠한다. 칠한 사이로 종이가 비쳐야 색연필로 보인다. */
function hatch(pen: CanvasRenderingContext2D, reach: number, gap: number, random: Random): void {
  for (let offset = -reach * 1.5; offset < reach * 1.5; offset += gap) {
    const wobble = (): number => (random() - 0.5) * gap * 1.3;
    pen.globalAlpha = 0.35 + random() * 0.45;
    pen.beginPath();
    pen.moveTo(offset - reach + wobble(), reach + wobble());
    pen.quadraticCurveTo(offset + wobble() * 2, wobble() * 2, offset + reach + wobble(), -reach + wobble());
    pen.stroke();
  }
  pen.globalAlpha = 1;
}

/** 살짝 어긋나게 두 번 긋는다. */
function twice(pen: CanvasRenderingContext2D, path: Path2D, unit: number, random: Random): void {
  pen.strokeStyle = GRAPHITE;
  for (const [alpha, width] of [[0.95, 0.075], [0.5, 0.045]] as const) {
    pen.save();
    pen.rotate((random() - 0.5) * 0.07);
    pen.translate((random() - 0.5) * unit * 0.07, (random() - 0.5) * unit * 0.07);
    pen.globalAlpha = alpha;
    pen.lineWidth = unit * width;
    pen.stroke(path);
    pen.restore();
  }
}

export const pencil: Skin = {
  name: '색연필 일지', outside: 0xd9d2c1, ink: 0x3a3735, accent: 0xe0452f, paper: 0xfffdf5, reach: 0x2f72a8,
  paint(pen, drawing, unit, seed) {
    const random = createRandom(seed + 1);
    for (const part of drawing.parts) {
      if (part.kind === 'line') {
        const path = traceLine(part.points, unit);
        pen.strokeStyle = LINE[part.color];
        pen.lineWidth = part.width * unit;
        pen.stroke(path);
        continue;
      }
      const path = trace(part, unit);
      pen.save();
      pen.fillStyle = WASH[part.color];
      pen.fill(path);
      pen.clip(path);
      pen.strokeStyle = LINE[part.color];
      pen.lineWidth = unit * 0.07;
      hatch(pen, unit, unit * (part.color === 'dark' ? 0.1 : 0.15), random);
      pen.restore();
      twice(pen, path, unit, random);
    }
  },
  paintGround(pen) {
    const random = createRandom(11);
    pen.fillStyle = '#f7f2e6';
    pen.fillRect(0, 0, TILE, TILE);
    pen.strokeStyle = '#8c8578';
    const stroke = (x1: number, y1: number, x2: number, y2: number, alpha: number, width = 1.5): void => {
      const bend = (random() - 0.5) * 6;
      pen.globalAlpha = alpha;
      pen.lineWidth = width;
      pen.beginPath();
      pen.moveTo(x1, y1);
      pen.quadraticCurveTo((x1 + x2) / 2 + bend, (y1 + y2) / 2 + bend, x2, y2);
      pen.stroke();
    };
    // 차도는 연필로 옅게 칠하고, 보도는 종이를 그대로 둔다.
    for (let y = -40; y < TILE + 40; y += 9) if (y >= 0 && y < TILE) stroke(6, y, 622, y, 0.16 + random() * 0.1, 2.5);
    for (const x of [632, 640]) for (let y = 0; y < TILE; y += 200) stroke(x, y, x, y + 200, 0.6);
    for (let y = 0; y < TILE; y += 80) stroke(642, y + 1, 798, y + 1, 0.35);
    for (let y = 0; y < TILE; y += 160) { stroke(720, y, 720, y + 80, 0.35); stroke(680, y + 80, 680, y + 160, 0.35); stroke(760, y + 80, 760, y + 160, 0.35); }
    for (let y = 20; y < TILE; y += 160) for (const x of [310, 326]) stroke(x, y, x, y + 84, 0.45);
    pen.globalAlpha = 0.5;
    for (const radius of [44, 38]) { pen.beginPath(); pen.arc(150, 400, radius, 0, Math.PI * 2); pen.stroke(); }
    for (let row = -2; row <= 2; row++) stroke(122, 400 + row * 13, 178, 400 + row * 13, 0.5);
    for (const [x, y] of [[470, 300], [90, 130], [500, 650]] as const) { stroke(x, y, x + 34, y + 22, 0.5); stroke(x + 34, y + 22, x + 48, y + 60, 0.5); stroke(x + 34, y + 22, x + 72, y + 14, 0.5); }
    pen.globalAlpha = 1;
  },
};
