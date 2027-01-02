# 🚌 마니버스 배차 (정식 웹앱 · PWA)

마니버스 직원(기사님·배차/정비 관리자)을 위한 **독립 웹앱(PWA)** 입니다.
빨간색 마니버스 테마, 모바일 우선, 홈 화면 설치(오프라인·푸시 알림 지원), 라이트/다크 모드를 갖췄습니다.

앞서 검증한 피클 미니앱 프로토타입과 실제 밴드 배차표(`12/29~12/31`)를 기반으로 만들었으며,
**`.env.local` 없이도 로컬 데모 모드로 즉시 실행**되고, Supabase 키를 넣으면 실서비스 모드로 전환됩니다.

---

## ✨ 주요 기능

| 구분 | 기능 |
| --- | --- |
| 로그인 | 아이디 = **이름**(예: `송준석`, `관리자`), 초기 비밀번호 = **0000** · 로그인 후 내 정보에서 비밀번호 변경 · 초기 비밀번호 사용 중이면 변경 권장 배너(차단 없음) |
| 권한 | `driver` 기사님 / `admin` 배차·정비 관리자 분리 |
| 배차 | 날짜별 본인 배차(9500번, 순번, 고정차 4559호, 1·2회차), 전 노선(9500·1000·1400·1500) 검색, 예비차 표시(4613·4588·4752·4577) |
| 다음 일정 자동 전환 | 홈 배차 카드는 오늘 배차의 **마지막 회차 양재(회차지) 출발 + 2시간**까지 오늘을 유지하고, 그 시각이 지나면 다음 일정으로 자동 전환(`다음 일정` 배지). 전환 시각은 `min(양재 출발 + 2시간, 24:00)` — 자정을 넘기지 않아 밤늦은 회차 뒤에도 자정이 지나면 실제 시계 날짜를 따른다 (예: 양재 출발 09:20 → 11:20 전환 · 23:30 → 24:00 자정 전환) |
| 날짜로 내 배차 조회 | `전체 배차` 탭 맨 위 — 날짜를 고르면 본인 배차만 한 장 요약(배차표에 없으면 추정 안내) · 날짜 칩을 누르면 조회 박스 접힘 · 주간·야간 모두 라벨·날짜 글자 진하게(`var(--text)`·굵기 800) + 뚜렷한 1.5px 테두리 + `color-scheme`(달력 아이콘 선명) |
| 서울 돌발 | 서울시 실시간 돌발(TOPIS) 중 **내 노선 실제 경로(상행·하행 양방향 폴리라인, `routes-nav/{route}-up.json`·`-down.json`) 300m 이내** 돌발만 홈 상단 앰버 한 줄 배너(`🚧 제목 외 N건` — 누르면 유형·내용·예상 종료 시각 전체 목록 펼침)와 노선 탭 `🚧 서울 돌발 N건` 배지로 표시 · 반경 `SEOUL_INCIDENTS_ROUTE_RADIUS_M = 300` · 탄천나들목·남산 같은 딴 동네 돌발 자동 제외 · 0건이면 배너·배지 완전 숨김 · 처리·종료돼 API 목록에서 빠지면 다음 갱신 때 자동으로 사라짐 |
| 양재 회차 전환 | 9500번 양재꽃시장 회차 후(양재 도착 시각 이후 ~ 부평 도착 전, 또는 GPS 내비 중 회차지 반경 350m 통과 시) 홈 배차 카드의 큰 시각을 `양재 출발 HH:MM`으로 자동 전환(`🔄 회차 완료 · 양재 출발` 배지) · 노선 탭 `🔄 양재 출발 · 하행으로 전환` 원탭 버튼으로 하행 안내 이어가기 | · **정류장 안내도 회차 완료(양재 350m 진입·통과/복귀 시간대) 시 상행→하행 자동 전환**(GPS 내비 중이면 하행으로 이어서 재시작, 수동 선택 존중, 회차 후 `🔄 회차 완료 · 하행 자동 전환됨` 칩)
| 중요 공지 요약 | 홈 히어로 카드 바로 아래 컴팩트 요점 바(최신 안전/중요/긴급 공지 → 없으면 최신 공지, `summary` 또는 본문 첫 줄 60자 축약) · 탭하면 공지 탭 이동 · `최근 공지` 카드는 전체 배차표 하단 |
| 10분 전 알람 | 회차별 **부평 출발 10분 전 + 양재 출발 10분 전** 알람 스위치(여러 회차면 모든 회차의 두 알람 예약) · 중복 발송 방지 키(`YYYY-MM-DD|shift|tripIdx|bupyeong\|yangjae|dep`) · 브라우저 알림(앱 열려 있을 때) · Web Push(VAPID + Service Worker) 구독 · Supabase Edge Function/Cron 가이드 |
| 연차·휴무 | 월간 달력에서 열린 날만 선택 → 신청. 관리자가 마감한 날짜·지난 날짜는 취소선 + `마감` 배지로 클릭 불가. 관리자는 같은 달력에서 열림 ↔ 마감 즉시 토글, 승인/반려 시 기사님 화면 즉시 반영 |
| 정비 | 고정차 기준 정비 요청 접수 → 관리자가 대차 차량번호·메모 입력 후 `대차·점검 중 반영` → 기사님 배차 카드에 `원차 → 대차` 표시 → `정비 완료 알림 보내기` → 기사님 홈 상단 완료 배너 + `확인` 읽음 처리 · **관리자 직접 대차 등록**: 기사 요청 없이도 관리자 `정비 관리` 탭 상단에서 카톡 공지 문구 붙여넣기 → `자동 분석`(2자리 끝번호 85호→4585호 자동 매칭, 후보가 여럿이면 `미확인`) → `일괄 대차 등록`, 또는 기사·원차·대차 차량 직접 선택 등록. 지정한 날짜의 기사 배차 카드에 바로 반영 |
| 노선·내비 | 4개 노선(9500·1000·1400·1500) 실제 상행/하행 정류장·실좌표(162노드) · 실정차 정류장 번호 원 + 정류소번호 + 네이버 지도 검색 · **9500번 정류장 차로 표기(서울 구간만)** — 중앙차선 12곳 `(중앙차선)` + 가변차선 10곳 `(가변차선)`, 인천 구간 16곳 포함 미표시 22곳은 이름만(화면·음성 동일) · **미정차/가상 경유 노드도 접지 않고 각각 개별 칸으로 표시**(작은 회색 배지·점선으로 구분) · **운행 차량 배지(`🚌 4559호`, 실제 BIS 잔여좌석이 있을 때만 ` · 32석`/`만석` — 순번 표기는 넣지 않음, 잔여좌석이 없으면 차량번호만)를 실정차 정류장과 미정차·경유 노드 각각의 칸에 개별 매핑(**로그인한 기사 본인 차량 배지는 진한 에메랄드 `#0f766e` + 흰 글씨로 강조**, 정류장 목록에는 현재 위치 표시를 두지 않음)**(전체 노드 누적거리 기준 `nodeIndex`, 배차 시간표 출발~종료 시각으로 위치 추정) · **네이버 노선표·지도 열기** 단일 버튼(실시간 노선도 `naverBusId`) · **인앱 실시간 GPS 내비**(`watchPosition`, 실정차 정류장 기준 직선거리·28km/h 예상 시간·150m 도착 표시) · **음성 안내**(Web Speech API `ko-KR`, `window.speechSynthesis`, 기본 ON·`localStorage` 저장, `🔊 음성 ON/🔇 음성 OFF` 토글): 내비 시작 멘트, **2단계 거리 안내** — 실정차 정류장 `300m(180~380m) → 잠시 후(≤120m)`("300미터 전, 논현역 중앙차선." / "잠시 후, 논현역 중앙차선." · 차로 미표시는 "300미터 전, 계산역." · 별도 "다음 정류장은 …" 멘트 없음 · 미정차·경유 구간은 침묵), 종점 도착 안내 · **하행 종점 도착 자동 종료**(하행 종점 안내 음성이 끝난 뒤 — speech `onend` + 0.5초, 음성 OFF·미지원이면 3초, 안전 타임아웃 8초 — GPS 추적 중지 · Wake Lock 해제 · `sessionStorage('manibus.navActive')` 삭제 · `종점에 도착해 내비게이션을 종료했습니다.` 토스트 · 상행 양재 회차지는 기존 회차→하행 자동 전환 유지 · 종점에서 수동 재시작은 도착 전환 엣지가 없어 즉시 종료되지 않음) · 회전·단속카메라 `300m → 잠시 후`("300미터 전, 우회전." / "잠시 후, 우회전." · 단속카메라 300m·잠시 후) · **갈림길·IC·분기점·진출입 램프 `1km(550~1,100m) → 잠시 후(≤180m)` 2단계**(`type 18·19·20·21·23·24` 또는 `방면·출구·분기점·진출·JC·IC·램프` 문구 · 예 "1킬로 전, 올림픽대로 김포공항 방면 88 출구." / "잠시 후, 올림픽대로 88 출구.") · **6초 음성 쿨다운**(`MIN_VOICE_GAP_MS = 6000` — 직전 발화 후 6초 동안 같은 우선순위 이하 안내는 지연 없이 건너뛰고, 단속카메라·갈림길 `잠시 후`·종점 도착 같은 안전 직결 고우선순위만 통과 · 우선순위 카메라→회전→교행→정류장) · 음성 `volume 1` · `rate 0.98` · `pitch 1.02` · **반대편 교행 차량 1km 전 안내**(우리 회사 4개 노선 9500·1000·1400·1500 전체 검색 · **sw v56부터 빨간 노선 경로선 겹침 구간 기준**(**v57**: 같은 노선은 반대 방향만, 다른 노선은 상·하행 라벨을 따지지 않고 실제 거리·진행 방향만 본다 — 노선마다 라벨 정의가 달라 `9500-down ↔ 1500-down`, `9500-up ↔ 1500-up` 같은 라벨끼리도 계산동 구간(약 3.2km)에서 정면 교행): 4개 노선 × 상·하행 8개 경로 폴리라인(`public/routes-nav/*.json`)에서 실제 같은 도로 복도(≤45m, 상대 경로선 표본 투영 + 진행 방향 `dot < 0.2`, 틈 ≤150m 병합·300m 미만 조각 제외)로 겹치는 구간을 미리 계산한 `public/routes-nav/oncoming-overlaps.json`(2.9KB)을 쓴다 — 상대 차량 legFrac을 경로선 앵커로 상대 경로선상 거리로 바꿔 겹침 구간 안에 있으면 교행 판정(평행 옆길·고가 건너편·교차로 스침 제외) · `pairs[내 노선-방향][상대 노선-방향]`을 라벨 조건 없이 그대로 조회 · 데이터 미로드 시 기존 `dot < 0.2` + 직선거리 방식으로 안전 폴백 · 실시간 GPS 내비 중 내 진행 방향 앞쪽 1,100m 이내·50m 초과에서 마주 오는 차량을 배차표 추정 위치로 감지 · 본인 이름·차량 제외 · `🤝 교행` 토글 기본 ON · `날짜+차량번호+회차`로 한 번만 발화 · 화면 인라인 칩 `🤝 전방 약 0.8km · 1500번 4560호 홍길동 기사님`(같은 노선은 노선번호 생략) + `추정` 뱃지, 멘트 같은 노선 "전방 1킬로, 반대편 4560호 홍길동 기사님." / 다른 노선 "전방 1킬로, 1500번 4560호 홍길동 기사님.") · 팝업·토스트·Notification·진동은 내비 중 사용하지 않음(하행 종점 자동 종료 뒤 종료 토스트만 예외) · 내비 카드는 조작 요소만 간결하게(GPS 시작/종료 · 음성·회전·카메라·교행 칩 · 현재/다음 정류장 · 교행 칩 · 다음 회전/단속카메라), 출처는 페이지 최하단 1줄 |
| 민원 조회 | 관리자 **배차 탭 → `민원 조회`** 서브탭(sw v56 · 무정차 민원 검색): 배차표 등록 날짜 선택 → 노선(`전체·1000·1400·1500·9500`) → 정류장 부분 일치 검색(실정차 정류장만 · 상행/하행 별도 칩) → 민원 시각(`HH:MM`)을 고르면 배차 시간표의 회차 출발~도착과 정류장 누적 거리 비율로 각 회차의 **예상 통과 시각·차이(분)** 를 계산해 차이 절댓값 가까운 순으로 유력 기사님·차량을 보여 준다(±30분 → ±60분 → 가장 가까운 3건 순으로 확대 · 자정 넘는 야간 회차 보정 · 그 날짜 대차면 `대차 적용` 배지로 원차→대차 표시) · "배차 시간표 기준 추정치예요 (교통 상황에 따라 ±10~15분 오차 가능)." 안내 · DB 쓰기 없음 |
| 공지 | 교육·행정 마감 일정(체크 저장), 배차 공지, 관리자 공지 등록 |
| 터치 가드 | **sw v58** — 화면을 빠르게 두 번 터치하거나 길게 눌러도 텍스트 선택·복사하기 팝업·더블탭 확대가 뜨지 않음(`html, body, body *` 에 `user-select: none` · `-webkit-touch-callout: none` · `-webkit-tap-highlight-color: transparent` · `touch-action: manipulation`, 핀치 확대는 유지) · 입력·편집 영역(`input`, `textarea`, `select`, `[contenteditable="true"]`, `.allow-select`)은 `user-select: text` · `-webkit-touch-callout: default` 로 정상 허용 |
| PWA | `manifest.webmanifest` · `sw.js` · 192/512/maskable/apple-touch 아이콘 · 오프라인 앱 셸 · 푸시 수신 |

