import type { Part } from '../../data/objects';

/** 데이터에 적힌 모양을 캔버스 길로 바꾼다. unit은 1이 몇 픽셀인지. */
export function trace(part: Exclude<Part, { kind: 'line' }>, unit: number): Path2D {
  const path = new Path2D();
  if (part.kind === 'rect') path.roundRect(part.x * unit, part.y * unit, part.w * unit, part.h * unit, part.round * unit);
  else if (part.kind === 'oval') path.ellipse(part.x * unit, part.y * unit, part.rx * unit, part.ry * unit, 0, 0, Math.PI * 2);
  else {
    for (let index = 0; index < part.points.length; index += 2) path.lineTo(part.points[index] * unit, part.points[index + 1] * unit);
    path.closePath();
  }
  return path;
}

export function traceLine(points: readonly number[], unit: number): Path2D {
  const path = new Path2D();
  for (let index = 0; index < points.length; index += 2) path.lineTo(points[index] * unit, points[index + 1] * unit);
  return path;
}

export function makeCanvas(size: number): { canvas: HTMLCanvasElement; pen: CanvasRenderingContext2D } {
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const pen = canvas.getContext('2d');
  if (pen === null) throw new Error('그림을 그릴 캔버스를 만들지 못했습니다.');
  pen.lineJoin = 'round';
  pen.lineCap = 'round';
  return { canvas, pen };
}
