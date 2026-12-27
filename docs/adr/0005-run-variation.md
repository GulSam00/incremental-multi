# ADR-0005: 회차 변주 생성 방식

- 상태: Proposed
- 날짜: 2026-12-27
- 관련: [GDD 3장](../GDD.md), [ADR-0004](0004-play-modes-and-advantages.md)

## 맥락

기본 구조를 유지하면서 무한히 반복할 수 있어야 한다. 회차마다 전용 시스템을 만들면 제작비가 계속 늘고, 무작위로만 섞으면 불가능하거나 지루한 회차가 나온다.

## 선택지

| 방식 | 판단 |
| --- | --- |
| 회차마다 직접 제작 | 품질은 높지만 무한 반복이 불가능 |
| 완전 무작위 | 싸지만 깨지는 조합을 막지 못함 |
| 제약을 직접 만들고 조합은 시드로 생성, 자동 검증 | 제안 |

## 결정

1. 회차는 장소, 물건 구성, 제약 1~3개, 목표량, 시드로 정의한다.
2. 제약은 `core`의 정해진 확장 지점만 바꾼다. 게임 규칙 곳곳에 제약별 조건문을 넣지 않는다.
3. 같은 시드와 입력이면 결과가 항상 같아야 한다. `core`에서 `Math.random`과 현재 시각을 직접 쓰지 않는다.
4. 의뢰는 서버가 발급한다. 유저가 원하는 의뢰가 나올 때까지 시드를 바꾸는 것을 막는다.
5. 시즌은 전원에게 같은 의뢰를 발급하는 것으로 구현한다.

### 데이터 형태

```ts
type ConstraintTag = "automation" | "tool" | "capacity" | "vision" | "sorting" | "physics";

interface RunModifiers {
  readonly robotsEnabled: boolean;
  readonly maxToolKinds: number | null; // null이면 제한 없음
  readonly manualRadiusMultiplier: number;
  readonly capacityUpgradesEnabled: boolean;
  readonly visionRadius: number | null; // null이면 전체 시야
}

interface Constraint {
  readonly id: string;
  readonly tags: readonly ConstraintTag[];
  readonly incompatibleWith: readonly string[];
  readonly apply: (modifiers: RunModifiers) => RunModifiers;
}

interface RunDefinition {
  readonly rulesVersion: number;
  readonly seed: number;
  readonly placeId: string;
  readonly itemMixId: string;
  readonly constraintIds: readonly string[]; // 정렬된 순서로 적용
  readonly targetCount: string; // 큰 수를 JSON에서 안전하게 옮기기 위한 문자열
}
```

## 자동 검증

봇이 화면 없이 조합을 플레이하고, 통과한 조합만 의뢰로 낸다.

- 끝낼 수 있고, 기준 완료 시간의 0.7~1.5배 안에 끝난다.
- 5분 넘게 아무 구매나 선택도 없는 구간이 없다.
- 제약이 있을 때 가장 유리한 전략이 기본 회차와 다르다. 같으면 이름만 다른 제약으로 보고 다시 설계한다.

봇은 재미를 판정하지 못한다. 자동 검증은 깨진 조합을 거르고, 재미는 사람이 플레이해 확인한다.

## 결과

- 제약 하나를 추가하면 기존 장소 및 구성과 바로 조합된다.
- 규칙이 바뀌면 진행 중인 회차가 깨질 수 있어 `rulesVersion`을 저장하고 이전 버전으로 마치게 한다.
- 단계마다 목표량이 10배가 되므로 일반 숫자의 정수 정밀도(약 9,007조)를 넘는다. 큰 수 처리를 `core` 한곳에 모은다.

## 다시 검토할 조건

사람 테스트에서 제약이 다른 회차를 "같은 게임의 반복"으로 느낄 때. 제약 수를 늘리기 전에 재능과 제약의 상호작용부터 고친다.