---

## 📁 폴더 구조

```
manibus-webapp/
├─ public/
│  ├─ manifest.webmanifest      PWA 매니페스트
│  ├─ sw.js                     Service Worker (앱 셸 캐시 · Web Push · 알림 클릭)
│  ├─ favicon.svg / favicon-32.png
│  └─ icons/                    icon-192, icon-512, icon-maskable-512, apple-touch-icon
├─ src/
│  ├─ main.tsx / App.tsx
│  ├─ styles/app.css            빨간 테마 · 다크/라이트 · 모바일 우선 스타일
│  ├─ types/index.ts            도메인 타입
│  ├─ data/
│  │  ├─ seedDispatch.ts        실제 밴드 배차표(12/29~12/31) 반영 · 성함 마스킹 유지
│  │  ├─ seedStore.ts           로컬 데모 기본 데이터 · 데모 직원 목록
│  │  └─ routes.ts              4개 노선 정류장·실좌표·방향 설명
│  ├─ lib/
│  │  ├─ supabase.ts            환경변수 있을 때만 Supabase 클라이언트 생성
│  │  ├─ busApi.ts              노선/앞뒤차 어댑터(모의 ↔ 2단계 BIS/지도 API) + 네이버 URL
│  │  ├─ bisClient.ts           실시간 BIS 클라이언트 — 중계 Worker 호출·8초 타임아웃·실패 시 null 폴백·정류장/차량번호 매핑
│  │  ├─ signalClient.ts        실시간 신호등(15157604) 클라이언트 — /api/signals 3초 폴링·탭 숨김 정지·오류 시 null(배지 숨김)·배지 문구
│  │  ├─ notifications.ts       알림 권한 · Web Push 구독 · 로컬 알림
│  │  ├─ geo.ts                 하버사인 거리 · 예상 시간
│  │  ├─ date.ts / id.ts
│  │  └─ store/
│  │     ├─ types.ts            ManibusStore 인터페이스
│  │     ├─ localStore.ts       localStorage 기반 데모 저장소
│  │     ├─ supabaseStore.ts    Supabase Auth·DB·Realtime 저장소
│  │     └─ index.ts            환경변수에 따라 자동 선택
│  ├─ hooks/
│  │  ├─ useLiveNavigation.ts   GPS watchPosition + 데모 이동 재생(전체 노선 폴리라인 따라 이동) 훅
│  │  └─ useTheme.ts
│  ├─ context/AppContext.tsx    로그인·스냅샷·알람·토스트·비밀번호 변경
│  ├─ components/               Icons, MonthCalendar, ProfileModal, AppShell, StatusTag, RouteLiveMap(Leaflet 실시간 지도)
│  └─ pages/
│     ├─ LoginPage.tsx
│     ├─ driver/                DriverApp, DispatchPage, RoutePage, RequestsPage, NoticesPage
│     └─ admin/                 AdminApp, ApprovalsPage, MaintenancePage, DispatchAdminPage
├─ workers/bis-relay/           실시간 BIS 중계 Cloudflare Worker (wrangler.toml · src/index.ts · README.md)
├─ supabase/
│  ├─ schema.sql                테이블 8종 + 보조 함수 + RLS + Realtime + 기본 데이터
│  ├─ cron.sql                  pg_cron + pg_net 매분 스케줄 예시
│  └─ functions/dispatch-alarm/index.ts   출발 10분 전 Web Push 발송 Edge Function
├─ .env.example
├─ index.html
├─ package.json / tsconfig.json / vite.config.ts
└─ README.md / COMPANY_PROPOSAL.md
```

