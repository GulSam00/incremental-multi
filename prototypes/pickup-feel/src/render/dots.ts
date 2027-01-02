import type { ColorSlot, Drawing, Part } from '../data/objects';
import { createRandom } from '../core/random';
import { makeCanvas, trace, traceLine } from './pen';

/** 점 하나의 크기(게임 좌표). 모든 그림이 이 값을 쓰므로 물건마다 점 크기가 달라지지 않는다. */
export const DOT = 2;
/** 이어 붙이는 바닥 한 칸의 크기(게임 좌표). */
export const TILE = 800;
export const UI_COLOR = { outside: 0x2b2a40, ink: 0x1d1b2e, accent: 0xffc93c, paper: 0xfff6df } as const;
const INK = '#1d1b2e';
/** 색마다 밝은 면, 기본, 어두운 면 세 단계만 쓴다. */
const RAMP: Readonly<Record<ColorSlot, readonly [light: string, base: string, shade: string]>> = {
  red: ['#f58a5b', '#d94a3d', '#972d48'], blue: ['#7cc7e8', '#3b82c4', '#2b4f8c'], yellow: ['#ffe27a', '#f0ae35', '#b86a2c'],
  green: ['#9bd36a', '#4f9d4e', '#2b6650'], cream: ['#ffffff', '#efe2c6', '#bba68f'], dark: ['#6a6580', '#433f58', '#2c2940'],
  metal: ['#dfe8ee', '#a3b2c2', '#6c7a92'], gold: ['#fff2a0', '#ffc93c', '#d1802c'],
};
const SMALL = 7;

/** 번짐 없이, 점의 중심이 모양 안에 드는지만 본다. 결과는 점마다 조각 번호, 빈 곳은 -1. */
function rasterize(drawing: Drawing, unit: number, angle: number, size: number): Int16Array {
  const { pen } = makeCanvas(1);
  const cells = new Int16Array(size * size).fill(-1);
  const hits = drawing.parts.map((part: Part): ((x: number, y: number) => boolean) => {
    if (part.kind !== 'line') {
      const path = trace(part, unit);
      return (x, y) => pen.isPointInPath(path, x, y);
    }
    const path = traceLine(part.points, unit);
    const width = Math.max(1.1, part.width * unit);
    return (x, y) => {
      pen.lineWidth = width;
      return pen.isPointInStroke(path, x, y);
    };
  });
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const x = column + 0.5 - size / 2;
      const y = row + 0.5 - size / 2;
      for (let index = hits.length - 1; index >= 0; index--) {
        if (!hits[index](x * cos - y * sin, x * sin + y * cos)) continue;
        cells[row * size + column] = index;
        break;
      }
    }
  }
  return cells;
}

/** 그림 하나를 점으로 찍는다. 가로세로 점 수는 unit이 정한다. */
export function paintDots(pen: CanvasRenderingContext2D, drawing: Drawing, unit: number, angle: number): void {
  const size = 2 * Math.ceil(unit * 1.35 + 2);
  const cells = rasterize(drawing, unit, angle, size);
  const at = (column: number, row: number): number => (column < 0 || row < 0 || column >= size || row >= size ? -1 : cells[row * size + column]);
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const part = at(column, row);
      if (part < 0) {
        // 바깥 한 점은 언제나 같은 먹색 테두리다.
        if (Math.max(at(column - 1, row), at(column + 1, row), at(column, row - 1), at(column, row + 1)) < 0) continue;
        pen.fillStyle = INK;
      } else {
        // 빛은 언제나 왼쪽 위에서 온다. 아주 작은 물건은 어두운 면만 넣어 색이 뭉개지지 않게 한다.
        const shaded = at(column, row + 1) !== part || (unit > SMALL && at(column + 1, row) !== part);
        const lit = unit > SMALL && (at(column, row - 1) !== part || at(column - 1, row) !== part);
        pen.fillStyle = RAMP[drawing.parts[part].color][shaded ? 2 : lit ? 0 : 1];
      }
      pen.fillRect(column - size / 2, row - size / 2, 1, 1);
    }
  }
}

/** 골목 바닥. 캔버스의 한 픽셀이 점 하나이고, 상하좌우로 이어진다. */
export function paintAlley(pen: CanvasRenderingContext2D): void {
  const random = createRandom(5);
  const size = TILE / DOT;
  const box = (color: string, x: number, y: number, w: number, h: number): void => { pen.fillStyle = color; pen.fillRect(x, y, w, h); };
  box('#57566f', 0, 0, size, size);
  for (let index = 0; index < 420; index++) box(index % 3 === 0 ? '#626179' : '#4f4e66', Math.floor(random() * 312), Math.floor(random() * size), 1 + Math.floor(random() * 2), 1);
  for (const [x, y, w, h] of [[30, 45, 105, 62], [215, 125, 78, 110], [90, 280, 130, 55]] as const) { box('#4f4e66', x, y, w, h); box('#47465c', x, y + h - 1, w, 1); }
  for (let y = 10; y < size; y += 80) box('#77768c', 156, y, 5, 42);
  // 보도 블록
  box('#6f6e86', 320, 0, 80, size);
  for (let y = 0; y < size; y += 40) { box('#5d5c74', 320, y, 80, 1); for (const x of y % 80 === 0 ? [360] : [340, 380]) box('#5d5c74', x, y, 1, 40); }
  box('#9a99ab', 313, 0, 6, size);
  box('#47465c', 312, 0, 1, size);
  // 맨홀
  for (let y = -21; y <= 21; y++) { const half = Math.floor(Math.sqrt(21.5 * 21.5 - y * y)); box('#47465c', 75 - half, 200 + y, half * 2, 1); if (Math.abs(y) < 19) { const inner = Math.floor(Math.sqrt(19 * 19 - y * y)); box(y % 6 === 0 ? '#47465c' : '#6f6e86', 75 - inner, 200 + y, inner * 2, 1); } }
}
