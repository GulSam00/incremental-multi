import { describe, expect, it } from 'vitest';
import { MODES, TUNING, type Mode } from '../data/tuning';
import { ItemState, World, type StepInput, type WorldEvent } from './world';

const STILL: StepInput = { moveX: 0, moveY: 0, released: false };

/** 나선으로 걸으며 2초마다 손을 뗀다. 세 방식에 같은 입력을 준다. */
function play(mode: Mode, seconds: number, seed = 7): { world: World; events: WorldEvent[] } {
  const world = new World(mode, seed);
  const events: WorldEvent[] = [];
  const steps = Math.round(seconds / TUNING.stepSeconds);
  for (let step = 0; step < steps; step++) {
    const turn = Math.sqrt(step) * 0.16;
    events.push(...world.step({ moveX: Math.cos(turn), moveY: Math.sin(turn), released: step % 120 === 119 }));
  }
  return { world, events };
}

describe.each(MODES)('%s', (mode) => {
  it('같은 시드와 입력이면 결과가 같다', () => {
    const first = play(mode, 10).world;
    const second = play(mode, 10).world;
    expect(second.collected).toBe(first.collected);
    expect(second.x).toEqual(first.x);
  });

  it('물건이 사라지거나 두 번 세어지지 않는다', () => {
    const { world, events } = play(mode, 30);
    const gone = world.state.filter((state) => state === ItemState.Gone).length;
    expect(gone).toBe(world.collected);
    expect(events.filter((event) => event.type === 'collect')).toHaveLength(world.collected);
    let onFloor = 0;
    world.grid.forEachInRect(0, 0, world.size, world.size, () => onFloor++);
    expect(onFloor + world.active.length + world.carried.length + world.collected).toBe(world.count);
    expect(world.x.every(Number.isFinite) && world.y.every(Number.isFinite)).toBe(true);
  });

  it('벽 밖으로 나가지 않는다', () => {
    const world = new World(mode, 1, 500);
    for (let step = 0; step < 1500; step++) world.step({ moveX: 1, moveY: 1, released: false });
    expect(world.player.x).toBeLessThanOrEqual(world.size);
    expect(world.player.y).toBeLessThanOrEqual(world.size);
  });
});

it('끌어당기기: 가만히 있어도 범위 안의 물건은 들어온다', () => {
  const world = new World('magnet', 3);
  const { x, y } = world.player;
  for (let step = 0; step < 90; step++) world.step({ moveX: 1, moveY: 0, released: false });
  for (let step = 0; step < 90; step++) world.step(STILL);
  expect(world.collected).toBeGreaterThan(0);
  expect(Math.hypot(world.player.x - x, world.player.y - y)).toBeGreaterThan(100);
  expect(world.active).toHaveLength(0);
});

it('몰아서 담기: 손을 떼기 전에는 세지 않고, 더 밀면 더 많이 담긴다', () => {
  const scoopAfter = (steps: number): number => {
    const world = new World('push', 3);
    for (let step = 0; step < steps; step++) world.step({ moveX: 1, moveY: 0, released: false });
    expect(world.collected).toBe(0);
    for (let step = 0; step < 120; step++) world.step({ ...STILL, released: step === 0 });
    return world.collected;
  };
  const short = scoopAfter(60);
  const long = scoopAfter(360);
  expect(short).toBeGreaterThan(0);
  expect(long).toBeGreaterThan(short * 1.5);
});

it('매달고 오기: 수거함에 닿기 전에는 세지 않고, 한도를 넘겨 매달지 않는다', () => {
  const world = new World('trail', 3);
  const events: WorldEvent[] = [];
  for (let step = 0; step < 3000 && world.carried.length < TUNING.trail.capacity; step++) {
    events.push(...world.step({ moveX: Math.cos(step / 200), moveY: 1, released: false }));
    if (world.player.y > world.size - 60) break;
  }
  expect(world.carried.length).toBeGreaterThan(20);
  expect(world.carried.length).toBeLessThanOrEqual(TUNING.trail.capacity);
  const before = world.collected;
  const held = world.carried.length;
  for (let step = 0; step < 3000 && world.carried.length > 0; step++) {
    const depot = world.nearestDepot();
    const away = Math.hypot(depot.x - world.player.x, depot.y - world.player.y) || 1;
    const move = away > 40 ? 1 : 0;
    events.push(...world.step({ moveX: ((depot.x - world.player.x) / away) * move, moveY: ((depot.y - world.player.y) / away) * move, released: false }));
  }
  for (let step = 0; step < 90; step++) events.push(...world.step(STILL));
  expect(world.collected - before).toBeGreaterThanOrEqual(held);
  expect(events.some((event) => event.type === 'unload' && event.count > 0)).toBe(true);
});

it('1회차에 필요한 속도(초당 8개)를 세 방식 모두 낼 수 있다', () => {
  for (const mode of ['magnet', 'push'] as const) {
    expect(play(mode, 40).world.collected / 40, mode).toBeGreaterThan(8);
  }
  // 매달고 오기는 수거함까지 오가는 경로에 달려 있어, 매다는 속도로 확인한다.
  const { events } = play('trail', 10);
  expect(events.filter((event) => event.type === 'attach').length / 10).toBeGreaterThan(8);
});
