import { describe, expect, it } from 'vitest';
import { OBJECTS, RARE, SHAPES_PER_SIZE, SHOE, TRAINEE, TRUCK, WORKER, type Drawing, type Part } from './objects';
import { TUNING } from './tuning';

const all: readonly Drawing[] = [...OBJECTS.flat(), RARE, WORKER, TRAINEE, SHOE, TRUCK];
const LIMIT = 1.01;

function corners(part: Part): readonly number[] {
  if (part.kind === 'rect') return [part.x, part.y, part.x + part.w, part.y + part.h];
  if (part.kind === 'oval') return [part.x - part.rx, part.y - part.ry, part.x + part.rx, part.y + part.ry];
  return part.points;
}

/** 그림 원본이 규격을 벗어나면 여기서 멈춘다. 색 자리와 조각 종류는 타입이 막는다. */
describe('그림 원본', () => {
  it('크기 단계마다 같은 수의 물건이 있다', () => {
    expect(OBJECTS).toHaveLength(TUNING.sizes.length);
    for (const row of OBJECTS) expect(row).toHaveLength(SHAPES_PER_SIZE);
  });
  it('이름이 겹치지 않는다', () => {
    expect(new Set(all.map((drawing) => drawing.name)).size).toBe(all.length);
  });
  it.each(all.map((drawing) => [drawing.name, drawing] as const))('%s: 규격 안에 그리고 색은 다섯 가지까지만 쓴다', (_name, drawing) => {
    for (const value of drawing.parts.flatMap(corners)) expect(Math.abs(value)).toBeLessThanOrEqual(LIMIT);
    for (const part of drawing.parts) if (part.kind === 'poly' || part.kind === 'line') expect(part.points.length % 2).toBe(0);
    if (drawing !== WORKER && drawing !== TRUCK) expect(new Set(drawing.parts.map((part) => part.color)).size).toBeLessThanOrEqual(5);
  });
});
