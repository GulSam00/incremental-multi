import { MODES, type Mode } from '../data/tuning';

export interface ModeRecord { seconds: number; collected: number }
export type Records = Record<Mode, ModeRecord>;
const KEY = 'pickup-feel/v1';

const empty = (): Records => ({
  magnet: { seconds: 0, collected: 0 }, push: { seconds: 0, collected: 0 }, trail: { seconds: 0, collected: 0 },
});

function isRecord(value: unknown): value is ModeRecord {
  if (typeof value !== 'object' || value === null || !('seconds' in value) || !('collected' in value)) return false;
  return Number.isFinite(value.seconds) && Number.isFinite(value.collected);
}

/** 저장소가 막혔거나 내용이 깨졌으면 0부터 센다. 실험 기록이라 복구할 가치는 없다. */
export function loadRecords(): Records {
  const records = empty();
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (typeof saved !== 'object' || saved === null) return records;
    const entries = new Map<string, unknown>(Object.entries(saved));
    for (const mode of MODES) {
      const entry = entries.get(mode);
      if (isRecord(entry)) records[mode] = { seconds: entry.seconds, collected: entry.collected };
    }
  } catch (error: unknown) {
    console.warn('지난 기록을 읽지 못해 새로 시작합니다.', error);
  }
  return records;
}

export function saveRecords(records: Records): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(records));
  } catch (error: unknown) {
    console.warn('기록을 저장하지 못했습니다. 플레이에는 영향이 없습니다.', error);
  }
}
