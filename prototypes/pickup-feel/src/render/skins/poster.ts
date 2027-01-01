import type { ColorSlot } from '../../data/objects';
import { createRandom } from '../../core/random';
import { trace, traceLine } from './pen';
import { TILE, type Skin } from './skin';

/** 회사 벽에 붙은 안전 수칙 포스터. 적은 색, 외곽선 없는 면, 한 방향의 딱딱한 그림자. */
const FILL: Readonly<Record<ColorSlot, string>> = {
  red: '#e8502f', blue: '#3f8fb0', yellow: '#f2b632', green: '#5f9e6e', cream: '#f6ead0', dark: '#17262e', metal: '#a9bcc0', gold: '#ffd23f',
};
const GROUND = { base: '#40555e', patch: '#3a4e57', line: '#566d76', mark: '#8fa3a5' } as const;

export const poster: Skin = {
  name: '안전 포스터', outside: 0x2c3d45, ink: 0x17262e, accent: 0xffd23f, paper: 0xf6ead0, reach: 0xf6ead0,
  paint(pen, drawing, unit) {
    const silhouette = (offset: number, color: string, grow: number): void => {
      pen.save();
      pen.translate(offset, offset);
      pen.fillStyle = pen.strokeStyle = color;
      for (const part of drawing.parts) {
        if (part.kind === 'line') {
          pen.lineWidth = part.width * unit + grow * 2;
          pen.stroke(traceLine(part.points, unit));
          continue;
        }
        const path = trace(part, unit);
        pen.fill(path);
        pen.lineWidth = grow * 2;
        pen.stroke(path);
      }
      pen.restore();
    };
    silhouette(unit * 0.14, FILL.dark, unit * 0.05);
    for (const part of drawing.parts) {
      pen.fillStyle = pen.strokeStyle = FILL[part.color];
      if (part.kind === 'line') {
        pen.lineWidth = part.width * unit;
        pen.stroke(traceLine(part.points, unit));
      } else pen.fill(trace(part, unit));
    }
  },
  paintGround(pen) {
    const random = createRandom(7);
    pen.fillStyle = GROUND.base;
    pen.fillRect(0, 0, TILE, TILE);
    // 골목의 덧댄 포장과 보도 줄눈.
    pen.fillStyle = GROUND.patch;
    for (const [x, y, w, h] of [[60, 90, 210, 130], [430, 250, 160, 220], [180, 560, 260, 110]] as const) pen.fillRect(x, y, w, h);
    pen.fillStyle = GROUND.line;
    pen.fillRect(640, 0, 160, TILE);
    pen.fillStyle = GROUND.base;
    for (let y = 0; y < TILE; y += 80) pen.fillRect(640, y, 160, 4);
    for (let y = 0; y < TILE; y += 160) { pen.fillRect(718, y, 4, 80); pen.fillRect(678, y + 80, 4, 80); pen.fillRect(758, y + 80, 4, 80); }
    pen.fillStyle = GROUND.mark;
    pen.fillRect(628, 0, 12, TILE);
    // 차선은 끊어서, 물건보다 눈에 띄지 않게 한다.
    pen.fillStyle = GROUND.line;
    for (let y = 20; y < TILE; y += 160) pen.fillRect(312, y, 12, 84);
    pen.beginPath();
    pen.arc(150, 400, 44, 0, Math.PI * 2);
    pen.fill();
    pen.fillStyle = GROUND.patch;
    for (let row = -2; row <= 2; row++) pen.fillRect(150 - 28, 400 + row * 14 - 3, 56, 6);
    pen.fillStyle = GROUND.line;
    for (let index = 0; index < 90; index++) pen.fillRect(random() * 620, random() * TILE, 3, 3);
  },
};