---

## ① 로컬 실행 방법 (환경변수 없이 바로 데모)

> 요구 사항: **Node.js 20 이상**, npm

```bash
cd manibus-webapp
npm install
npm run dev          # http://localhost:5173
```

- `.env.local` 이 없으면 자동으로 **로컬 데모 모드(localStorage)** 로 동작합니다.
- 프로덕션 빌드 · PWA(서비스 워커) 확인:

```bash
npm run build        # tsc --noEmit && vite build → dist/
npm run preview      # http://localhost:4173 (HTTPS 아님 → 일부 브라우저 알림/설치 제한)
```

### 테스트 로그인 (로컬 데모 모드)

| 아이디(이름) | 비밀번호 | 역할 |
| --- | --- | --- |
| **송준석** | **0000** | 9500번 기사님 · 고정차 4559호 |
| **관리자** (또는 `배차관리자`) | **0000** | 배차·정비 관리자 |
| **이\*동** | **0000** | 데모용 샘플 기사님 (배차 명단 마스킹 그대로) |

- 로그인 화면의 `테스트 로그인` 버튼을 누르면 바로 로그인됩니다.
- 로그인 후 상단 **내 정보(사람 아이콘)** 에서 비밀번호를 `0000` → 새 비밀번호로 변경할 수 있습니다.
  로컬 모드에서는 `localStorage`(`manibus.v1.passwords`)에 저장됩니다.
