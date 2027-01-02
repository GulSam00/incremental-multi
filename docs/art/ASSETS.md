# 에셋 관리

`art/`가 유일한 원본이고 게임이 쓰는 파일은 빌드로 만든다. 만들어진 파일(`dist/assets`)은 고치지도, 커밋하지도 않는다. 결정 근거는 [ADR-0007](../adr/0007-asset-pipeline.md).

```text
art/
  palette.json   색의 원본
  catalog.json   모든 에셋의 목록: id, 크기, 출처, 라이선스, 상태
  src/           직접 만든 원본 SVG (item, actor, prop, env)
  external/      외부에서 받은 파일과 라이선스 전문. 내용은 고치지 않음
tools/assets/    검사, 빌드, 컨셉 아트 도구
```

## 명령

`tools/assets`에서 `npm ci` 후 실행한다.

| 명령 | 하는 일 |
| --- | --- |
| `npm run check` | 타입, 목록, 그림 규칙, 테스트 |
| `npm run build` | **승인된** 에셋만 빌드 |
| `npm run build:preview` | 시안까지 포함해 빌드. 내부 확인용 |
| `npm run concept` | 컨셉 아트 다시 그리기. Chrome이 필요하며, 다른 위치의 Chromium은 `CHROMIUM_PATH`로 지정 |

빌드 결과는 PixiJS가 읽는 아틀라스(2배 해상도, 한 변 최대 2048px), 아이콘 SVG, id 타입(`asset-ids.ts`), 라이선스 고지(`CREDITS.txt`)다.

## 상태

`draft`(시안) → `approved`(게임에 넣음) → `retired`(사용 중단)

- 기본 빌드에는 `approved`만 들어간다. "1단계에는 AI 에셋을 넣지 않는다"는 규칙을 이것으로 지킨다. 지금은 모두 `draft`라서 기본 빌드는 일부러 실패한다.
- `approved`로 바꾸는 것은 sham이 승인한 뒤에만 한다.
- 저장 데이터가 id를 참조할 수 있으므로 id는 바꾸거나 재사용하지 않는다. 그만 쓰면 `retired`로 둔다.

## 새 에셋이 필요할 때

1. **지금 있는 것**으로 되는지 먼저 본다.
2. **UI 아이콘과 효과음**은 외부에서 찾는다. 어디서나 비슷해서 직접 만들 이유가 적다.
3. **물건, 캐릭터, 지형**은 직접 그린다. 게임의 인상을 정하는 부분이라 여러 팩을 섞으면 바로 티가 난다. 외부 에셋은 모양 참고용이나 1단계 임시 그림으로 쓴다.

### 직접 만들기

1. `art/src/<분류>/<이름>.svg`를 [아트 가이드](STYLE.md)에 맞춰 만든다. Figma나 Inkscape로 그려도 된다.
2. `catalog.json`에 등록한다. AI로 만들었으면 `origin.kind`를 `ai`로 적는다. 스토어 공개 문구의 근거가 된다.
3. `npm run check`를 통과시키고, 컨셉 장면에 넣어 다른 물건과 나란히 확인한다.

### 외부 에셋 받기

1. 라이선스를 **원래 배포처에서** 확인한다. 모음 사이트의 표시만 믿지 않는다.
2. 파일과 라이선스 전문을 `art/external/<출처>/`에 그대로 넣는다.
3. 제작자, 주소, 버전, `sha256`을 `catalog.json`에 적는다. 이후 파일이 바뀌면 검사가 실패한다.
4. 색을 바꾸는 등 고쳐야 하면 복사본을 `src/`에 두지 말고 먼저 ADR을 갱신한다. 지금 도구는 고친 외부 에셋의 출처를 추적하지 못한다.

| 라이선스 | 사용 | 조건 |
| --- | --- | --- |
| CC0 | 가능 | 없음 |
| MIT, ISC | 가능 | 고지 포함(자동) |
| CC BY 3.0, 4.0 | 가능 | 제작자 표기(자동), 변경 사실 표기 |
| CC BY-SA, GPL | 사용 안 함 | 같은 조건으로 공개해야 하는 범위가 불분명 |
| CC BY-NC, "개인 용도만", 표시 없음 | 금지 | 상업적으로 쓸 수 없음 |

| 출처 | 쓰임 | 라이선스 |
| --- | --- | --- |
| [Lucide](https://lucide.dev/license) | UI 아이콘. **4개 사용 중** | ISC, 일부 MIT |
| [Kenney](https://kenney.nl/support) | 1단계 임시 그림, 효과음 후보 | CC0. 로고는 사용 불가 |
| [OpenGameArt](https://opengameart.org) | 후보 | 작품마다 다르므로 하나씩 확인 |

## AI 에셋과 스토어

Steam은 게임, 상점 페이지, 홍보물에 쓰인 AI 생성 콘텐츠를 공개하도록 한다([VGC, 2026-01-17](https://videogameschronicle.com/news/valve-has-significantly-rewritten-steams-rules-for-how-developers-much-disclose-ai-use)). App Store와 Google Play의 규정은 아직 확인하지 않았으며 출시 전에 확인한다. 현재 `art/src`의 그림은 Claude가 SVG 코드로 작성했으므로 모두 `ai`로 기록했다.
