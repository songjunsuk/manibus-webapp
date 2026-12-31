# manibus-bis-relay — 마니버스 실시간 BIS 중계 Worker

마니버스 4개 노선(9500·1000·1400·1500)의 실시간 버스 위치를 공공데이터포털
**국토교통부(TAGO) 버스위치정보**에서 받아 웹앱에 넘겨주는 Cloudflare Workers 중계 서버입니다.

- **무료 플랜**(하루 100,000 요청) 안에서 동작하고, 키는 Worker Secret에만 보관합니다(웹앱·브라우저에 노출 안 됨).
- 같은 노선 요청은 Worker 인메모리에 **15초 캐시**해 공공데이터 일일 트래픽(개발계정 10,000건)을 아껴 씁니다.
- CORS는 `https://songjunsuk.github.io` 와 로컬 개발 `http://localhost:5173` 만 허용합니다.
- 배포되지 않았거나 키가 비어 있으면 웹앱은 기존 **시간표 추정** 모드로 그대로 동작합니다.

## 배포 (3줄)

```bash
cd workers/bis-relay
npx wrangler secret put DATA_GO_KR_BIS_KEY   # 프롬프트에 공공데이터포털 인증키(디코딩 키) 입력
npx wrangler deploy                          # 출력된 https://manibus-bis-relay.<계정>.workers.dev 주소 확인
```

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
| GET | `/api/health` | `{ ok: true, service: "manibus-bis-relay", configured: boolean }` |
| GET | `/api/bus-locations?route=9500` | `route` = `9500·1000·1400·1500` (`9500번`도 허용). 15초 캐시 |
| GET | `/api/signals` | 확장 슬롯 — 신호등 API 미연결 시 `{ ok: false, status: "not_configured", message: "traffic signal API not yet enabled" }` |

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

## 로컬 실행

```bash
cd workers/bis-relay
cp .dev.vars.example .dev.vars   # DATA_GO_KR_BIS_KEY=... 입력 (.dev.vars 는 커밋 제외)
npx wrangler dev                 # http://localhost:8787/api/health
```
