import { TUNING, UPGRADES, type Levels, type Mode, type Upgrade } from '../data/tuning';
import { Progress, statsFor } from './progress';
import { World } from './world';

export interface Purchase { readonly second: number; readonly upgrade: Upgrade }
export interface BotRun {
  readonly finishedAt: number | undefined;
  readonly purchases: readonly Purchase[];
  readonly timeline: readonly { readonly second: number; readonly collected: number; readonly coins: number; readonly levels: Levels }[];
}

/** 물건이 많은 쪽으로 걷고, 살 수 있으면 가장 싼 강화를 산다. 사람보다 꾸준하므로 시간은 하한에 가깝다. */
export function runBot(mode: Mode, seed: number, maxSeconds: number): BotRun {
  const world = new World(mode, seed);
  const progress = new Progress(mode);
  const purchases: Purchase[] = [];
  const timeline: BotRun['timeline'][number][] = [];
  let angle = 0;
  let unloading = false;
  for (let step = 0; step * TUNING.stepSeconds < maxSeconds; step++) {
    const second = step * TUNING.stepSeconds;
    if (step % 1800 === 0) timeline.push({ second, collected: world.collected, coins: progress.coins, levels: { ...progress.levels } });
    if (world.collected >= TUNING.goal) return { finishedAt: second, purchases, timeline };
    const depot = world.nearestDepot();
    if (world.carried.length >= world.stats.capacity * 0.95) unloading = true;
    if (world.carried.length === 0) unloading = false;
    if (unloading && depot !== undefined) angle = Math.atan2(depot.y - world.player.y, depot.x - world.player.x);
    else if (step % 30 === 0) angle = densestDirection(world, angle);
    const arrived = unloading && depot !== undefined && Math.hypot(depot.x - world.player.x, depot.y - world.player.y) < 20;
    for (const event of world.step({ moveX: arrived ? 0 : Math.cos(angle), moveY: arrived ? 0 : Math.sin(angle) })) {
      if (event.type === 'collect') progress.coins += event.value;
    }
    const cheapest = UPGRADES.filter((upgrade) => progress.available(upgrade)).sort((a, b) => progress.cost(a) - progress.cost(b))[0];
    if (cheapest !== undefined && progress.buy(cheapest)) {
      purchases.push({ second, upgrade: cheapest });
      world.stats = statsFor(progress.levels);
    }
  }
  return { finishedAt: undefined, purchases, timeline };
}

function densestDirection(world: World, current: number): number {
  let best = Math.atan2(world.size / 2 - world.player.y, world.size / 2 - world.player.x);
  let bestScore = -1;
  for (let index = 0; index < 12; index++) {
    const angle = (index / 12) * Math.PI * 2;
    const reach = 170;
    const x = world.player.x + Math.cos(angle) * reach;
    const y = world.player.y + Math.sin(angle) * reach;
    if (x < 40 || y < 40 || x > world.size - 40 || y > world.size - 40) continue;
    // 되돌아가며 제자리를 맴돌지 않게, 뒤쪽은 보지 않는다.
    if (Math.cos(angle - current) < -0.2) continue;
    let score = Math.cos(angle - current) * 4;
    world.grid.forEachInRect(x - 110, y - 110, x + 110, y + 110, () => score++);
    if (score > bestScore) {
      bestScore = score;
      best = angle;
    }
  }
  return best;
}
