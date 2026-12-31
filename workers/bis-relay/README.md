# manibus-bis-relay — 마니버스 실시간 BIS·신호등 중계 Worker

마니버스 4개 노선(9500·1000·1400·1500)의 실시간 버스 위치와 내비 중 교차로 신호등 잔여시간을
공공데이터포털에서 받아 웹앱에 넘겨주는 Cloudflare Workers 중계 서버입니다.

- **버스 위치(BIS)**: 국토교통부(TAGO) 버스위치정보 — `apis.data.go.kr/1613000/BusLcInfo`
- **교통안전 신호등(15157604)**: 행정안전부 한국지역정보개발원_(전국 통합데이터) 교통안전 신호등 실시간 정보 — `apis.data.go.kr/B551982/rti`
- **무료 플랜**(하루 100,000 요청) 안에서 동작하고, 키는 Worker Secret에만 보관합니다(웹앱·브라우저에 노출 안 됨).
- 같은 노선 요청은 Worker 인메모리에 **15초 캐시**하고, 신호등은 교차로 목록 24시간 · 잔여시간 2.5초 캐시 +
  일일 업스트림 호출 예산(기본 3,000회, 개발계정 5,000건 보호)으로 과호출을 막습니다.
- CORS는 `https://songjunsuk.github.io` 와 로컬 개발 `http://localhost:5173` 만 허용합니다.
- 배포되지 않았거나 키가 비어 있으면 웹앱은 기존 **시간표 추정** 모드로 그대로 동작하고, 신호등 배지는 조용히 숨겨집니다.

## 배포 (3줄)

```bash
cd workers/bis-relay
npx wrangler secret put DATA_GO_KR_BIS_KEY   # 프롬프트에 공공데이터포털 인증키(디코딩 키) 입력 (신호등도 같은 키 사용)
npx wrangler deploy                          # 출력된 https://manibus-bis-relay.<계정>.workers.dev 주소 확인
```

> 신호등만 다른 키를 쓰려면 `npx wrangler secret put DATA_GO_KR_SIGNAL_KEY` 를 따로 넣으면 그 키를 우선 사용합니다.
> 처음 한 번은 `npx wrangler login`(브라우저 로그인) 또는 `CLOUDFLARE_API_TOKEN` 환경변수가 필요합니다.
> 키 값은 채팅·파일·커밋에 남기지 말고 `wrangler secret put` 프롬프트에만 입력하세요.

## 배포 후 웹앱에 주소 연결

둘 중 하나로 중계 서버 주소를 넣으면 20초 주기 실시간 BIS 폴링이 켜집니다.

1. 빌드 환경변수 `VITE_BIS_RELAY_URL=https://manibus-bis-relay.<계정>.workers.dev` (GitHub 저장소 Settings → Variables 또는 `.env.local`)
2. 또는 브라우저에서 한 번 `localStorage.setItem('manibus.bisRelayUrl', 'https://manibus-bis-relay.<계정>.workers.dev')` 후 새로고침

주소가 없거나 응답이 실패·타임아웃되면 웹앱은 자동으로 시간표 추정(`추정` 뱃지)으로 폴백합니다.

## 엔드포인트

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| GET | `/api/health` | `{ ok: true, service: "manibus-bis-relay", configured: boolean, signalsConfigured: boolean }` |
| GET | `/api/bus-locations?route=9500` | `route` = `9500·1000·1400·1500` (`9500번`도 허용). 15초 캐시 |
| GET | `/api/signals?lat=37.48&lon=127.03&heading=0` | 내 위치·진행 방향 기준 가장 가까운 교차로의 직진·좌회전·버스 신호 상태 + 남은 초. 잔여시간 2.5초 캐시 |
| GET | `/api/signals?itstId=20001&heading=0` | 교차로 ID(`crsrdId` 별칭 `itstId`·`crsrdId`) 직접 조회 (`dir=nt\|ne\|et\|se\|st\|sw\|wt\|nw` 로 진입 방향 명시 가능) |

### `/api/bus-locations` 응답 예시

