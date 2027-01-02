/** 1만 개를 매번 훑지 않도록 물건을 칸별 연결 리스트로 나눠 둔다. */
export class SpatialGrid {
  private readonly columns: number;
  private readonly head: Int32Array;
  private readonly next: Int32Array;
  private readonly previous: Int32Array;
  private readonly cellOf: Int32Array;

  constructor(worldSize: number, private readonly cellSize: number, capacity: number) {
    this.columns = Math.ceil(worldSize / cellSize);
    this.head = new Int32Array(this.columns * this.columns).fill(-1);
    this.next = new Int32Array(capacity).fill(-1);
    this.previous = new Int32Array(capacity).fill(-1);
    this.cellOf = new Int32Array(capacity).fill(-1);
  }

  private axis(value: number): number {
    return Math.max(0, Math.min(this.columns - 1, Math.floor(value / this.cellSize)));
  }

  /** 추가와 이동을 겸한다. 칸이 그대로면 아무것도 하지 않는다. */
  place(id: number, x: number, y: number): void {
    const cell = this.axis(y) * this.columns + this.axis(x);
    if (this.cellOf[id] === cell) return;
    this.remove(id);
    const first = this.head[cell];
    this.next[id] = first;
    this.previous[id] = -1;
    if (first >= 0) this.previous[first] = id;
    this.head[cell] = id;
    this.cellOf[id] = cell;
  }

  remove(id: number): void {
    const cell = this.cellOf[id];
    if (cell < 0) return;
    const before = this.previous[id];
    const after = this.next[id];
    if (before >= 0) this.next[before] = after;
    else this.head[cell] = after;
    if (after >= 0) this.previous[after] = before;
    this.cellOf[id] = -1;
  }

  /** 영역에 걸친 칸의 물건을 모두 방문한다. 정확한 거리는 호출한 쪽이 거른다. */
  forEachInRect(left: number, upper: number, right: number, lower: number, visit: (id: number) => void): void {
    const x1 = this.axis(right);
    const y1 = this.axis(lower);
    for (let cy = this.axis(upper); cy <= y1; cy++) {
      for (let cx = this.axis(left); cx <= x1; cx++) {
        let id = this.head[cy * this.columns + cx];
        while (id >= 0) {
          const following = this.next[id];
          visit(id);
          id = following;
        }
      }
    }
  }
}