- 초기 비밀번호(0000)를 쓰는 동안에는 화면 상단에 „보안을 위해 본인 비밀번호로 변경을 권장합니다” 안내 배너만 표시됩니다(강제 아님).

### 데모 시나리오

1. `송준석 / 0000` 로그인 → **배차** 탭에서 12/30 배차 카드(대차 4613호 포함), 10분 전 알람 스위치, 전 노선 배차표·예비차, 검색 확인
2. **노선·내비** 탭 → `네이버 노선표·지도 열기`, 정류장 클릭, `실시간 GPS 내비 시작`(권한 허용) 또는 `데모 이동 재생`(PC에서도 동작)
3. **신청** 탭 → 달력에서 열린 날짜 선택 → 연차 신청 / **차량 정비 요청** 접수
4. 로그아웃 → `관리자 / 0000` 로그인 → 하단 **배차 | 승인·마감 | 정비 | 공지** 4탭: **배차** 탭에서 전 노선 배차 현황·배차 수정·편성 관리·**민원 조회** 4개 서브탭, **승인·마감** 탭에서 승인/반려 및 날짜 마감 토글, **정비** 탭에서 대차 반영/완료 알림·직접 대차 등록, **공지** 탭에서 개별·전체 공지 등록
5. 다시 `송준석 / 0000` 로그인 → 승인 결과·마감 반영·배차 카드 대차 표시·정비 완료 배너(`확인`) 확인