```json
{
  "ok": true,
  "source": "TAGO",
  "route": "9500",
  "routeId": "ICB165000163",
  "fetchedAt": "2026-12-31T04:00:00.000Z",
  "count": 1,
  "buses": [
    {
      "vehicleNo": "인천70바4559",
      "nodeId": "31057",
      "nodeOrd": 26,
      "nodeName": "신논현역.우신빌딩",
      "lat": 37.501813,
      "lon": 127.02547
    }
  ]
}
```

캐시에서 응답하면 `"cached": true` 가 함께 붙습니다. 오류 시 `{ ok: false, status, message }` 와
`400`(잘못된 route) · `503`(키 미설정) · `502`(TAGO 오류·타임아웃) 상태를 돌려줍니다.
키와 요청 URL은 오류 메시지에도 넣지 않습니다.

## 노선 매핑 (TAGO cityCode 23 = 인천)

| 노선 | TAGO routeId |
| --- | --- |
| 9500번 | `ICB165000163` |
| 1000번 | `ICB165000145` |
| 1400번 | `ICB165000151` |
| 1500번 | `ICB165000152` |

## 업스트림 호출 순서

1. 신규 포털 주소 `https://apis.data.go.kr/1613000/BusLcInfo/GetRouteAcctoBusLcList`
2. 위 경로가 404 이거나 JSON 이 아닌 응답(HTML 오류 페이지)이면 구 주소
   `https://apis.data.go.kr/1613000/BusLcInfoInqireService/getRouteAcctoBusLcList` 로 1회 폴백

> 2026-12-31 이 작업 환경(해외/차단 IP)에서는 `apis.data.go.kr` 연결이 타임아웃·403 으로 막혀
> 실제 호출 검증을 하지 못했습니다. 응답 스키마는 공식 포털 설명과 공개 사용 예제
> (`response.header.resultCode` / `response.body.items.item` — 항목 `vehicleno, nodeid, nodeord,
> nodenm, gpslati, gpslong`, 인증 오류는 `OpenAPI_ServiceResponse.cmmMsgHeader`)를 근거로
> 방어적으로 파싱합니다. Cloudflare(해외 엣지)에서도 같은 차단이 있을 수 있으니, 배포 직후
> `curl https://manibus-bis-relay.<계정>.workers.dev/api/bus-locations?route=9500` 으로 먼저 확인하세요.

## `/api/signals` — 교통안전 신호등 실시간 정보 (data.go.kr 15157604)

공식 명세(공공데이터포털 「행정안전부 한국지역정보개발원_(전국 통합데이터) 교통안전 신호등 실시간 정보」):

- **End Point**: `https://apis.data.go.kr/B551982/rti`
- **오퍼레이션**: `GET /crsrd_map_info` (교차로 맵 정보), `GET /tl_drct_info` (신호제어기 신호잔여시간 정보)
- **요청 파라미터**: `serviceKey`(필수) · `pageNo` · `numOfRows`(최대 1000) · `type=json` · `stdgCd`(법정동코드 10자리, 시도 단위만 데이터 있음)
- **응답**: `{ header: { resultCode: "K0"(정상) | "K3"(NODATA) | "K01".., resultMsg }, body: { totalCount, pageNo, numOfRows, items: { item: [...] } } }`
- **`crsrd_map_info` 필드**: `stdgCd`, `lclgvNm`, `crsrdId`, `crsrdNm`, `mapCtptIntLat`, `mapCtptIntLot`, `laneWdth`, `lmtSpdTypeNm`, `lmtSpd`, `crsrdEngNm`, `regId`, `regDt`, `totDt`
- **`tl_drct_info` 필드**: `stdgCd`, `lclgvNm`, `crsrdId`, `regId`, `regDt` + 방향 8개(`nt et st wt ne se sw nw`) × 신호 6종(`St` 직진, `Lt` 좌회전, `Bs` 버스, `Pd` 보행, `Bc` 자전거, `Ut` 유턴)마다
  `{방향}{종류}sgSttsNm`(점등상태명, SAE J2735 — `protected-Movement-Allowed`, `stop-And-Remain`, `protected-clearance` 등) · `{방향}{종류}sgRmndCs`(잔여시간, 문자열)