> 같은 브라우저의 다른 탭에서 두 계정을 동시에 열어 두면 `storage` 이벤트로 변경이 바로 반영됩니다.
> 한 탭에서 로그아웃 후 다시 로그인하면 로그인 시점의 최신 데이터를 불러옵니다.

### 스크립트

| 명령 | 설명 |
| --- | --- |
| `npm run dev` | 개발 서버 (Vite, port 5173) |
| `npm run typecheck` | TypeScript 타입 검사만 |
| `npm run build` | 타입 검사 + 프로덕션 빌드 → `dist/` |
| `npm run preview` | 빌드 결과 미리보기 (port 4173) |
| `npm run test:turnaround` | 9500번 양재꽃시장 회차 후 양재 출발 시각 자동 전환 테스트 |
| `npm run test:oncoming` | 반대편 교행 차량 1km 전 안내(4개 노선 양방향) · sw v57 빨간 경로선 겹침 구간 기준 판정(같은 노선 반대 방향만 · 다른 노선 라벨 무관 `9500↔1500` 계산동 정면 교행 · 평행 옆길·교차로 스침 제외·미로드 폴백·실제 배차 시나리오) · 정류장 현재 위치 제거 · 본인 차량 배지 강조 테스트 |
| `npm run test:turn-camera` | 회전·갈림길·단속카메라 2단계 음성 멘트 · 6초 쿨다운 · 미니앱 반영 테스트 |
| `npm run test:pass-through-voice` | 실정차 정류장 2단계 음성 안내 · 미정차 구간 침묵 · 다음 정류장 멘트 제거 테스트 |
| `npm run test:stop-lanes` | 9500번 정류장 차로 표기(서울 22곳만 · 인천 16곳 미표시) · 차로 음성 멘트 테스트 |
| `npm run test:bis` | 실시간 BIS 중계 Worker(health·CORS·15초 캐시·파싱·타임아웃·구 경로 폴백) · 클라이언트(차량번호 정규화·정류장 매핑·폴백·교행) 테스트 |
| `npm run test:signals` | 실시간 신호등(15157604) 중계 Worker(8방위 매칭·잔여시간 단위 변환·적/녹/황 정규화·24h/2.5s 캐시·일일 예산·오류/타임아웃) · 클라이언트(3초 폴러·숨김 정지·null 폴백·배지) 테스트 |
| `npm run test:direct-swap` | 관리자 직접 대차 등록 — 카톡 대차 문구 파싱(줄바꿈·2자리 끝번호 자동 매칭·미확인 처리) · 기사 화면 대차 판정(지정 날짜·정비 완료 전까지 유지) · localStore 저장 테스트 |
| `npm run test:complaint-lookup` | 관리자 민원 조회(무정차 검색) — 정류장 검색(부분 일치·방향 구분·노선 순서) · 예상 통과 시각 계산 · 차이 절댓값 정렬·±30/±60분·가장 가까운 후보 · 자정 넘김 보정 · 빈 상태 · 대차 적용 배지 · 4칸 서브탭 UI/CSS 테스트 |
| `npm run test:touch-guard` | 터치 시 텍스트 선택·복사 팝업·더블탭 확대 방지(sw v58) — `html, body` · `body *` 차단 규칙, 입력·편집 영역(`input`·`textarea`·`select`·`[contenteditable="true"]`·`.allow-select`) 예외 허용, 핀치 확대 유지, `sw.js v58` 버전 테스트 |

---

## ② Supabase(무료) 연동

1. [supabase.com](https://supabase.com) 에서 새 프로젝트를 만듭니다(Region: `Northeast Asia (Seoul)` 권장).
2. **SQL Editor** 에서 [`supabase/schema.sql`](supabase/schema.sql) 전체를 실행합니다.
   - `profiles`, `dispatches`, `route_reserves`, `closed_dates`, `leave_requests`, `maintenance_requests`, `notices`, `deadlines`, `push_subscriptions`
   - `resolve_login_email(이름)` · `mark_password_changed()` · `mark_maintenance_read(id)` 함수, RLS 정책, Realtime 게시 포함
3. **Authentication → Providers → Email** 을 활성화(기본)하고, **Users → Add user** 로 직원 계정을 만듭니다.
   - 이메일은 `사번소문자@manibus.app` 규칙을 권장합니다. 예) `m-09503@manibus.app`, `m-00001@manibus.app`
   - 초기 비밀번호는 `0000` (이메일 자동 확인 옵션은 켜 둔 상태 권장)
   - 가입 시 트리거가 `profiles` 에 기본 행을 만들고, 아래 SQL로 이름·역할을 정리합니다.