- **잔여시간 단위**: 공식 문서에는 ‘센티초’로 적혀 있지만 실측 응답(울산)은 1초에 1000씩 줄어 **밀리초**였다.
  워커는 기본을 `ms` 로 변환하고, `SIGNAL_TIME_UNIT=cs` 또는 `s` 로 바꿀 수 있다. 빈 문자열 · 250초 초과(무신호 센티널 255000 등)는 `null`(모름).
- **방향 코드**: 경찰청 신호제어기 규격상 ‘진입 방향’(차가 어디서 들어오는가)이다. 북쪽으로 진행(`heading=0`) = 남쪽에서 진입(`st`), 동쪽으로 진행(`heading=90`) = 서쪽에서 진입(`wt`).
- **커버리지**: 2026-07 기준 교차로 맵 4,239곳(서울 2,779 · 제주 1,058 · 울산 402)에만 데이터가 있어 **인천은 없고 서울 일부만** 실시간 행이 존재한다. 지원하지 않는 지역·교차로에서는 `no_intersection` / `no_signal_data` 를 돌려주고 웹앱은 배지를 숨긴다.

### 동작 방식

1. `crsrd_map_info` 전체를 페이지(1,000건) 단위로 받아 **24시간 캐시**한다(갱신 실패 시 만료된 이전 맵으로 계속 응답).
2. `lat`·`lon`(+`heading`) 로 최대 150m 이내·진행 방향 ±60° 앞쪽의 가장 가까운 교차로를 고른다.
3. 그 교차로의 `stdgCd` 로 `tl_drct_info` 를 받아 **2.5초 캐시**하고, `crsrdId` 행에서 선택한 진입 방향의 **직진·좌회전·버스** 상태와 남은 초를 꺼낸다.
4. 업스트림 호출은 워커 인스턴스 일일 예산(기본 **3,000회**, `SIGNAL_DAILY_UPSTREAM_LIMIT` 로 조정)으로 제한해 개발계정 5,000건을 보호한다. 예산을 넘으면 `429 rate_limited`.

### `/api/signals` 응답 예시

```json
{
  "ok": true,
  "source": "KLID_RTI",
  "fetchedAt": "2026-12-31T04:00:00.000Z",
  "cached": false,
  "intersection": { "crsrdId": "20001", "name": "양재역 교차로", "lat": 37.4841, "lon": 127.0342, "stdgCd": "1100000000", "lclgvNm": "서울특별시", "distanceM": 67 },
  "direction": { "code": "st", "label": "남쪽 진입", "headingDeg": 0 },
  "signals": {
    "straight": { "state": "green", "rawState": "protected-Movement-Allowed", "remainingSec": 18 },
    "left": { "state": "red", "rawState": "stop-And-Remain", "remainingSec": 24 },
    "bus": { "state": "green", "rawState": "protected-Movement-Allowed", "remainingSec": 12 }
  },
  "disclaimer": "참고용 — 실제 신호등을 반드시 확인하세요"
}
```

- `state` 는 `green | yellow | red | unknown` 으로 정규화한다.
- 오류·빈 결과: `400 invalid_params` · `400 direction_required` · `404 intersection_not_found` · `503 not_configured` · `502 upstream_error|upstream_timeout|upstream_auth_error|invalid_response` · `429 rate_limited`.
- 정상이지만 보여 줄 데이터가 없을 때는 `200 { ok: false, status: "no_intersection" | "no_signal_data" }` — 웹앱은 조용히 배지를 숨긴다. 키와 요청 URL은 오류 메시지에도 넣지 않는다.
- 이 데이터는 처리 지연 등으로 실제 신호와 다를 수 있어 **참고용**이며, 실제 신호등을 반드시 확인해야 한다.

## 로컬 실행

```bash
cd workers/bis-relay
cp .dev.vars.example .dev.vars   # DATA_GO_KR_BIS_KEY=... 입력 (.dev.vars 는 커밋 제외)
npx wrangler dev                 # http://localhost:8787/api/health
```