```sql
-- 기사님 예시 (아이디 = 이름 '송준석')
update public.profiles
   set name = '송준석', role = 'driver', route = '9500번', fixed_car = '4559호'
 where employee_no = 'M-09503';

-- 관리자 예시 (아이디 = 이름 '관리자')
update public.profiles
   set name = '관리자', role = 'admin'
 where employee_no = 'M-00001';
```

4. 프로젝트 루트에 `.env.local` 을 만들고 [`/.env.example`](.env.example) 을 참고해 값을 넣습니다.

```bash
cp .env.example .env.local
# VITE_SUPABASE_URL=https://xxxx.supabase.co
# VITE_SUPABASE_ANON_KEY=eyJ...
# VITE_VAPID_PUBLIC_KEY=...   (선택 · 백그라운드 푸시용)
```

5. `npm run dev` 로 다시 실행하면 로그인 화면에 **Supabase 연결됨** 배지가 뜹니다.
   - 로그인: 입력한 이름을 `resolve_login_email(이름)` 로 이메일로 찾아 `signInWithPassword` 호출
   - 비밀번호 변경: 현재 비밀번호 확인 → `auth.updateUser({ password })` → `mark_password_changed()`
   - `service_role key` 는 **절대** `VITE_*` 환경변수에 넣지 마세요. (anon key만 클라이언트에 노출)

### 배차표 데이터 넣기

`dispatches` 테이블에 날짜·노선·순번·기사님·차량·근무구분·시간을 한 줄씩 적재합니다.
예시 한 줄:

```sql
insert into public.dispatches
  (service_date, route, order_no, driver_id, driver_name, car, shift, time_range, first_start, trips, note)
select
  '2026-12-30', '9500번', '03', p.id, '송준석', '4559호', '오전', '05:30~12:10', '05:30',
  '["1회차 05:30~07:40","2회차 09:50~12:10"]'::jsonb,
  '예비차 4613호 · 정비휴차 카톡 공지방 확인'
from public.profiles p
where p.name = '송준석';
```

- 다른 기사님 성함은 밴드 배차표와 동일하게 `이*동` 처럼 **마스킹된 상태로** 넣습니다.
- `dispatches` 가 비어 있으면 앱은 자동으로 시드 배차표(`src/data/seedDispatch.ts`)를 보여 줍니다.
- 현재 시드 원본은 `src/data/seedDispatch.ts` 이며, 밴드 배차표가 갱신되면 이 파일을 교체하거나 DB에 적재하세요.

### 출발 10분 전 백그라운드 푸시 (선택)

1. VAPID 키 생성: `npx web-push generate-vapid-keys`
   - 공개키 → `.env.local` 의 `VITE_VAPID_PUBLIC_KEY` (Vercel 배포 시에도 동일)
   - 비공개키 → Supabase 시크릿
2. Edge Function 배포:

```bash
supabase functions deploy dispatch-alarm --no-verify-jwt
supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:dispatch@manibus.example
```

3. [`supabase/cron.sql`](supabase/cron.sql) 의 `<PROJECT-REF>`, `<SERVICE_ROLE_KEY>` 를 채워 SQL Editor 에서 실행
   → pg_cron 이 매분 `dispatch-alarm` 을 호출해 출발 10분 전인 기사님에게 Web Push 발송
4. 기사님이 앱에서 알람 스위치를 켜면 `push_subscriptions` 에 구독이 저장됩니다.
   - VAPID 가 없으면 앱이 **열려 있을 때만** 로컬 타이머로 알림이 울립니다.
   - iOS 는 홈 화면에 설치한 PWA(16.4+)에서만 Web Push 가 동작합니다.

---

## ③ GitHub Pages 배포 (현재 기본 배포)

- 저장소: https://github.com/songjunsuk/manibus-webapp
- 배포 주소: https://songjunsuk.github.io/manibus-webapp/
- `main` 브랜치에 push 하면 `.github/workflows/deploy-pages.yml` 이 자동으로 `npm ci && npm run build` 후 Pages 로 배포합니다.
- 하위 경로(`/manibus-webapp/`) 배포에 맞춰 `vite.config.ts` 의 `base` 기본값이 `/manibus-webapp/` 입니다. 루트 경로(Vercel 등)로 배포할 때는 환경변수 `VITE_BASE=/` 를 지정하세요.
- Supabase 키를 넣으려면 GitHub 저장소 Settings → Secrets and variables → **Actions** → Variables 에 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, (선택) `VITE_VAPID_PUBLIC_KEY` 를 추가하면 워크플로 빌드에 자동으로 주입됩니다.

---

## ④ Vercel(무료) 배포

1. 이 `manibus-webapp/` 폴더를 GitHub 저장소에 올립니다.
2. [vercel.com](https://vercel.com) → **Add New Project** → 저장소 Import
3. 설정:
   - Framework Preset: **Vite**
   - Build Command: `npm run build`
   - Output Directory: `dist`
   - Install Command: `npm install`
4. **Environment Variables** 에 `.env.local` 과 같은 값 입력 (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, 선택 `VITE_VAPID_PUBLIC_KEY`, 루트 배포용 `VITE_BASE=/`)
5. Deploy → `https://<프로젝트>.vercel.app` 발급 (HTTPS 자동 → PWA 설치·서비스 워커·알림 동작)
6. (선택) Project Settings → Domains 에서 회사 도메인 연결

> 서비스 워커(`sw.js`)는 **프로덕션 빌드에서만** 등록됩니다. `npm run preview` 또는 Vercel 배포 주소에서 홈 화면 설치를 확인하세요.
> Vercel Hobby 플랜은 비상업적 사용 조건이므로, 회사 명의로 상시 운영할 때는 Pro($20/월) 또는 회사 계정 사용을 검토하세요.

### 홈 화면 설치(PWA)

- **Android Chrome**: 주소창 메뉴 → `앱 설치` / `홈 화면에 추가`
- **iPhone Safari**: 공유 버튼 → `홈 화면에 추가` (iOS 16.4+ 에서 푸시 알림 지원)

---

## ⑤ 실시간 BIS(버스 위치) 연동 (선택 · 중계 Worker)

공공데이터포털 **국토교통부(TAGO) 버스위치정보**를 Cloudflare Workers 무료 중계 서버(`workers/bis-relay/`)를 거쳐 받아,
정류장 차량 배지와 교행 1km 감지를 **실시간 GPS 위치(`실시간 BIS` 에메랄드 뱃지)** 로 표시합니다.

- 공공데이터 키(`DATA_GO_KR_BIS_KEY`)는 Worker Secret에만 보관하고, 웹앱·브라우저에는 넣지 않습니다.
- 중계 서버 주소가 없거나 응답이 실패·8초 타임아웃되면 웹앱은 기존 **시간표 추정(`추정` 뱃지)** 으로 자동 폴백합니다(현재 기본 상태).
- 같은 노선 요청은 Worker가 15초 캐시해 공공데이터 일일 트래픽(개발계정 10,000건)을 보호합니다.

배포(3줄):

```bash
cd workers/bis-relay
npx wrangler secret put DATA_GO_KR_BIS_KEY   # 공공데이터포털 인증키(디코딩 키) 입력
npx wrangler deploy                          # https://manibus-bis-relay.<계정>.workers.dev 주소 확인
```

배포 후 주소 연결(둘 중 하나): 빌드 환경변수 `VITE_BIS_RELAY_URL` 또는 브라우저
`localStorage.setItem('manibus.bisRelayUrl', 'https://manibus-bis-relay.<계정>.workers.dev')`.
자세한 엔드포인트·응답 예시는 [`workers/bis-relay/README.md`](workers/bis-relay/README.md) 참고.

### 현재 운영 중인 중계 — Supabase Edge Function `bis-location` (서울 리전)

Cloudflare 엣지에서 인천 버스위치정보가 `04 HTTP_ERROR` 로 막혀, 서울 리전(`ap-northeast-2`) Supabase Edge Function
`bis-location` 이 인천 버스위치정보(15059206, 잔여좌석 `REMAIND_SEAT` 포함)를 1순위로 호출하고 실패 시 TAGO 로 폴백합니다.

- 주소: `https://hvpnpldmqngbjuhytutq.supabase.co/functions/v1/bis-location?route=9500|1000|1400|1500` (공개 `--no-verify-jwt`, 15초 캐시)
- `.env.production` 의 `VITE_BIS_RELAY_URL` 에 위 주소를 넣어 배포됩니다(주소가 `/functions/v1/<함수명>` 으로 끝나면 `/api/bus-locations` 없이 `?route=` 만 붙여 호출).
- 배포: `supabase functions deploy bis-location --no-verify-jwt --project-ref hvpnpldmqngbjuhytutq` · 키: `supabase secrets set DATA_GO_KR_BIS_KEY=...`
- 이 중계에는 신호등(`/api/signals`)·ITS(CCTV·돌발상황) API 가 없어, 신호등 배지는 조용히 숨고 ITS 는 별도 릴레이가 필요합니다(ITS 는 클라우드/데이터센터 IP 를 차단).

### 같은 중계 Worker 에 실시간 교통안전 신호등(15157604) 도 연결

행정안전부 한국지역정보개발원 **「(전국 통합데이터) 교통안전 신호등 실시간 정보」(data.go.kr 15157604)** 를 같은 Worker 의
`GET /api/signals?lat=&lon=&heading=` 으로 중계합니다(공식 End Point `https://apis.data.go.kr/B551982/rti` · `crsrd_map_info`·`tl_drct_info`).

- 공공데이터 키는 기존 `DATA_GO_KR_BIS_KEY` 를 그대로 쓰고, 따로 쓰려면 `DATA_GO_KR_SIGNAL_KEY`(Secret)를 넣으면 우선 사용합니다.
- GPS 내비가 **실행 중일 때만** 3초 주기로 조회하고(탭 숨김 시 정지), 교차로 목록 24시간·잔여시간 2.5초 캐시 + 일일 예산(3,000회)으로 5,000건 트래픽을 보호합니다.
- 응답이 없거나 오류·타임아웃·미지원 교차로면 화면의 신호등 배지는 **조용히 숨겨지며**(`null`), 음성 안내에는 넣지 않습니다.
- 화면에는 내비 카드 안에 `🟢 직진 18초 · 🔴 좌회전 24초 · 🚌 버스 12초` 와 작은 `참고용` 표시가 뜨며, **참고용 — 실제 신호등을 반드시 확인하세요** 문구를 함께 보여 줍니다.
- 전국 API 커버리지는 2026-07 기준 서울·제주·울산 일부뿐이라 인천 구간에서는 배지가 뜨지 않을 수 있습니다. 자세한 스펙·필드는 [`workers/bis-relay/README.md`](workers/bis-relay/README.md).

---

## ④ 로드맵

### 2단계 — 실시간 데이터 연동
- **실시간 BIS 중계 Worker(`workers/bis-relay/`) + `src/lib/bisClient.ts` 준비 완료** — Cloudflare 계정에 배포하고 `VITE_BIS_RELAY_URL` 을 넣으면 바로 실시간 모드로 전환(그 전까지는 시간표 추정 그대로)
- **실시간 신호등(15157604) 중계 `/api/signals` + `src/lib/signalClient.ts` + 내비 카드 잔여시간 배지 준비 완료** — 같은 Worker 를 배포하면 자동으로 켜짐(미배포·미지원 지역에서는 배지 숨김)
- `src/lib/busApi.ts` 의 `busApi` 를 `createRealBusApi({ bisServiceKey, kakaoRestKey, tmapAppKey })` 로 교체
  - **공공데이터포털 TAGO 버스위치정보(BIS)**: 노선별 실시간 버스 위치·도착 예정 정보
  - **카카오모빌리티 / 티맵 API**: 정밀 노선 형상·구간별 교통 소요시간 → 앞뒤차 간격·정류장 혼잡도 계산
  - **네이버 지도**: 공식 버스 노선 API 는 없으므로 현재처럼 `https://map.naver.com/p/bus/bus-route/-/bus-route/{naverBusId}` **딥링크**로 노선도·지도 열기 용도만 사용
- 정류장 목록·좌표는 TAGO·인천 BIS·네이버 지도 기준 실제 데이터(2026-12-30 확인)이며, 실시간 앞뒤차 위치는 BIS API 연동(2단계) 전입니다.
- 밴드 배차표(매일 오후 2시) 자동 수집·`dispatches` 적재 (Edge Function + Cron 또는 관리자 업로드 화면)
- 관리자용 배차표 업로드/편집 화면, 동명이인 계정 처리(사번 보조 로그인), 비밀번호 초기화

### 3단계 — 앱스토어 출시
- **Android**: Bubblewrap(TWA) 또는 Capacitor 로 Play Store 등록 (PWA 그대로 래핑)
- **iOS**: Capacitor 래퍼 + APNs 푸시 설정 후 App Store 등록
- 앱 내 공지 푸시, 관리자 통계(승인률·정비 처리 시간), 근태/운행 일지 연동

---

## 💰 예상 운영 비용

| 항목 | 무료 범위 | 실운영 시 |
| --- | --- | --- |
| Supabase | Free $0 (DB 500MB, MAU 50k, Edge Function 호출 500k/월) | Pro $25/월 (백업·트래픽 여유) |
| Vercel | Hobby $0 (개인/비상업) | Pro $20/월 (회사 상시 운영 시) |
| 도메인 | - | 약 1.5~3만원/년 |
| Web Push (VAPID) | $0 | $0 |
| 공공데이터 BIS | 무료 (트래픽 제한) | 무료 |
| 카카오모빌리티/티맵 | 무료 쿼터 | 사용량 초과 시 종량제 |
| 앱스토어(3단계) | - | Google Play $25 1회 · Apple Developer $99/년 |

**1단계(현재) 총 운영비**: 무료 범위 내 **월 0원** (회사 도메인만 구입 시 연 1.5~3만원).
**실서비스 전환 후**: 대략 **월 $25~45 (약 3.5~6.5만원) + 도메인**.

---

## 🔐 데이터 · 개인정보 원칙

- 다른 기사님 성함은 `이*동`처럼 **`*` 마스킹 유지** (원본 배차표 그대로).
- 정비 담당자 개인 전화번호 등 민감 정보는 시드·앱에 포함하지 않았습니다.
- 기사님은 **본인 배차·신청·정비**만, 관리자는 전체 관리 권한 (RLS 로 서버에서도 강제).
- 노선 정류장 목록·좌표는 국토교통부 TAGO·인천 BIS·네이버 지도 기준(2026-12-30 확인) 실제 데이터이며, 앱 화면에도 같은 출처를 표시합니다.
- `VITE_SUPABASE_ANON_KEY` 는 공개되어도 RLS 로 보호되지만, `service_role` 키는 서버(Edge Function/Vercel 서버)에만 둡니다.

회사 제안용 요약 문서는 [`COMPANY_PROPOSAL.md`](COMPANY_PROPOSAL.md) 를 참고하세요.
