import type { DispatchData } from '../types';

/**
 * 마니버스 밴드 승무지시서·회차 시간표 원본을 그대로 옮긴 시드 데이터.
 * 출처: 마니버스 밴드 게시글 (2026-12-28 11:28~29 12/29~31 배차 · 2026-12-31 09:14~15 1/1~1/4 배차)
 *      (downloads/band-dispatch/2026-12-29~31-*.jpg, 2027-01-01~04-1.jpg 승무지시서 · -2.jpg 회차 시간표 전사)
 * - 4개 노선(9500·1000·1400·1500) 전 순번 + 예비차 + 고정 근무자 휴무 + SP 고정근무자 휴무.
 * - 2026-12-30 사용자 승인으로 배차표 전 기사님 실명을 그대로 표시합니다. (마스킹 없음)
 * - 정비 담당자 개인 전화번호 등 민감 정보는 포함하지 않습니다.
 * - 배차표 갱신 시 이 파일을 교체하거나 Supabase `dispatches` 테이블에 적재하세요.
 * - 9500번 평일 회차에는 공식 평일 운행시간표(26.11.16~)의 양재 도착(upArrive) · 부평 도착(returnArrive)을
 *   반영했습니다. (src/data/official9500.ts) 런타임에도 applyOfficial9500ToDispatch 로 다시 보강합니다.
 * - 2027-01-01(금)은 신정(공휴일), 1/2(토)·1/3(일)은 주말이라 휴일 배차표(운행 대수·시각이 다름)를 그대로 두고
 *   평일 공식 시간표를 적용하지 않습니다. (applyOfficial9500ToDispatch 가 공휴일을 제외)
 * - 2026-12-31 17:19 사용자 전송 카톡 승무지시서(정비휴차 반영본)로 1/1(금) 9500번 차량 4칸 교체:
 *   오전 05·오후 05번 4585 → 4516(권현태·석성근), 오전 10·오후 10번 4602 → 4590(김대행·최영현).
 *   같은 날 9500번 예비차량은 4602·4585·4613 이 '정비휴차'(reserveOffDuty), 4536·4613 이 예비차 목록.
 */
export const SEED_DISPATCH: DispatchData = {
 "updatedAt": "2026-12-31 17:30",
 "source": "마니버스 밴드 승무지시서·시간표 (12/29~12/31, 1/1~1/4) · 1/1 카톡 수정본(정비휴차)",
 "reserves": {
  "9500번": "4613호",
  "1000번": "4588호",
  "1400번": "4752호",
  "1500번": "4577호"
 },
 "routeOrder": [
  "1000번",
  "1400번",
  "1500번",
  "9500번"
 ],
 "chargeNotes": [
  "오후조 운행시작전 80% 충전후 운행",
  "오후조 운행시작전 60% 충전후 운행",
  "오후조 운행종료후 60% 충전후 박차"
 ],
 "dates": [
  {
   "key": "2026-12-29",
   "label": "12/29",
   "dow": "화",
   "reserves": {
    "9500번": "4613호",
    "1000번": "4588호",
    "1400번": "4752호",
    "1500번": "4577호"
   },
   "spOffDuty": [
    "이철범",
    "이영호",
    "정원영",
    "최현호"
   ],
   "routes": {
    "9500번": {
     "route": "9500번",
     "reserve": "4613호",
     "offDuty": [
      "나경채",
      "김석봉",
      "박국관",
      "김철",
      "조큰빛",
      "김승범",
      "최남규",
      "송준석",
      "전진호"
     ],
     "notes": [
      "오후조 운행시작전 80% 충전후 운행",
      "오후조 운행시작전 60% 충전후 운행",
      "오후조 운행종료후 60% 충전후 박차"
     ],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4566",
         "driver": "김현",
         "t1": "05:00~06:50",
         "t2": "09:10~11:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:50",
           "upArrive": "",
           "returnArrive": "08:25",
           "officialRound": "오전 1회차",
           "officialNo": 1
          },
          {
           "label": "2회차",
           "start": "09:10",
           "end": "11:30",
           "upArrive": "11:10",
           "returnArrive": "13:00",
           "officialRound": "오전 2회차",
           "officialNo": 1
          }
         ]
        },
        {
         "seq": "02",
         "car": "4603",
         "driver": "이수용",
         "t1": "05:10~07:10",
         "t2": "09:30~11:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:10",
           "end": "07:10",
           "upArrive": "",
           "returnArrive": "08:45",
           "officialRound": "오전 1회차",
           "officialNo": 2
          },
          {
           "label": "2회차",
           "start": "09:30",
           "end": "11:50",
           "upArrive": "11:30",
           "returnArrive": "13:20",
           "officialRound": "오전 2회차",
           "officialNo": 2
          }
         ]
        },
        {
         "seq": "03",
         "car": "4516",
         "driver": "이수동",
         "t1": "05:30~07:40",
         "t2": "09:50~12:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:30",
           "end": "07:40",
           "upArrive": "",
           "returnArrive": "09:10",
           "officialRound": "오전 1회차",
           "officialNo": 3
          },
          {
           "label": "2회차",
           "start": "09:50",
           "end": "12:10",
           "upArrive": "11:50",
           "returnArrive": "13:40",
           "officialRound": "오전 2회차",
           "officialNo": 3
          }
         ]
        },
        {
         "seq": "04",
         "car": "4574",
         "driver": "한수홍",
         "t1": "05:50~08:10",
         "t2": "10:10~12:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:50",
           "end": "08:10",
           "upArrive": "",
           "returnArrive": "09:35",
           "officialRound": "오전 1회차",
           "officialNo": 4
          },
          {
           "label": "2회차",
           "start": "10:10",
           "end": "12:30",
           "upArrive": "12:10",
           "returnArrive": "14:00",
           "officialRound": "오전 2회차",
           "officialNo": 4
          }
         ]
        },
        {
         "seq": "05",
         "car": "4591",
         "driver": "고해창",
         "t1": "06:10~08:30",
         "t2": "10:40~12:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:10",
           "end": "08:30",
           "upArrive": "",
           "returnArrive": "10:00",
           "officialRound": "오전 1회차",
           "officialNo": 5
          },
          {
           "label": "2회차",
           "start": "10:40",
           "end": "12:50",
           "upArrive": "12:30",
           "returnArrive": "14:20",
           "officialRound": "오전 2회차",
           "officialNo": 5
          }
         ]
        },
        {
         "seq": "06",
         "car": "4585",
         "driver": "석성근",
         "t1": "06:30~08:50",
         "t2": "11:15~13:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:30",
           "end": "08:50",
           "upArrive": "",
           "returnArrive": "10:25",
           "officialRound": "오전 1회차",
           "officialNo": 6
          },
          {
           "label": "2회차",
           "start": "11:15",
           "end": "13:20",
           "upArrive": "13:00",
           "returnArrive": "14:50",
           "officialRound": "오전 2회차",
           "officialNo": 6
          }
         ]
        },
        {
         "seq": "07",
         "car": "4559",
         "driver": "강신원",
         "t1": "06:50~09:10",
         "t2": "11:50~13:55",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:50",
           "end": "09:10",
           "upArrive": "",
           "returnArrive": "10:50",
           "officialRound": "오전 1회차",
           "officialNo": 7
          },
          {
           "label": "2회차",
           "start": "11:50",
           "end": "13:55",
           "upArrive": "13:35",
           "returnArrive": "15:25",
           "officialRound": "오전 2회차",
           "officialNo": 7
          }
         ]
        },
        {
         "seq": "08",
         "car": "4707",
         "driver": "정기만",
         "t1": "07:10~09:30",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:10",
           "end": "09:30",
           "upArrive": "",
           "returnArrive": "11:00",
           "officialRound": "오전 1회차",
           "officialNo": 8
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4590",
         "driver": "오경화",
         "t1": "07:30~09:50",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:30",
           "end": "09:50",
           "upArrive": "",
           "returnArrive": "11:20",
           "officialRound": "오전 1회차",
           "officialNo": 9
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4721",
         "driver": "이세주",
         "t1": "07:50~10:10",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:50",
           "end": "10:10",
           "upArrive": "",
           "returnArrive": "11:40",
           "officialRound": "오전 1회차",
           "officialNo": 10
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "11",
         "car": "4541",
         "driver": "유희도",
         "t1": "08:10~10:30",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:10",
           "end": "10:30",
           "upArrive": "",
           "returnArrive": "12:00",
           "officialRound": "오전 1회차",
           "officialNo": 11
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "12",
         "car": "4602",
         "driver": "최영현",
         "t1": "08:30~10:50",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:30",
           "end": "10:50",
           "upArrive": "",
           "returnArrive": "12:20",
           "officialRound": "오전 1회차",
           "officialNo": 12
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "13",
         "car": "4536",
         "driver": "신윤환",
         "t1": "08:50~11:10",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:50",
           "end": "11:10",
           "upArrive": "",
           "returnArrive": "12:40",
           "officialRound": "오전 1회차",
           "officialNo": 13
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "2회차",
        "3회차",
        "4회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4566",
         "driver": "박동환",
         "t1": "",
         "t2": "15:30~18:00",
         "t3": "20:50~22:30",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "15:30",
           "end": "18:00",
           "upArrive": "17:40",
           "returnArrive": "20:10",
           "officialRound": "오후 1회차",
           "officialNo": 1
          },
          {
           "label": "4회차",
           "start": "20:50",
           "end": "22:30",
           "upArrive": "",
           "returnArrive": "23:50",
           "officialRound": "오후 2회차",
           "officialNo": 1
          }
         ]
        },
        {
         "seq": "02",
         "car": "4603",
         "driver": "배정민",
         "t1": "",
         "t2": "15:50~18:20",
         "t3": "21:10~22:50",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "15:50",
           "end": "18:20",
           "upArrive": "18:00",
           "returnArrive": "20:30",
           "officialRound": "오후 1회차",
           "officialNo": 2
          },
          {
           "label": "4회차",
           "start": "21:10",
           "end": "22:50",
           "upArrive": "",
           "returnArrive": "24:10",
           "officialRound": "오후 2회차",
           "officialNo": 2
          }
         ]
        },
        {
         "seq": "03",
         "car": "4516",
         "driver": "최준영",
         "t1": "",
         "t2": "16:10~18:40",
         "t3": "21:30~23:10",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "16:10",
           "end": "18:40",
           "upArrive": "18:20",
           "returnArrive": "20:45",
           "officialRound": "오후 1회차",
           "officialNo": 3
          },
          {
           "label": "4회차",
           "start": "21:30",
           "end": "23:10",
           "upArrive": "",
           "returnArrive": "24:30",
           "officialRound": "오후 2회차",
           "officialNo": 3
          }
         ]
        },
        {
         "seq": "04",
         "car": "4574",
         "driver": "김기세",
         "t1": "",
         "t2": "16:30~19:00",
         "t3": "21:50~23:30",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "16:30",
           "end": "19:00",
           "upArrive": "18:40",
           "returnArrive": "21:00",
           "officialRound": "오후 1회차",
           "officialNo": 4
          },
          {
           "label": "4회차",
           "start": "21:50",
           "end": "23:30",
           "upArrive": "",
           "returnArrive": "24:45",
           "officialRound": "오후 2회차",
           "officialNo": 4
          }
         ]
        },
        {
         "seq": "05",
         "car": "4591",
         "driver": "김성화",
         "t1": "",
         "t2": "16:50~19:20",
         "t3": "22:10~23:50",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "16:50",
           "end": "19:20",
           "upArrive": "19:00",
           "returnArrive": "21:15",
           "officialRound": "오후 1회차",
           "officialNo": 5
          },
          {
           "label": "4회차",
           "start": "22:10",
           "end": "23:50",
           "upArrive": "",
           "returnArrive": "25:00",
           "officialRound": "오후 2회차",
           "officialNo": 5
          }
         ]
        },
        {
         "seq": "06",
         "car": "4585",
         "driver": "권현태",
         "t1": "",
         "t2": "17:10~19:40",
         "t3": "22:35~24:10",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "17:10",
           "end": "19:40",
           "upArrive": "19:20",
           "returnArrive": "21:30",
           "officialRound": "오후 1회차",
           "officialNo": 6
          },
          {
           "label": "4회차",
           "start": "22:35",
           "end": "24:10",
           "upArrive": "",
           "returnArrive": "25:20",
           "officialRound": "오후 2회차",
           "officialNo": 6
          }
         ]
        },
        {
         "seq": "07",
         "car": "4559",
         "driver": "허원",
         "t1": "",
         "t2": "18:00~20:30",
         "t3": "23:00~24:30",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "18:00",
           "end": "20:30",
           "upArrive": "20:10",
           "returnArrive": "22:10",
           "officialRound": "오후 1회차",
           "officialNo": 7
          },
          {
           "label": "4회차",
           "start": "23:00",
           "end": "24:30",
           "upArrive": "",
           "returnArrive": "25:40",
           "officialRound": "오후 2회차",
           "officialNo": 7
          }
         ]
        },
        {
         "seq": "08",
         "car": "4707",
         "driver": "신원호",
         "t1": "12:30~14:35",
         "t2": "17:35~20:00",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "12:30",
           "end": "14:35",
           "upArrive": "14:15",
           "returnArrive": "16:25",
           "officialRound": "오전 2회차",
           "officialNo": 8
          },
          {
           "label": "3회차",
           "start": "17:35",
           "end": "20:00",
           "upArrive": "19:40",
           "returnArrive": "21:40",
           "officialRound": "오후 1회차",
           "officialNo": 8
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4590",
         "driver": "이성은",
         "t1": "13:10~15:15",
         "t2": "18:35~20:50",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "13:10",
           "end": "15:15",
           "upArrive": "14:55",
           "returnArrive": "17:20",
           "officialRound": "오전 2회차",
           "officialNo": 9
          },
          {
           "label": "3회차",
           "start": "18:35",
           "end": "20:50",
           "upArrive": "20:30",
           "returnArrive": "22:30",
           "officialRound": "오후 1회차",
           "officialNo": 9
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4721",
         "driver": "김종식",
         "t1": "13:45~15:55",
         "t2": "19:10~21:10",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "13:45",
           "end": "15:55",
           "upArrive": "15:35",
           "returnArrive": "18:05",
           "officialRound": "오전 2회차",
           "officialNo": 10
          },
          {
           "label": "3회차",
           "start": "19:10",
           "end": "21:10",
           "upArrive": "20:50",
           "returnArrive": "22:45",
           "officialRound": "오후 1회차",
           "officialNo": 10
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "11",
         "car": "4541",
         "driver": "오현준",
         "t1": "14:20~16:35",
         "t2": "19:40~21:30",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "14:20",
           "end": "16:35",
           "upArrive": "16:15",
           "returnArrive": "18:50",
           "officialRound": "오전 2회차",
           "officialNo": 11
          },
          {
           "label": "3회차",
           "start": "19:40",
           "end": "21:30",
           "upArrive": "21:10",
           "returnArrive": "23:00",
           "officialRound": "오후 1회차",
           "officialNo": 11
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "12",
         "car": "4602",
         "driver": "김대행",
         "t1": "14:45~17:15",
         "t2": "20:10~21:50",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "14:45",
           "end": "17:15",
           "upArrive": "16:55",
           "returnArrive": "19:30",
           "officialRound": "오전 2회차",
           "officialNo": 12
          },
          {
           "label": "3회차",
           "start": "20:10",
           "end": "21:50",
           "upArrive": "21:30",
           "returnArrive": "23:15",
           "officialRound": "오후 1회차",
           "officialNo": 12
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "13",
         "car": "4536",
         "driver": "정진승",
         "t1": "15:10~17:40",
         "t2": "20:30~22:10",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "15:10",
           "end": "17:40",
           "upArrive": "17:20",
           "returnArrive": "19:50",
           "officialRound": "오전 2회차",
           "officialNo": 13
          },
          {
           "label": "3회차",
           "start": "20:30",
           "end": "22:10",
           "upArrive": "21:50",
           "returnArrive": "23:30",
           "officialRound": "오후 1회차",
           "officialNo": 13
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      }
     }
    },
    "1000번": {
     "route": "1000번",
     "reserve": "4588호",
     "offDuty": [
      "이창수",
      "유영옥",
      "김준영",
      "김덕권",
      "김기원",
      "최재의"
     ],
     "notes": [],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4548",
         "driver": "임병수",
         "t1": "05:00~06:10",
         "t2": "09:00~10:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:10"
          },
          {
           "label": "2회차",
           "start": "09:00",
           "end": "10:25"
          }
         ]
        },
        {
         "seq": "02",
         "car": "1439",
         "driver": "김운",
         "t1": "05:20~06:35",
         "t2": "09:20~10:45",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:20",
           "end": "06:35"
          },
          {
           "label": "2회차",
           "start": "09:20",
           "end": "10:45"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4515",
         "driver": "유선태",
         "t1": "05:40~06:55",
         "t2": "09:40~11:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:40",
           "end": "06:55"
          },
          {
           "label": "2회차",
           "start": "09:40",
           "end": "11:05"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4589",
         "driver": "한상천",
         "t1": "05:55~07:15",
         "t2": "10:00~11:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:55",
           "end": "07:15"
          },
          {
           "label": "2회차",
           "start": "10:00",
           "end": "11:25"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4784",
         "driver": "임성호",
         "t1": "06:10~07:30",
         "t2": "10:20~11:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:10",
           "end": "07:30"
          },
          {
           "label": "2회차",
           "start": "10:20",
           "end": "11:40"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4587",
         "driver": "주정호",
         "t1": "06:25~07:50",
         "t2": "10:40~12:00",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:25",
           "end": "07:50"
          },
          {
           "label": "2회차",
           "start": "10:40",
           "end": "12:00"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4609",
         "driver": "한영익",
         "t1": "06:45~08:10",
         "t2": "11:00~12:15",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:45",
           "end": "08:10"
          },
          {
           "label": "2회차",
           "start": "11:00",
           "end": "12:15"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4569",
         "driver": "유정호",
         "t1": "07:05~08:35",
         "t2": "11:15~12:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:05",
           "end": "08:35"
          },
          {
           "label": "2회차",
           "start": "11:15",
           "end": "12:30"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4527",
         "driver": "이정제",
         "t1": "07:25~08:55",
         "t2": "11:30~12:45",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:25",
           "end": "08:55"
          },
          {
           "label": "2회차",
           "start": "11:30",
           "end": "12:45"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4579",
         "driver": "구태준",
         "t1": "07:40~09:10",
         "t2": "11:50~13:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:40",
           "end": "09:10"
          },
          {
           "label": "2회차",
           "start": "11:50",
           "end": "13:05"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4502",
         "driver": "이영인",
         "t1": "07:55~09:25",
         "t2": "12:10~13:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:55",
           "end": "09:25"
          },
          {
           "label": "2회차",
           "start": "12:10",
           "end": "13:25"
          }
         ]
        },
        {
         "seq": "12",
         "car": "4578",
         "driver": "고지한",
         "t1": "08:10~09:40",
         "t2": "12:30~13:45",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:10",
           "end": "09:40"
          },
          {
           "label": "2회차",
           "start": "12:30",
           "end": "13:45"
          }
         ]
        },
        {
         "seq": "13",
         "car": "4595",
         "driver": "박철성",
         "t1": "08:25~09:55",
         "t2": "12:50~14:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:25",
           "end": "09:55"
          },
          {
           "label": "2회차",
           "start": "12:50",
           "end": "14:05"
          }
         ]
        },
        {
         "seq": "14",
         "car": "4601",
         "driver": "최요셉",
         "t1": "08:40~10:10",
         "t2": "13:10~14:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:40",
           "end": "10:10"
          },
          {
           "label": "2회차",
           "start": "13:10",
           "end": "14:25"
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "3회차",
        "4회차",
        "5회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4548",
         "driver": "박기현",
         "t1": "13:30~14:50",
         "t2": "17:40~19:00",
         "t3": "21:45~22:50",
         "trips": [
          {
           "label": "3회차",
           "start": "13:30",
           "end": "14:50"
          },
          {
           "label": "4회차",
           "start": "17:40",
           "end": "19:00"
          },
          {
           "label": "5회차",
           "start": "21:45",
           "end": "22:50"
          }
         ]
        },
        {
         "seq": "02",
         "car": "1439",
         "driver": "김태훈",
         "t1": "13:50~15:10",
         "t2": "17:55~19:15",
         "t3": "22:00~23:05",
         "trips": [
          {
           "label": "3회차",
           "start": "13:50",
           "end": "15:10"
          },
          {
           "label": "4회차",
           "start": "17:55",
           "end": "19:15"
          },
          {
           "label": "5회차",
           "start": "22:00",
           "end": "23:05"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4515",
         "driver": "이흥희",
         "t1": "14:10~15:30",
         "t2": "18:10~19:30",
         "t3": "22:15~23:20",
         "trips": [
          {
           "label": "3회차",
           "start": "14:10",
           "end": "15:30"
          },
          {
           "label": "4회차",
           "start": "18:10",
           "end": "19:30"
          },
          {
           "label": "5회차",
           "start": "22:15",
           "end": "23:20"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4589",
         "driver": "정상오",
         "t1": "14:30~15:50",
         "t2": "18:30~19:50",
         "t3": "22:30~23:35",
         "trips": [
          {
           "label": "3회차",
           "start": "14:30",
           "end": "15:50"
          },
          {
           "label": "4회차",
           "start": "18:30",
           "end": "19:50"
          },
          {
           "label": "5회차",
           "start": "22:30",
           "end": "23:35"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4784",
         "driver": "강신천",
         "t1": "14:50~16:10",
         "t2": "18:50~20:10",
         "t3": "22:45~23:50",
         "trips": [
          {
           "label": "3회차",
           "start": "14:50",
           "end": "16:10"
          },
          {
           "label": "4회차",
           "start": "18:50",
           "end": "20:10"
          },
          {
           "label": "5회차",
           "start": "22:45",
           "end": "23:50"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4587",
         "driver": "신채완",
         "t1": "15:10~16:30",
         "t2": "19:10~20:30",
         "t3": "23:05~24:10",
         "trips": [
          {
           "label": "3회차",
           "start": "15:10",
           "end": "16:30"
          },
          {
           "label": "4회차",
           "start": "19:10",
           "end": "20:30"
          },
          {
           "label": "5회차",
           "start": "23:05",
           "end": "24:10"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4609",
         "driver": "김우섭",
         "t1": "15:30~16:50",
         "t2": "19:30~20:50",
         "t3": "23:20~24:30",
         "trips": [
          {
           "label": "3회차",
           "start": "15:30",
           "end": "16:50"
          },
          {
           "label": "4회차",
           "start": "19:30",
           "end": "20:50"
          },
          {
           "label": "5회차",
           "start": "23:20",
           "end": "24:30"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4569",
         "driver": "이상호",
         "t1": "15:50~17:10",
         "t2": "19:50~21:05",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:50",
           "end": "17:10"
          },
          {
           "label": "4회차",
           "start": "19:50",
           "end": "21:05"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4527",
         "driver": "김교일",
         "t1": "16:10~17:30",
         "t2": "20:05~21:20",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:10",
           "end": "17:30"
          },
          {
           "label": "4회차",
           "start": "20:05",
           "end": "21:20"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4579",
         "driver": "김봉석",
         "t1": "16:25~17:45",
         "t2": "20:20~21:35",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:25",
           "end": "17:45"
          },
          {
           "label": "4회차",
           "start": "20:20",
           "end": "21:35"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "11",
         "car": "4502",
         "driver": "김현태",
         "t1": "16:40~18:00",
         "t2": "20:40~21:50",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:40",
           "end": "18:00"
          },
          {
           "label": "4회차",
           "start": "20:40",
           "end": "21:50"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "12",
         "car": "4578",
         "driver": "심서준",
         "t1": "16:55~18:15",
         "t2": "21:00~22:05",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:55",
           "end": "18:15"
          },
          {
           "label": "4회차",
           "start": "21:00",
           "end": "22:05"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "13",
         "car": "4595",
         "driver": "이광헌",
         "t1": "17:10~18:30",
         "t2": "21:15~22:20",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:10",
           "end": "18:30"
          },
          {
           "label": "4회차",
           "start": "21:15",
           "end": "22:20"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "14",
         "car": "4601",
         "driver": "윤경상",
         "t1": "17:25~18:45",
         "t2": "21:30~22:35",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:25",
           "end": "18:45"
          },
          {
           "label": "4회차",
           "start": "21:30",
           "end": "22:35"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      }
     }
    },
    "1400번": {
     "route": "1400번",
     "reserve": "4752호",
     "offDuty": [
      "추교안",
      "김병두",
      "권오화",
      "정선우",
      "이창근",
      "이준표",
      "문건우",
      "손혜연",
      "최민혁"
     ],
     "notes": [],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4742",
         "driver": "이시행",
         "t1": "05:00~06:30",
         "t2": "08:50~10:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:30"
          },
          {
           "label": "2회차",
           "start": "08:50",
           "end": "10:30"
          }
         ]
        },
        {
         "seq": "02",
         "car": "1677",
         "driver": "배주영",
         "t1": "05:15~06:50",
         "t2": "09:10~10:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:15",
           "end": "06:50"
          },
          {
           "label": "2회차",
           "start": "09:10",
           "end": "10:50"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4743",
         "driver": "한승연",
         "t1": "05:30~07:05",
         "t2": "09:30~11:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:30",
           "end": "07:05"
          },
          {
           "label": "2회차",
           "start": "09:30",
           "end": "11:10"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4732",
         "driver": "이건희",
         "t1": "05:45~07:20",
         "t2": "09:50~11:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:45",
           "end": "07:20"
          },
          {
           "label": "2회차",
           "start": "09:50",
           "end": "11:30"
          }
         ]
        },
        {
         "seq": "05",
         "car": "1694",
         "driver": "이용석",
         "t1": "06:00~07:45",
         "t2": "10:10~11:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:00",
           "end": "07:45"
          },
          {
           "label": "2회차",
           "start": "10:10",
           "end": "11:50"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4718",
         "driver": "추성호",
         "t1": "06:15~08:00",
         "t2": "10:30~12:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:15",
           "end": "08:00"
          },
          {
           "label": "2회차",
           "start": "10:30",
           "end": "12:10"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4719",
         "driver": "김영기",
         "t1": "06:30~08:20",
         "t2": "10:50~12:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:30",
           "end": "08:20"
          },
          {
           "label": "2회차",
           "start": "10:50",
           "end": "12:30"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4758",
         "driver": "김제학",
         "t1": "06:45~08:35",
         "t2": "11:10~12:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:45",
           "end": "08:35"
          },
          {
           "label": "2회차",
           "start": "11:10",
           "end": "12:50"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4740",
         "driver": "유송현",
         "t1": "07:00~08:50",
         "t2": "11:30~13:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:00",
           "end": "08:50"
          },
          {
           "label": "2회차",
           "start": "11:30",
           "end": "13:10"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4547",
         "driver": "이세훈",
         "t1": "07:15~09:00",
         "t2": "11:50~13:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:15",
           "end": "09:00"
          },
          {
           "label": "2회차",
           "start": "11:50",
           "end": "13:30"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4738",
         "driver": "박수성",
         "t1": "07:30~09:15",
         "t2": "12:10~13:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:30",
           "end": "09:15"
          },
          {
           "label": "2회차",
           "start": "12:10",
           "end": "13:50"
          }
         ]
        },
        {
         "seq": "12",
         "car": "4561",
         "driver": "조한규",
         "t1": "07:45~09:30",
         "t2": "12:30~14:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:45",
           "end": "09:30"
          },
          {
           "label": "2회차",
           "start": "12:30",
           "end": "14:10"
          }
         ]
        },
        {
         "seq": "13",
         "car": "4744",
         "driver": "강부근",
         "t1": "08:00~09:45",
         "t2": "12:50~14:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:00",
           "end": "09:45"
          },
          {
           "label": "2회차",
           "start": "12:50",
           "end": "14:30"
          }
         ]
        },
        {
         "seq": "14",
         "car": "4726",
         "driver": "한흥석",
         "t1": "08:15~10:00",
         "t2": "13:10~14:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:15",
           "end": "10:00"
          },
          {
           "label": "2회차",
           "start": "13:10",
           "end": "14:50"
          }
         ]
        },
        {
         "seq": "15",
         "car": "4759",
         "driver": "김영석",
         "t1": "08:30~10:15",
         "t2": "13:30~15:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:30",
           "end": "10:15"
          },
          {
           "label": "2회차",
           "start": "13:30",
           "end": "15:10"
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "3회차",
        "4회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4742",
         "driver": "최석호",
         "t1": "14:00~15:40",
         "t2": "18:50~20:25",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "14:00",
           "end": "15:40"
          },
          {
           "label": "4회차",
           "start": "18:50",
           "end": "20:25"
          }
         ]
        },
        {
         "seq": "02",
         "car": "1677",
         "driver": "주득균",
         "t1": "14:20~16:00",
         "t2": "19:05~20:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "14:20",
           "end": "16:00"
          },
          {
           "label": "4회차",
           "start": "19:05",
           "end": "20:40"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4743",
         "driver": "조용길",
         "t1": "14:40~16:20",
         "t2": "19:20~20:55",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "14:40",
           "end": "16:20"
          },
          {
           "label": "4회차",
           "start": "19:20",
           "end": "20:55"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4732",
         "driver": "이우관",
         "t1": "15:00~16:40",
         "t2": "19:35~21:10",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:00",
           "end": "16:40"
          },
          {
           "label": "4회차",
           "start": "19:35",
           "end": "21:10"
          }
         ]
        },
        {
         "seq": "05",
         "car": "1694",
         "driver": "김대환",
         "t1": "15:20~17:00",
         "t2": "19:50~21:25",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:20",
           "end": "17:00"
          },
          {
           "label": "4회차",
           "start": "19:50",
           "end": "21:25"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4718",
         "driver": "임경환",
         "t1": "15:40~17:20",
         "t2": "20:05~21:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:40",
           "end": "17:20"
          },
          {
           "label": "4회차",
           "start": "20:05",
           "end": "21:40"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4719",
         "driver": "김필균",
         "t1": "16:00~17:40",
         "t2": "20:20~21:55",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:00",
           "end": "17:40"
          },
          {
           "label": "4회차",
           "start": "20:20",
           "end": "21:55"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4758",
         "driver": "박태민",
         "t1": "16:20~18:00",
         "t2": "20:40~22:15",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:20",
           "end": "18:00"
          },
          {
           "label": "4회차",
           "start": "20:40",
           "end": "22:15"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4740",
         "driver": "홍순헌",
         "t1": "16:40~18:20",
         "t2": "21:00~22:30",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:40",
           "end": "18:20"
          },
          {
           "label": "4회차",
           "start": "21:00",
           "end": "22:30"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4547",
         "driver": "우기종",
         "t1": "17:00~18:40",
         "t2": "21:20~22:50",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:00",
           "end": "18:40"
          },
          {
           "label": "4회차",
           "start": "21:20",
           "end": "22:50"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4738",
         "driver": "이후기",
         "t1": "17:20~19:00",
         "t2": "21:40~23:10",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:20",
           "end": "19:00"
          },
          {
           "label": "4회차",
           "start": "21:40",
           "end": "23:10"
          }
         ]
        },
        {
         "seq": "12",
         "car": "4561",
         "driver": "우근제",
         "t1": "17:40~19:20",
         "t2": "22:00~23:25",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:40",
           "end": "19:20"
          },
          {
           "label": "4회차",
           "start": "22:00",
           "end": "23:25"
          }
         ]
        },
        {
         "seq": "13",
         "car": "4744",
         "driver": "김수원",
         "t1": "18:00~19:40",
         "t2": "22:20~23:45",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "18:00",
           "end": "19:40"
          },
          {
           "label": "4회차",
           "start": "22:20",
           "end": "23:45"
          }
         ]
        },
        {
         "seq": "14",
         "car": "4726",
         "driver": "고효식",
         "t1": "18:15~19:55",
         "t2": "22:40~24:05",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "18:15",
           "end": "19:55"
          },
          {
           "label": "4회차",
           "start": "22:40",
           "end": "24:05"
          }
         ]
        },
        {
         "seq": "15",
         "car": "4759",
         "driver": "이남희",
         "t1": "18:30~20:10",
         "t2": "23:00~24:30",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "18:30",
           "end": "20:10"
          },
          {
           "label": "4회차",
           "start": "23:00",
           "end": "24:30"
          }
         ]
        }
       ]
      }
     }
    },
    "1500번": {
     "route": "1500번",
     "reserve": "4577호",
     "offDuty": [
      "이창원",
      "박세영",
      "박희형",
      "김희화",
      "정영석",
      "이지윤",
      "이종운",
      "김지현"
     ],
     "notes": [],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "1673",
         "driver": "박희철",
         "t1": "05:00~06:10",
         "t2": "08:25~09:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:10"
          },
          {
           "label": "2회차",
           "start": "08:25",
           "end": "09:50"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4586",
         "driver": "김성태",
         "t1": "05:15~06:30",
         "t2": "08:40~10:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:15",
           "end": "06:30"
          },
          {
           "label": "2회차",
           "start": "08:40",
           "end": "10:05"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4570",
         "driver": "박준혁",
         "t1": "05:35~06:55",
         "t2": "08:55~10:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:35",
           "end": "06:55"
          },
          {
           "label": "2회차",
           "start": "08:55",
           "end": "10:20"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4599",
         "driver": "이일석",
         "t1": "05:50~07:15",
         "t2": "09:10~10:35",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:50",
           "end": "07:15"
          },
          {
           "label": "2회차",
           "start": "09:10",
           "end": "10:35"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4540",
         "driver": "김석주",
         "t1": "06:00",
         "t2": "09:25~10:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:00",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "09:25",
           "end": "10:50"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4576",
         "driver": "윤병우",
         "t1": "06:10",
         "t2": "09:40~11:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:10",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "09:40",
           "end": "11:05"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4575",
         "driver": "최명배",
         "t1": "06:20",
         "t2": "09:55~11:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:20",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "09:55",
           "end": "11:20"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4558",
         "driver": "박영하",
         "t1": "06:30",
         "t2": "10:10~11:35",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:30",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "10:10",
           "end": "11:35"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4709",
         "driver": "조병배",
         "t1": "06:40",
         "t2": "10:25~11:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:40",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "10:25",
           "end": "11:50"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4518",
         "driver": "김남수",
         "t1": "06:50",
         "t2": "10:40~12:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:50",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "10:40",
           "end": "12:05"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4517",
         "driver": "정진용",
         "t1": "07:05",
         "t2": "11:00~12:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:05",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "11:00",
           "end": "12:20"
          }
         ]
        },
        {
         "seq": "12",
         "car": "4614",
         "driver": "이광희",
         "t1": "07:20",
         "t2": "11:20~12:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:20",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "11:20",
           "end": "12:40"
          }
         ]
        },
        {
         "seq": "13",
         "car": "4708",
         "driver": "정재현",
         "t1": "07:35",
         "t2": "11:40~13:00",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:35",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "11:40",
           "end": "13:00"
          }
         ]
        },
        {
         "seq": "14",
         "car": "4565",
         "driver": "이현우",
         "t1": "07:50",
         "t2": "12:05~13:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:50",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "12:05",
           "end": "13:25"
          }
         ]
        },
        {
         "seq": "15",
         "car": "1674",
         "driver": "구재훈",
         "t1": "08:10",
         "t2": "12:30~13:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:10",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "12:30",
           "end": "13:50"
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "3회차",
        "4회차",
        "5회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "1673",
         "driver": "강대철",
         "t1": "13:00~14:20",
         "t2": "17:00~18:25",
         "t3": "20:55~22:10",
         "trips": [
          {
           "label": "3회차",
           "start": "13:00",
           "end": "14:20"
          },
          {
           "label": "4회차",
           "start": "17:00",
           "end": "18:25"
          },
          {
           "label": "5회차",
           "start": "20:55",
           "end": "22:10"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4586",
         "driver": "조현수",
         "t1": "13:25~14:45",
         "t2": "17:15~18:40",
         "t3": "21:10~22:25",
         "trips": [
          {
           "label": "3회차",
           "start": "13:25",
           "end": "14:45"
          },
          {
           "label": "4회차",
           "start": "17:15",
           "end": "18:40"
          },
          {
           "label": "5회차",
           "start": "21:10",
           "end": "22:25"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4570",
         "driver": "박은영",
         "t1": "13:50~15:10",
         "t2": "17:30~18:55",
         "t3": "21:25~22:40",
         "trips": [
          {
           "label": "3회차",
           "start": "13:50",
           "end": "15:10"
          },
          {
           "label": "4회차",
           "start": "17:30",
           "end": "18:55"
          },
          {
           "label": "5회차",
           "start": "21:25",
           "end": "22:40"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4599",
         "driver": "신범준",
         "t1": "14:10~15:30",
         "t2": "17:45~19:10",
         "t3": "21:40~22:55",
         "trips": [
          {
           "label": "3회차",
           "start": "14:10",
           "end": "15:30"
          },
          {
           "label": "4회차",
           "start": "17:45",
           "end": "19:10"
          },
          {
           "label": "5회차",
           "start": "21:40",
           "end": "22:55"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4540",
         "driver": "박철희",
         "t1": "14:25~15:50",
         "t2": "18:00~19:25",
         "t3": "22:05~23:15",
         "trips": [
          {
           "label": "3회차",
           "start": "14:25",
           "end": "15:50"
          },
          {
           "label": "4회차",
           "start": "18:00",
           "end": "19:25"
          },
          {
           "label": "5회차",
           "start": "22:05",
           "end": "23:15"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4576",
         "driver": "신대환",
         "t1": "14:40~16:05",
         "t2": "18:15~19:40",
         "t3": "22:30~23:40",
         "trips": [
          {
           "label": "3회차",
           "start": "14:40",
           "end": "16:05"
          },
          {
           "label": "4회차",
           "start": "18:15",
           "end": "19:40"
          },
          {
           "label": "5회차",
           "start": "22:30",
           "end": "23:40"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4575",
         "driver": "정연수",
         "t1": "14:55~16:20",
         "t2": "18:30~19:55",
         "t3": "22:55~24:05",
         "trips": [
          {
           "label": "3회차",
           "start": "14:55",
           "end": "16:20"
          },
          {
           "label": "4회차",
           "start": "18:30",
           "end": "19:55"
          },
          {
           "label": "5회차",
           "start": "22:55",
           "end": "24:05"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4558",
         "driver": "김효철",
         "t1": "15:10~16:35",
         "t2": "18:50~20:10",
         "t3": "23:20~24:30",
         "trips": [
          {
           "label": "3회차",
           "start": "15:10",
           "end": "16:35"
          },
          {
           "label": "4회차",
           "start": "18:50",
           "end": "20:10"
          },
          {
           "label": "5회차",
           "start": "23:20",
           "end": "24:30"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4709",
         "driver": "문명열",
         "t1": "15:25~16:50",
         "t2": "19:10~20:25",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:25",
           "end": "16:50"
          },
          {
           "label": "4회차",
           "start": "19:10",
           "end": "20:25"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4518",
         "driver": "옥현우",
         "t1": "15:40~17:05",
         "t2": "19:25~20:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:40",
           "end": "17:05"
          },
          {
           "label": "4회차",
           "start": "19:25",
           "end": "20:40"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "11",
         "car": "4517",
         "driver": "차익민",
         "t1": "15:55~17:20",
         "t2": "19:40~20:55",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:55",
           "end": "17:20"
          },
          {
           "label": "4회차",
           "start": "19:40",
           "end": "20:55"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "12",
         "car": "4614",
         "driver": "김재우",
         "t1": "16:10~17:35",
         "t2": "19:55~21:10",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:10",
           "end": "17:35"
          },
          {
           "label": "4회차",
           "start": "19:55",
           "end": "21:10"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "13",
         "car": "4708",
         "driver": "김병훈",
         "t1": "16:25~17:50",
         "t2": "20:10~21:25",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:25",
           "end": "17:50"
          },
          {
           "label": "4회차",
           "start": "20:10",
           "end": "21:25"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "14",
         "car": "4565",
         "driver": "김형수",
         "t1": "16:35~18:00",
         "t2": "20:25~21:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:35",
           "end": "18:00"
          },
          {
           "label": "4회차",
           "start": "20:25",
           "end": "21:40"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "15",
         "car": "1674",
         "driver": "백승련",
         "t1": "16:45~18:10",
         "t2": "20:40~21:55",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:45",
           "end": "18:10"
          },
          {
           "label": "4회차",
           "start": "20:40",
           "end": "21:55"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      }
     }
    }
   }
  },
  {
   "key": "2026-12-30",
   "label": "12/30",
   "dow": "수",
   "reserves": {
    "9500번": "4613호",
    "1000번": "4588호",
    "1400번": "4752호",
    "1500번": "4577호"
   },
   "spOffDuty": [
    "김기세",
    "고효식",
    "이일석",
    "정원영",
    "한수홍"
   ],
   "routes": {
    "9500번": {
     "route": "9500번",
     "reserve": "4613호",
     "offDuty": [
      "나경채",
      "오현준",
      "김성화",
      "유희도",
      "조큰빛",
      "고해창",
      "정기만",
      "신원호"
     ],
     "notes": [
      "오후조 운행시작전 80% 충전후 운행",
      "오후조 운행시작전 60% 충전후 운행",
      "오후조 운행종료후 60% 충전후 박차"
     ],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4591",
         "driver": "이수동",
         "t1": "05:00~06:50",
         "t2": "09:10~11:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:50",
           "upArrive": "",
           "returnArrive": "08:25",
           "officialRound": "오전 1회차",
           "officialNo": 1
          },
          {
           "label": "2회차",
           "start": "09:10",
           "end": "11:30",
           "upArrive": "11:10",
           "returnArrive": "13:00",
           "officialRound": "오전 2회차",
           "officialNo": 1
          }
         ]
        },
        {
         "seq": "02",
         "car": "4585",
         "driver": "석성근",
         "t1": "05:10~07:10",
         "t2": "09:30~11:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:10",
           "end": "07:10",
           "upArrive": "",
           "returnArrive": "08:45",
           "officialRound": "오전 1회차",
           "officialNo": 2
          },
          {
           "label": "2회차",
           "start": "09:30",
           "end": "11:50",
           "upArrive": "11:30",
           "returnArrive": "13:20",
           "officialRound": "오전 2회차",
           "officialNo": 2
          }
         ]
        },
        {
         "seq": "03",
         "car": "4559",
         "driver": "송준석",
         "t1": "05:30~07:40",
         "t2": "09:50~12:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:30",
           "end": "07:40",
           "upArrive": "",
           "returnArrive": "09:10",
           "officialRound": "오전 1회차",
           "officialNo": 3
          },
          {
           "label": "2회차",
           "start": "09:50",
           "end": "12:10",
           "upArrive": "11:50",
           "returnArrive": "13:40",
           "officialRound": "오전 2회차",
           "officialNo": 3
          }
         ]
        },
        {
         "seq": "04",
         "car": "4707",
         "driver": "이세주",
         "t1": "05:50~08:10",
         "t2": "10:10~12:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:50",
           "end": "08:10",
           "upArrive": "",
           "returnArrive": "09:35",
           "officialRound": "오전 1회차",
           "officialNo": 4
          },
          {
           "label": "2회차",
           "start": "10:10",
           "end": "12:30",
           "upArrive": "12:10",
           "returnArrive": "14:00",
           "officialRound": "오전 2회차",
           "officialNo": 4
          }
         ]
        },
        {
         "seq": "05",
         "car": "4590",
         "driver": "오경화",
         "t1": "06:10~08:30",
         "t2": "10:40~12:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:10",
           "end": "08:30",
           "upArrive": "",
           "returnArrive": "10:00",
           "officialRound": "오전 1회차",
           "officialNo": 5
          },
          {
           "label": "2회차",
           "start": "10:40",
           "end": "12:50",
           "upArrive": "12:30",
           "returnArrive": "14:20",
           "officialRound": "오전 2회차",
           "officialNo": 5
          }
         ]
        },
        {
         "seq": "06",
         "car": "4721",
         "driver": "김제학",
         "t1": "06:30~08:50",
         "t2": "11:15~13:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:30",
           "end": "08:50",
           "upArrive": "",
           "returnArrive": "10:25",
           "officialRound": "오전 1회차",
           "officialNo": 6
          },
          {
           "label": "2회차",
           "start": "11:15",
           "end": "13:20",
           "upArrive": "13:00",
           "returnArrive": "14:50",
           "officialRound": "오전 2회차",
           "officialNo": 6
          }
         ]
        },
        {
         "seq": "07",
         "car": "4541",
         "driver": "최현호",
         "t1": "06:50~09:10",
         "t2": "11:50~13:55",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:50",
           "end": "09:10",
           "upArrive": "",
           "returnArrive": "10:50",
           "officialRound": "오전 1회차",
           "officialNo": 7
          },
          {
           "label": "2회차",
           "start": "11:50",
           "end": "13:55",
           "upArrive": "13:35",
           "returnArrive": "15:25",
           "officialRound": "오전 2회차",
           "officialNo": 7
          }
         ]
        },
        {
         "seq": "08",
         "car": "4602",
         "driver": "최영현",
         "t1": "07:10~09:30",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:10",
           "end": "09:30",
           "upArrive": "",
           "returnArrive": "11:00",
           "officialRound": "오전 1회차",
           "officialNo": 8
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4536",
         "driver": "신윤환",
         "t1": "07:30~09:50",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:30",
           "end": "09:50",
           "upArrive": "",
           "returnArrive": "11:20",
           "officialRound": "오전 1회차",
           "officialNo": 9
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4566",
         "driver": "박국관",
         "t1": "07:50~10:10",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:50",
           "end": "10:10",
           "upArrive": "",
           "returnArrive": "11:40",
           "officialRound": "오전 1회차",
           "officialNo": 10
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "11",
         "car": "4603",
         "driver": "이수용",
         "t1": "08:10~10:30",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:10",
           "end": "10:30",
           "upArrive": "",
           "returnArrive": "12:00",
           "officialRound": "오전 1회차",
           "officialNo": 11
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "12",
         "car": "4516",
         "driver": "강신원",
         "t1": "08:30~10:50",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:30",
           "end": "10:50",
           "upArrive": "",
           "returnArrive": "12:20",
           "officialRound": "오전 1회차",
           "officialNo": 12
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "13",
         "car": "4574",
         "driver": "김승범",
         "t1": "08:50~11:10",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:50",
           "end": "11:10",
           "upArrive": "",
           "returnArrive": "12:40",
           "officialRound": "오전 1회차",
           "officialNo": 13
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "2회차",
        "3회차",
        "4회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4591",
         "driver": "신범준",
         "t1": "",
         "t2": "15:30~18:00",
         "t3": "20:50~22:30",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "15:30",
           "end": "18:00",
           "upArrive": "17:40",
           "returnArrive": "20:10",
           "officialRound": "오후 1회차",
           "officialNo": 1
          },
          {
           "label": "4회차",
           "start": "20:50",
           "end": "22:30",
           "upArrive": "",
           "returnArrive": "23:50",
           "officialRound": "오후 2회차",
           "officialNo": 1
          }
         ]
        },
        {
         "seq": "02",
         "car": "4585",
         "driver": "권현태",
         "t1": "",
         "t2": "15:50~18:20",
         "t3": "21:10~22:50",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "15:50",
           "end": "18:20",
           "upArrive": "18:00",
           "returnArrive": "20:30",
           "officialRound": "오후 1회차",
           "officialNo": 2
          },
          {
           "label": "4회차",
           "start": "21:10",
           "end": "22:50",
           "upArrive": "",
           "returnArrive": "24:10",
           "officialRound": "오후 2회차",
           "officialNo": 2
          }
         ]
        },
        {
         "seq": "03",
         "car": "4559",
         "driver": "전진호",
         "t1": "",
         "t2": "16:10~18:40",
         "t3": "21:30~23:10",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "16:10",
           "end": "18:40",
           "upArrive": "18:20",
           "returnArrive": "20:45",
           "officialRound": "오후 1회차",
           "officialNo": 3
          },
          {
           "label": "4회차",
           "start": "21:30",
           "end": "23:10",
           "upArrive": "",
           "returnArrive": "24:30",
           "officialRound": "오후 2회차",
           "officialNo": 3
          }
         ]
        },
        {
         "seq": "04",
         "car": "4707",
         "driver": "조현수",
         "t1": "",
         "t2": "16:30~19:00",
         "t3": "21:50~23:30",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "16:30",
           "end": "19:00",
           "upArrive": "18:40",
           "returnArrive": "21:00",
           "officialRound": "오후 1회차",
           "officialNo": 4
          },
          {
           "label": "4회차",
           "start": "21:50",
           "end": "23:30",
           "upArrive": "",
           "returnArrive": "24:45",
           "officialRound": "오후 2회차",
           "officialNo": 4
          }
         ]
        },
        {
         "seq": "05",
         "car": "4590",
         "driver": "이성은",
         "t1": "",
         "t2": "16:50~19:20",
         "t3": "22:10~23:50",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "16:50",
           "end": "19:20",
           "upArrive": "19:00",
           "returnArrive": "21:15",
           "officialRound": "오후 1회차",
           "officialNo": 5
          },
          {
           "label": "4회차",
           "start": "22:10",
           "end": "23:50",
           "upArrive": "",
           "returnArrive": "25:00",
           "officialRound": "오후 2회차",
           "officialNo": 5
          }
         ]
        },
        {
         "seq": "06",
         "car": "4721",
         "driver": "김석봉",
         "t1": "",
         "t2": "17:10~19:40",
         "t3": "22:35~24:10",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "17:10",
           "end": "19:40",
           "upArrive": "19:20",
           "returnArrive": "21:30",
           "officialRound": "오후 1회차",
           "officialNo": 6
          },
          {
           "label": "4회차",
           "start": "22:35",
           "end": "24:10",
           "upArrive": "",
           "returnArrive": "25:20",
           "officialRound": "오후 2회차",
           "officialNo": 6
          }
         ]
        },
        {
         "seq": "07",
         "car": "4541",
         "driver": "이철범",
         "t1": "",
         "t2": "18:00~20:30",
         "t3": "23:00~24:30",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "18:00",
           "end": "20:30",
           "upArrive": "20:10",
           "returnArrive": "22:10",
           "officialRound": "오후 1회차",
           "officialNo": 7
          },
          {
           "label": "4회차",
           "start": "23:00",
           "end": "24:30",
           "upArrive": "",
           "returnArrive": "25:40",
           "officialRound": "오후 2회차",
           "officialNo": 7
          }
         ]
        },
        {
         "seq": "08",
         "car": "4602",
         "driver": "김대행",
         "t1": "12:30~14:35",
         "t2": "17:35~20:00",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "12:30",
           "end": "14:35",
           "upArrive": "14:15",
           "returnArrive": "16:25",
           "officialRound": "오전 2회차",
           "officialNo": 8
          },
          {
           "label": "3회차",
           "start": "17:35",
           "end": "20:00",
           "upArrive": "19:40",
           "returnArrive": "21:40",
           "officialRound": "오후 1회차",
           "officialNo": 8
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4536",
         "driver": "정진승",
         "t1": "13:10~15:15",
         "t2": "18:35~20:50",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "13:10",
           "end": "15:15",
           "upArrive": "14:55",
           "returnArrive": "17:20",
           "officialRound": "오전 2회차",
           "officialNo": 9
          },
          {
           "label": "3회차",
           "start": "18:35",
           "end": "20:50",
           "upArrive": "20:30",
           "returnArrive": "22:30",
           "officialRound": "오후 1회차",
           "officialNo": 9
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4566",
         "driver": "김철",
         "t1": "13:45~15:55",
         "t2": "19:10~21:10",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "13:45",
           "end": "15:55",
           "upArrive": "15:35",
           "returnArrive": "18:05",
           "officialRound": "오전 2회차",
           "officialNo": 10
          },
          {
           "label": "3회차",
           "start": "19:10",
           "end": "21:10",
           "upArrive": "20:50",
           "returnArrive": "22:45",
           "officialRound": "오후 1회차",
           "officialNo": 10
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "11",
         "car": "4603",
         "driver": "배정민",
         "t1": "14:20~16:35",
         "t2": "19:40~21:30",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "14:20",
           "end": "16:35",
           "upArrive": "16:15",
           "returnArrive": "18:50",
           "officialRound": "오전 2회차",
           "officialNo": 11
          },
          {
           "label": "3회차",
           "start": "19:40",
           "end": "21:30",
           "upArrive": "21:10",
           "returnArrive": "23:00",
           "officialRound": "오후 1회차",
           "officialNo": 11
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "12",
         "car": "4516",
         "driver": "최준영",
         "t1": "14:45~17:15",
         "t2": "20:10~21:50",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "14:45",
           "end": "17:15",
           "upArrive": "16:55",
           "returnArrive": "19:30",
           "officialRound": "오전 2회차",
           "officialNo": 12
          },
          {
           "label": "3회차",
           "start": "20:10",
           "end": "21:50",
           "upArrive": "21:30",
           "returnArrive": "23:15",
           "officialRound": "오후 1회차",
           "officialNo": 12
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "13",
         "car": "4574",
         "driver": "최남규",
         "t1": "15:10~17:40",
         "t2": "20:30~22:10",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "15:10",
           "end": "17:40",
           "upArrive": "17:20",
           "returnArrive": "19:50",
           "officialRound": "오전 2회차",
           "officialNo": 13
          },
          {
           "label": "3회차",
           "start": "20:30",
           "end": "22:10",
           "upArrive": "21:50",
           "returnArrive": "23:30",
           "officialRound": "오후 1회차",
           "officialNo": 13
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      }
     }
    },
    "1000번": {
     "route": "1000번",
     "reserve": "4588호",
     "offDuty": [
      "한영익",
      "유선태",
      "김우섭",
      "김현태",
      "이흥희",
      "이영인",
      "심서준"
     ],
     "notes": [],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4579",
         "driver": "김준영",
         "t1": "05:00~06:10",
         "t2": "09:00~10:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:10"
          },
          {
           "label": "2회차",
           "start": "09:00",
           "end": "10:25"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4502",
         "driver": "주정호",
         "t1": "05:20~06:35",
         "t2": "09:20~10:45",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:20",
           "end": "06:35"
          },
          {
           "label": "2회차",
           "start": "09:20",
           "end": "10:45"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4578",
         "driver": "고지한",
         "t1": "05:40~06:55",
         "t2": "09:40~11:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:40",
           "end": "06:55"
          },
          {
           "label": "2회차",
           "start": "09:40",
           "end": "11:05"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4595",
         "driver": "박철성",
         "t1": "05:55~07:15",
         "t2": "10:00~11:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:55",
           "end": "07:15"
          },
          {
           "label": "2회차",
           "start": "10:00",
           "end": "11:25"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4601",
         "driver": "최요셉",
         "t1": "06:10~07:30",
         "t2": "10:20~11:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:10",
           "end": "07:30"
          },
          {
           "label": "2회차",
           "start": "10:20",
           "end": "11:40"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4548",
         "driver": "임병수",
         "t1": "06:25~07:50",
         "t2": "10:40~12:00",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:25",
           "end": "07:50"
          },
          {
           "label": "2회차",
           "start": "10:40",
           "end": "12:00"
          }
         ]
        },
        {
         "seq": "07",
         "car": "1439",
         "driver": "김덕권",
         "t1": "06:45~08:10",
         "t2": "11:00~12:15",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:45",
           "end": "08:10"
          },
          {
           "label": "2회차",
           "start": "11:00",
           "end": "12:15"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4515",
         "driver": "김성태",
         "t1": "07:05~08:35",
         "t2": "11:15~12:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:05",
           "end": "08:35"
          },
          {
           "label": "2회차",
           "start": "11:15",
           "end": "12:30"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4589",
         "driver": "한상천",
         "t1": "07:25~08:55",
         "t2": "11:30~12:45",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:25",
           "end": "08:55"
          },
          {
           "label": "2회차",
           "start": "11:30",
           "end": "12:45"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4784",
         "driver": "임성호",
         "t1": "07:40~09:10",
         "t2": "11:50~13:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:40",
           "end": "09:10"
          },
          {
           "label": "2회차",
           "start": "11:50",
           "end": "13:05"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4587",
         "driver": "유영옥",
         "t1": "07:55~09:25",
         "t2": "12:10~13:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:55",
           "end": "09:25"
          },
          {
           "label": "2회차",
           "start": "12:10",
           "end": "13:25"
          }
         ]
        },
        {
         "seq": "12",
         "car": "4609",
         "driver": "이영호",
         "t1": "08:10~09:40",
         "t2": "12:30~13:45",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:10",
           "end": "09:40"
          },
          {
           "label": "2회차",
           "start": "12:30",
           "end": "13:45"
          }
         ]
        },
        {
         "seq": "13",
         "car": "4569",
         "driver": "유정호",
         "t1": "08:25~09:55",
         "t2": "12:50~14:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:25",
           "end": "09:55"
          },
          {
           "label": "2회차",
           "start": "12:50",
           "end": "14:05"
          }
         ]
        },
        {
         "seq": "14",
         "car": "4527",
         "driver": "이정제",
         "t1": "08:40~10:10",
         "t2": "13:10~14:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:40",
           "end": "10:10"
          },
          {
           "label": "2회차",
           "start": "13:10",
           "end": "14:25"
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "3회차",
        "4회차",
        "5회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4579",
         "driver": "최재의",
         "t1": "13:30~14:50",
         "t2": "17:40~19:00",
         "t3": "21:45~22:50",
         "trips": [
          {
           "label": "3회차",
           "start": "13:30",
           "end": "14:50"
          },
          {
           "label": "4회차",
           "start": "17:40",
           "end": "19:00"
          },
          {
           "label": "5회차",
           "start": "21:45",
           "end": "22:50"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4502",
         "driver": "임경환",
         "t1": "13:50~15:10",
         "t2": "17:55~19:15",
         "t3": "22:00~23:05",
         "trips": [
          {
           "label": "3회차",
           "start": "13:50",
           "end": "15:10"
          },
          {
           "label": "4회차",
           "start": "17:55",
           "end": "19:15"
          },
          {
           "label": "5회차",
           "start": "22:00",
           "end": "23:05"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4578",
         "driver": "김봉석",
         "t1": "14:10~15:30",
         "t2": "18:10~19:30",
         "t3": "22:15~23:20",
         "trips": [
          {
           "label": "3회차",
           "start": "14:10",
           "end": "15:30"
          },
          {
           "label": "4회차",
           "start": "18:10",
           "end": "19:30"
          },
          {
           "label": "5회차",
           "start": "22:15",
           "end": "23:20"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4595",
         "driver": "이광헌",
         "t1": "14:30~15:50",
         "t2": "18:30~19:50",
         "t3": "22:30~23:35",
         "trips": [
          {
           "label": "3회차",
           "start": "14:30",
           "end": "15:50"
          },
          {
           "label": "4회차",
           "start": "18:30",
           "end": "19:50"
          },
          {
           "label": "5회차",
           "start": "22:30",
           "end": "23:35"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4601",
         "driver": "윤경상",
         "t1": "14:50~16:10",
         "t2": "18:50~20:10",
         "t3": "22:45~23:50",
         "trips": [
          {
           "label": "3회차",
           "start": "14:50",
           "end": "16:10"
          },
          {
           "label": "4회차",
           "start": "18:50",
           "end": "20:10"
          },
          {
           "label": "5회차",
           "start": "22:45",
           "end": "23:50"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4548",
         "driver": "박기현",
         "t1": "15:10~16:30",
         "t2": "19:10~20:30",
         "t3": "23:05~24:10",
         "trips": [
          {
           "label": "3회차",
           "start": "15:10",
           "end": "16:30"
          },
          {
           "label": "4회차",
           "start": "19:10",
           "end": "20:30"
          },
          {
           "label": "5회차",
           "start": "23:05",
           "end": "24:10"
          }
         ]
        },
        {
         "seq": "07",
         "car": "1439",
         "driver": "이창수",
         "t1": "15:30~16:50",
         "t2": "19:30~20:50",
         "t3": "23:20~24:30",
         "trips": [
          {
           "label": "3회차",
           "start": "15:30",
           "end": "16:50"
          },
          {
           "label": "4회차",
           "start": "19:30",
           "end": "20:50"
          },
          {
           "label": "5회차",
           "start": "23:20",
           "end": "24:30"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4515",
         "driver": "김태훈",
         "t1": "15:50~17:10",
         "t2": "19:50~21:05",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:50",
           "end": "17:10"
          },
          {
           "label": "4회차",
           "start": "19:50",
           "end": "21:05"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4589",
         "driver": "정상오",
         "t1": "16:10~17:30",
         "t2": "20:05~21:20",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:10",
           "end": "17:30"
          },
          {
           "label": "4회차",
           "start": "20:05",
           "end": "21:20"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4784",
         "driver": "강신천",
         "t1": "16:25~17:45",
         "t2": "20:20~21:35",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:25",
           "end": "17:45"
          },
          {
           "label": "4회차",
           "start": "20:20",
           "end": "21:35"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "11",
         "car": "4587",
         "driver": "김기원",
         "t1": "16:40~18:00",
         "t2": "20:40~21:50",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:40",
           "end": "18:00"
          },
          {
           "label": "4회차",
           "start": "20:40",
           "end": "21:50"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "12",
         "car": "4609",
         "driver": "신채완",
         "t1": "16:55~18:15",
         "t2": "21:00~22:05",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:55",
           "end": "18:15"
          },
          {
           "label": "4회차",
           "start": "21:00",
           "end": "22:05"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "13",
         "car": "4569",
         "driver": "이상호",
         "t1": "17:10~18:30",
         "t2": "21:15~22:20",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:10",
           "end": "18:30"
          },
          {
           "label": "4회차",
           "start": "21:15",
           "end": "22:20"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "14",
         "car": "4527",
         "driver": "김교일",
         "t1": "17:25~18:45",
         "t2": "21:30~22:35",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:25",
           "end": "18:45"
          },
          {
           "label": "4회차",
           "start": "21:30",
           "end": "22:35"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      }
     }
    },
    "1400번": {
     "route": "1400번",
     "reserve": "4752호",
     "offDuty": [
      "우기종",
      "이세훈",
      "김수원",
      "강부근",
      "이시행",
      "최석호"
     ],
     "notes": [],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4561",
         "driver": "조한규",
         "t1": "05:00~06:30",
         "t2": "08:50~10:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:30"
          },
          {
           "label": "2회차",
           "start": "08:50",
           "end": "10:30"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4744",
         "driver": "추성호",
         "t1": "05:15~06:50",
         "t2": "09:10~10:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:15",
           "end": "06:50"
          },
          {
           "label": "2회차",
           "start": "09:10",
           "end": "10:50"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4726",
         "driver": "문건우",
         "t1": "05:30~07:05",
         "t2": "09:30~11:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:30",
           "end": "07:05"
          },
          {
           "label": "2회차",
           "start": "09:30",
           "end": "11:10"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4759",
         "driver": "김영석",
         "t1": "05:45~07:20",
         "t2": "09:50~11:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:45",
           "end": "07:20"
          },
          {
           "label": "2회차",
           "start": "09:50",
           "end": "11:30"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4742",
         "driver": "한흥석",
         "t1": "06:00~07:45",
         "t2": "10:10~11:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:00",
           "end": "07:45"
          },
          {
           "label": "2회차",
           "start": "10:10",
           "end": "11:50"
          }
         ]
        },
        {
         "seq": "06",
         "car": "1677",
         "driver": "이창근",
         "t1": "06:15~08:00",
         "t2": "10:30~12:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:15",
           "end": "08:00"
          },
          {
           "label": "2회차",
           "start": "10:30",
           "end": "12:10"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4743",
         "driver": "한승연",
         "t1": "06:30~08:20",
         "t2": "10:50~12:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:30",
           "end": "08:20"
          },
          {
           "label": "2회차",
           "start": "10:50",
           "end": "12:30"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4732",
         "driver": "이건희",
         "t1": "06:45~08:35",
         "t2": "11:10~12:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:45",
           "end": "08:35"
          },
          {
           "label": "2회차",
           "start": "11:10",
           "end": "12:50"
          }
         ]
        },
        {
         "seq": "09",
         "car": "1694",
         "driver": "이용석",
         "t1": "07:00~08:50",
         "t2": "11:30~13:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:00",
           "end": "08:50"
          },
          {
           "label": "2회차",
           "start": "11:30",
           "end": "13:10"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4718",
         "driver": "손혜연",
         "t1": "07:15~09:00",
         "t2": "11:50~13:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:15",
           "end": "09:00"
          },
          {
           "label": "2회차",
           "start": "11:50",
           "end": "13:30"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4719",
         "driver": "김영기",
         "t1": "07:30~09:15",
         "t2": "12:10~13:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:30",
           "end": "09:15"
          },
          {
           "label": "2회차",
           "start": "12:10",
           "end": "13:50"
          }
         ]
        },
        {
         "seq": "12",
         "car": "4758",
         "driver": "권오화",
         "t1": "07:45~09:30",
         "t2": "12:30~14:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:45",
           "end": "09:30"
          },
          {
           "label": "2회차",
           "start": "12:30",
           "end": "14:10"
          }
         ]
        },
        {
         "seq": "13",
         "car": "4740",
         "driver": "유송현",
         "t1": "08:00~09:45",
         "t2": "12:50~14:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:00",
           "end": "09:45"
          },
          {
           "label": "2회차",
           "start": "12:50",
           "end": "14:30"
          }
         ]
        },
        {
         "seq": "14",
         "car": "4547",
         "driver": "배주영",
         "t1": "08:15~10:00",
         "t2": "13:10~14:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:15",
           "end": "10:00"
          },
          {
           "label": "2회차",
           "start": "13:10",
           "end": "14:50"
          }
         ]
        },
        {
         "seq": "15",
         "car": "4738",
         "driver": "박수성",
         "t1": "08:30~10:15",
         "t2": "13:30~15:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:30",
           "end": "10:15"
          },
          {
           "label": "2회차",
           "start": "13:30",
           "end": "15:10"
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "3회차",
        "4회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4561",
         "driver": "우근제",
         "t1": "14:00~15:40",
         "t2": "18:50~20:25",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "14:00",
           "end": "15:40"
          },
          {
           "label": "4회차",
           "start": "18:50",
           "end": "20:25"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4744",
         "driver": "박태민",
         "t1": "14:20~16:00",
         "t2": "19:05~20:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "14:20",
           "end": "16:00"
          },
          {
           "label": "4회차",
           "start": "19:05",
           "end": "20:40"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4726",
         "driver": "최민혁",
         "t1": "14:40~16:20",
         "t2": "19:20~20:55",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "14:40",
           "end": "16:20"
          },
          {
           "label": "4회차",
           "start": "19:20",
           "end": "20:55"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4759",
         "driver": "이준표",
         "t1": "15:00~16:40",
         "t2": "19:35~21:10",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:00",
           "end": "16:40"
          },
          {
           "label": "4회차",
           "start": "19:35",
           "end": "21:10"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4742",
         "driver": "이남희",
         "t1": "15:20~17:00",
         "t2": "19:50~21:25",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:20",
           "end": "17:00"
          },
          {
           "label": "4회차",
           "start": "19:50",
           "end": "21:25"
          }
         ]
        },
        {
         "seq": "06",
         "car": "1677",
         "driver": "추교안",
         "t1": "15:40~17:20",
         "t2": "20:05~21:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:40",
           "end": "17:20"
          },
          {
           "label": "4회차",
           "start": "20:05",
           "end": "21:40"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4743",
         "driver": "조용길",
         "t1": "16:00~17:40",
         "t2": "20:20~21:55",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:00",
           "end": "17:40"
          },
          {
           "label": "4회차",
           "start": "20:20",
           "end": "21:55"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4732",
         "driver": "이우관",
         "t1": "16:20~18:00",
         "t2": "20:40~22:15",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:20",
           "end": "18:00"
          },
          {
           "label": "4회차",
           "start": "20:40",
           "end": "22:15"
          }
         ]
        },
        {
         "seq": "09",
         "car": "1694",
         "driver": "김대환",
         "t1": "16:40~18:20",
         "t2": "21:00~22:30",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:40",
           "end": "18:20"
          },
          {
           "label": "4회차",
           "start": "21:00",
           "end": "22:30"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4718",
         "driver": "김병두",
         "t1": "17:00~18:40",
         "t2": "21:20~22:50",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:00",
           "end": "18:40"
          },
          {
           "label": "4회차",
           "start": "21:20",
           "end": "22:50"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4719",
         "driver": "김필균",
         "t1": "17:20~19:00",
         "t2": "21:40~23:10",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:20",
           "end": "19:00"
          },
          {
           "label": "4회차",
           "start": "21:40",
           "end": "23:10"
          }
         ]
        },
        {
         "seq": "12",
         "car": "4758",
         "driver": "정선우",
         "t1": "17:40~19:20",
         "t2": "22:00~23:25",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:40",
           "end": "19:20"
          },
          {
           "label": "4회차",
           "start": "22:00",
           "end": "23:25"
          }
         ]
        },
        {
         "seq": "13",
         "car": "4740",
         "driver": "홍순헌",
         "t1": "18:00~19:40",
         "t2": "22:20~23:45",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "18:00",
           "end": "19:40"
          },
          {
           "label": "4회차",
           "start": "22:20",
           "end": "23:45"
          }
         ]
        },
        {
         "seq": "14",
         "car": "4547",
         "driver": "주득균",
         "t1": "18:15~19:55",
         "t2": "22:40~24:05",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "18:15",
           "end": "19:55"
          },
          {
           "label": "4회차",
           "start": "22:40",
           "end": "24:05"
          }
         ]
        },
        {
         "seq": "15",
         "car": "4738",
         "driver": "이후기",
         "t1": "18:30~20:10",
         "t2": "23:00~24:30",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "18:30",
           "end": "20:10"
          },
          {
           "label": "4회차",
           "start": "23:00",
           "end": "24:30"
          }
         ]
        }
       ]
      }
     }
    },
    "1500번": {
     "route": "1500번",
     "reserve": "4577호",
     "offDuty": [
      "박세영",
      "박준혁",
      "박은영",
      "조병배",
      "문명열",
      "김형수",
      "이현우",
      "백승련",
      "김석주",
      "박철희"
     ],
     "notes": [],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4614",
         "driver": "이광희",
         "t1": "05:00~06:10",
         "t2": "08:25~09:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:10"
          },
          {
           "label": "2회차",
           "start": "08:25",
           "end": "09:50"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4708",
         "driver": "이지윤",
         "t1": "05:15~06:30",
         "t2": "08:40~10:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:15",
           "end": "06:30"
          },
          {
           "label": "2회차",
           "start": "08:40",
           "end": "10:05"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4565",
         "driver": "박영하",
         "t1": "05:35~06:55",
         "t2": "08:55~10:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:35",
           "end": "06:55"
          },
          {
           "label": "2회차",
           "start": "08:55",
           "end": "10:20"
          }
         ]
        },
        {
         "seq": "04",
         "car": "1674",
         "driver": "구재훈",
         "t1": "05:50~07:15",
         "t2": "09:10~10:35",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:50",
           "end": "07:15"
          },
          {
           "label": "2회차",
           "start": "09:10",
           "end": "10:35"
          }
         ]
        },
        {
         "seq": "05",
         "car": "1673",
         "driver": "박희철",
         "t1": "06:00",
         "t2": "09:25~10:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:00",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "09:25",
           "end": "10:50"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4586",
         "driver": "이종운",
         "t1": "06:10",
         "t2": "09:40~11:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:10",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "09:40",
           "end": "11:05"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4570",
         "driver": "구태준",
         "t1": "06:20",
         "t2": "09:55~11:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:20",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "09:55",
           "end": "11:20"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4599",
         "driver": "김운",
         "t1": "06:30",
         "t2": "10:10~11:35",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:30",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "10:10",
           "end": "11:35"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4540",
         "driver": "정재현",
         "t1": "06:40",
         "t2": "10:25~11:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:40",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "10:25",
           "end": "11:50"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4576",
         "driver": "윤병우",
         "t1": "06:50",
         "t2": "10:40~12:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:50",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "10:40",
           "end": "12:05"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4575",
         "driver": "최명배",
         "t1": "07:05",
         "t2": "11:00~12:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:05",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "11:00",
           "end": "12:20"
          }
         ]
        },
        {
         "seq": "12",
         "car": "4558",
         "driver": "김희화",
         "t1": "07:20",
         "t2": "11:20~12:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:20",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "11:20",
           "end": "12:40"
          }
         ]
        },
        {
         "seq": "13",
         "car": "4709",
         "driver": "김현",
         "t1": "07:35",
         "t2": "11:40~13:00",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:35",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "11:40",
           "end": "13:00"
          }
         ]
        },
        {
         "seq": "14",
         "car": "4518",
         "driver": "김남수",
         "t1": "07:50",
         "t2": "12:05~13:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:50",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "12:05",
           "end": "13:25"
          }
         ]
        },
        {
         "seq": "15",
         "car": "4517",
         "driver": "정진용",
         "t1": "08:10",
         "t2": "12:30~13:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:10",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "12:30",
           "end": "13:50"
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "3회차",
        "4회차",
        "5회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4614",
         "driver": "김재우",
         "t1": "13:00~14:20",
         "t2": "17:00~18:25",
         "t3": "20:55~22:10",
         "trips": [
          {
           "label": "3회차",
           "start": "13:00",
           "end": "14:20"
          },
          {
           "label": "4회차",
           "start": "17:00",
           "end": "18:25"
          },
          {
           "label": "5회차",
           "start": "20:55",
           "end": "22:10"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4708",
         "driver": "정영석",
         "t1": "13:25~14:45",
         "t2": "17:15~18:40",
         "t3": "21:10~22:25",
         "trips": [
          {
           "label": "3회차",
           "start": "13:25",
           "end": "14:45"
          },
          {
           "label": "4회차",
           "start": "17:15",
           "end": "18:40"
          },
          {
           "label": "5회차",
           "start": "21:10",
           "end": "22:25"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4565",
         "driver": "김종식",
         "t1": "13:50~15:10",
         "t2": "17:30~18:55",
         "t3": "21:25~22:40",
         "trips": [
          {
           "label": "3회차",
           "start": "13:50",
           "end": "15:10"
          },
          {
           "label": "4회차",
           "start": "17:30",
           "end": "18:55"
          },
          {
           "label": "5회차",
           "start": "21:25",
           "end": "22:40"
          }
         ]
        },
        {
         "seq": "04",
         "car": "1674",
         "driver": "허원",
         "t1": "14:10~15:30",
         "t2": "17:45~19:10",
         "t3": "21:40~22:55",
         "trips": [
          {
           "label": "3회차",
           "start": "14:10",
           "end": "15:30"
          },
          {
           "label": "4회차",
           "start": "17:45",
           "end": "19:10"
          },
          {
           "label": "5회차",
           "start": "21:40",
           "end": "22:55"
          }
         ]
        },
        {
         "seq": "05",
         "car": "1673",
         "driver": "강대철",
         "t1": "14:25~15:50",
         "t2": "18:00~19:25",
         "t3": "22:05~23:15",
         "trips": [
          {
           "label": "3회차",
           "start": "14:25",
           "end": "15:50"
          },
          {
           "label": "4회차",
           "start": "18:00",
           "end": "19:25"
          },
          {
           "label": "5회차",
           "start": "22:05",
           "end": "23:15"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4586",
         "driver": "김지현",
         "t1": "14:40~16:05",
         "t2": "18:15~19:40",
         "t3": "22:30~23:40",
         "trips": [
          {
           "label": "3회차",
           "start": "14:40",
           "end": "16:05"
          },
          {
           "label": "4회차",
           "start": "18:15",
           "end": "19:40"
          },
          {
           "label": "5회차",
           "start": "22:30",
           "end": "23:40"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4570",
         "driver": "김병훈",
         "t1": "14:55~16:20",
         "t2": "18:30~19:55",
         "t3": "22:55~24:05",
         "trips": [
          {
           "label": "3회차",
           "start": "14:55",
           "end": "16:20"
          },
          {
           "label": "4회차",
           "start": "18:30",
           "end": "19:55"
          },
          {
           "label": "5회차",
           "start": "22:55",
           "end": "24:05"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4599",
         "driver": "이창원",
         "t1": "15:10~16:35",
         "t2": "18:50~20:10",
         "t3": "23:20~24:30",
         "trips": [
          {
           "label": "3회차",
           "start": "15:10",
           "end": "16:35"
          },
          {
           "label": "4회차",
           "start": "18:50",
           "end": "20:10"
          },
          {
           "label": "5회차",
           "start": "23:20",
           "end": "24:30"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4540",
         "driver": "박동환",
         "t1": "15:25~16:50",
         "t2": "19:10~20:25",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:25",
           "end": "16:50"
          },
          {
           "label": "4회차",
           "start": "19:10",
           "end": "20:25"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4576",
         "driver": "신대환",
         "t1": "15:40~17:05",
         "t2": "19:25~20:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:40",
           "end": "17:05"
          },
          {
           "label": "4회차",
           "start": "19:25",
           "end": "20:40"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "11",
         "car": "4575",
         "driver": "정연수",
         "t1": "15:55~17:20",
         "t2": "19:40~20:55",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:55",
           "end": "17:20"
          },
          {
           "label": "4회차",
           "start": "19:40",
           "end": "20:55"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "12",
         "car": "4558",
         "driver": "박희형",
         "t1": "16:10~17:35",
         "t2": "19:55~21:10",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:10",
           "end": "17:35"
          },
          {
           "label": "4회차",
           "start": "19:55",
           "end": "21:10"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "13",
         "car": "4709",
         "driver": "김효철",
         "t1": "16:25~17:50",
         "t2": "20:10~21:25",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:25",
           "end": "17:50"
          },
          {
           "label": "4회차",
           "start": "20:10",
           "end": "21:25"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "14",
         "car": "4518",
         "driver": "옥현우",
         "t1": "16:35~18:00",
         "t2": "20:25~21:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:35",
           "end": "18:00"
          },
          {
           "label": "4회차",
           "start": "20:25",
           "end": "21:40"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "15",
         "car": "4517",
         "driver": "차익민",
         "t1": "16:45~18:10",
         "t2": "20:40~21:55",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:45",
           "end": "18:10"
          },
          {
           "label": "4회차",
           "start": "20:40",
           "end": "21:55"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      }
     }
    }
   }
  },
  {
   "key": "2026-12-31",
   "label": "12/31",
   "dow": "목",
   "reserves": {
    "9500번": "4613호",
    "1000번": "4588호",
    "1400번": "4752호",
    "1500번": "4577호"
   },
   "spOffDuty": [
    "박동환",
    "정원영"
   ],
   "routes": {
    "9500번": {
     "route": "9500번",
     "reserve": "4613호",
     "offDuty": [
      "최영현",
      "김대행",
      "배정민",
      "이수용",
      "조큰빛",
      "석성근",
      "권현태"
     ],
     "notes": [
      "오후조 운행시작전 80% 충전후 운행",
      "오후조 운행시작전 60% 충전후 운행",
      "오후조 운행종료후 60% 충전후 박차"
     ],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4590",
         "driver": "오경화",
         "t1": "05:00~06:50",
         "t2": "09:10~11:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:50",
           "upArrive": "",
           "returnArrive": "08:25",
           "officialRound": "오전 1회차",
           "officialNo": 1
          },
          {
           "label": "2회차",
           "start": "09:10",
           "end": "11:30",
           "upArrive": "11:10",
           "returnArrive": "13:00",
           "officialRound": "오전 2회차",
           "officialNo": 1
          }
         ]
        },
        {
         "seq": "02",
         "car": "4721",
         "driver": "나경채",
         "t1": "05:10~07:10",
         "t2": "09:30~11:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:10",
           "end": "07:10",
           "upArrive": "",
           "returnArrive": "08:45",
           "officialRound": "오전 1회차",
           "officialNo": 2
          },
          {
           "label": "2회차",
           "start": "09:30",
           "end": "11:50",
           "upArrive": "11:30",
           "returnArrive": "13:20",
           "officialRound": "오전 2회차",
           "officialNo": 2
          }
         ]
        },
        {
         "seq": "03",
         "car": "4541",
         "driver": "오현준",
         "t1": "05:30~07:40",
         "t2": "09:50~12:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:30",
           "end": "07:40",
           "upArrive": "",
           "returnArrive": "09:10",
           "officialRound": "오전 1회차",
           "officialNo": 3
          },
          {
           "label": "2회차",
           "start": "09:50",
           "end": "12:10",
           "upArrive": "11:50",
           "returnArrive": "13:40",
           "officialRound": "오전 2회차",
           "officialNo": 3
          }
         ]
        },
        {
         "seq": "04",
         "car": "4602",
         "driver": "강신원",
         "t1": "05:50~08:10",
         "t2": "10:10~12:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:50",
           "end": "08:10",
           "upArrive": "",
           "returnArrive": "09:35",
           "officialRound": "오전 1회차",
           "officialNo": 4
          },
          {
           "label": "2회차",
           "start": "10:10",
           "end": "12:30",
           "upArrive": "12:10",
           "returnArrive": "14:00",
           "officialRound": "오전 2회차",
           "officialNo": 4
          }
         ]
        },
        {
         "seq": "05",
         "car": "4536",
         "driver": "신윤환",
         "t1": "06:10~08:30",
         "t2": "10:40~12:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:10",
           "end": "08:30",
           "upArrive": "",
           "returnArrive": "10:00",
           "officialRound": "오전 1회차",
           "officialNo": 5
          },
          {
           "label": "2회차",
           "start": "10:40",
           "end": "12:50",
           "upArrive": "12:30",
           "returnArrive": "14:20",
           "officialRound": "오전 2회차",
           "officialNo": 5
          }
         ]
        },
        {
         "seq": "06",
         "car": "4566",
         "driver": "박국관",
         "t1": "06:30~08:50",
         "t2": "11:15~13:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:30",
           "end": "08:50",
           "upArrive": "",
           "returnArrive": "10:25",
           "officialRound": "오전 1회차",
           "officialNo": 6
          },
          {
           "label": "2회차",
           "start": "11:15",
           "end": "13:20",
           "upArrive": "13:00",
           "returnArrive": "14:50",
           "officialRound": "오전 2회차",
           "officialNo": 6
          }
         ]
        },
        {
         "seq": "07",
         "car": "4603",
         "driver": "추성호",
         "t1": "06:50~09:10",
         "t2": "11:50~13:55",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:50",
           "end": "09:10",
           "upArrive": "",
           "returnArrive": "10:50",
           "officialRound": "오전 1회차",
           "officialNo": 7
          },
          {
           "label": "2회차",
           "start": "11:50",
           "end": "13:55",
           "upArrive": "13:35",
           "returnArrive": "15:25",
           "officialRound": "오전 2회차",
           "officialNo": 7
          }
         ]
        },
        {
         "seq": "08",
         "car": "4516",
         "driver": "김현",
         "t1": "07:10~09:30",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:10",
           "end": "09:30",
           "upArrive": "",
           "returnArrive": "11:00",
           "officialRound": "오전 1회차",
           "officialNo": 8
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4574",
         "driver": "김승범",
         "t1": "07:30~09:50",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:30",
           "end": "09:50",
           "upArrive": "",
           "returnArrive": "11:20",
           "officialRound": "오전 1회차",
           "officialNo": 9
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4591",
         "driver": "김성화",
         "t1": "07:50~10:10",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:50",
           "end": "10:10",
           "upArrive": "",
           "returnArrive": "11:40",
           "officialRound": "오전 1회차",
           "officialNo": 10
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "11",
         "car": "4585",
         "driver": "이세주",
         "t1": "08:10~10:30",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:10",
           "end": "10:30",
           "upArrive": "",
           "returnArrive": "12:00",
           "officialRound": "오전 1회차",
           "officialNo": 11
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "12",
         "car": "4559",
         "driver": "송준석",
         "t1": "08:30~10:50",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:30",
           "end": "10:50",
           "upArrive": "",
           "returnArrive": "12:20",
           "officialRound": "오전 1회차",
           "officialNo": 12
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "13",
         "car": "4707",
         "driver": "신원호",
         "t1": "08:50~11:10",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:50",
           "end": "11:10",
           "upArrive": "",
           "returnArrive": "12:40",
           "officialRound": "오전 1회차",
           "officialNo": 13
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "2회차",
        "3회차",
        "4회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4590",
         "driver": "이성은",
         "t1": "",
         "t2": "15:30~18:00",
         "t3": "20:50~22:30",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "15:30",
           "end": "18:00",
           "upArrive": "17:40",
           "returnArrive": "20:10",
           "officialRound": "오후 1회차",
           "officialNo": 1
          },
          {
           "label": "4회차",
           "start": "20:50",
           "end": "22:30",
           "upArrive": "",
           "returnArrive": "23:50",
           "officialRound": "오후 2회차",
           "officialNo": 1
          }
         ]
        },
        {
         "seq": "02",
         "car": "4721",
         "driver": "김석봉",
         "t1": "",
         "t2": "15:50~18:20",
         "t3": "21:10~22:50",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "15:50",
           "end": "18:20",
           "upArrive": "18:00",
           "returnArrive": "20:30",
           "officialRound": "오후 1회차",
           "officialNo": 2
          },
          {
           "label": "4회차",
           "start": "21:10",
           "end": "22:50",
           "upArrive": "",
           "returnArrive": "24:10",
           "officialRound": "오후 2회차",
           "officialNo": 2
          }
         ]
        },
        {
         "seq": "03",
         "car": "4541",
         "driver": "유희도",
         "t1": "",
         "t2": "16:10~18:40",
         "t3": "21:30~23:10",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "16:10",
           "end": "18:40",
           "upArrive": "18:20",
           "returnArrive": "20:45",
           "officialRound": "오후 1회차",
           "officialNo": 3
          },
          {
           "label": "4회차",
           "start": "21:30",
           "end": "23:10",
           "upArrive": "",
           "returnArrive": "24:30",
           "officialRound": "오후 2회차",
           "officialNo": 3
          }
         ]
        },
        {
         "seq": "04",
         "car": "4602",
         "driver": "이철범",
         "t1": "",
         "t2": "16:30~19:00",
         "t3": "21:50~23:30",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "16:30",
           "end": "19:00",
           "upArrive": "18:40",
           "returnArrive": "21:00",
           "officialRound": "오후 1회차",
           "officialNo": 4
          },
          {
           "label": "4회차",
           "start": "21:50",
           "end": "23:30",
           "upArrive": "",
           "returnArrive": "24:45",
           "officialRound": "오후 2회차",
           "officialNo": 4
          }
         ]
        },
        {
         "seq": "05",
         "car": "4536",
         "driver": "정진승",
         "t1": "",
         "t2": "16:50~19:20",
         "t3": "22:10~23:50",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "16:50",
           "end": "19:20",
           "upArrive": "19:00",
           "returnArrive": "21:15",
           "officialRound": "오후 1회차",
           "officialNo": 5
          },
          {
           "label": "4회차",
           "start": "22:10",
           "end": "23:50",
           "upArrive": "",
           "returnArrive": "25:00",
           "officialRound": "오후 2회차",
           "officialNo": 5
          }
         ]
        },
        {
         "seq": "06",
         "car": "4566",
         "driver": "김철",
         "t1": "",
         "t2": "17:10~19:40",
         "t3": "22:35~24:10",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "17:10",
           "end": "19:40",
           "upArrive": "19:20",
           "returnArrive": "21:30",
           "officialRound": "오후 1회차",
           "officialNo": 6
          },
          {
           "label": "4회차",
           "start": "22:35",
           "end": "24:10",
           "upArrive": "",
           "returnArrive": "25:20",
           "officialRound": "오후 2회차",
           "officialNo": 6
          }
         ]
        },
        {
         "seq": "07",
         "car": "4603",
         "driver": "김기세",
         "t1": "",
         "t2": "18:00~20:30",
         "t3": "23:00~24:30",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "18:00",
           "end": "20:30",
           "upArrive": "20:10",
           "returnArrive": "22:10",
           "officialRound": "오후 1회차",
           "officialNo": 7
          },
          {
           "label": "4회차",
           "start": "23:00",
           "end": "24:30",
           "upArrive": "",
           "returnArrive": "25:40",
           "officialRound": "오후 2회차",
           "officialNo": 7
          }
         ]
        },
        {
         "seq": "08",
         "car": "4516",
         "driver": "최준영",
         "t1": "12:30~14:35",
         "t2": "17:35~20:00",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "12:30",
           "end": "14:35",
           "upArrive": "14:15",
           "returnArrive": "16:25",
           "officialRound": "오전 2회차",
           "officialNo": 8
          },
          {
           "label": "3회차",
           "start": "17:35",
           "end": "20:00",
           "upArrive": "19:40",
           "returnArrive": "21:40",
           "officialRound": "오후 1회차",
           "officialNo": 8
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4574",
         "driver": "최남규",
         "t1": "13:10~15:15",
         "t2": "18:35~20:50",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "13:10",
           "end": "15:15",
           "upArrive": "14:55",
           "returnArrive": "17:20",
           "officialRound": "오전 2회차",
           "officialNo": 9
          },
          {
           "label": "3회차",
           "start": "18:35",
           "end": "20:50",
           "upArrive": "20:30",
           "returnArrive": "22:30",
           "officialRound": "오후 1회차",
           "officialNo": 9
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4591",
         "driver": "고해창",
         "t1": "13:45~15:55",
         "t2": "19:10~21:10",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "13:45",
           "end": "15:55",
           "upArrive": "15:35",
           "returnArrive": "18:05",
           "officialRound": "오전 2회차",
           "officialNo": 10
          },
          {
           "label": "3회차",
           "start": "19:10",
           "end": "21:10",
           "upArrive": "20:50",
           "returnArrive": "22:45",
           "officialRound": "오후 1회차",
           "officialNo": 10
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "11",
         "car": "4585",
         "driver": "조현수",
         "t1": "14:20~16:35",
         "t2": "19:40~21:30",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "14:20",
           "end": "16:35",
           "upArrive": "16:15",
           "returnArrive": "18:50",
           "officialRound": "오전 2회차",
           "officialNo": 11
          },
          {
           "label": "3회차",
           "start": "19:40",
           "end": "21:30",
           "upArrive": "21:10",
           "returnArrive": "23:00",
           "officialRound": "오후 1회차",
           "officialNo": 11
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "12",
         "car": "4559",
         "driver": "전진호",
         "t1": "14:45~17:15",
         "t2": "20:10~21:50",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "14:45",
           "end": "17:15",
           "upArrive": "16:55",
           "returnArrive": "19:30",
           "officialRound": "오전 2회차",
           "officialNo": 12
          },
          {
           "label": "3회차",
           "start": "20:10",
           "end": "21:50",
           "upArrive": "21:30",
           "returnArrive": "23:15",
           "officialRound": "오후 1회차",
           "officialNo": 12
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "13",
         "car": "4707",
         "driver": "정기만",
         "t1": "15:10~17:40",
         "t2": "20:30~22:10",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "15:10",
           "end": "17:40",
           "upArrive": "17:20",
           "returnArrive": "19:50",
           "officialRound": "오전 2회차",
           "officialNo": 13
          },
          {
           "label": "3회차",
           "start": "20:30",
           "end": "22:10",
           "upArrive": "21:50",
           "returnArrive": "23:30",
           "officialRound": "오후 1회차",
           "officialNo": 13
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      }
     }
    },
    "1000번": {
     "route": "1000번",
     "reserve": "4588호",
     "offDuty": [
      "윤경상",
      "한상천",
      "유정호",
      "고지한",
      "최요셉",
      "정상오",
      "김기원",
      "이상호",
      "김교일",
      "심서준"
     ],
     "notes": [],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4784",
         "driver": "임성호",
         "t1": "05:00~06:10",
         "t2": "09:00~10:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:10"
          },
          {
           "label": "2회차",
           "start": "09:00",
           "end": "10:25"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4587",
         "driver": "유영옥",
         "t1": "05:20~06:35",
         "t2": "09:20~10:45",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:20",
           "end": "06:35"
          },
          {
           "label": "2회차",
           "start": "09:20",
           "end": "10:45"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4609",
         "driver": "김우섭",
         "t1": "05:40~06:55",
         "t2": "09:40~11:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:40",
           "end": "06:55"
          },
          {
           "label": "2회차",
           "start": "09:40",
           "end": "11:05"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4569",
         "driver": "김성태",
         "t1": "05:55~07:15",
         "t2": "10:00~11:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:55",
           "end": "07:15"
          },
          {
           "label": "2회차",
           "start": "10:00",
           "end": "11:25"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4527",
         "driver": "이정제",
         "t1": "06:10~07:30",
         "t2": "10:20~11:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:10",
           "end": "07:30"
          },
          {
           "label": "2회차",
           "start": "10:20",
           "end": "11:40"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4579",
         "driver": "김준영",
         "t1": "06:25~07:50",
         "t2": "10:40~12:00",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:25",
           "end": "07:50"
          },
          {
           "label": "2회차",
           "start": "10:40",
           "end": "12:00"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4502",
         "driver": "김현태",
         "t1": "06:45~08:10",
         "t2": "11:00~12:15",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:45",
           "end": "08:10"
          },
          {
           "label": "2회차",
           "start": "11:00",
           "end": "12:15"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4578",
         "driver": "정재현",
         "t1": "07:05~08:35",
         "t2": "11:15~12:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:05",
           "end": "08:35"
          },
          {
           "label": "2회차",
           "start": "11:15",
           "end": "12:30"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4595",
         "driver": "박철성",
         "t1": "07:25~08:55",
         "t2": "11:30~12:45",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:25",
           "end": "08:55"
          },
          {
           "label": "2회차",
           "start": "11:30",
           "end": "12:45"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4601",
         "driver": "이영호",
         "t1": "07:40~09:10",
         "t2": "11:50~13:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:40",
           "end": "09:10"
          },
          {
           "label": "2회차",
           "start": "11:50",
           "end": "13:05"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4548",
         "driver": "임병수",
         "t1": "07:55~09:25",
         "t2": "12:10~13:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:55",
           "end": "09:25"
          },
          {
           "label": "2회차",
           "start": "12:10",
           "end": "13:25"
          }
         ]
        },
        {
         "seq": "12",
         "car": "1439",
         "driver": "김덕권",
         "t1": "08:10~09:40",
         "t2": "12:30~13:45",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:10",
           "end": "09:40"
          },
          {
           "label": "2회차",
           "start": "12:30",
           "end": "13:45"
          }
         ]
        },
        {
         "seq": "13",
         "car": "4515",
         "driver": "이흥희",
         "t1": "08:25~09:55",
         "t2": "12:50~14:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:25",
           "end": "09:55"
          },
          {
           "label": "2회차",
           "start": "12:50",
           "end": "14:05"
          }
         ]
        },
        {
         "seq": "14",
         "car": "4589",
         "driver": "주정호",
         "t1": "08:40~10:10",
         "t2": "13:10~14:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:40",
           "end": "10:10"
          },
          {
           "label": "2회차",
           "start": "13:10",
           "end": "14:25"
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "3회차",
        "4회차",
        "5회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4784",
         "driver": "강신천",
         "t1": "13:30~14:50",
         "t2": "17:40~19:00",
         "t3": "21:45~22:50",
         "trips": [
          {
           "label": "3회차",
           "start": "13:30",
           "end": "14:50"
          },
          {
           "label": "4회차",
           "start": "17:40",
           "end": "19:00"
          },
          {
           "label": "5회차",
           "start": "21:45",
           "end": "22:50"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4587",
         "driver": "신채완",
         "t1": "13:50~15:10",
         "t2": "17:55~19:15",
         "t3": "22:00~23:05",
         "trips": [
          {
           "label": "3회차",
           "start": "13:50",
           "end": "15:10"
          },
          {
           "label": "4회차",
           "start": "17:55",
           "end": "19:15"
          },
          {
           "label": "5회차",
           "start": "22:00",
           "end": "23:05"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4609",
         "driver": "한영익",
         "t1": "14:10~15:30",
         "t2": "18:10~19:30",
         "t3": "22:15~23:20",
         "trips": [
          {
           "label": "3회차",
           "start": "14:10",
           "end": "15:30"
          },
          {
           "label": "4회차",
           "start": "18:10",
           "end": "19:30"
          },
          {
           "label": "5회차",
           "start": "22:15",
           "end": "23:20"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4569",
         "driver": "한수홍",
         "t1": "14:30~15:50",
         "t2": "18:30~19:50",
         "t3": "22:30~23:35",
         "trips": [
          {
           "label": "3회차",
           "start": "14:30",
           "end": "15:50"
          },
          {
           "label": "4회차",
           "start": "18:30",
           "end": "19:50"
          },
          {
           "label": "5회차",
           "start": "22:30",
           "end": "23:35"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4527",
         "driver": "김태훈",
         "t1": "14:50~16:10",
         "t2": "18:50~20:10",
         "t3": "22:45~23:50",
         "trips": [
          {
           "label": "3회차",
           "start": "14:50",
           "end": "16:10"
          },
          {
           "label": "4회차",
           "start": "18:50",
           "end": "20:10"
          },
          {
           "label": "5회차",
           "start": "22:45",
           "end": "23:50"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4579",
         "driver": "최재의",
         "t1": "15:10~16:30",
         "t2": "19:10~20:30",
         "t3": "23:05~24:10",
         "trips": [
          {
           "label": "3회차",
           "start": "15:10",
           "end": "16:30"
          },
          {
           "label": "4회차",
           "start": "19:10",
           "end": "20:30"
          },
          {
           "label": "5회차",
           "start": "23:05",
           "end": "24:10"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4502",
         "driver": "이영인",
         "t1": "15:30~16:50",
         "t2": "19:30~20:50",
         "t3": "23:20~24:30",
         "trips": [
          {
           "label": "3회차",
           "start": "15:30",
           "end": "16:50"
          },
          {
           "label": "4회차",
           "start": "19:30",
           "end": "20:50"
          },
          {
           "label": "5회차",
           "start": "23:20",
           "end": "24:30"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4578",
         "driver": "김종식",
         "t1": "15:50~17:10",
         "t2": "19:50~21:05",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:50",
           "end": "17:10"
          },
          {
           "label": "4회차",
           "start": "19:50",
           "end": "21:05"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4595",
         "driver": "이광헌",
         "t1": "16:10~17:30",
         "t2": "20:05~21:20",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:10",
           "end": "17:30"
          },
          {
           "label": "4회차",
           "start": "20:05",
           "end": "21:20"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4601",
         "driver": "허원",
         "t1": "16:25~17:45",
         "t2": "20:20~21:35",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:25",
           "end": "17:45"
          },
          {
           "label": "4회차",
           "start": "20:20",
           "end": "21:35"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "11",
         "car": "4548",
         "driver": "박기현",
         "t1": "16:40~18:00",
         "t2": "20:40~21:50",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:40",
           "end": "18:00"
          },
          {
           "label": "4회차",
           "start": "20:40",
           "end": "21:50"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "12",
         "car": "1439",
         "driver": "이창수",
         "t1": "16:55~18:15",
         "t2": "21:00~22:05",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:55",
           "end": "18:15"
          },
          {
           "label": "4회차",
           "start": "21:00",
           "end": "22:05"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "13",
         "car": "4515",
         "driver": "유선태",
         "t1": "17:10~18:30",
         "t2": "21:15~22:20",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:10",
           "end": "18:30"
          },
          {
           "label": "4회차",
           "start": "21:15",
           "end": "22:20"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "14",
         "car": "4589",
         "driver": "김봉석",
         "t1": "17:25~18:45",
         "t2": "21:30~22:35",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:25",
           "end": "18:45"
          },
          {
           "label": "4회차",
           "start": "21:30",
           "end": "22:35"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      }
     }
    },
    "1400번": {
     "route": "1400번",
     "reserve": "4752호",
     "offDuty": [
      "우근제",
      "조한규",
      "홍순헌",
      "유송현",
      "이건희",
      "김영석",
      "이준표",
      "이우관"
     ],
     "notes": [],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4758",
         "driver": "권오화",
         "t1": "05:00~06:30",
         "t2": "08:50~10:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:30"
          },
          {
           "label": "2회차",
           "start": "08:50",
           "end": "10:30"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4740",
         "driver": "한흥석",
         "t1": "05:15~06:50",
         "t2": "09:10~10:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:15",
           "end": "06:50"
          },
          {
           "label": "2회차",
           "start": "09:10",
           "end": "10:50"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4547",
         "driver": "우기종",
         "t1": "05:30~07:05",
         "t2": "09:30~11:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:30",
           "end": "07:05"
          },
          {
           "label": "2회차",
           "start": "09:30",
           "end": "11:10"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4738",
         "driver": "박수성",
         "t1": "05:45~07:20",
         "t2": "09:50~11:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:45",
           "end": "07:20"
          },
          {
           "label": "2회차",
           "start": "09:50",
           "end": "11:30"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4561",
         "driver": "배주영",
         "t1": "06:00~07:45",
         "t2": "10:10~11:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:00",
           "end": "07:45"
          },
          {
           "label": "2회차",
           "start": "10:10",
           "end": "11:50"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4744",
         "driver": "김수원",
         "t1": "06:15~08:00",
         "t2": "10:30~12:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:15",
           "end": "08:00"
          },
          {
           "label": "2회차",
           "start": "10:30",
           "end": "12:10"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4726",
         "driver": "문건우",
         "t1": "06:30~08:20",
         "t2": "10:50~12:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:30",
           "end": "08:20"
          },
          {
           "label": "2회차",
           "start": "10:50",
           "end": "12:30"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4759",
         "driver": "고효식",
         "t1": "06:45~08:35",
         "t2": "11:10~12:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:45",
           "end": "08:35"
          },
          {
           "label": "2회차",
           "start": "11:10",
           "end": "12:50"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4742",
         "driver": "최석호",
         "t1": "07:00~08:50",
         "t2": "11:30~13:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:00",
           "end": "08:50"
          },
          {
           "label": "2회차",
           "start": "11:30",
           "end": "13:10"
          }
         ]
        },
        {
         "seq": "10",
         "car": "1677",
         "driver": "이창근",
         "t1": "07:15~09:00",
         "t2": "11:50~13:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:15",
           "end": "09:00"
          },
          {
           "label": "2회차",
           "start": "11:50",
           "end": "13:30"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4743",
         "driver": "한승연",
         "t1": "07:30~09:15",
         "t2": "12:10~13:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:30",
           "end": "09:15"
          },
          {
           "label": "2회차",
           "start": "12:10",
           "end": "13:50"
          }
         ]
        },
        {
         "seq": "12",
         "car": "4732",
         "driver": "김제학",
         "t1": "07:45~09:30",
         "t2": "12:30~14:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:45",
           "end": "09:30"
          },
          {
           "label": "2회차",
           "start": "12:30",
           "end": "14:10"
          }
         ]
        },
        {
         "seq": "13",
         "car": "1694",
         "driver": "이용석",
         "t1": "08:00~09:45",
         "t2": "12:50~14:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:00",
           "end": "09:45"
          },
          {
           "label": "2회차",
           "start": "12:50",
           "end": "14:30"
          }
         ]
        },
        {
         "seq": "14",
         "car": "4718",
         "driver": "손혜연",
         "t1": "08:15~10:00",
         "t2": "13:10~14:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:15",
           "end": "10:00"
          },
          {
           "label": "2회차",
           "start": "13:10",
           "end": "14:50"
          }
         ]
        },
        {
         "seq": "15",
         "car": "4719",
         "driver": "김영기",
         "t1": "08:30~10:15",
         "t2": "13:30~15:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:30",
           "end": "10:15"
          },
          {
           "label": "2회차",
           "start": "13:30",
           "end": "15:10"
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "3회차",
        "4회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4758",
         "driver": "정선우",
         "t1": "14:00~15:40",
         "t2": "18:50~20:25",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "14:00",
           "end": "15:40"
          },
          {
           "label": "4회차",
           "start": "18:50",
           "end": "20:25"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4740",
         "driver": "이남희",
         "t1": "14:20~16:00",
         "t2": "19:05~20:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "14:20",
           "end": "16:00"
          },
          {
           "label": "4회차",
           "start": "19:05",
           "end": "20:40"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4547",
         "driver": "이세훈",
         "t1": "14:40~16:20",
         "t2": "19:20~20:55",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "14:40",
           "end": "16:20"
          },
          {
           "label": "4회차",
           "start": "19:20",
           "end": "20:55"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4738",
         "driver": "이후기",
         "t1": "15:00~16:40",
         "t2": "19:35~21:10",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:00",
           "end": "16:40"
          },
          {
           "label": "4회차",
           "start": "19:35",
           "end": "21:10"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4561",
         "driver": "임경환",
         "t1": "15:20~17:00",
         "t2": "19:50~21:25",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:20",
           "end": "17:00"
          },
          {
           "label": "4회차",
           "start": "19:50",
           "end": "21:25"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4744",
         "driver": "강부근",
         "t1": "15:40~17:20",
         "t2": "20:05~21:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:40",
           "end": "17:20"
          },
          {
           "label": "4회차",
           "start": "20:05",
           "end": "21:40"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4726",
         "driver": "최민혁",
         "t1": "16:00~17:40",
         "t2": "20:20~21:55",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:00",
           "end": "17:40"
          },
          {
           "label": "4회차",
           "start": "20:20",
           "end": "21:55"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4759",
         "driver": "주득균",
         "t1": "16:20~18:00",
         "t2": "20:40~22:15",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:20",
           "end": "18:00"
          },
          {
           "label": "4회차",
           "start": "20:40",
           "end": "22:15"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4742",
         "driver": "이시행",
         "t1": "16:40~18:20",
         "t2": "21:00~22:30",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:40",
           "end": "18:20"
          },
          {
           "label": "4회차",
           "start": "21:00",
           "end": "22:30"
          }
         ]
        },
        {
         "seq": "10",
         "car": "1677",
         "driver": "추교안",
         "t1": "17:00~18:40",
         "t2": "21:20~22:50",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:00",
           "end": "18:40"
          },
          {
           "label": "4회차",
           "start": "21:20",
           "end": "22:50"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4743",
         "driver": "조용길",
         "t1": "17:20~19:00",
         "t2": "21:40~23:10",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:20",
           "end": "19:00"
          },
          {
           "label": "4회차",
           "start": "21:40",
           "end": "23:10"
          }
         ]
        },
        {
         "seq": "12",
         "car": "4732",
         "driver": "박태민",
         "t1": "17:40~19:20",
         "t2": "22:00~23:25",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:40",
           "end": "19:20"
          },
          {
           "label": "4회차",
           "start": "22:00",
           "end": "23:25"
          }
         ]
        },
        {
         "seq": "13",
         "car": "1694",
         "driver": "김대환",
         "t1": "18:00~19:40",
         "t2": "22:20~23:45",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "18:00",
           "end": "19:40"
          },
          {
           "label": "4회차",
           "start": "22:20",
           "end": "23:45"
          }
         ]
        },
        {
         "seq": "14",
         "car": "4718",
         "driver": "김병두",
         "t1": "18:15~19:55",
         "t2": "22:40~24:05",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "18:15",
           "end": "19:55"
          },
          {
           "label": "4회차",
           "start": "22:40",
           "end": "24:05"
          }
         ]
        },
        {
         "seq": "15",
         "car": "4719",
         "driver": "김필균",
         "t1": "18:30~20:10",
         "t2": "23:00~24:30",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "18:30",
           "end": "20:10"
          },
          {
           "label": "4회차",
           "start": "23:00",
           "end": "24:30"
          }
         ]
        }
       ]
      }
     }
    },
    "1500번": {
     "route": "1500번",
     "reserve": "4577호",
     "offDuty": [
      "박세영",
      "신대환",
      "윤병우",
      "옥현우",
      "김재우",
      "이광희",
      "구재훈",
      "백승련",
      "김남수"
     ],
     "notes": [],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4558",
         "driver": "김희화",
         "t1": "05:00~06:10",
         "t2": "08:25~09:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:10"
          },
          {
           "label": "2회차",
           "start": "08:25",
           "end": "09:50"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4709",
         "driver": "문명열",
         "t1": "05:15~06:30",
         "t2": "08:40~10:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:15",
           "end": "06:30"
          },
          {
           "label": "2회차",
           "start": "08:40",
           "end": "10:05"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4518",
         "driver": "구태준",
         "t1": "05:35~06:55",
         "t2": "08:55~10:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:35",
           "end": "06:55"
          },
          {
           "label": "2회차",
           "start": "08:55",
           "end": "10:20"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4517",
         "driver": "정진용",
         "t1": "05:50~07:15",
         "t2": "09:10~10:35",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:50",
           "end": "07:15"
          },
          {
           "label": "2회차",
           "start": "09:10",
           "end": "10:35"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4614",
         "driver": "김운",
         "t1": "06:00",
         "t2": "09:25~10:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:00",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "09:25",
           "end": "10:50"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4708",
         "driver": "이지윤",
         "t1": "06:10",
         "t2": "09:40~11:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:10",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "09:40",
           "end": "11:05"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4565",
         "driver": "김형수",
         "t1": "06:20",
         "t2": "09:55~11:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:20",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "09:55",
           "end": "11:20"
          }
         ]
        },
        {
         "seq": "08",
         "car": "1674",
         "driver": "이수동",
         "t1": "06:30",
         "t2": "10:10~11:35",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:30",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "10:10",
           "end": "11:35"
          }
         ]
        },
        {
         "seq": "09",
         "car": "1673",
         "driver": "박희철",
         "t1": "06:40",
         "t2": "10:25~11:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:40",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "10:25",
           "end": "11:50"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4586",
         "driver": "이종운",
         "t1": "06:50",
         "t2": "10:40~12:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:50",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "10:40",
           "end": "12:05"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4570",
         "driver": "박은영",
         "t1": "07:05",
         "t2": "11:00~12:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:05",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "11:00",
           "end": "12:20"
          }
         ]
        },
        {
         "seq": "12",
         "car": "4599",
         "driver": "박영하",
         "t1": "07:20",
         "t2": "11:20~12:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:20",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "11:20",
           "end": "12:40"
          }
         ]
        },
        {
         "seq": "13",
         "car": "4540",
         "driver": "박철희",
         "t1": "07:35",
         "t2": "11:40~13:00",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:35",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "11:40",
           "end": "13:00"
          }
         ]
        },
        {
         "seq": "14",
         "car": "4576",
         "driver": "최현호",
         "t1": "07:50",
         "t2": "12:05~13:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:50",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "12:05",
           "end": "13:25"
          }
         ]
        },
        {
         "seq": "15",
         "car": "4575",
         "driver": "최명배",
         "t1": "08:10",
         "t2": "12:30~13:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:10",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "12:30",
           "end": "13:50"
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "3회차",
        "4회차",
        "5회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4558",
         "driver": "박희형",
         "t1": "13:00~14:20",
         "t2": "17:00~18:25",
         "t3": "20:55~22:10",
         "trips": [
          {
           "label": "3회차",
           "start": "13:00",
           "end": "14:20"
          },
          {
           "label": "4회차",
           "start": "17:00",
           "end": "18:25"
          },
          {
           "label": "5회차",
           "start": "20:55",
           "end": "22:10"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4709",
         "driver": "조병배",
         "t1": "13:25~14:45",
         "t2": "17:15~18:40",
         "t3": "21:10~22:25",
         "trips": [
          {
           "label": "3회차",
           "start": "13:25",
           "end": "14:45"
          },
          {
           "label": "4회차",
           "start": "17:15",
           "end": "18:40"
          },
          {
           "label": "5회차",
           "start": "21:10",
           "end": "22:25"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4518",
         "driver": "김효철",
         "t1": "13:50~15:10",
         "t2": "17:30~18:55",
         "t3": "21:25~22:40",
         "trips": [
          {
           "label": "3회차",
           "start": "13:50",
           "end": "15:10"
          },
          {
           "label": "4회차",
           "start": "17:30",
           "end": "18:55"
          },
          {
           "label": "5회차",
           "start": "21:25",
           "end": "22:40"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4517",
         "driver": "차익민",
         "t1": "14:10~15:30",
         "t2": "17:45~19:10",
         "t3": "21:40~22:55",
         "trips": [
          {
           "label": "3회차",
           "start": "14:10",
           "end": "15:30"
          },
          {
           "label": "4회차",
           "start": "17:45",
           "end": "19:10"
          },
          {
           "label": "5회차",
           "start": "21:40",
           "end": "22:55"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4614",
         "driver": "신범준",
         "t1": "14:25~15:50",
         "t2": "18:00~19:25",
         "t3": "22:05~23:15",
         "trips": [
          {
           "label": "3회차",
           "start": "14:25",
           "end": "15:50"
          },
          {
           "label": "4회차",
           "start": "18:00",
           "end": "19:25"
          },
          {
           "label": "5회차",
           "start": "22:05",
           "end": "23:15"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4708",
         "driver": "정영석",
         "t1": "14:40~16:05",
         "t2": "18:15~19:40",
         "t3": "22:30~23:40",
         "trips": [
          {
           "label": "3회차",
           "start": "14:40",
           "end": "16:05"
          },
          {
           "label": "4회차",
           "start": "18:15",
           "end": "19:40"
          },
          {
           "label": "5회차",
           "start": "22:30",
           "end": "23:40"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4565",
         "driver": "이현우",
         "t1": "14:55~16:20",
         "t2": "18:30~19:55",
         "t3": "22:55~24:05",
         "trips": [
          {
           "label": "3회차",
           "start": "14:55",
           "end": "16:20"
          },
          {
           "label": "4회차",
           "start": "18:30",
           "end": "19:55"
          },
          {
           "label": "5회차",
           "start": "22:55",
           "end": "24:05"
          }
         ]
        },
        {
         "seq": "08",
         "car": "1674",
         "driver": "이일석",
         "t1": "15:10~16:35",
         "t2": "18:50~20:10",
         "t3": "23:20~24:30",
         "trips": [
          {
           "label": "3회차",
           "start": "15:10",
           "end": "16:35"
          },
          {
           "label": "4회차",
           "start": "18:50",
           "end": "20:10"
          },
          {
           "label": "5회차",
           "start": "23:20",
           "end": "24:30"
          }
         ]
        },
        {
         "seq": "09",
         "car": "1673",
         "driver": "강대철",
         "t1": "15:25~16:50",
         "t2": "19:10~20:25",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:25",
           "end": "16:50"
          },
          {
           "label": "4회차",
           "start": "19:10",
           "end": "20:25"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4586",
         "driver": "김지현",
         "t1": "15:40~17:05",
         "t2": "19:25~20:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:40",
           "end": "17:05"
          },
          {
           "label": "4회차",
           "start": "19:25",
           "end": "20:40"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "11",
         "car": "4570",
         "driver": "박준혁",
         "t1": "15:55~17:20",
         "t2": "19:40~20:55",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:55",
           "end": "17:20"
          },
          {
           "label": "4회차",
           "start": "19:40",
           "end": "20:55"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "12",
         "car": "4599",
         "driver": "이창원",
         "t1": "16:10~17:35",
         "t2": "19:55~21:10",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:10",
           "end": "17:35"
          },
          {
           "label": "4회차",
           "start": "19:55",
           "end": "21:10"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "13",
         "car": "4540",
         "driver": "김석주",
         "t1": "16:25~17:50",
         "t2": "20:10~21:25",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:25",
           "end": "17:50"
          },
          {
           "label": "4회차",
           "start": "20:10",
           "end": "21:25"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "14",
         "car": "4576",
         "driver": "김병훈",
         "t1": "16:35~18:00",
         "t2": "20:25~21:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:35",
           "end": "18:00"
          },
          {
           "label": "4회차",
           "start": "20:25",
           "end": "21:40"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "15",
         "car": "4575",
         "driver": "정연수",
         "t1": "16:45~18:10",
         "t2": "20:40~21:55",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:45",
           "end": "18:10"
          },
          {
           "label": "4회차",
           "start": "20:40",
           "end": "21:55"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      }
     }
    }
   }
  },
  {
   "key": "2027-01-01",
   "label": "1/1",
   "dow": "금",
   "reserves": {
    "9500번": "4613호",
    "1000번": "4588호",
    "1400번": "4752호",
    "1500번": "4577호"
   },
   "spOffDuty": [
    "이철범",
    "강신원",
    "김효철",
    "김기세",
    "김병훈",
    "김종식",
    "박태민",
    "정원영",
    "이영호",
    "한흥석",
    "김성태",
    "이세주",
    "이수동",
    "허원",
    "임경환",
    "김현",
    "구태준",
    "김태훈",
    "배주영",
    "신범준",
    "추성호",
    "박동환",
    "김제학",
    "이남희"
   ],
   "routes": {
    "9500번": {
     "route": "9500번",
     "reserve": "4613호",
     "reserveOffDuty": [
      "4602",
      "4585",
      "4613"
     ],
     "offDuty": [
      "오경화",
      "조큰빛",
      "최준영",
      "이성은",
      "정진승",
      "신윤환"
     ],
     "notes": [
      "오후조 운행시작전 80% 충전후 운행",
      "오후조 운행시작전 60% 충전후 운행",
      "오후조 운행종료후 60% 충전후 박차"
     ],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4566",
         "driver": "박국관",
         "t1": "05:00~06:50",
         "t2": "09:20~11:45",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:50"
          },
          {
           "label": "2회차",
           "start": "09:20",
           "end": "11:45"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4603",
         "driver": "배정민",
         "t1": "05:25~07:20",
         "t2": "09:55~12:15",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:25",
           "end": "07:20"
          },
          {
           "label": "2회차",
           "start": "09:55",
           "end": "12:15"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4574",
         "driver": "김승범",
         "t1": "05:50~07:50",
         "t2": "10:30~12:45",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:50",
           "end": "07:50"
          },
          {
           "label": "2회차",
           "start": "10:30",
           "end": "12:45"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4591",
         "driver": "김성화",
         "t1": "06:15~08:20",
         "t2": "11:10~13:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:15",
           "end": "08:20"
          },
          {
           "label": "2회차",
           "start": "11:10",
           "end": "13:20"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4516",
         "driver": "권현태",
         "t1": "06:40~08:50",
         "t2": "11:50~13:55",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:40",
           "end": "08:50"
          },
          {
           "label": "2회차",
           "start": "11:50",
           "end": "13:55"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4559",
         "driver": "송준석",
         "t1": "07:05~09:20",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:05",
           "end": "09:20"
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "07",
         "car": "4707",
         "driver": "신원호",
         "t1": "07:30~09:50",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:30",
           "end": "09:50"
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "08",
         "car": "4721",
         "driver": "나경채",
         "t1": "08:00~10:20",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:00",
           "end": "10:20"
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4541",
         "driver": "오현준",
         "t1": "08:20~10:50",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:20",
           "end": "10:50"
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4590",
         "driver": "김대행",
         "t1": "08:50~11:15",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:50",
           "end": "11:15"
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "2회차",
        "3회차",
        "4회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4566",
         "driver": "김철",
         "t1": "",
         "t2": "15:00~17:30",
         "t3": "20:20~22:05",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "15:00",
           "end": "17:30"
          },
          {
           "label": "4회차",
           "start": "20:20",
           "end": "22:05"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4603",
         "driver": "이수용",
         "t1": "",
         "t2": "15:30~18:00",
         "t3": "20:50~22:35",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "15:30",
           "end": "18:00"
          },
          {
           "label": "4회차",
           "start": "20:50",
           "end": "22:35"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4574",
         "driver": "최남규",
         "t1": "",
         "t2": "16:00~18:30",
         "t3": "21:20~23:05",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "16:00",
           "end": "18:30"
          },
          {
           "label": "4회차",
           "start": "21:20",
           "end": "23:05"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4591",
         "driver": "고해창",
         "t1": "",
         "t2": "16:35~19:00",
         "t3": "22:10~23:45",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "16:35",
           "end": "19:00"
          },
          {
           "label": "4회차",
           "start": "22:10",
           "end": "23:45"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4516",
         "driver": "석성근",
         "t1": "",
         "t2": "17:40~20:00",
         "t3": "23:00~24:30",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "17:40",
           "end": "20:00"
          },
          {
           "label": "4회차",
           "start": "23:00",
           "end": "24:30"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4559",
         "driver": "전진호",
         "t1": "12:30~14:35",
         "t2": "17:10~19:30",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "12:30",
           "end": "14:35"
          },
          {
           "label": "3회차",
           "start": "17:10",
           "end": "19:30"
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "07",
         "car": "4707",
         "driver": "정기만",
         "t1": "13:00~15:10",
         "t2": "18:15~20:25",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "13:00",
           "end": "15:10"
          },
          {
           "label": "3회차",
           "start": "18:15",
           "end": "20:25"
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "08",
         "car": "4721",
         "driver": "김석봉",
         "t1": "13:30~15:45",
         "t2": "18:50~20:50",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "13:30",
           "end": "15:45"
          },
          {
           "label": "3회차",
           "start": "18:50",
           "end": "20:50"
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4541",
         "driver": "유희도",
         "t1": "14:00~16:20",
         "t2": "19:20~21:15",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "14:00",
           "end": "16:20"
          },
          {
           "label": "3회차",
           "start": "19:20",
           "end": "21:15"
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4590",
         "driver": "최영현",
         "t1": "14:30~16:55",
         "t2": "19:50~21:40",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "14:30",
           "end": "16:55"
          },
          {
           "label": "3회차",
           "start": "19:50",
           "end": "21:40"
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      }
     }
    },
    "1000번": {
     "route": "1000번",
     "reserve": "4588호",
     "offDuty": [
      "임성호",
      "이정제",
      "김준영",
      "김현태",
      "이광헌",
      "최요셉",
      "박기현",
      "강신천",
      "김기원",
      "임병수",
      "김교일",
      "박철성"
     ],
     "notes": [],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4601",
         "driver": "윤경상",
         "t1": "05:00~06:10",
         "t2": "09:20~10:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:10"
          },
          {
           "label": "2회차",
           "start": "09:20",
           "end": "10:40"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4548",
         "driver": "정재현",
         "t1": "05:25~06:35",
         "t2": "09:40~11:00",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:25",
           "end": "06:35"
          },
          {
           "label": "2회차",
           "start": "09:40",
           "end": "11:00"
          }
         ]
        },
        {
         "seq": "03",
         "car": "1439",
         "driver": "김덕권",
         "t1": "05:50~07:00",
         "t2": "10:00~11:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:50",
           "end": "07:00"
          },
          {
           "label": "2회차",
           "start": "10:00",
           "end": "11:20"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4515",
         "driver": "이흥희",
         "t1": "06:15~07:30",
         "t2": "10:20~11:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:15",
           "end": "07:30"
          },
          {
           "label": "2회차",
           "start": "10:20",
           "end": "11:40"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4589",
         "driver": "정상오",
         "t1": "06:35~07:50",
         "t2": "10:40~12:00",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:35",
           "end": "07:50"
          },
          {
           "label": "2회차",
           "start": "10:40",
           "end": "12:00"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4587",
         "driver": "유영옥",
         "t1": "06:55~08:15",
         "t2": "11:00~12:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:55",
           "end": "08:15"
          },
          {
           "label": "2회차",
           "start": "11:00",
           "end": "12:20"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4609",
         "driver": "김우섭",
         "t1": "07:15~08:35",
         "t2": "11:20~12:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:15",
           "end": "08:35"
          },
          {
           "label": "2회차",
           "start": "11:20",
           "end": "12:40"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4569",
         "driver": "이상호",
         "t1": "07:40~09:00",
         "t2": "11:40~13:00",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:40",
           "end": "09:00"
          },
          {
           "label": "2회차",
           "start": "11:40",
           "end": "13:00"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4579",
         "driver": "박영하",
         "t1": "08:00~09:20",
         "t2": "12:00~13:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:00",
           "end": "09:20"
          },
          {
           "label": "2회차",
           "start": "12:00",
           "end": "13:20"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4502",
         "driver": "최현호",
         "t1": "08:20~09:40",
         "t2": "12:20~13:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:20",
           "end": "09:40"
          },
          {
           "label": "2회차",
           "start": "12:20",
           "end": "13:40"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4578",
         "driver": "심서준",
         "t1": "08:40~10:00",
         "t2": "12:40~14:00",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:40",
           "end": "10:00"
          },
          {
           "label": "2회차",
           "start": "12:40",
           "end": "14:00"
          }
         ]
        },
        {
         "seq": "12",
         "car": "4595",
         "driver": "주정호",
         "t1": "09:00~10:20",
         "t2": "13:00~14:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "09:00",
           "end": "10:20"
          },
          {
           "label": "2회차",
           "start": "13:00",
           "end": "14:20"
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "3회차",
        "4회차",
        "5회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4601",
         "driver": "김봉석",
         "t1": "13:25~14:45",
         "t2": "17:40~19:00",
         "t3": "21:30~22:45",
         "trips": [
          {
           "label": "3회차",
           "start": "13:25",
           "end": "14:45"
          },
          {
           "label": "4회차",
           "start": "17:40",
           "end": "19:00"
          },
          {
           "label": "5회차",
           "start": "21:30",
           "end": "22:45"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4548",
         "driver": "이일석",
         "t1": "13:50~15:10",
         "t2": "18:00~19:20",
         "t3": "21:50~23:00",
         "trips": [
          {
           "label": "3회차",
           "start": "13:50",
           "end": "15:10"
          },
          {
           "label": "4회차",
           "start": "18:00",
           "end": "19:20"
          },
          {
           "label": "5회차",
           "start": "21:50",
           "end": "23:00"
          }
         ]
        },
        {
         "seq": "03",
         "car": "1439",
         "driver": "이창수",
         "t1": "14:15~15:35",
         "t2": "18:20~19:40",
         "t3": "22:10~23:20",
         "trips": [
          {
           "label": "3회차",
           "start": "14:15",
           "end": "15:35"
          },
          {
           "label": "4회차",
           "start": "18:20",
           "end": "19:40"
          },
          {
           "label": "5회차",
           "start": "22:10",
           "end": "23:20"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4515",
         "driver": "유선태",
         "t1": "14:40~16:00",
         "t2": "18:40~20:00",
         "t3": "22:30~23:40",
         "trips": [
          {
           "label": "3회차",
           "start": "14:40",
           "end": "16:00"
          },
          {
           "label": "4회차",
           "start": "18:40",
           "end": "20:00"
          },
          {
           "label": "5회차",
           "start": "22:30",
           "end": "23:40"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4589",
         "driver": "한상천",
         "t1": "15:00~16:20",
         "t2": "19:00~20:20",
         "t3": "22:55~24:05",
         "trips": [
          {
           "label": "3회차",
           "start": "15:00",
           "end": "16:20"
          },
          {
           "label": "4회차",
           "start": "19:00",
           "end": "20:20"
          },
          {
           "label": "5회차",
           "start": "22:55",
           "end": "24:05"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4587",
         "driver": "한수홍",
         "t1": "15:20~16:40",
         "t2": "19:20~20:40",
         "t3": "23:20~24:30",
         "trips": [
          {
           "label": "3회차",
           "start": "15:20",
           "end": "16:40"
          },
          {
           "label": "4회차",
           "start": "19:20",
           "end": "20:40"
          },
          {
           "label": "5회차",
           "start": "23:20",
           "end": "24:30"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4609",
         "driver": "한영익",
         "t1": "15:40~17:00",
         "t2": "19:40~21:00",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:40",
           "end": "17:00"
          },
          {
           "label": "4회차",
           "start": "19:40",
           "end": "21:00"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "08",
         "car": "4569",
         "driver": "유정호",
         "t1": "16:00~17:20",
         "t2": "20:00~21:20",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:00",
           "end": "17:20"
          },
          {
           "label": "4회차",
           "start": "20:00",
           "end": "21:20"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4579",
         "driver": "최재의",
         "t1": "16:20~17:40",
         "t2": "20:20~21:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:20",
           "end": "17:40"
          },
          {
           "label": "4회차",
           "start": "20:20",
           "end": "21:40"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4502",
         "driver": "이영인",
         "t1": "16:40~18:00",
         "t2": "20:40~22:00",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:40",
           "end": "18:00"
          },
          {
           "label": "4회차",
           "start": "20:40",
           "end": "22:00"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "11",
         "car": "4578",
         "driver": "고지한",
         "t1": "17:00~18:20",
         "t2": "21:00~22:15",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:00",
           "end": "18:20"
          },
          {
           "label": "4회차",
           "start": "21:00",
           "end": "22:15"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "12",
         "car": "4595",
         "driver": "신채완",
         "t1": "17:20~18:40",
         "t2": "21:15~22:30",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:20",
           "end": "18:40"
          },
          {
           "label": "4회차",
           "start": "21:15",
           "end": "22:30"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      }
     }
    },
    "1400번": {
     "route": "1400번",
     "reserve": "4752호",
     "offDuty": [
      "조용길",
      "이용석",
      "김대환",
      "박수성",
      "이후기",
      "유송현",
      "이창근",
      "한승연",
      "김필균",
      "김영기"
     ],
     "notes": [],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4732",
         "driver": "이우관",
         "t1": "05:00~06:30",
         "t2": "08:50~10:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:30"
          },
          {
           "label": "2회차",
           "start": "08:50",
           "end": "10:25"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4718",
         "driver": "손혜연",
         "t1": "05:25~06:55",
         "t2": "09:20~10:55",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:25",
           "end": "06:55"
          },
          {
           "label": "2회차",
           "start": "09:20",
           "end": "10:55"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4758",
         "driver": "권오화",
         "t1": "05:50~07:20",
         "t2": "09:45~11:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:50",
           "end": "07:20"
          },
          {
           "label": "2회차",
           "start": "09:45",
           "end": "11:25"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4740",
         "driver": "홍순헌",
         "t1": "06:10~07:45",
         "t2": "10:15~11:55",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:10",
           "end": "07:45"
          },
          {
           "label": "2회차",
           "start": "10:15",
           "end": "11:55"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4547",
         "driver": "우기종",
         "t1": "06:30~08:05",
         "t2": "10:45~12:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:30",
           "end": "08:05"
          },
          {
           "label": "2회차",
           "start": "10:45",
           "end": "12:25"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4561",
         "driver": "우근제",
         "t1": "06:50~08:25",
         "t2": "11:15~12:55",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:50",
           "end": "08:25"
          },
          {
           "label": "2회차",
           "start": "11:15",
           "end": "12:55"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4744",
         "driver": "김수원",
         "t1": "07:10~08:45",
         "t2": "11:45~13:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:10",
           "end": "08:45"
          },
          {
           "label": "2회차",
           "start": "11:45",
           "end": "13:25"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4726",
         "driver": "문건우",
         "t1": "07:30~09:05",
         "t2": "12:10~13:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:30",
           "end": "09:05"
          },
          {
           "label": "2회차",
           "start": "12:10",
           "end": "13:50"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4759",
         "driver": "이준표",
         "t1": "07:50~09:25",
         "t2": "12:35~14:15",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:50",
           "end": "09:25"
          },
          {
           "label": "2회차",
           "start": "12:35",
           "end": "14:15"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4742",
         "driver": "최석호",
         "t1": "08:10~09:45",
         "t2": "13:00~14:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:10",
           "end": "09:45"
          },
          {
           "label": "2회차",
           "start": "13:00",
           "end": "14:40"
          }
         ]
        },
        {
         "seq": "11",
         "car": "1677",
         "driver": "고효식",
         "t1": "08:30~10:05",
         "t2": "12:40~15:00",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:30",
           "end": "10:05"
          },
          {
           "label": "2회차",
           "start": "12:40",
           "end": "15:00"
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "3회차",
        "4회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4732",
         "driver": "이건희",
         "t1": "14:00~15:35",
         "t2": "18:55~20:20",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "14:00",
           "end": "15:35"
          },
          {
           "label": "4회차",
           "start": "18:55",
           "end": "20:20"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4718",
         "driver": "김병두",
         "t1": "14:30~16:10",
         "t2": "19:15~20:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "14:30",
           "end": "16:10"
          },
          {
           "label": "4회차",
           "start": "19:15",
           "end": "20:40"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4758",
         "driver": "정선우",
         "t1": "15:00~16:40",
         "t2": "19:35~21:00",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:00",
           "end": "16:40"
          },
          {
           "label": "4회차",
           "start": "19:35",
           "end": "21:00"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4740",
         "driver": "주득균",
         "t1": "15:30~17:10",
         "t2": "19:55~21:20",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:30",
           "end": "17:10"
          },
          {
           "label": "4회차",
           "start": "19:55",
           "end": "21:20"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4547",
         "driver": "이세훈",
         "t1": "16:00~17:40",
         "t2": "20:20~21:45",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:00",
           "end": "17:40"
          },
          {
           "label": "4회차",
           "start": "20:20",
           "end": "21:45"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4561",
         "driver": "조한규",
         "t1": "16:25~18:05",
         "t2": "20:45~22:10",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:25",
           "end": "18:05"
          },
          {
           "label": "4회차",
           "start": "20:45",
           "end": "22:10"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4744",
         "driver": "강부근",
         "t1": "16:50~18:30",
         "t2": "21:10~22:35",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:50",
           "end": "18:30"
          },
          {
           "label": "4회차",
           "start": "21:10",
           "end": "22:35"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4726",
         "driver": "최민혁",
         "t1": "17:15~18:50",
         "t2": "21:35~23:00",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:15",
           "end": "18:50"
          },
          {
           "label": "4회차",
           "start": "21:35",
           "end": "23:00"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4759",
         "driver": "김영석",
         "t1": "17:40~19:15",
         "t2": "22:00~23:30",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:40",
           "end": "19:15"
          },
          {
           "label": "4회차",
           "start": "22:00",
           "end": "23:30"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4742",
         "driver": "이시행",
         "t1": "18:05~19:35",
         "t2": "22:30~24:00",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "18:05",
           "end": "19:35"
          },
          {
           "label": "4회차",
           "start": "22:30",
           "end": "24:00"
          }
         ]
        },
        {
         "seq": "11",
         "car": "1677",
         "driver": "추교안",
         "t1": "18:30~20:00",
         "t2": "23:00~24:30",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "18:30",
           "end": "20:00"
          },
          {
           "label": "4회차",
           "start": "23:00",
           "end": "24:30"
          }
         ]
        }
       ]
      }
     }
    },
    "1500번": {
     "route": "1500번",
     "reserve": "4577호",
     "offDuty": [
      "박세영",
      "최명배",
      "정연수",
      "박희형",
      "차익민",
      "정진용",
      "박희철",
      "강대철"
     ],
     "notes": [],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4599",
         "driver": "김운",
         "t1": "05:00~06:10",
         "t2": "09:00~10:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:10"
          },
          {
           "label": "2회차",
           "start": "09:00",
           "end": "10:20"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4540",
         "driver": "박철희",
         "t1": "05:20~06:30",
         "t2": "09:15~10:35",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:20",
           "end": "06:30"
          },
          {
           "label": "2회차",
           "start": "09:15",
           "end": "10:35"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4576",
         "driver": "신대환",
         "t1": "05:40~06:50",
         "t2": "09:30~10:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:40",
           "end": "06:50"
          },
          {
           "label": "2회차",
           "start": "09:30",
           "end": "10:50"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4558",
         "driver": "김희화",
         "t1": "06:00~07:10",
         "t2": "09:45~11:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:00",
           "end": "07:10"
          },
          {
           "label": "2회차",
           "start": "09:45",
           "end": "11:05"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4709",
         "driver": "문명열",
         "t1": "06:20~07:30",
         "t2": "10:00~11:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:20",
           "end": "07:30"
          },
          {
           "label": "2회차",
           "start": "10:00",
           "end": "11:20"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4518",
         "driver": "옥현우",
         "t1": "06:40~07:50",
         "t2": "10:20~11:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:40",
           "end": "07:50"
          },
          {
           "label": "2회차",
           "start": "10:20",
           "end": "11:40"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4614",
         "driver": "김재우",
         "t1": "07:00~08:10",
         "t2": "10:45~12:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:00",
           "end": "08:10"
          },
          {
           "label": "2회차",
           "start": "10:45",
           "end": "12:05"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4708",
         "driver": "이지윤",
         "t1": "07:20~08:30",
         "t2": "11:10~12:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:20",
           "end": "08:30"
          },
          {
           "label": "2회차",
           "start": "11:10",
           "end": "12:30"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4565",
         "driver": "김형수",
         "t1": "07:40~08:50",
         "t2": "11:35~12:55",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:40",
           "end": "08:50"
          },
          {
           "label": "2회차",
           "start": "11:35",
           "end": "12:55"
          }
         ]
        },
        {
         "seq": "10",
         "car": "1674",
         "driver": "백승련",
         "t1": "08:00~09:15",
         "t2": "12:00~13:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:00",
           "end": "09:15"
          },
          {
           "label": "2회차",
           "start": "12:00",
           "end": "13:20"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4586",
         "driver": "이종운",
         "t1": "08:20~09:40",
         "t2": "12:25~13:45",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:20",
           "end": "09:40"
          },
          {
           "label": "2회차",
           "start": "12:25",
           "end": "13:45"
          }
         ]
        },
        {
         "seq": "12",
         "car": "4570",
         "driver": "박은영",
         "t1": "08:40~10:00",
         "t2": "12:50~14:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:40",
           "end": "10:00"
          },
          {
           "label": "2회차",
           "start": "12:50",
           "end": "14:10"
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "3회차",
        "4회차",
        "5회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4599",
         "driver": "이창원",
         "t1": "13:15~14:35",
         "t2": "17:40~19:00",
         "t3": "21:10~22:20",
         "trips": [
          {
           "label": "3회차",
           "start": "13:15",
           "end": "14:35"
          },
          {
           "label": "4회차",
           "start": "17:40",
           "end": "19:00"
          },
          {
           "label": "5회차",
           "start": "21:10",
           "end": "22:20"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4540",
         "driver": "김석주",
         "t1": "13:40~15:00",
         "t2": "18:00~19:15",
         "t3": "21:35~22:45",
         "trips": [
          {
           "label": "3회차",
           "start": "13:40",
           "end": "15:00"
          },
          {
           "label": "4회차",
           "start": "18:00",
           "end": "19:15"
          },
          {
           "label": "5회차",
           "start": "21:35",
           "end": "22:45"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4576",
         "driver": "윤병우",
         "t1": "14:05~15:25",
         "t2": "18:15~19:30",
         "t3": "22:00~23:10",
         "trips": [
          {
           "label": "3회차",
           "start": "14:05",
           "end": "15:25"
          },
          {
           "label": "4회차",
           "start": "18:15",
           "end": "19:30"
          },
          {
           "label": "5회차",
           "start": "22:00",
           "end": "23:10"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4558",
         "driver": "조현수",
         "t1": "14:30~15:50",
         "t2": "18:30~19:45",
         "t3": "22:25~23:35",
         "trips": [
          {
           "label": "3회차",
           "start": "14:30",
           "end": "15:50"
          },
          {
           "label": "4회차",
           "start": "18:30",
           "end": "19:45"
          },
          {
           "label": "5회차",
           "start": "22:25",
           "end": "23:35"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4709",
         "driver": "조병배",
         "t1": "14:55~16:15",
         "t2": "18:45~20:00",
         "t3": "22:50~24:00",
         "trips": [
          {
           "label": "3회차",
           "start": "14:55",
           "end": "16:15"
          },
          {
           "label": "4회차",
           "start": "18:45",
           "end": "20:00"
          },
          {
           "label": "5회차",
           "start": "22:50",
           "end": "24:00"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4518",
         "driver": "김남수",
         "t1": "15:20~16:40",
         "t2": "19:00~20:15",
         "t3": "23:20~24:30",
         "trips": [
          {
           "label": "3회차",
           "start": "15:20",
           "end": "16:40"
          },
          {
           "label": "4회차",
           "start": "19:00",
           "end": "20:15"
          },
          {
           "label": "5회차",
           "start": "23:20",
           "end": "24:30"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4614",
         "driver": "이광희",
         "t1": "15:40~17:00",
         "t2": "19:15~20:30",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:40",
           "end": "17:00"
          },
          {
           "label": "4회차",
           "start": "19:15",
           "end": "20:30"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "08",
         "car": "4708",
         "driver": "정영석",
         "t1": "16:00~17:20",
         "t2": "19:30~20:45",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:00",
           "end": "17:20"
          },
          {
           "label": "4회차",
           "start": "19:30",
           "end": "20:45"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4565",
         "driver": "이현우",
         "t1": "16:20~17:40",
         "t2": "19:45~21:00",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:20",
           "end": "17:40"
          },
          {
           "label": "4회차",
           "start": "19:45",
           "end": "21:00"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "1674",
         "driver": "구재훈",
         "t1": "16:40~18:00",
         "t2": "20:05~21:20",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:40",
           "end": "18:00"
          },
          {
           "label": "4회차",
           "start": "20:05",
           "end": "21:20"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "11",
         "car": "4586",
         "driver": "김지현",
         "t1": "17:00~18:20",
         "t2": "20:25~21:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:00",
           "end": "18:20"
          },
          {
           "label": "4회차",
           "start": "20:25",
           "end": "21:40"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "12",
         "car": "4570",
         "driver": "박준혁",
         "t1": "17:20~18:40",
         "t2": "20:45~22:00",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:20",
           "end": "18:40"
          },
          {
           "label": "4회차",
           "start": "20:45",
           "end": "22:00"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      }
     }
    }
   }
  },
  {
   "key": "2027-01-02",
   "label": "1/2",
   "dow": "토",
   "reserves": {
    "9500번": "4613호",
    "1000번": "4588호",
    "1400번": "4752호",
    "1500번": "4577호"
   },
   "spOffDuty": [
    "이철범",
    "강신원",
    "김효철",
    "김봉석",
    "주득균",
    "김기세",
    "이영호",
    "한흥석",
    "이세주",
    "구태준",
    "배주영",
    "신범준",
    "추성호",
    "박동환",
    "김제학",
    "이남희",
    "김병훈",
    "김종식",
    "박태민",
    "정원영",
    "한수홍",
    "임경환",
    "김현"
   ],
   "routes": {
    "9500번": {
     "route": "9500번",
     "reserve": "4613호",
     "offDuty": [
      "나경채",
      "김석봉",
      "김성화",
      "박국관",
      "김철",
      "김승범",
      "최남규",
      "송준석",
      "전진호"
     ],
     "notes": [
      "오후조 운행시작전 80% 충전후 운행",
      "오후조 운행시작전 60% 충전후 운행",
      "오후조 운행종료후 60% 충전후 박차"
     ],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4591",
         "driver": "허원",
         "t1": "05:00~06:50",
         "t2": "09:20~11:45",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:50"
          },
          {
           "label": "2회차",
           "start": "09:20",
           "end": "11:45"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4585",
         "driver": "권현태",
         "t1": "05:25~07:20",
         "t2": "09:55~12:15",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:25",
           "end": "07:20"
          },
          {
           "label": "2회차",
           "start": "09:55",
           "end": "12:15"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4707",
         "driver": "신원호",
         "t1": "05:50~07:50",
         "t2": "10:30~12:45",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:50",
           "end": "07:50"
          },
          {
           "label": "2회차",
           "start": "10:30",
           "end": "12:45"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4590",
         "driver": "이성은",
         "t1": "06:15~08:20",
         "t2": "11:10~13:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:15",
           "end": "08:20"
          },
          {
           "label": "2회차",
           "start": "11:10",
           "end": "13:20"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4721",
         "driver": "최현호",
         "t1": "06:40~08:50",
         "t2": "11:50~13:55",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:40",
           "end": "08:50"
          },
          {
           "label": "2회차",
           "start": "11:50",
           "end": "13:55"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4541",
         "driver": "오현준",
         "t1": "07:05~09:20",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:05",
           "end": "09:20"
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "07",
         "car": "4602",
         "driver": "김대행",
         "t1": "07:30~09:50",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:30",
           "end": "09:50"
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "08",
         "car": "4536",
         "driver": "정진승",
         "t1": "08:00~10:20",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:00",
           "end": "10:20"
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4603",
         "driver": "배정민",
         "t1": "08:20~10:50",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:20",
           "end": "10:50"
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4516",
         "driver": "최준영",
         "t1": "08:50~11:15",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:50",
           "end": "11:15"
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "2회차",
        "3회차",
        "4회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4591",
         "driver": "고해창",
         "t1": "",
         "t2": "15:00~17:30",
         "t3": "20:20~22:05",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "15:00",
           "end": "17:30"
          },
          {
           "label": "4회차",
           "start": "20:20",
           "end": "22:05"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4585",
         "driver": "석성근",
         "t1": "",
         "t2": "15:30~18:00",
         "t3": "20:50~22:35",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "15:30",
           "end": "18:00"
          },
          {
           "label": "4회차",
           "start": "20:50",
           "end": "22:35"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4707",
         "driver": "정기만",
         "t1": "",
         "t2": "16:00~18:30",
         "t3": "21:20~23:05",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "16:00",
           "end": "18:30"
          },
          {
           "label": "4회차",
           "start": "21:20",
           "end": "23:05"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4590",
         "driver": "오경화",
         "t1": "",
         "t2": "16:35~19:00",
         "t3": "22:10~23:45",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "16:35",
           "end": "19:00"
          },
          {
           "label": "4회차",
           "start": "22:10",
           "end": "23:45"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4721",
         "driver": "김성태",
         "t1": "",
         "t2": "17:40~20:00",
         "t3": "23:00~24:30",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "17:40",
           "end": "20:00"
          },
          {
           "label": "4회차",
           "start": "23:00",
           "end": "24:30"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4541",
         "driver": "유희도",
         "t1": "12:30~14:35",
         "t2": "17:10~19:30",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "12:30",
           "end": "14:35"
          },
          {
           "label": "3회차",
           "start": "17:10",
           "end": "19:30"
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "07",
         "car": "4602",
         "driver": "최영현",
         "t1": "13:00~15:10",
         "t2": "18:15~20:25",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "13:00",
           "end": "15:10"
          },
          {
           "label": "3회차",
           "start": "18:15",
           "end": "20:25"
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "08",
         "car": "4536",
         "driver": "신윤환",
         "t1": "13:30~15:45",
         "t2": "18:50~20:50",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "13:30",
           "end": "15:45"
          },
          {
           "label": "3회차",
           "start": "18:50",
           "end": "20:50"
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4603",
         "driver": "이수용",
         "t1": "14:00~16:20",
         "t2": "19:20~21:15",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "14:00",
           "end": "16:20"
          },
          {
           "label": "3회차",
           "start": "19:20",
           "end": "21:15"
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4516",
         "driver": "조큰빛",
         "t1": "14:30~16:55",
         "t2": "19:50~21:40",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "14:30",
           "end": "16:55"
          },
          {
           "label": "3회차",
           "start": "19:50",
           "end": "21:40"
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      }
     }
    },
    "1000번": {
     "route": "1000번",
     "reserve": "4588호",
     "offDuty": [
      "이창수",
      "유영옥",
      "김준영",
      "김현태",
      "최요셉",
      "김덕권",
      "김기원",
      "김교일",
      "최재의",
      "심서준"
     ],
     "notes": [],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4527",
         "driver": "정재현",
         "t1": "05:00~06:10",
         "t2": "09:20~10:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:10"
          },
          {
           "label": "2회차",
           "start": "09:20",
           "end": "10:40"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4502",
         "driver": "박영하",
         "t1": "05:25~06:35",
         "t2": "09:45~11:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:25",
           "end": "06:35"
          },
          {
           "label": "2회차",
           "start": "09:45",
           "end": "11:05"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4578",
         "driver": "주정호",
         "t1": "05:50~07:00",
         "t2": "10:10~11:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:50",
           "end": "07:00"
          },
          {
           "label": "2회차",
           "start": "10:10",
           "end": "11:30"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4595",
         "driver": "이광헌",
         "t1": "06:15~07:30",
         "t2": "10:35~11:55",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:15",
           "end": "07:30"
          },
          {
           "label": "2회차",
           "start": "10:35",
           "end": "11:55"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4601",
         "driver": "윤경상",
         "t1": "06:35~07:50",
         "t2": "11:00~12:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:35",
           "end": "07:50"
          },
          {
           "label": "2회차",
           "start": "11:00",
           "end": "12:20"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4548",
         "driver": "박기현",
         "t1": "06:55~08:15",
         "t2": "11:20~12:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:55",
           "end": "08:15"
          },
          {
           "label": "2회차",
           "start": "11:20",
           "end": "12:40"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4515",
         "driver": "이흥희",
         "t1": "07:15~08:35",
         "t2": "11:35~12:55",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:15",
           "end": "08:35"
          },
          {
           "label": "2회차",
           "start": "11:35",
           "end": "12:55"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4589",
         "driver": "정상오",
         "t1": "07:40~09:00",
         "t2": "11:50~13:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:40",
           "end": "09:00"
          },
          {
           "label": "2회차",
           "start": "11:50",
           "end": "13:10"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4784",
         "driver": "강신천",
         "t1": "08:00~09:20",
         "t2": "12:10~13:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:00",
           "end": "09:20"
          },
          {
           "label": "2회차",
           "start": "12:10",
           "end": "13:30"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4587",
         "driver": "김운",
         "t1": "08:20~09:40",
         "t2": "12:30~13:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:20",
           "end": "09:40"
          },
          {
           "label": "2회차",
           "start": "12:30",
           "end": "13:50"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4609",
         "driver": "김우섭",
         "t1": "08:40~10:00",
         "t2": "12:50~14:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:40",
           "end": "10:00"
          },
          {
           "label": "2회차",
           "start": "12:50",
           "end": "14:10"
          }
         ]
        },
        {
         "seq": "12",
         "car": "4569",
         "driver": "이상호",
         "t1": "09:00~10:20",
         "t2": "13:10~14:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "09:00",
           "end": "10:20"
          },
          {
           "label": "2회차",
           "start": "13:10",
           "end": "14:30"
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "3회차",
        "4회차",
        "5회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4527",
         "driver": "이정제",
         "t1": "13:30~14:50",
         "t2": "17:45~19:05",
         "t3": "21:40~22:45",
         "trips": [
          {
           "label": "3회차",
           "start": "13:30",
           "end": "14:50"
          },
          {
           "label": "4회차",
           "start": "17:45",
           "end": "19:05"
          },
          {
           "label": "5회차",
           "start": "21:40",
           "end": "22:45"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4502",
         "driver": "이영인",
         "t1": "13:55~15:15",
         "t2": "18:05~19:25",
         "t3": "22:00~23:05",
         "trips": [
          {
           "label": "3회차",
           "start": "13:55",
           "end": "15:15"
          },
          {
           "label": "4회차",
           "start": "18:05",
           "end": "19:25"
          },
          {
           "label": "5회차",
           "start": "22:00",
           "end": "23:05"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4578",
         "driver": "고지한",
         "t1": "14:20~15:40",
         "t2": "18:25~19:45",
         "t3": "22:20~23:25",
         "trips": [
          {
           "label": "3회차",
           "start": "14:20",
           "end": "15:40"
          },
          {
           "label": "4회차",
           "start": "18:25",
           "end": "19:45"
          },
          {
           "label": "5회차",
           "start": "22:20",
           "end": "23:25"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4595",
         "driver": "박철성",
         "t1": "14:45~16:05",
         "t2": "18:45~20:05",
         "t3": "22:40~23:45",
         "trips": [
          {
           "label": "3회차",
           "start": "14:45",
           "end": "16:05"
          },
          {
           "label": "4회차",
           "start": "18:45",
           "end": "20:05"
          },
          {
           "label": "5회차",
           "start": "22:40",
           "end": "23:45"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4601",
         "driver": "신채완",
         "t1": "15:05~16:25",
         "t2": "19:05~20:25",
         "t3": "23:00~24:05",
         "trips": [
          {
           "label": "3회차",
           "start": "15:05",
           "end": "16:25"
          },
          {
           "label": "4회차",
           "start": "19:05",
           "end": "20:25"
          },
          {
           "label": "5회차",
           "start": "23:00",
           "end": "24:05"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4548",
         "driver": "임병수",
         "t1": "15:25~16:45",
         "t2": "19:25~20:45",
         "t3": "23:20~24:30",
         "trips": [
          {
           "label": "3회차",
           "start": "15:25",
           "end": "16:45"
          },
          {
           "label": "4회차",
           "start": "19:25",
           "end": "20:45"
          },
          {
           "label": "5회차",
           "start": "23:20",
           "end": "24:30"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4515",
         "driver": "유선태",
         "t1": "15:45~17:05",
         "t2": "19:45~21:05",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:45",
           "end": "17:05"
          },
          {
           "label": "4회차",
           "start": "19:45",
           "end": "21:05"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "08",
         "car": "4589",
         "driver": "한상천",
         "t1": "16:05~17:25",
         "t2": "20:05~21:20",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:05",
           "end": "17:25"
          },
          {
           "label": "4회차",
           "start": "20:05",
           "end": "21:20"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4784",
         "driver": "임성호",
         "t1": "16:25~17:45",
         "t2": "20:25~21:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:25",
           "end": "17:45"
          },
          {
           "label": "4회차",
           "start": "20:25",
           "end": "21:40"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4587",
         "driver": "이일석",
         "t1": "16:45~18:05",
         "t2": "20:50~22:00",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:45",
           "end": "18:05"
          },
          {
           "label": "4회차",
           "start": "20:50",
           "end": "22:00"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "11",
         "car": "4609",
         "driver": "한영익",
         "t1": "17:05~18:25",
         "t2": "21:10~22:15",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:05",
           "end": "18:25"
          },
          {
           "label": "4회차",
           "start": "21:10",
           "end": "22:15"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "12",
         "car": "4569",
         "driver": "유정호",
         "t1": "17:25~18:45",
         "t2": "21:25~22:30",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:25",
           "end": "18:45"
          },
          {
           "label": "4회차",
           "start": "21:25",
           "end": "22:30"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      }
     }
    },
    "1400번": {
     "route": "1400번",
     "reserve": "4752호",
     "offDuty": [
      "추교안",
      "김병두",
      "이용석",
      "권오화",
      "정선우",
      "이창근",
      "문건우",
      "손혜연",
      "최민혁"
     ],
     "notes": [],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4759",
         "driver": "이준표",
         "t1": "05:00~06:30",
         "t2": "08:50~10:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:30"
          },
          {
           "label": "2회차",
           "start": "08:50",
           "end": "10:25"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4742",
         "driver": "최석호",
         "t1": "05:25~06:55",
         "t2": "09:20~10:55",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:25",
           "end": "06:55"
          },
          {
           "label": "2회차",
           "start": "09:20",
           "end": "10:55"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4743",
         "driver": "조용길",
         "t1": "05:50~07:20",
         "t2": "09:45~11:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:50",
           "end": "07:20"
          },
          {
           "label": "2회차",
           "start": "09:45",
           "end": "11:25"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4732",
         "driver": "이우관",
         "t1": "06:10~07:45",
         "t2": "10:15~11:55",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:10",
           "end": "07:45"
          },
          {
           "label": "2회차",
           "start": "10:15",
           "end": "11:55"
          }
         ]
        },
        {
         "seq": "05",
         "car": "1694",
         "driver": "김대환",
         "t1": "06:30~08:05",
         "t2": "10:45~12:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:30",
           "end": "08:05"
          },
          {
           "label": "2회차",
           "start": "10:45",
           "end": "12:25"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4719",
         "driver": "김필균",
         "t1": "06:50~08:25",
         "t2": "11:15~12:55",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:50",
           "end": "08:25"
          },
          {
           "label": "2회차",
           "start": "11:15",
           "end": "12:55"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4740",
         "driver": "홍순헌",
         "t1": "07:10~08:45",
         "t2": "11:45~13:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:10",
           "end": "08:45"
          },
          {
           "label": "2회차",
           "start": "11:45",
           "end": "13:25"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4547",
         "driver": "우기종",
         "t1": "07:30~09:05",
         "t2": "12:10~13:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:30",
           "end": "09:05"
          },
          {
           "label": "2회차",
           "start": "12:10",
           "end": "13:50"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4738",
         "driver": "이후기",
         "t1": "07:50~09:25",
         "t2": "12:35~14:15",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:50",
           "end": "09:25"
          },
          {
           "label": "2회차",
           "start": "12:35",
           "end": "14:15"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4561",
         "driver": "우근제",
         "t1": "08:10~09:45",
         "t2": "13:00~14:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:10",
           "end": "09:45"
          },
          {
           "label": "2회차",
           "start": "13:00",
           "end": "14:40"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4744",
         "driver": "김수원",
         "t1": "08:30~10:05",
         "t2": "12:50~15:00",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:30",
           "end": "10:05"
          },
          {
           "label": "2회차",
           "start": "12:50",
           "end": "15:00"
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "3회차",
        "4회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4759",
         "driver": "김영석",
         "t1": "14:00~15:35",
         "t2": "18:55~20:20",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "14:00",
           "end": "15:35"
          },
          {
           "label": "4회차",
           "start": "18:55",
           "end": "20:20"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4742",
         "driver": "이시행",
         "t1": "14:30~16:10",
         "t2": "19:15~20:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "14:30",
           "end": "16:10"
          },
          {
           "label": "4회차",
           "start": "19:15",
           "end": "20:40"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4743",
         "driver": "한승연",
         "t1": "15:00~16:40",
         "t2": "19:35~21:00",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:00",
           "end": "16:40"
          },
          {
           "label": "4회차",
           "start": "19:35",
           "end": "21:00"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4732",
         "driver": "이건희",
         "t1": "15:30~17:10",
         "t2": "19:55~21:20",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:30",
           "end": "17:10"
          },
          {
           "label": "4회차",
           "start": "19:55",
           "end": "21:20"
          }
         ]
        },
        {
         "seq": "05",
         "car": "1694",
         "driver": "이수동",
         "t1": "16:00~17:40",
         "t2": "20:20~21:45",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:00",
           "end": "17:40"
          },
          {
           "label": "4회차",
           "start": "20:20",
           "end": "21:45"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4719",
         "driver": "김영기",
         "t1": "16:25~18:05",
         "t2": "20:45~22:10",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:25",
           "end": "18:05"
          },
          {
           "label": "4회차",
           "start": "20:45",
           "end": "22:10"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4740",
         "driver": "유송현",
         "t1": "16:50~18:30",
         "t2": "21:10~22:35",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:50",
           "end": "18:30"
          },
          {
           "label": "4회차",
           "start": "21:10",
           "end": "22:35"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4547",
         "driver": "이세훈",
         "t1": "17:15~18:50",
         "t2": "21:35~23:00",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:15",
           "end": "18:50"
          },
          {
           "label": "4회차",
           "start": "21:35",
           "end": "23:00"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4738",
         "driver": "박수성",
         "t1": "17:40~19:15",
         "t2": "22:00~23:30",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:40",
           "end": "19:15"
          },
          {
           "label": "4회차",
           "start": "22:00",
           "end": "23:30"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4561",
         "driver": "조한규",
         "t1": "18:05~19:35",
         "t2": "22:30~24:00",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "18:05",
           "end": "19:35"
          },
          {
           "label": "4회차",
           "start": "22:30",
           "end": "24:00"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4744",
         "driver": "강부근",
         "t1": "18:30~20:00",
         "t2": "23:00~24:30",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "18:30",
           "end": "20:00"
          },
          {
           "label": "4회차",
           "start": "23:00",
           "end": "24:30"
          }
         ]
        }
       ]
      }
     }
    },
    "1500번": {
     "route": "1500번",
     "reserve": "4577호",
     "offDuty": [
      "이창원",
      "박세영",
      "박희형",
      "김희화",
      "문명열",
      "정영석",
      "이지윤",
      "이종운",
      "김지현"
     ],
     "notes": [],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "1674",
         "driver": "백승련",
         "t1": "05:00~06:10",
         "t2": "09:30~10:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:10"
          },
          {
           "label": "2회차",
           "start": "09:30",
           "end": "10:50"
          }
         ]
        },
        {
         "seq": "02",
         "car": "1673",
         "driver": "강대철",
         "t1": "05:25~06:35",
         "t2": "09:50~11:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:25",
           "end": "06:35"
          },
          {
           "label": "2회차",
           "start": "09:50",
           "end": "11:10"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4570",
         "driver": "박은영",
         "t1": "05:50~07:00",
         "t2": "10:10~11:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:50",
           "end": "07:00"
          },
          {
           "label": "2회차",
           "start": "10:10",
           "end": "11:30"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4540",
         "driver": "박철희",
         "t1": "06:15~07:25",
         "t2": "10:30~11:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:15",
           "end": "07:25"
          },
          {
           "label": "2회차",
           "start": "10:30",
           "end": "11:50"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4576",
         "driver": "신대환",
         "t1": "06:40~07:50",
         "t2": "10:50~12:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:40",
           "end": "07:50"
          },
          {
           "label": "2회차",
           "start": "10:50",
           "end": "12:10"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4575",
         "driver": "정연수",
         "t1": "07:05~08:15",
         "t2": "11:10~12:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:05",
           "end": "08:15"
          },
          {
           "label": "2회차",
           "start": "11:10",
           "end": "12:30"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4709",
         "driver": "김태훈",
         "t1": "07:30~08:40",
         "t2": "11:30~12:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:30",
           "end": "08:40"
          },
          {
           "label": "2회차",
           "start": "11:30",
           "end": "12:50"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4518",
         "driver": "옥현우",
         "t1": "07:50~09:05",
         "t2": "11:50~13:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:50",
           "end": "09:05"
          },
          {
           "label": "2회차",
           "start": "11:50",
           "end": "13:10"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4517",
         "driver": "차익민",
         "t1": "08:10~09:30",
         "t2": "12:10~13:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:10",
           "end": "09:30"
          },
          {
           "label": "2회차",
           "start": "12:10",
           "end": "13:30"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4614",
         "driver": "김재우",
         "t1": "08:30~09:50",
         "t2": "12:30~13:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:30",
           "end": "09:50"
          },
          {
           "label": "2회차",
           "start": "12:30",
           "end": "13:50"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4708",
         "driver": "고효식",
         "t1": "08:50~10:10",
         "t2": "12:50~14:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:50",
           "end": "10:10"
          },
          {
           "label": "2회차",
           "start": "12:50",
           "end": "14:10"
          }
         ]
        },
        {
         "seq": "12",
         "car": "4565",
         "driver": "김형수",
         "t1": "09:10~10:30",
         "t2": "13:10~14:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "09:10",
           "end": "10:30"
          },
          {
           "label": "2회차",
           "start": "13:10",
           "end": "14:30"
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "3회차",
        "4회차",
        "5회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "1674",
         "driver": "구재훈",
         "t1": "13:30~14:55",
         "t2": "18:00~19:20",
         "t3": "21:30~22:40",
         "trips": [
          {
           "label": "3회차",
           "start": "13:30",
           "end": "14:55"
          },
          {
           "label": "4회차",
           "start": "18:00",
           "end": "19:20"
          },
          {
           "label": "5회차",
           "start": "21:30",
           "end": "22:40"
          }
         ]
        },
        {
         "seq": "02",
         "car": "1673",
         "driver": "박희철",
         "t1": "13:50~15:15",
         "t2": "18:20~19:40",
         "t3": "21:50~23:00",
         "trips": [
          {
           "label": "3회차",
           "start": "13:50",
           "end": "15:15"
          },
          {
           "label": "4회차",
           "start": "18:20",
           "end": "19:40"
          },
          {
           "label": "5회차",
           "start": "21:50",
           "end": "23:00"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4570",
         "driver": "박준혁",
         "t1": "14:10~15:35",
         "t2": "18:40~20:00",
         "t3": "22:10~23:20",
         "trips": [
          {
           "label": "3회차",
           "start": "14:10",
           "end": "15:35"
          },
          {
           "label": "4회차",
           "start": "18:40",
           "end": "20:00"
          },
          {
           "label": "5회차",
           "start": "22:10",
           "end": "23:20"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4540",
         "driver": "김석주",
         "t1": "14:30~15:55",
         "t2": "19:00~20:20",
         "t3": "22:30~23:40",
         "trips": [
          {
           "label": "3회차",
           "start": "14:30",
           "end": "15:55"
          },
          {
           "label": "4회차",
           "start": "19:00",
           "end": "20:20"
          },
          {
           "label": "5회차",
           "start": "22:30",
           "end": "23:40"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4576",
         "driver": "윤병우",
         "t1": "14:50~16:15",
         "t2": "19:15~20:35",
         "t3": "22:55~24:05",
         "trips": [
          {
           "label": "3회차",
           "start": "14:50",
           "end": "16:15"
          },
          {
           "label": "4회차",
           "start": "19:15",
           "end": "20:35"
          },
          {
           "label": "5회차",
           "start": "22:55",
           "end": "24:05"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4575",
         "driver": "최명배",
         "t1": "15:15~16:40",
         "t2": "19:30~20:50",
         "t3": "23:20~24:30",
         "trips": [
          {
           "label": "3회차",
           "start": "15:15",
           "end": "16:40"
          },
          {
           "label": "4회차",
           "start": "19:30",
           "end": "20:50"
          },
          {
           "label": "5회차",
           "start": "23:20",
           "end": "24:30"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4709",
         "driver": "조병배",
         "t1": "15:40~17:05",
         "t2": "19:45~21:05",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:40",
           "end": "17:05"
          },
          {
           "label": "4회차",
           "start": "19:45",
           "end": "21:05"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "08",
         "car": "4518",
         "driver": "김남수",
         "t1": "16:05~17:30",
         "t2": "20:00~21:20",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:05",
           "end": "17:30"
          },
          {
           "label": "4회차",
           "start": "20:00",
           "end": "21:20"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4517",
         "driver": "정진용",
         "t1": "16:30~17:55",
         "t2": "20:15~21:35",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:30",
           "end": "17:55"
          },
          {
           "label": "4회차",
           "start": "20:15",
           "end": "21:35"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4614",
         "driver": "이광희",
         "t1": "16:55~18:20",
         "t2": "20:30~21:50",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:55",
           "end": "18:20"
          },
          {
           "label": "4회차",
           "start": "20:30",
           "end": "21:50"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "11",
         "car": "4708",
         "driver": "조현수",
         "t1": "17:20~18:40",
         "t2": "20:50~22:05",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:20",
           "end": "18:40"
          },
          {
           "label": "4회차",
           "start": "20:50",
           "end": "22:05"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "12",
         "car": "4565",
         "driver": "이현우",
         "t1": "17:40~19:00",
         "t2": "21:10~22:20",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:40",
           "end": "19:00"
          },
          {
           "label": "4회차",
           "start": "21:10",
           "end": "22:20"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      }
     }
    }
   }
  },
  {
   "key": "2027-01-03",
   "label": "1/3",
   "dow": "일",
   "reserves": {
    "9500번": "4613호",
    "1000번": "4588호",
    "1400번": "4752호",
    "1500번": "4577호"
   },
   "spOffDuty": [
    "신채완",
    "강신원",
    "김봉석",
    "김기세",
    "주정호",
    "이세주",
    "김운",
    "정재현",
    "배주영",
    "고효식",
    "신범준",
    "박영하",
    "박동환",
    "이남희",
    "조현수",
    "이일석",
    "김종식",
    "정원영",
    "최현호",
    "임경환"
   ],
   "routes": {
    "9500번": {
     "route": "9500번",
     "reserve": "4613호",
     "offDuty": [
      "오현준",
      "김성화",
      "김대행",
      "유희도",
      "고해창",
      "정기만",
      "신원호"
     ],
     "notes": [
      "오후조 운행시작전 80% 충전후 운행",
      "오후조 운행시작전 60% 충전후 운행",
      "오후조 운행종료후 60% 충전후 박차"
     ],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4590",
         "driver": "이성은",
         "t1": "05:00~06:50",
         "t2": "09:20~11:45",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:50"
          },
          {
           "label": "2회차",
           "start": "09:20",
           "end": "11:45"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4721",
         "driver": "김석봉",
         "t1": "05:25~07:20",
         "t2": "09:55~12:15",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:25",
           "end": "07:20"
          },
          {
           "label": "2회차",
           "start": "09:55",
           "end": "12:15"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4602",
         "driver": "이철범",
         "t1": "05:50~07:50",
         "t2": "10:30~12:45",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:50",
           "end": "07:50"
          },
          {
           "label": "2회차",
           "start": "10:30",
           "end": "12:45"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4536",
         "driver": "정진승",
         "t1": "06:15~08:20",
         "t2": "11:10~13:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:15",
           "end": "08:20"
          },
          {
           "label": "2회차",
           "start": "11:10",
           "end": "13:20"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4566",
         "driver": "김철",
         "t1": "06:40~08:50",
         "t2": "11:50~13:55",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:40",
           "end": "08:50"
          },
          {
           "label": "2회차",
           "start": "11:50",
           "end": "13:55"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4603",
         "driver": "배정민",
         "t1": "07:05~09:20",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:05",
           "end": "09:20"
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "07",
         "car": "4516",
         "driver": "최준영",
         "t1": "07:30~09:50",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:30",
           "end": "09:50"
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "08",
         "car": "4574",
         "driver": "최남규",
         "t1": "08:00~10:20",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:00",
           "end": "10:20"
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4585",
         "driver": "권현태",
         "t1": "08:20~10:50",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:20",
           "end": "10:50"
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4559",
         "driver": "전진호",
         "t1": "08:50~11:15",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:50",
           "end": "11:15"
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "2회차",
        "3회차",
        "4회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4590",
         "driver": "오경화",
         "t1": "",
         "t2": "15:00~17:30",
         "t3": "20:20~22:05",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "15:00",
           "end": "17:30"
          },
          {
           "label": "4회차",
           "start": "20:20",
           "end": "22:05"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4721",
         "driver": "나경채",
         "t1": "",
         "t2": "15:30~18:00",
         "t3": "20:50~22:35",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "15:30",
           "end": "18:00"
          },
          {
           "label": "4회차",
           "start": "20:50",
           "end": "22:35"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4602",
         "driver": "최영현",
         "t1": "",
         "t2": "16:00~18:30",
         "t3": "21:20~23:05",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "16:00",
           "end": "18:30"
          },
          {
           "label": "4회차",
           "start": "21:20",
           "end": "23:05"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4536",
         "driver": "신윤환",
         "t1": "",
         "t2": "16:35~19:00",
         "t3": "22:10~23:45",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "16:35",
           "end": "19:00"
          },
          {
           "label": "4회차",
           "start": "22:10",
           "end": "23:45"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4566",
         "driver": "박국관",
         "t1": "",
         "t2": "17:40~20:00",
         "t3": "23:00~24:30",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "17:40",
           "end": "20:00"
          },
          {
           "label": "4회차",
           "start": "23:00",
           "end": "24:30"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4603",
         "driver": "이수용",
         "t1": "12:30~14:35",
         "t2": "17:10~19:30",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "12:30",
           "end": "14:35"
          },
          {
           "label": "3회차",
           "start": "17:10",
           "end": "19:30"
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "07",
         "car": "4516",
         "driver": "조큰빛",
         "t1": "13:00~15:10",
         "t2": "18:15~20:25",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "13:00",
           "end": "15:10"
          },
          {
           "label": "3회차",
           "start": "18:15",
           "end": "20:25"
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "08",
         "car": "4574",
         "driver": "김승범",
         "t1": "13:30~15:45",
         "t2": "18:50~20:50",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "13:30",
           "end": "15:45"
          },
          {
           "label": "3회차",
           "start": "18:50",
           "end": "20:50"
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4585",
         "driver": "석성근",
         "t1": "14:00~16:20",
         "t2": "19:20~21:15",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "14:00",
           "end": "16:20"
          },
          {
           "label": "3회차",
           "start": "19:20",
           "end": "21:15"
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4559",
         "driver": "송준석",
         "t1": "14:30~16:55",
         "t2": "19:50~21:40",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "14:30",
           "end": "16:55"
          },
          {
           "label": "3회차",
           "start": "19:50",
           "end": "21:40"
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      }
     }
    },
    "1000번": {
     "route": "1000번",
     "reserve": "4588호",
     "offDuty": [
      "윤경상",
      "한영익",
      "유선태",
      "김우섭",
      "유정호",
      "김현태",
      "최요셉",
      "이흥희",
      "이영인"
     ],
     "notes": [],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4589",
         "driver": "정상오",
         "t1": "05:00~06:10",
         "t2": "09:20~10:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:10"
          },
          {
           "label": "2회차",
           "start": "09:20",
           "end": "10:40"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4784",
         "driver": "강신천",
         "t1": "05:25~06:35",
         "t2": "09:40~11:00",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:25",
           "end": "06:35"
          },
          {
           "label": "2회차",
           "start": "09:40",
           "end": "11:00"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4587",
         "driver": "김기원",
         "t1": "05:50~07:00",
         "t2": "10:00~11:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:50",
           "end": "07:00"
          },
          {
           "label": "2회차",
           "start": "10:00",
           "end": "11:20"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4569",
         "driver": "이상호",
         "t1": "06:15~07:30",
         "t2": "10:20~11:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:15",
           "end": "07:30"
          },
          {
           "label": "2회차",
           "start": "10:20",
           "end": "11:40"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4527",
         "driver": "김교일",
         "t1": "06:35~07:50",
         "t2": "10:40~12:00",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:35",
           "end": "07:50"
          },
          {
           "label": "2회차",
           "start": "10:40",
           "end": "12:00"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4579",
         "driver": "최재의",
         "t1": "06:55~08:15",
         "t2": "11:00~12:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:55",
           "end": "08:15"
          },
          {
           "label": "2회차",
           "start": "11:00",
           "end": "12:20"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4578",
         "driver": "심서준",
         "t1": "07:15~08:35",
         "t2": "11:20~12:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:15",
           "end": "08:35"
          },
          {
           "label": "2회차",
           "start": "11:20",
           "end": "12:40"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4595",
         "driver": "이광헌",
         "t1": "07:40~09:00",
         "t2": "11:40~13:00",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:40",
           "end": "09:00"
          },
          {
           "label": "2회차",
           "start": "11:40",
           "end": "13:00"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4601",
         "driver": "이영호",
         "t1": "08:00~09:20",
         "t2": "12:00~13:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:00",
           "end": "09:20"
          },
          {
           "label": "2회차",
           "start": "12:00",
           "end": "13:20"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4548",
         "driver": "박기현",
         "t1": "08:20~09:40",
         "t2": "12:20~13:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:20",
           "end": "09:40"
          },
          {
           "label": "2회차",
           "start": "12:20",
           "end": "13:40"
          }
         ]
        },
        {
         "seq": "11",
         "car": "1439",
         "driver": "이창수",
         "t1": "08:40~10:00",
         "t2": "12:40~14:00",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:40",
           "end": "10:00"
          },
          {
           "label": "2회차",
           "start": "12:40",
           "end": "14:00"
          }
         ]
        },
        {
         "seq": "12",
         "car": "4515",
         "driver": "허원",
         "t1": "09:00~10:20",
         "t2": "13:00~14:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "09:00",
           "end": "10:20"
          },
          {
           "label": "2회차",
           "start": "13:00",
           "end": "14:20"
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "3회차",
        "4회차",
        "5회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4589",
         "driver": "한상천",
         "t1": "13:25~14:45",
         "t2": "17:40~19:00",
         "t3": "21:30~22:45",
         "trips": [
          {
           "label": "3회차",
           "start": "13:25",
           "end": "14:45"
          },
          {
           "label": "4회차",
           "start": "17:40",
           "end": "19:00"
          },
          {
           "label": "5회차",
           "start": "21:30",
           "end": "22:45"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4784",
         "driver": "임성호",
         "t1": "13:50~15:10",
         "t2": "18:00~19:20",
         "t3": "21:50~23:00",
         "trips": [
          {
           "label": "3회차",
           "start": "13:50",
           "end": "15:10"
          },
          {
           "label": "4회차",
           "start": "18:00",
           "end": "19:20"
          },
          {
           "label": "5회차",
           "start": "21:50",
           "end": "23:00"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4587",
         "driver": "유영옥",
         "t1": "14:15~15:35",
         "t2": "18:20~19:40",
         "t3": "22:10~23:20",
         "trips": [
          {
           "label": "3회차",
           "start": "14:15",
           "end": "15:35"
          },
          {
           "label": "4회차",
           "start": "18:20",
           "end": "19:40"
          },
          {
           "label": "5회차",
           "start": "22:10",
           "end": "23:20"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4569",
         "driver": "김현",
         "t1": "14:40~16:00",
         "t2": "18:40~20:00",
         "t3": "22:30~23:40",
         "trips": [
          {
           "label": "3회차",
           "start": "14:40",
           "end": "16:00"
          },
          {
           "label": "4회차",
           "start": "18:40",
           "end": "20:00"
          },
          {
           "label": "5회차",
           "start": "22:30",
           "end": "23:40"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4527",
         "driver": "이정제",
         "t1": "15:00~16:20",
         "t2": "19:00~20:20",
         "t3": "22:55~24:05",
         "trips": [
          {
           "label": "3회차",
           "start": "15:00",
           "end": "16:20"
          },
          {
           "label": "4회차",
           "start": "19:00",
           "end": "20:20"
          },
          {
           "label": "5회차",
           "start": "22:55",
           "end": "24:05"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4579",
         "driver": "김준영",
         "t1": "15:20~16:40",
         "t2": "19:20~20:40",
         "t3": "23:20~24:30",
         "trips": [
          {
           "label": "3회차",
           "start": "15:20",
           "end": "16:40"
          },
          {
           "label": "4회차",
           "start": "19:20",
           "end": "20:40"
          },
          {
           "label": "5회차",
           "start": "23:20",
           "end": "24:30"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4578",
         "driver": "고지한",
         "t1": "15:40~17:00",
         "t2": "19:40~21:00",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:40",
           "end": "17:00"
          },
          {
           "label": "4회차",
           "start": "19:40",
           "end": "21:00"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "08",
         "car": "4595",
         "driver": "박철성",
         "t1": "16:00~17:20",
         "t2": "20:00~21:20",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:00",
           "end": "17:20"
          },
          {
           "label": "4회차",
           "start": "20:00",
           "end": "21:20"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4601",
         "driver": "구태준",
         "t1": "16:20~17:40",
         "t2": "20:20~21:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:20",
           "end": "17:40"
          },
          {
           "label": "4회차",
           "start": "20:20",
           "end": "21:40"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4548",
         "driver": "임병수",
         "t1": "16:40~18:00",
         "t2": "20:40~22:00",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:40",
           "end": "18:00"
          },
          {
           "label": "4회차",
           "start": "20:40",
           "end": "22:00"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "11",
         "car": "1439",
         "driver": "김덕권",
         "t1": "17:00~18:20",
         "t2": "21:00~22:15",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:00",
           "end": "18:20"
          },
          {
           "label": "4회차",
           "start": "21:00",
           "end": "22:15"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "12",
         "car": "4515",
         "driver": "김성태",
         "t1": "17:20~18:40",
         "t2": "21:15~22:30",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:20",
           "end": "18:40"
          },
          {
           "label": "4회차",
           "start": "21:15",
           "end": "22:30"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      }
     }
    },
    "1400번": {
     "route": "1400번",
     "reserve": "4752호",
     "offDuty": [
      "우기종",
      "이세훈",
      "추교안",
      "우근제",
      "조한규",
      "김수원",
      "이용석",
      "김영석",
      "이준표",
      "강부근",
      "이시행",
      "최석호",
      "이우관"
     ],
     "notes": [],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4738",
         "driver": "이후기",
         "t1": "05:00~06:30",
         "t2": "08:50~10:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:30"
          },
          {
           "label": "2회차",
           "start": "08:50",
           "end": "10:25"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4561",
         "driver": "한흥석",
         "t1": "05:25~06:55",
         "t2": "09:20~10:55",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:25",
           "end": "06:55"
          },
          {
           "label": "2회차",
           "start": "09:20",
           "end": "10:55"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4726",
         "driver": "최민혁",
         "t1": "05:50~07:20",
         "t2": "09:45~11:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:50",
           "end": "07:20"
          },
          {
           "label": "2회차",
           "start": "09:45",
           "end": "11:25"
          }
         ]
        },
        {
         "seq": "04",
         "car": "1677",
         "driver": "주득균",
         "t1": "06:10~07:45",
         "t2": "10:15~11:55",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:10",
           "end": "07:45"
          },
          {
           "label": "2회차",
           "start": "10:15",
           "end": "11:55"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4743",
         "driver": "조용길",
         "t1": "06:30~08:05",
         "t2": "10:45~12:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:30",
           "end": "08:05"
          },
          {
           "label": "2회차",
           "start": "10:45",
           "end": "12:25"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4732",
         "driver": "김태훈",
         "t1": "06:50~08:25",
         "t2": "11:15~12:55",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:50",
           "end": "08:25"
          },
          {
           "label": "2회차",
           "start": "11:15",
           "end": "12:55"
          }
         ]
        },
        {
         "seq": "07",
         "car": "1694",
         "driver": "김대환",
         "t1": "07:10~08:45",
         "t2": "11:45~13:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:10",
           "end": "08:45"
          },
          {
           "label": "2회차",
           "start": "11:45",
           "end": "13:25"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4718",
         "driver": "김병두",
         "t1": "07:30~09:05",
         "t2": "12:10~13:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:30",
           "end": "09:05"
          },
          {
           "label": "2회차",
           "start": "12:10",
           "end": "13:50"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4719",
         "driver": "김필균",
         "t1": "07:50~09:25",
         "t2": "12:35~14:15",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:50",
           "end": "09:25"
          },
          {
           "label": "2회차",
           "start": "12:35",
           "end": "14:15"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4758",
         "driver": "정선우",
         "t1": "08:10~09:45",
         "t2": "13:00~14:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:10",
           "end": "09:45"
          },
          {
           "label": "2회차",
           "start": "13:00",
           "end": "14:40"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4740",
         "driver": "홍순헌",
         "t1": "08:30~10:05",
         "t2": "12:40~15:00",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:30",
           "end": "10:05"
          },
          {
           "label": "2회차",
           "start": "12:40",
           "end": "15:00"
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "3회차",
        "4회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4738",
         "driver": "박수성",
         "t1": "14:00~15:35",
         "t2": "18:55~20:20",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "14:00",
           "end": "15:35"
          },
          {
           "label": "4회차",
           "start": "18:55",
           "end": "20:20"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4561",
         "driver": "추성호",
         "t1": "14:30~16:10",
         "t2": "19:15~20:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "14:30",
           "end": "16:10"
          },
          {
           "label": "4회차",
           "start": "19:15",
           "end": "20:40"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4726",
         "driver": "문건우",
         "t1": "15:00~16:40",
         "t2": "19:35~21:00",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:00",
           "end": "16:40"
          },
          {
           "label": "4회차",
           "start": "19:35",
           "end": "21:00"
          }
         ]
        },
        {
         "seq": "04",
         "car": "1677",
         "driver": "이창근",
         "t1": "15:30~17:10",
         "t2": "19:55~21:20",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:30",
           "end": "17:10"
          },
          {
           "label": "4회차",
           "start": "19:55",
           "end": "21:20"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4743",
         "driver": "한승연",
         "t1": "16:00~17:40",
         "t2": "20:20~21:45",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:00",
           "end": "17:40"
          },
          {
           "label": "4회차",
           "start": "20:20",
           "end": "21:45"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4732",
         "driver": "이건희",
         "t1": "16:25~18:05",
         "t2": "20:45~22:10",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:25",
           "end": "18:05"
          },
          {
           "label": "4회차",
           "start": "20:45",
           "end": "22:10"
          }
         ]
        },
        {
         "seq": "07",
         "car": "1694",
         "driver": "김제학",
         "t1": "16:50~18:30",
         "t2": "21:10~22:35",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:50",
           "end": "18:30"
          },
          {
           "label": "4회차",
           "start": "21:10",
           "end": "22:35"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4718",
         "driver": "손혜연",
         "t1": "17:15~18:50",
         "t2": "21:35~23:00",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:15",
           "end": "18:50"
          },
          {
           "label": "4회차",
           "start": "21:35",
           "end": "23:00"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4719",
         "driver": "김영기",
         "t1": "17:40~19:15",
         "t2": "22:00~23:30",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:40",
           "end": "19:15"
          },
          {
           "label": "4회차",
           "start": "22:00",
           "end": "23:30"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4758",
         "driver": "권오화",
         "t1": "18:05~19:35",
         "t2": "22:30~24:00",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "18:05",
           "end": "19:35"
          },
          {
           "label": "4회차",
           "start": "22:30",
           "end": "24:00"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4740",
         "driver": "유송현",
         "t1": "18:30~20:00",
         "t2": "23:00~24:30",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "18:30",
           "end": "20:00"
          },
          {
           "label": "4회차",
           "start": "23:00",
           "end": "24:30"
          }
         ]
        }
       ]
      }
     }
    },
    "1500번": {
     "route": "1500번",
     "reserve": "4577호",
     "offDuty": [
      "박세영",
      "박준혁",
      "박은영",
      "조병배",
      "문명열",
      "김형수",
      "이광희",
      "이현우",
      "김남수",
      "김석주",
      "박철희"
     ],
     "notes": [],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4517",
         "driver": "차익민",
         "t1": "05:00~06:10",
         "t2": "09:00~10:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:10"
          },
          {
           "label": "2회차",
           "start": "09:00",
           "end": "10:20"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4614",
         "driver": "김재우",
         "t1": "05:20~06:30",
         "t2": "09:15~10:35",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:20",
           "end": "06:30"
          },
          {
           "label": "2회차",
           "start": "09:15",
           "end": "10:35"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4708",
         "driver": "정영석",
         "t1": "05:40~06:50",
         "t2": "09:30~10:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:40",
           "end": "06:50"
          },
          {
           "label": "2회차",
           "start": "09:30",
           "end": "10:50"
          }
         ]
        },
        {
         "seq": "04",
         "car": "1674",
         "driver": "백승련",
         "t1": "06:00~07:10",
         "t2": "09:45~11:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:00",
           "end": "07:10"
          },
          {
           "label": "2회차",
           "start": "09:45",
           "end": "11:05"
          }
         ]
        },
        {
         "seq": "05",
         "car": "1673",
         "driver": "강대철",
         "t1": "06:20~07:30",
         "t2": "10:00~11:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:20",
           "end": "07:30"
          },
          {
           "label": "2회차",
           "start": "10:00",
           "end": "11:20"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4586",
         "driver": "김지현",
         "t1": "06:40~07:50",
         "t2": "10:20~11:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:40",
           "end": "07:50"
          },
          {
           "label": "2회차",
           "start": "10:20",
           "end": "11:40"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4599",
         "driver": "이창원",
         "t1": "07:00~08:10",
         "t2": "10:45~12:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:00",
           "end": "08:10"
          },
          {
           "label": "2회차",
           "start": "10:45",
           "end": "12:05"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4576",
         "driver": "신대환",
         "t1": "07:20~08:30",
         "t2": "11:10~12:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:20",
           "end": "08:30"
          },
          {
           "label": "2회차",
           "start": "11:10",
           "end": "12:30"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4575",
         "driver": "정연수",
         "t1": "07:40~08:50",
         "t2": "11:35~12:55",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:40",
           "end": "08:50"
          },
          {
           "label": "2회차",
           "start": "11:35",
           "end": "12:55"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4558",
         "driver": "박희형",
         "t1": "08:00~09:15",
         "t2": "12:00~13:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:00",
           "end": "09:15"
          },
          {
           "label": "2회차",
           "start": "12:00",
           "end": "13:20"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4709",
         "driver": "김효철",
         "t1": "08:20~09:40",
         "t2": "12:25~13:45",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:20",
           "end": "09:40"
          },
          {
           "label": "2회차",
           "start": "12:25",
           "end": "13:45"
          }
         ]
        },
        {
         "seq": "12",
         "car": "4518",
         "driver": "옥현우",
         "t1": "08:40~10:00",
         "t2": "12:50~14:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:40",
           "end": "10:00"
          },
          {
           "label": "2회차",
           "start": "12:50",
           "end": "14:10"
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "3회차",
        "4회차",
        "5회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4517",
         "driver": "정진용",
         "t1": "13:15~14:35",
         "t2": "17:40~19:00",
         "t3": "21:10~22:20",
         "trips": [
          {
           "label": "3회차",
           "start": "13:15",
           "end": "14:35"
          },
          {
           "label": "4회차",
           "start": "17:40",
           "end": "19:00"
          },
          {
           "label": "5회차",
           "start": "21:10",
           "end": "22:20"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4614",
         "driver": "박태민",
         "t1": "13:40~15:00",
         "t2": "18:00~19:15",
         "t3": "21:35~22:45",
         "trips": [
          {
           "label": "3회차",
           "start": "13:40",
           "end": "15:00"
          },
          {
           "label": "4회차",
           "start": "18:00",
           "end": "19:15"
          },
          {
           "label": "5회차",
           "start": "21:35",
           "end": "22:45"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4708",
         "driver": "이지윤",
         "t1": "14:05~15:25",
         "t2": "18:15~19:30",
         "t3": "22:00~23:10",
         "trips": [
          {
           "label": "3회차",
           "start": "14:05",
           "end": "15:25"
          },
          {
           "label": "4회차",
           "start": "18:15",
           "end": "19:30"
          },
          {
           "label": "5회차",
           "start": "22:00",
           "end": "23:10"
          }
         ]
        },
        {
         "seq": "04",
         "car": "1674",
         "driver": "구재훈",
         "t1": "14:30~15:50",
         "t2": "18:30~19:45",
         "t3": "22:25~23:35",
         "trips": [
          {
           "label": "3회차",
           "start": "14:30",
           "end": "15:50"
          },
          {
           "label": "4회차",
           "start": "18:30",
           "end": "19:45"
          },
          {
           "label": "5회차",
           "start": "22:25",
           "end": "23:35"
          }
         ]
        },
        {
         "seq": "05",
         "car": "1673",
         "driver": "박희철",
         "t1": "14:55~16:15",
         "t2": "18:45~20:00",
         "t3": "22:50~24:00",
         "trips": [
          {
           "label": "3회차",
           "start": "14:55",
           "end": "16:15"
          },
          {
           "label": "4회차",
           "start": "18:45",
           "end": "20:00"
          },
          {
           "label": "5회차",
           "start": "22:50",
           "end": "24:00"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4586",
         "driver": "이종운",
         "t1": "15:20~16:40",
         "t2": "19:00~20:15",
         "t3": "23:20~24:30",
         "trips": [
          {
           "label": "3회차",
           "start": "15:20",
           "end": "16:40"
          },
          {
           "label": "4회차",
           "start": "19:00",
           "end": "20:15"
          },
          {
           "label": "5회차",
           "start": "23:20",
           "end": "24:30"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4599",
         "driver": "한수홍",
         "t1": "15:40~17:00",
         "t2": "19:15~20:30",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:40",
           "end": "17:00"
          },
          {
           "label": "4회차",
           "start": "19:15",
           "end": "20:30"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "08",
         "car": "4576",
         "driver": "윤병우",
         "t1": "16:00~17:20",
         "t2": "19:30~20:45",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:00",
           "end": "17:20"
          },
          {
           "label": "4회차",
           "start": "19:30",
           "end": "20:45"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4575",
         "driver": "최명배",
         "t1": "16:20~17:40",
         "t2": "19:45~21:00",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:20",
           "end": "17:40"
          },
          {
           "label": "4회차",
           "start": "19:45",
           "end": "21:00"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4558",
         "driver": "김희화",
         "t1": "16:40~18:00",
         "t2": "20:05~21:20",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:40",
           "end": "18:00"
          },
          {
           "label": "4회차",
           "start": "20:05",
           "end": "21:20"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "11",
         "car": "4709",
         "driver": "김병훈",
         "t1": "17:00~18:20",
         "t2": "20:25~21:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:00",
           "end": "18:20"
          },
          {
           "label": "4회차",
           "start": "20:25",
           "end": "21:40"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "12",
         "car": "4518",
         "driver": "이수동",
         "t1": "17:20~18:40",
         "t2": "20:45~22:00",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:20",
           "end": "18:40"
          },
          {
           "label": "4회차",
           "start": "20:45",
           "end": "22:00"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      }
     }
    }
   }
  },
  {
   "key": "2027-01-04",
   "label": "1/4",
   "dow": "월",
   "reserves": {
    "9500번": "4613호",
    "1000번": "4588호",
    "1400번": "4752호",
    "1500번": "4577호"
   },
   "spOffDuty": [
    "배주영",
    "정원영"
   ],
   "routes": {
    "9500번": {
     "route": "9500번",
     "reserve": "4613호",
     "offDuty": [
      "최영현",
      "김대행",
      "배정민",
      "이수용",
      "고해창",
      "석성근",
      "권현태"
     ],
     "notes": [
      "오후조 운행시작전 80% 충전후 운행",
      "오후조 운행시작전 60% 충전후 운행",
      "오후조 운행종료후 60% 충전후 박차"
     ],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4602",
         "driver": "조현수",
         "t1": "05:00~06:50",
         "t2": "09:10~11:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:50",
           "upArrive": "",
           "returnArrive": "08:25",
           "officialRound": "오전 1회차",
           "officialNo": 1
          },
          {
           "label": "2회차",
           "start": "09:10",
           "end": "11:30",
           "upArrive": "11:10",
           "returnArrive": "13:00",
           "officialRound": "오전 2회차",
           "officialNo": 1
          }
         ]
        },
        {
         "seq": "02",
         "car": "4536",
         "driver": "정진승",
         "t1": "05:10~07:10",
         "t2": "09:30~11:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:10",
           "end": "07:10",
           "upArrive": "",
           "returnArrive": "08:45",
           "officialRound": "오전 1회차",
           "officialNo": 2
          },
          {
           "label": "2회차",
           "start": "09:30",
           "end": "11:50",
           "upArrive": "11:30",
           "returnArrive": "13:20",
           "officialRound": "오전 2회차",
           "officialNo": 2
          }
         ]
        },
        {
         "seq": "03",
         "car": "4566",
         "driver": "김철",
         "t1": "05:30~07:40",
         "t2": "09:50~12:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:30",
           "end": "07:40",
           "upArrive": "",
           "returnArrive": "09:10",
           "officialRound": "오전 1회차",
           "officialNo": 3
          },
          {
           "label": "2회차",
           "start": "09:50",
           "end": "12:10",
           "upArrive": "11:50",
           "returnArrive": "13:40",
           "officialRound": "오전 2회차",
           "officialNo": 3
          }
         ]
        },
        {
         "seq": "04",
         "car": "4603",
         "driver": "김기세",
         "t1": "05:50~08:10",
         "t2": "10:10~12:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:50",
           "end": "08:10",
           "upArrive": "",
           "returnArrive": "09:35",
           "officialRound": "오전 1회차",
           "officialNo": 4
          },
          {
           "label": "2회차",
           "start": "10:10",
           "end": "12:30",
           "upArrive": "12:10",
           "returnArrive": "14:00",
           "officialRound": "오전 2회차",
           "officialNo": 4
          }
         ]
        },
        {
         "seq": "05",
         "car": "4516",
         "driver": "최준영",
         "t1": "06:10~08:30",
         "t2": "10:40~12:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:10",
           "end": "08:30",
           "upArrive": "",
           "returnArrive": "10:00",
           "officialRound": "오전 1회차",
           "officialNo": 5
          },
          {
           "label": "2회차",
           "start": "10:40",
           "end": "12:50",
           "upArrive": "12:30",
           "returnArrive": "14:20",
           "officialRound": "오전 2회차",
           "officialNo": 5
          }
         ]
        },
        {
         "seq": "06",
         "car": "4574",
         "driver": "최남규",
         "t1": "06:30~08:50",
         "t2": "11:15~13:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:30",
           "end": "08:50",
           "upArrive": "",
           "returnArrive": "10:25",
           "officialRound": "오전 1회차",
           "officialNo": 6
          },
          {
           "label": "2회차",
           "start": "11:15",
           "end": "13:20",
           "upArrive": "13:00",
           "returnArrive": "14:50",
           "officialRound": "오전 2회차",
           "officialNo": 6
          }
         ]
        },
        {
         "seq": "07",
         "car": "4591",
         "driver": "이세주",
         "t1": "06:50~09:10",
         "t2": "11:50~13:55",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:50",
           "end": "09:10",
           "upArrive": "",
           "returnArrive": "10:50",
           "officialRound": "오전 1회차",
           "officialNo": 7
          },
          {
           "label": "2회차",
           "start": "11:50",
           "end": "13:55",
           "upArrive": "13:35",
           "returnArrive": "15:25",
           "officialRound": "오전 2회차",
           "officialNo": 7
          }
         ]
        },
        {
         "seq": "08",
         "car": "4585",
         "driver": "이철범",
         "t1": "07:10~09:30",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:10",
           "end": "09:30",
           "upArrive": "",
           "returnArrive": "11:00",
           "officialRound": "오전 1회차",
           "officialNo": 8
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4559",
         "driver": "전진호",
         "t1": "07:30~09:50",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:30",
           "end": "09:50",
           "upArrive": "",
           "returnArrive": "11:20",
           "officialRound": "오전 1회차",
           "officialNo": 9
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4707",
         "driver": "정기만",
         "t1": "07:50~10:10",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:50",
           "end": "10:10",
           "upArrive": "",
           "returnArrive": "11:40",
           "officialRound": "오전 1회차",
           "officialNo": 10
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "11",
         "car": "4590",
         "driver": "이성은",
         "t1": "08:10~10:30",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:10",
           "end": "10:30",
           "upArrive": "",
           "returnArrive": "12:00",
           "officialRound": "오전 1회차",
           "officialNo": 11
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "12",
         "car": "4721",
         "driver": "김석봉",
         "t1": "08:30~10:50",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:30",
           "end": "10:50",
           "upArrive": "",
           "returnArrive": "12:20",
           "officialRound": "오전 1회차",
           "officialNo": 12
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "13",
         "car": "4541",
         "driver": "유희도",
         "t1": "08:50~11:10",
         "t2": "",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:50",
           "end": "11:10",
           "upArrive": "",
           "returnArrive": "12:40",
           "officialRound": "오전 1회차",
           "officialNo": 13
          },
          {
           "label": "2회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "2회차",
        "3회차",
        "4회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4602",
         "driver": "한수홍",
         "t1": "",
         "t2": "15:30~18:00",
         "t3": "20:50~22:30",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "15:30",
           "end": "18:00",
           "upArrive": "17:40",
           "returnArrive": "20:10",
           "officialRound": "오후 1회차",
           "officialNo": 1
          },
          {
           "label": "4회차",
           "start": "20:50",
           "end": "22:30",
           "upArrive": "",
           "returnArrive": "23:50",
           "officialRound": "오후 2회차",
           "officialNo": 1
          }
         ]
        },
        {
         "seq": "02",
         "car": "4536",
         "driver": "신윤환",
         "t1": "",
         "t2": "15:50~18:20",
         "t3": "21:10~22:50",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "15:50",
           "end": "18:20",
           "upArrive": "18:00",
           "returnArrive": "20:30",
           "officialRound": "오후 1회차",
           "officialNo": 2
          },
          {
           "label": "4회차",
           "start": "21:10",
           "end": "22:50",
           "upArrive": "",
           "returnArrive": "24:10",
           "officialRound": "오후 2회차",
           "officialNo": 2
          }
         ]
        },
        {
         "seq": "03",
         "car": "4566",
         "driver": "박국관",
         "t1": "",
         "t2": "16:10~18:40",
         "t3": "21:30~23:10",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "16:10",
           "end": "18:40",
           "upArrive": "18:20",
           "returnArrive": "20:45",
           "officialRound": "오후 1회차",
           "officialNo": 3
          },
          {
           "label": "4회차",
           "start": "21:30",
           "end": "23:10",
           "upArrive": "",
           "returnArrive": "24:30",
           "officialRound": "오후 2회차",
           "officialNo": 3
          }
         ]
        },
        {
         "seq": "04",
         "car": "4603",
         "driver": "강신원",
         "t1": "",
         "t2": "16:30~19:00",
         "t3": "21:50~23:30",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "16:30",
           "end": "19:00",
           "upArrive": "18:40",
           "returnArrive": "21:00",
           "officialRound": "오후 1회차",
           "officialNo": 4
          },
          {
           "label": "4회차",
           "start": "21:50",
           "end": "23:30",
           "upArrive": "",
           "returnArrive": "24:45",
           "officialRound": "오후 2회차",
           "officialNo": 4
          }
         ]
        },
        {
         "seq": "05",
         "car": "4516",
         "driver": "조큰빛",
         "t1": "",
         "t2": "16:50~19:20",
         "t3": "22:10~23:50",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "16:50",
           "end": "19:20",
           "upArrive": "19:00",
           "returnArrive": "21:15",
           "officialRound": "오후 1회차",
           "officialNo": 5
          },
          {
           "label": "4회차",
           "start": "22:10",
           "end": "23:50",
           "upArrive": "",
           "returnArrive": "25:00",
           "officialRound": "오후 2회차",
           "officialNo": 5
          }
         ]
        },
        {
         "seq": "06",
         "car": "4574",
         "driver": "김승범",
         "t1": "",
         "t2": "17:10~19:40",
         "t3": "22:35~24:10",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "17:10",
           "end": "19:40",
           "upArrive": "19:20",
           "returnArrive": "21:30",
           "officialRound": "오후 1회차",
           "officialNo": 6
          },
          {
           "label": "4회차",
           "start": "22:35",
           "end": "24:10",
           "upArrive": "",
           "returnArrive": "25:20",
           "officialRound": "오후 2회차",
           "officialNo": 6
          }
         ]
        },
        {
         "seq": "07",
         "car": "4591",
         "driver": "김성화",
         "t1": "",
         "t2": "18:00~20:30",
         "t3": "23:00~24:30",
         "trips": [
          {
           "label": "2회차",
           "start": "",
           "end": ""
          },
          {
           "label": "3회차",
           "start": "18:00",
           "end": "20:30",
           "upArrive": "20:10",
           "returnArrive": "22:10",
           "officialRound": "오후 1회차",
           "officialNo": 7
          },
          {
           "label": "4회차",
           "start": "23:00",
           "end": "24:30",
           "upArrive": "",
           "returnArrive": "25:40",
           "officialRound": "오후 2회차",
           "officialNo": 7
          }
         ]
        },
        {
         "seq": "08",
         "car": "4585",
         "driver": "김병훈",
         "t1": "12:30~14:35",
         "t2": "17:35~20:00",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "12:30",
           "end": "14:35",
           "upArrive": "14:15",
           "returnArrive": "16:25",
           "officialRound": "오전 2회차",
           "officialNo": 8
          },
          {
           "label": "3회차",
           "start": "17:35",
           "end": "20:00",
           "upArrive": "19:40",
           "returnArrive": "21:40",
           "officialRound": "오후 1회차",
           "officialNo": 8
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4559",
         "driver": "송준석",
         "t1": "13:10~15:15",
         "t2": "18:35~20:50",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "13:10",
           "end": "15:15",
           "upArrive": "14:55",
           "returnArrive": "17:20",
           "officialRound": "오전 2회차",
           "officialNo": 9
          },
          {
           "label": "3회차",
           "start": "18:35",
           "end": "20:50",
           "upArrive": "20:30",
           "returnArrive": "22:30",
           "officialRound": "오후 1회차",
           "officialNo": 9
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4707",
         "driver": "신원호",
         "t1": "13:45~15:55",
         "t2": "19:10~21:10",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "13:45",
           "end": "15:55",
           "upArrive": "15:35",
           "returnArrive": "18:05",
           "officialRound": "오전 2회차",
           "officialNo": 10
          },
          {
           "label": "3회차",
           "start": "19:10",
           "end": "21:10",
           "upArrive": "20:50",
           "returnArrive": "22:45",
           "officialRound": "오후 1회차",
           "officialNo": 10
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "11",
         "car": "4590",
         "driver": "오경화",
         "t1": "14:20~16:35",
         "t2": "19:40~21:30",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "14:20",
           "end": "16:35",
           "upArrive": "16:15",
           "returnArrive": "18:50",
           "officialRound": "오전 2회차",
           "officialNo": 11
          },
          {
           "label": "3회차",
           "start": "19:40",
           "end": "21:30",
           "upArrive": "21:10",
           "returnArrive": "23:00",
           "officialRound": "오후 1회차",
           "officialNo": 11
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "12",
         "car": "4721",
         "driver": "나경채",
         "t1": "14:45~17:15",
         "t2": "20:10~21:50",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "14:45",
           "end": "17:15",
           "upArrive": "16:55",
           "returnArrive": "19:30",
           "officialRound": "오전 2회차",
           "officialNo": 12
          },
          {
           "label": "3회차",
           "start": "20:10",
           "end": "21:50",
           "upArrive": "21:30",
           "returnArrive": "23:15",
           "officialRound": "오후 1회차",
           "officialNo": 12
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "13",
         "car": "4541",
         "driver": "오현준",
         "t1": "15:10~17:40",
         "t2": "20:30~22:10",
         "t3": "",
         "trips": [
          {
           "label": "2회차",
           "start": "15:10",
           "end": "17:40",
           "upArrive": "17:20",
           "returnArrive": "19:50",
           "officialRound": "오전 2회차",
           "officialNo": 13
          },
          {
           "label": "3회차",
           "start": "20:30",
           "end": "22:10",
           "upArrive": "21:50",
           "returnArrive": "23:30",
           "officialRound": "오후 1회차",
           "officialNo": 13
          },
          {
           "label": "4회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      }
     }
    },
    "1000번": {
     "route": "1000번",
     "reserve": "4588호",
     "offDuty": [
      "윤경상",
      "한상천",
      "유정호",
      "고지한",
      "최요셉",
      "정상오",
      "이상호",
      "심서준"
     ],
     "notes": [],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4595",
         "driver": "이광헌",
         "t1": "05:00~06:10",
         "t2": "09:00~10:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:10"
          },
          {
           "label": "2회차",
           "start": "09:00",
           "end": "10:25"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4601",
         "driver": "김종식",
         "t1": "05:20~06:35",
         "t2": "09:20~10:45",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:20",
           "end": "06:35"
          },
          {
           "label": "2회차",
           "start": "09:20",
           "end": "10:45"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4548",
         "driver": "박기현",
         "t1": "05:40~06:55",
         "t2": "09:40~11:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:40",
           "end": "06:55"
          },
          {
           "label": "2회차",
           "start": "09:40",
           "end": "11:05"
          }
         ]
        },
        {
         "seq": "04",
         "car": "1439",
         "driver": "이창수",
         "t1": "05:55~07:15",
         "t2": "10:00~11:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:55",
           "end": "07:15"
          },
          {
           "label": "2회차",
           "start": "10:00",
           "end": "11:25"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4515",
         "driver": "유선태",
         "t1": "06:10~07:30",
         "t2": "10:20~11:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:10",
           "end": "07:30"
          },
          {
           "label": "2회차",
           "start": "10:20",
           "end": "11:40"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4589",
         "driver": "이영호",
         "t1": "06:25~07:50",
         "t2": "10:40~12:00",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:25",
           "end": "07:50"
          },
          {
           "label": "2회차",
           "start": "10:40",
           "end": "12:00"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4784",
         "driver": "강신천",
         "t1": "06:45~08:10",
         "t2": "11:00~12:15",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:45",
           "end": "08:10"
          },
          {
           "label": "2회차",
           "start": "11:00",
           "end": "12:15"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4587",
         "driver": "김기원",
         "t1": "07:05~08:35",
         "t2": "11:15~12:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:05",
           "end": "08:35"
          },
          {
           "label": "2회차",
           "start": "11:15",
           "end": "12:30"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4609",
         "driver": "한영익",
         "t1": "07:25~08:55",
         "t2": "11:30~12:45",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:25",
           "end": "08:55"
          },
          {
           "label": "2회차",
           "start": "11:30",
           "end": "12:45"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4569",
         "driver": "허원",
         "t1": "07:40~09:10",
         "t2": "11:50~13:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:40",
           "end": "09:10"
          },
          {
           "label": "2회차",
           "start": "11:50",
           "end": "13:05"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4527",
         "driver": "김교일",
         "t1": "07:55~09:25",
         "t2": "12:10~13:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:55",
           "end": "09:25"
          },
          {
           "label": "2회차",
           "start": "12:10",
           "end": "13:25"
          }
         ]
        },
        {
         "seq": "12",
         "car": "4579",
         "driver": "최재의",
         "t1": "08:10~09:40",
         "t2": "12:30~13:45",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:10",
           "end": "09:40"
          },
          {
           "label": "2회차",
           "start": "12:30",
           "end": "13:45"
          }
         ]
        },
        {
         "seq": "13",
         "car": "4502",
         "driver": "이영인",
         "t1": "08:25~09:55",
         "t2": "12:50~14:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:25",
           "end": "09:55"
          },
          {
           "label": "2회차",
           "start": "12:50",
           "end": "14:05"
          }
         ]
        },
        {
         "seq": "14",
         "car": "4578",
         "driver": "김봉석",
         "t1": "08:40~10:10",
         "t2": "13:10~14:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:40",
           "end": "10:10"
          },
          {
           "label": "2회차",
           "start": "13:10",
           "end": "14:25"
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "3회차",
        "4회차",
        "5회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4595",
         "driver": "박철성",
         "t1": "13:30~14:50",
         "t2": "17:40~19:00",
         "t3": "21:45~22:50",
         "trips": [
          {
           "label": "3회차",
           "start": "13:30",
           "end": "14:50"
          },
          {
           "label": "4회차",
           "start": "17:40",
           "end": "19:00"
          },
          {
           "label": "5회차",
           "start": "21:45",
           "end": "22:50"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4601",
         "driver": "김성태",
         "t1": "13:50~15:10",
         "t2": "17:55~19:15",
         "t3": "22:00~23:05",
         "trips": [
          {
           "label": "3회차",
           "start": "13:50",
           "end": "15:10"
          },
          {
           "label": "4회차",
           "start": "17:55",
           "end": "19:15"
          },
          {
           "label": "5회차",
           "start": "22:00",
           "end": "23:05"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4548",
         "driver": "임병수",
         "t1": "14:10~15:30",
         "t2": "18:10~19:30",
         "t3": "22:15~23:20",
         "trips": [
          {
           "label": "3회차",
           "start": "14:10",
           "end": "15:30"
          },
          {
           "label": "4회차",
           "start": "18:10",
           "end": "19:30"
          },
          {
           "label": "5회차",
           "start": "22:15",
           "end": "23:20"
          }
         ]
        },
        {
         "seq": "04",
         "car": "1439",
         "driver": "김덕권",
         "t1": "14:30~15:50",
         "t2": "18:30~19:50",
         "t3": "22:30~23:35",
         "trips": [
          {
           "label": "3회차",
           "start": "14:30",
           "end": "15:50"
          },
          {
           "label": "4회차",
           "start": "18:30",
           "end": "19:50"
          },
          {
           "label": "5회차",
           "start": "22:30",
           "end": "23:35"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4515",
         "driver": "이흥희",
         "t1": "14:50~16:10",
         "t2": "18:50~20:10",
         "t3": "22:45~23:50",
         "trips": [
          {
           "label": "3회차",
           "start": "14:50",
           "end": "16:10"
          },
          {
           "label": "4회차",
           "start": "18:50",
           "end": "20:10"
          },
          {
           "label": "5회차",
           "start": "22:45",
           "end": "23:50"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4589",
         "driver": "주정호",
         "t1": "15:10~16:30",
         "t2": "19:10~20:30",
         "t3": "23:05~24:10",
         "trips": [
          {
           "label": "3회차",
           "start": "15:10",
           "end": "16:30"
          },
          {
           "label": "4회차",
           "start": "19:10",
           "end": "20:30"
          },
          {
           "label": "5회차",
           "start": "23:05",
           "end": "24:10"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4784",
         "driver": "임성호",
         "t1": "15:30~16:50",
         "t2": "19:30~20:50",
         "t3": "23:20~24:30",
         "trips": [
          {
           "label": "3회차",
           "start": "15:30",
           "end": "16:50"
          },
          {
           "label": "4회차",
           "start": "19:30",
           "end": "20:50"
          },
          {
           "label": "5회차",
           "start": "23:20",
           "end": "24:30"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4587",
         "driver": "유영옥",
         "t1": "15:50~17:10",
         "t2": "19:50~21:05",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:50",
           "end": "17:10"
          },
          {
           "label": "4회차",
           "start": "19:50",
           "end": "21:05"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "09",
         "car": "4609",
         "driver": "김우섭",
         "t1": "16:10~17:30",
         "t2": "20:05~21:20",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:10",
           "end": "17:30"
          },
          {
           "label": "4회차",
           "start": "20:05",
           "end": "21:20"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "4569",
         "driver": "김운",
         "t1": "16:25~17:45",
         "t2": "20:20~21:35",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:25",
           "end": "17:45"
          },
          {
           "label": "4회차",
           "start": "20:20",
           "end": "21:35"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "11",
         "car": "4527",
         "driver": "이정제",
         "t1": "16:40~18:00",
         "t2": "20:40~21:50",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:40",
           "end": "18:00"
          },
          {
           "label": "4회차",
           "start": "20:40",
           "end": "21:50"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "12",
         "car": "4579",
         "driver": "김준영",
         "t1": "16:55~18:15",
         "t2": "21:00~22:05",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:55",
           "end": "18:15"
          },
          {
           "label": "4회차",
           "start": "21:00",
           "end": "22:05"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "13",
         "car": "4502",
         "driver": "김현태",
         "t1": "17:10~18:30",
         "t2": "21:15~22:20",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:10",
           "end": "18:30"
          },
          {
           "label": "4회차",
           "start": "21:15",
           "end": "22:20"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "14",
         "car": "4578",
         "driver": "신채완",
         "t1": "17:25~18:45",
         "t2": "21:30~22:35",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:25",
           "end": "18:45"
          },
          {
           "label": "4회차",
           "start": "21:30",
           "end": "22:35"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      }
     }
    },
    "1400번": {
     "route": "1400번",
     "reserve": "4752호",
     "offDuty": [
      "추교안",
      "우근제",
      "조한규",
      "이용석",
      "홍순헌",
      "유송현",
      "이건희",
      "김영석",
      "이준표",
      "이우관"
     ],
     "notes": [],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4719",
         "driver": "김필균",
         "t1": "05:00~06:30",
         "t2": "08:50~10:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:30"
          },
          {
           "label": "2회차",
           "start": "08:50",
           "end": "10:30"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4758",
         "driver": "정선우",
         "t1": "05:15~06:50",
         "t2": "09:10~10:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:15",
           "end": "06:50"
          },
          {
           "label": "2회차",
           "start": "09:10",
           "end": "10:50"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4740",
         "driver": "주득균",
         "t1": "05:30~07:05",
         "t2": "09:30~11:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:30",
           "end": "07:05"
          },
          {
           "label": "2회차",
           "start": "09:30",
           "end": "11:10"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4547",
         "driver": "이세훈",
         "t1": "05:45~07:20",
         "t2": "09:50~11:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:45",
           "end": "07:20"
          },
          {
           "label": "2회차",
           "start": "09:50",
           "end": "11:30"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4738",
         "driver": "이후기",
         "t1": "06:00~07:45",
         "t2": "10:10~11:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:00",
           "end": "07:45"
          },
          {
           "label": "2회차",
           "start": "10:10",
           "end": "11:50"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4561",
         "driver": "김태훈",
         "t1": "06:15~08:00",
         "t2": "10:30~12:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:15",
           "end": "08:00"
          },
          {
           "label": "2회차",
           "start": "10:30",
           "end": "12:10"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4744",
         "driver": "강부근",
         "t1": "06:30~08:20",
         "t2": "10:50~12:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:30",
           "end": "08:20"
          },
          {
           "label": "2회차",
           "start": "10:50",
           "end": "12:30"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4726",
         "driver": "최민혁",
         "t1": "06:45~08:35",
         "t2": "11:10~12:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:45",
           "end": "08:35"
          },
          {
           "label": "2회차",
           "start": "11:10",
           "end": "12:50"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4759",
         "driver": "이남희",
         "t1": "07:00~08:50",
         "t2": "11:30~13:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:00",
           "end": "08:50"
          },
          {
           "label": "2회차",
           "start": "11:30",
           "end": "13:10"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4742",
         "driver": "이시행",
         "t1": "07:15~09:00",
         "t2": "11:50~13:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:15",
           "end": "09:00"
          },
          {
           "label": "2회차",
           "start": "11:50",
           "end": "13:30"
          }
         ]
        },
        {
         "seq": "11",
         "car": "1677",
         "driver": "임경환",
         "t1": "07:30~09:15",
         "t2": "12:10~13:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:30",
           "end": "09:15"
          },
          {
           "label": "2회차",
           "start": "12:10",
           "end": "13:50"
          }
         ]
        },
        {
         "seq": "12",
         "car": "4743",
         "driver": "조용길",
         "t1": "07:45~09:30",
         "t2": "12:30~14:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:45",
           "end": "09:30"
          },
          {
           "label": "2회차",
           "start": "12:30",
           "end": "14:10"
          }
         ]
        },
        {
         "seq": "13",
         "car": "4732",
         "driver": "한흥석",
         "t1": "08:00~09:45",
         "t2": "12:50~14:30",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:00",
           "end": "09:45"
          },
          {
           "label": "2회차",
           "start": "12:50",
           "end": "14:30"
          }
         ]
        },
        {
         "seq": "14",
         "car": "1694",
         "driver": "김대환",
         "t1": "08:15~10:00",
         "t2": "13:10~14:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:15",
           "end": "10:00"
          },
          {
           "label": "2회차",
           "start": "13:10",
           "end": "14:50"
          }
         ]
        },
        {
         "seq": "15",
         "car": "4718",
         "driver": "김병두",
         "t1": "08:30~10:15",
         "t2": "13:30~15:10",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:30",
           "end": "10:15"
          },
          {
           "label": "2회차",
           "start": "13:30",
           "end": "15:10"
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "3회차",
        "4회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4719",
         "driver": "김영기",
         "t1": "14:00~15:40",
         "t2": "18:50~20:25",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "14:00",
           "end": "15:40"
          },
          {
           "label": "4회차",
           "start": "18:50",
           "end": "20:25"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4758",
         "driver": "권오화",
         "t1": "14:20~16:00",
         "t2": "19:05~20:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "14:20",
           "end": "16:00"
          },
          {
           "label": "4회차",
           "start": "19:05",
           "end": "20:40"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4740",
         "driver": "김제학",
         "t1": "14:40~16:20",
         "t2": "19:20~20:55",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "14:40",
           "end": "16:20"
          },
          {
           "label": "4회차",
           "start": "19:20",
           "end": "20:55"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4547",
         "driver": "우기종",
         "t1": "15:00~16:40",
         "t2": "19:35~21:10",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:00",
           "end": "16:40"
          },
          {
           "label": "4회차",
           "start": "19:35",
           "end": "21:10"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4738",
         "driver": "박수성",
         "t1": "15:20~17:00",
         "t2": "19:50~21:25",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:20",
           "end": "17:00"
          },
          {
           "label": "4회차",
           "start": "19:50",
           "end": "21:25"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4561",
         "driver": "박태민",
         "t1": "15:40~17:20",
         "t2": "20:05~21:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:40",
           "end": "17:20"
          },
          {
           "label": "4회차",
           "start": "20:05",
           "end": "21:40"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4744",
         "driver": "김수원",
         "t1": "16:00~17:40",
         "t2": "20:20~21:55",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:00",
           "end": "17:40"
          },
          {
           "label": "4회차",
           "start": "20:20",
           "end": "21:55"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4726",
         "driver": "문건우",
         "t1": "16:20~18:00",
         "t2": "20:40~22:15",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:20",
           "end": "18:00"
          },
          {
           "label": "4회차",
           "start": "20:40",
           "end": "22:15"
          }
         ]
        },
        {
         "seq": "09",
         "car": "4759",
         "driver": "고효식",
         "t1": "16:40~18:20",
         "t2": "21:00~22:30",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:40",
           "end": "18:20"
          },
          {
           "label": "4회차",
           "start": "21:00",
           "end": "22:30"
          }
         ]
        },
        {
         "seq": "10",
         "car": "4742",
         "driver": "최석호",
         "t1": "17:00~18:40",
         "t2": "21:20~22:50",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:00",
           "end": "18:40"
          },
          {
           "label": "4회차",
           "start": "21:20",
           "end": "22:50"
          }
         ]
        },
        {
         "seq": "11",
         "car": "1677",
         "driver": "이창근",
         "t1": "17:20~19:00",
         "t2": "21:40~23:10",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:20",
           "end": "19:00"
          },
          {
           "label": "4회차",
           "start": "21:40",
           "end": "23:10"
          }
         ]
        },
        {
         "seq": "12",
         "car": "4743",
         "driver": "한승연",
         "t1": "17:40~19:20",
         "t2": "22:00~23:25",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "17:40",
           "end": "19:20"
          },
          {
           "label": "4회차",
           "start": "22:00",
           "end": "23:25"
          }
         ]
        },
        {
         "seq": "13",
         "car": "4732",
         "driver": "김현",
         "t1": "18:00~19:40",
         "t2": "22:20~23:45",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "18:00",
           "end": "19:40"
          },
          {
           "label": "4회차",
           "start": "22:20",
           "end": "23:45"
          }
         ]
        },
        {
         "seq": "14",
         "car": "1694",
         "driver": "추성호",
         "t1": "18:15~19:55",
         "t2": "22:40~24:05",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "18:15",
           "end": "19:55"
          },
          {
           "label": "4회차",
           "start": "22:40",
           "end": "24:05"
          }
         ]
        },
        {
         "seq": "15",
         "car": "4718",
         "driver": "손혜연",
         "t1": "18:30~20:10",
         "t2": "23:00~24:30",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "18:30",
           "end": "20:10"
          },
          {
           "label": "4회차",
           "start": "23:00",
           "end": "24:30"
          }
         ]
        }
       ]
      }
     }
    },
    "1500번": {
     "route": "1500번",
     "reserve": "4577호",
     "offDuty": [
      "박세영",
      "신대환",
      "윤병우",
      "옥현우",
      "김재우",
      "이광희",
      "구재훈",
      "백승련",
      "김남수"
     ],
     "notes": [],
     "shifts": {
      "오전": {
       "tripLabels": [
        "1회차",
        "2회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4575",
         "driver": "정연수",
         "t1": "05:00~06:10",
         "t2": "08:25~09:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:00",
           "end": "06:10"
          },
          {
           "label": "2회차",
           "start": "08:25",
           "end": "09:50"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4558",
         "driver": "박희형",
         "t1": "05:15~06:30",
         "t2": "08:40~10:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:15",
           "end": "06:30"
          },
          {
           "label": "2회차",
           "start": "08:40",
           "end": "10:05"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4709",
         "driver": "조병배",
         "t1": "05:35~06:55",
         "t2": "08:55~10:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:35",
           "end": "06:55"
          },
          {
           "label": "2회차",
           "start": "08:55",
           "end": "10:20"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4518",
         "driver": "신범준",
         "t1": "05:50~07:15",
         "t2": "09:10~10:35",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "05:50",
           "end": "07:15"
          },
          {
           "label": "2회차",
           "start": "09:10",
           "end": "10:35"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4517",
         "driver": "차익민",
         "t1": "06:00",
         "t2": "09:25~10:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:00",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "09:25",
           "end": "10:50"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4614",
         "driver": "박동환",
         "t1": "06:10",
         "t2": "09:40~11:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:10",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "09:40",
           "end": "11:05"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4708",
         "driver": "정영석",
         "t1": "06:20",
         "t2": "09:55~11:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:20",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "09:55",
           "end": "11:20"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4565",
         "driver": "이현우",
         "t1": "06:30",
         "t2": "10:10~11:35",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:30",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "10:10",
           "end": "11:35"
          }
         ]
        },
        {
         "seq": "09",
         "car": "1674",
         "driver": "김효철",
         "t1": "06:40",
         "t2": "10:25~11:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:40",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "10:25",
           "end": "11:50"
          }
         ]
        },
        {
         "seq": "10",
         "car": "1673",
         "driver": "강대철",
         "t1": "06:50",
         "t2": "10:40~12:05",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "06:50",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "10:40",
           "end": "12:05"
          }
         ]
        },
        {
         "seq": "11",
         "car": "4586",
         "driver": "김지현",
         "t1": "07:05",
         "t2": "11:00~12:20",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:05",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "11:00",
           "end": "12:20"
          }
         ]
        },
        {
         "seq": "12",
         "car": "4570",
         "driver": "박준혁",
         "t1": "07:20",
         "t2": "11:20~12:40",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:20",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "11:20",
           "end": "12:40"
          }
         ]
        },
        {
         "seq": "13",
         "car": "4599",
         "driver": "이창원",
         "t1": "07:35",
         "t2": "11:40~13:00",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:35",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "11:40",
           "end": "13:00"
          }
         ]
        },
        {
         "seq": "14",
         "car": "4540",
         "driver": "김석주",
         "t1": "07:50",
         "t2": "12:05~13:25",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "07:50",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "12:05",
           "end": "13:25"
          }
         ]
        },
        {
         "seq": "15",
         "car": "4576",
         "driver": "이일석",
         "t1": "08:10",
         "t2": "12:30~13:50",
         "t3": "",
         "trips": [
          {
           "label": "1회차",
           "start": "08:10",
           "end": ""
          },
          {
           "label": "2회차",
           "start": "12:30",
           "end": "13:50"
          }
         ]
        }
       ]
      },
      "오후": {
       "tripLabels": [
        "3회차",
        "4회차",
        "5회차"
       ],
       "rows": [
        {
         "seq": "01",
         "car": "4575",
         "driver": "최명배",
         "t1": "13:00~14:20",
         "t2": "17:00~18:25",
         "t3": "20:55~22:10",
         "trips": [
          {
           "label": "3회차",
           "start": "13:00",
           "end": "14:20"
          },
          {
           "label": "4회차",
           "start": "17:00",
           "end": "18:25"
          },
          {
           "label": "5회차",
           "start": "20:55",
           "end": "22:10"
          }
         ]
        },
        {
         "seq": "02",
         "car": "4558",
         "driver": "김희화",
         "t1": "13:25~14:45",
         "t2": "17:15~18:40",
         "t3": "21:10~22:25",
         "trips": [
          {
           "label": "3회차",
           "start": "13:25",
           "end": "14:45"
          },
          {
           "label": "4회차",
           "start": "17:15",
           "end": "18:40"
          },
          {
           "label": "5회차",
           "start": "21:10",
           "end": "22:25"
          }
         ]
        },
        {
         "seq": "03",
         "car": "4709",
         "driver": "문명열",
         "t1": "13:50~15:10",
         "t2": "17:30~18:55",
         "t3": "21:25~22:40",
         "trips": [
          {
           "label": "3회차",
           "start": "13:50",
           "end": "15:10"
          },
          {
           "label": "4회차",
           "start": "17:30",
           "end": "18:55"
          },
          {
           "label": "5회차",
           "start": "21:25",
           "end": "22:40"
          }
         ]
        },
        {
         "seq": "04",
         "car": "4518",
         "driver": "구태준",
         "t1": "14:10~15:30",
         "t2": "17:45~19:10",
         "t3": "21:40~22:55",
         "trips": [
          {
           "label": "3회차",
           "start": "14:10",
           "end": "15:30"
          },
          {
           "label": "4회차",
           "start": "17:45",
           "end": "19:10"
          },
          {
           "label": "5회차",
           "start": "21:40",
           "end": "22:55"
          }
         ]
        },
        {
         "seq": "05",
         "car": "4517",
         "driver": "정진용",
         "t1": "14:25~15:50",
         "t2": "18:00~19:25",
         "t3": "22:05~23:15",
         "trips": [
          {
           "label": "3회차",
           "start": "14:25",
           "end": "15:50"
          },
          {
           "label": "4회차",
           "start": "18:00",
           "end": "19:25"
          },
          {
           "label": "5회차",
           "start": "22:05",
           "end": "23:15"
          }
         ]
        },
        {
         "seq": "06",
         "car": "4614",
         "driver": "이수동",
         "t1": "14:40~16:05",
         "t2": "18:15~19:40",
         "t3": "22:30~23:40",
         "trips": [
          {
           "label": "3회차",
           "start": "14:40",
           "end": "16:05"
          },
          {
           "label": "4회차",
           "start": "18:15",
           "end": "19:40"
          },
          {
           "label": "5회차",
           "start": "22:30",
           "end": "23:40"
          }
         ]
        },
        {
         "seq": "07",
         "car": "4708",
         "driver": "이지윤",
         "t1": "14:55~16:20",
         "t2": "18:30~19:55",
         "t3": "22:55~24:05",
         "trips": [
          {
           "label": "3회차",
           "start": "14:55",
           "end": "16:20"
          },
          {
           "label": "4회차",
           "start": "18:30",
           "end": "19:55"
          },
          {
           "label": "5회차",
           "start": "22:55",
           "end": "24:05"
          }
         ]
        },
        {
         "seq": "08",
         "car": "4565",
         "driver": "김형수",
         "t1": "15:10~16:35",
         "t2": "18:50~20:10",
         "t3": "23:20~24:30",
         "trips": [
          {
           "label": "3회차",
           "start": "15:10",
           "end": "16:35"
          },
          {
           "label": "4회차",
           "start": "18:50",
           "end": "20:10"
          },
          {
           "label": "5회차",
           "start": "23:20",
           "end": "24:30"
          }
         ]
        },
        {
         "seq": "09",
         "car": "1674",
         "driver": "박영하",
         "t1": "15:25~16:50",
         "t2": "19:10~20:25",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:25",
           "end": "16:50"
          },
          {
           "label": "4회차",
           "start": "19:10",
           "end": "20:25"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "10",
         "car": "1673",
         "driver": "박희철",
         "t1": "15:40~17:05",
         "t2": "19:25~20:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:40",
           "end": "17:05"
          },
          {
           "label": "4회차",
           "start": "19:25",
           "end": "20:40"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "11",
         "car": "4586",
         "driver": "이종운",
         "t1": "15:55~17:20",
         "t2": "19:40~20:55",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "15:55",
           "end": "17:20"
          },
          {
           "label": "4회차",
           "start": "19:40",
           "end": "20:55"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "12",
         "car": "4570",
         "driver": "박은영",
         "t1": "16:10~17:35",
         "t2": "19:55~21:10",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:10",
           "end": "17:35"
          },
          {
           "label": "4회차",
           "start": "19:55",
           "end": "21:10"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "13",
         "car": "4599",
         "driver": "최현호",
         "t1": "16:25~17:50",
         "t2": "20:10~21:25",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:25",
           "end": "17:50"
          },
          {
           "label": "4회차",
           "start": "20:10",
           "end": "21:25"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "14",
         "car": "4540",
         "driver": "박철희",
         "t1": "16:35~18:00",
         "t2": "20:25~21:40",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:35",
           "end": "18:00"
          },
          {
           "label": "4회차",
           "start": "20:25",
           "end": "21:40"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        },
        {
         "seq": "15",
         "car": "4576",
         "driver": "정재현",
         "t1": "16:45~18:10",
         "t2": "20:40~21:55",
         "t3": "",
         "trips": [
          {
           "label": "3회차",
           "start": "16:45",
           "end": "18:10"
          },
          {
           "label": "4회차",
           "start": "20:40",
           "end": "21:55"
          },
          {
           "label": "5회차",
           "start": "",
           "end": ""
          }
         ]
        }
       ]
      }
     }
    }
   }
  }
 ],
 "byDate": {
  "2026-12-29": [
   {
    "route": "9500번",
    "order": "01",
    "driver": "김현",
    "car": "4566호",
    "shift": "오전",
    "time": "05:00~11:30"
   },
   {
    "route": "9500번",
    "order": "02",
    "driver": "이수용",
    "car": "4603호",
    "shift": "오전",
    "time": "05:10~11:50"
   },
   {
    "route": "9500번",
    "order": "03",
    "driver": "이수동",
    "car": "4516호",
    "shift": "오전",
    "time": "05:30~12:10"
   },
   {
    "route": "9500번",
    "order": "04",
    "driver": "한수홍",
    "car": "4574호",
    "shift": "오전",
    "time": "05:50~12:30"
   },
   {
    "route": "9500번",
    "order": "05",
    "driver": "고해창",
    "car": "4591호",
    "shift": "오전",
    "time": "06:10~12:50"
   },
   {
    "route": "9500번",
    "order": "06",
    "driver": "석성근",
    "car": "4585호",
    "shift": "오전",
    "time": "06:30~13:20"
   },
   {
    "route": "9500번",
    "order": "07",
    "driver": "강신원",
    "car": "4559호",
    "shift": "오전",
    "time": "06:50~13:55"
   },
   {
    "route": "9500번",
    "order": "08",
    "driver": "정기만",
    "car": "4707호",
    "shift": "오전",
    "time": "07:10~09:30"
   },
   {
    "route": "9500번",
    "order": "09",
    "driver": "오경화",
    "car": "4590호",
    "shift": "오전",
    "time": "07:30~09:50"
   },
   {
    "route": "9500번",
    "order": "10",
    "driver": "이세주",
    "car": "4721호",
    "shift": "오전",
    "time": "07:50~10:10"
   },
   {
    "route": "9500번",
    "order": "11",
    "driver": "유희도",
    "car": "4541호",
    "shift": "오전",
    "time": "08:10~10:30"
   },
   {
    "route": "9500번",
    "order": "12",
    "driver": "최영현",
    "car": "4602호",
    "shift": "오전",
    "time": "08:30~10:50"
   },
   {
    "route": "9500번",
    "order": "13",
    "driver": "신윤환",
    "car": "4536호",
    "shift": "오전",
    "time": "08:50~11:10"
   },
   {
    "route": "9500번",
    "order": "01",
    "driver": "박동환",
    "car": "4566호",
    "shift": "오후",
    "time": "15:30~22:30"
   },
   {
    "route": "9500번",
    "order": "02",
    "driver": "배정민",
    "car": "4603호",
    "shift": "오후",
    "time": "15:50~22:50"
   },
   {
    "route": "9500번",
    "order": "03",
    "driver": "최준영",
    "car": "4516호",
    "shift": "오후",
    "time": "16:10~23:10"
   },
   {
    "route": "9500번",
    "order": "04",
    "driver": "김기세",
    "car": "4574호",
    "shift": "오후",
    "time": "16:30~23:30"
   },
   {
    "route": "9500번",
    "order": "05",
    "driver": "김성화",
    "car": "4591호",
    "shift": "오후",
    "time": "16:50~23:50"
   },
   {
    "route": "9500번",
    "order": "06",
    "driver": "권현태",
    "car": "4585호",
    "shift": "오후",
    "time": "17:10~24:10"
   },
   {
    "route": "9500번",
    "order": "07",
    "driver": "허원",
    "car": "4559호",
    "shift": "오후",
    "time": "18:00~24:30"
   },
   {
    "route": "9500번",
    "order": "08",
    "driver": "신원호",
    "car": "4707호",
    "shift": "오후",
    "time": "12:30~20:00"
   },
   {
    "route": "9500번",
    "order": "09",
    "driver": "이성은",
    "car": "4590호",
    "shift": "오후",
    "time": "13:10~20:50"
   },
   {
    "route": "9500번",
    "order": "10",
    "driver": "김종식",
    "car": "4721호",
    "shift": "오후",
    "time": "13:45~21:10"
   },
   {
    "route": "9500번",
    "order": "11",
    "driver": "오현준",
    "car": "4541호",
    "shift": "오후",
    "time": "14:20~21:30"
   },
   {
    "route": "9500번",
    "order": "12",
    "driver": "김대행",
    "car": "4602호",
    "shift": "오후",
    "time": "14:45~21:50"
   },
   {
    "route": "9500번",
    "order": "13",
    "driver": "정진승",
    "car": "4536호",
    "shift": "오후",
    "time": "15:10~22:10"
   },
   {
    "route": "1000번",
    "order": "01",
    "driver": "임병수",
    "car": "4548호",
    "shift": "오전",
    "time": "05:00~10:25"
   },
   {
    "route": "1000번",
    "order": "02",
    "driver": "김운",
    "car": "1439호",
    "shift": "오전",
    "time": "05:20~10:45"
   },
   {
    "route": "1000번",
    "order": "03",
    "driver": "유선태",
    "car": "4515호",
    "shift": "오전",
    "time": "05:40~11:05"
   },
   {
    "route": "1000번",
    "order": "04",
    "driver": "한상천",
    "car": "4589호",
    "shift": "오전",
    "time": "05:55~11:25"
   },
   {
    "route": "1000번",
    "order": "05",
    "driver": "임성호",
    "car": "4784호",
    "shift": "오전",
    "time": "06:10~11:40"
   },
   {
    "route": "1000번",
    "order": "06",
    "driver": "주정호",
    "car": "4587호",
    "shift": "오전",
    "time": "06:25~12:00"
   },
   {
    "route": "1000번",
    "order": "07",
    "driver": "한영익",
    "car": "4609호",
    "shift": "오전",
    "time": "06:45~12:15"
   },
   {
    "route": "1000번",
    "order": "08",
    "driver": "유정호",
    "car": "4569호",
    "shift": "오전",
    "time": "07:05~12:30"
   },
   {
    "route": "1000번",
    "order": "09",
    "driver": "이정제",
    "car": "4527호",
    "shift": "오전",
    "time": "07:25~12:45"
   },
   {
    "route": "1000번",
    "order": "10",
    "driver": "구태준",
    "car": "4579호",
    "shift": "오전",
    "time": "07:40~13:05"
   },
   {
    "route": "1000번",
    "order": "11",
    "driver": "이영인",
    "car": "4502호",
    "shift": "오전",
    "time": "07:55~13:25"
   },
   {
    "route": "1000번",
    "order": "12",
    "driver": "고지한",
    "car": "4578호",
    "shift": "오전",
    "time": "08:10~13:45"
   },
   {
    "route": "1000번",
    "order": "13",
    "driver": "박철성",
    "car": "4595호",
    "shift": "오전",
    "time": "08:25~14:05"
   },
   {
    "route": "1000번",
    "order": "14",
    "driver": "최요셉",
    "car": "4601호",
    "shift": "오전",
    "time": "08:40~14:25"
   },
   {
    "route": "1000번",
    "order": "01",
    "driver": "박기현",
    "car": "4548호",
    "shift": "오후",
    "time": "13:30~22:50"
   },
   {
    "route": "1000번",
    "order": "02",
    "driver": "김태훈",
    "car": "1439호",
    "shift": "오후",
    "time": "13:50~23:05"
   },
   {
    "route": "1000번",
    "order": "03",
    "driver": "이흥희",
    "car": "4515호",
    "shift": "오후",
    "time": "14:10~23:20"
   },
   {
    "route": "1000번",
    "order": "04",
    "driver": "정상오",
    "car": "4589호",
    "shift": "오후",
    "time": "14:30~23:35"
   },
   {
    "route": "1000번",
    "order": "05",
    "driver": "강신천",
    "car": "4784호",
    "shift": "오후",
    "time": "14:50~23:50"
   },
   {
    "route": "1000번",
    "order": "06",
    "driver": "신채완",
    "car": "4587호",
    "shift": "오후",
    "time": "15:10~24:10"
   },
   {
    "route": "1000번",
    "order": "07",
    "driver": "김우섭",
    "car": "4609호",
    "shift": "오후",
    "time": "15:30~24:30"
   },
   {
    "route": "1000번",
    "order": "08",
    "driver": "이상호",
    "car": "4569호",
    "shift": "오후",
    "time": "15:50~21:05"
   },
   {
    "route": "1000번",
    "order": "09",
    "driver": "김교일",
    "car": "4527호",
    "shift": "오후",
    "time": "16:10~21:20"
   },
   {
    "route": "1000번",
    "order": "10",
    "driver": "김봉석",
    "car": "4579호",
    "shift": "오후",
    "time": "16:25~21:35"
   },
   {
    "route": "1000번",
    "order": "11",
    "driver": "김현태",
    "car": "4502호",
    "shift": "오후",
    "time": "16:40~21:50"
   },
   {
    "route": "1000번",
    "order": "12",
    "driver": "심서준",
    "car": "4578호",
    "shift": "오후",
    "time": "16:55~22:05"
   },
   {
    "route": "1000번",
    "order": "13",
    "driver": "이광헌",
    "car": "4595호",
    "shift": "오후",
    "time": "17:10~22:20"
   },
   {
    "route": "1000번",
    "order": "14",
    "driver": "윤경상",
    "car": "4601호",
    "shift": "오후",
    "time": "17:25~22:35"
   },
   {
    "route": "1400번",
    "order": "01",
    "driver": "이시행",
    "car": "4742호",
    "shift": "오전",
    "time": "05:00~10:30"
   },
   {
    "route": "1400번",
    "order": "02",
    "driver": "배주영",
    "car": "1677호",
    "shift": "오전",
    "time": "05:15~10:50"
   },
   {
    "route": "1400번",
    "order": "03",
    "driver": "한승연",
    "car": "4743호",
    "shift": "오전",
    "time": "05:30~11:10"
   },
   {
    "route": "1400번",
    "order": "04",
    "driver": "이건희",
    "car": "4732호",
    "shift": "오전",
    "time": "05:45~11:30"
   },
   {
    "route": "1400번",
    "order": "05",
    "driver": "이용석",
    "car": "1694호",
    "shift": "오전",
    "time": "06:00~11:50"
   },
   {
    "route": "1400번",
    "order": "06",
    "driver": "추성호",
    "car": "4718호",
    "shift": "오전",
    "time": "06:15~12:10"
   },
   {
    "route": "1400번",
    "order": "07",
    "driver": "김영기",
    "car": "4719호",
    "shift": "오전",
    "time": "06:30~12:30"
   },
   {
    "route": "1400번",
    "order": "08",
    "driver": "김제학",
    "car": "4758호",
    "shift": "오전",
    "time": "06:45~12:50"
   },
   {
    "route": "1400번",
    "order": "09",
    "driver": "유송현",
    "car": "4740호",
    "shift": "오전",
    "time": "07:00~13:10"
   },
   {
    "route": "1400번",
    "order": "10",
    "driver": "이세훈",
    "car": "4547호",
    "shift": "오전",
    "time": "07:15~13:30"
   },
   {
    "route": "1400번",
    "order": "11",
    "driver": "박수성",
    "car": "4738호",
    "shift": "오전",
    "time": "07:30~13:50"
   },
   {
    "route": "1400번",
    "order": "12",
    "driver": "조한규",
    "car": "4561호",
    "shift": "오전",
    "time": "07:45~14:10"
   },
   {
    "route": "1400번",
    "order": "13",
    "driver": "강부근",
    "car": "4744호",
    "shift": "오전",
    "time": "08:00~14:30"
   },
   {
    "route": "1400번",
    "order": "14",
    "driver": "한흥석",
    "car": "4726호",
    "shift": "오전",
    "time": "08:15~14:50"
   },
   {
    "route": "1400번",
    "order": "15",
    "driver": "김영석",
    "car": "4759호",
    "shift": "오전",
    "time": "08:30~15:10"
   },
   {
    "route": "1400번",
    "order": "01",
    "driver": "최석호",
    "car": "4742호",
    "shift": "오후",
    "time": "14:00~20:25"
   },
   {
    "route": "1400번",
    "order": "02",
    "driver": "주득균",
    "car": "1677호",
    "shift": "오후",
    "time": "14:20~20:40"
   },
   {
    "route": "1400번",
    "order": "03",
    "driver": "조용길",
    "car": "4743호",
    "shift": "오후",
    "time": "14:40~20:55"
   },
   {
    "route": "1400번",
    "order": "04",
    "driver": "이우관",
    "car": "4732호",
    "shift": "오후",
    "time": "15:00~21:10"
   },
   {
    "route": "1400번",
    "order": "05",
    "driver": "김대환",
    "car": "1694호",
    "shift": "오후",
    "time": "15:20~21:25"
   },
   {
    "route": "1400번",
    "order": "06",
    "driver": "임경환",
    "car": "4718호",
    "shift": "오후",
    "time": "15:40~21:40"
   },
   {
    "route": "1400번",
    "order": "07",
    "driver": "김필균",
    "car": "4719호",
    "shift": "오후",
    "time": "16:00~21:55"
   },
   {
    "route": "1400번",
    "order": "08",
    "driver": "박태민",
    "car": "4758호",
    "shift": "오후",
    "time": "16:20~22:15"
   },
   {
    "route": "1400번",
    "order": "09",
    "driver": "홍순헌",
    "car": "4740호",
    "shift": "오후",
    "time": "16:40~22:30"
   },
   {
    "route": "1400번",
    "order": "10",
    "driver": "우기종",
    "car": "4547호",
    "shift": "오후",
    "time": "17:00~22:50"
   },
   {
    "route": "1400번",
    "order": "11",
    "driver": "이후기",
    "car": "4738호",
    "shift": "오후",
    "time": "17:20~23:10"
   },
   {
    "route": "1400번",
    "order": "12",
    "driver": "우근제",
    "car": "4561호",
    "shift": "오후",
    "time": "17:40~23:25"
   },
   {
    "route": "1400번",
    "order": "13",
    "driver": "김수원",
    "car": "4744호",
    "shift": "오후",
    "time": "18:00~23:45"
   },
   {
    "route": "1400번",
    "order": "14",
    "driver": "고효식",
    "car": "4726호",
    "shift": "오후",
    "time": "18:15~24:05"
   },
   {
    "route": "1400번",
    "order": "15",
    "driver": "이남희",
    "car": "4759호",
    "shift": "오후",
    "time": "18:30~24:30"
   },
   {
    "route": "1500번",
    "order": "01",
    "driver": "박희철",
    "car": "1673호",
    "shift": "오전",
    "time": "05:00~09:50"
   },
   {
    "route": "1500번",
    "order": "02",
    "driver": "김성태",
    "car": "4586호",
    "shift": "오전",
    "time": "05:15~10:05"
   },
   {
    "route": "1500번",
    "order": "03",
    "driver": "박준혁",
    "car": "4570호",
    "shift": "오전",
    "time": "05:35~10:20"
   },
   {
    "route": "1500번",
    "order": "04",
    "driver": "이일석",
    "car": "4599호",
    "shift": "오전",
    "time": "05:50~10:35"
   },
   {
    "route": "1500번",
    "order": "05",
    "driver": "김석주",
    "car": "4540호",
    "shift": "오전",
    "time": "06:00~10:50"
   },
   {
    "route": "1500번",
    "order": "06",
    "driver": "윤병우",
    "car": "4576호",
    "shift": "오전",
    "time": "06:10~11:05"
   },
   {
    "route": "1500번",
    "order": "07",
    "driver": "최명배",
    "car": "4575호",
    "shift": "오전",
    "time": "06:20~11:20"
   },
   {
    "route": "1500번",
    "order": "08",
    "driver": "박영하",
    "car": "4558호",
    "shift": "오전",
    "time": "06:30~11:35"
   },
   {
    "route": "1500번",
    "order": "09",
    "driver": "조병배",
    "car": "4709호",
    "shift": "오전",
    "time": "06:40~11:50"
   },
   {
    "route": "1500번",
    "order": "10",
    "driver": "김남수",
    "car": "4518호",
    "shift": "오전",
    "time": "06:50~12:05"
   },
   {
    "route": "1500번",
    "order": "11",
    "driver": "정진용",
    "car": "4517호",
    "shift": "오전",
    "time": "07:05~12:20"
   },
   {
    "route": "1500번",
    "order": "12",
    "driver": "이광희",
    "car": "4614호",
    "shift": "오전",
    "time": "07:20~12:40"
   },
   {
    "route": "1500번",
    "order": "13",
    "driver": "정재현",
    "car": "4708호",
    "shift": "오전",
    "time": "07:35~13:00"
   },
   {
    "route": "1500번",
    "order": "14",
    "driver": "이현우",
    "car": "4565호",
    "shift": "오전",
    "time": "07:50~13:25"
   },
   {
    "route": "1500번",
    "order": "15",
    "driver": "구재훈",
    "car": "1674호",
    "shift": "오전",
    "time": "08:10~13:50"
   },
   {
    "route": "1500번",
    "order": "01",
    "driver": "강대철",
    "car": "1673호",
    "shift": "오후",
    "time": "13:00~22:10"
   },
   {
    "route": "1500번",
    "order": "02",
    "driver": "조현수",
    "car": "4586호",
    "shift": "오후",
    "time": "13:25~22:25"
   },
   {
    "route": "1500번",
    "order": "03",
    "driver": "박은영",
    "car": "4570호",
    "shift": "오후",
    "time": "13:50~22:40"
   },
   {
    "route": "1500번",
    "order": "04",
    "driver": "신범준",
    "car": "4599호",
    "shift": "오후",
    "time": "14:10~22:55"
   },
   {
    "route": "1500번",
    "order": "05",
    "driver": "박철희",
    "car": "4540호",
    "shift": "오후",
    "time": "14:25~23:15"
   },
   {
    "route": "1500번",
    "order": "06",
    "driver": "신대환",
    "car": "4576호",
    "shift": "오후",
    "time": "14:40~23:40"
   },
   {
    "route": "1500번",
    "order": "07",
    "driver": "정연수",
    "car": "4575호",
    "shift": "오후",
    "time": "14:55~24:05"
   },
   {
    "route": "1500번",
    "order": "08",
    "driver": "김효철",
    "car": "4558호",
    "shift": "오후",
    "time": "15:10~24:30"
   },
   {
    "route": "1500번",
    "order": "09",
    "driver": "문명열",
    "car": "4709호",
    "shift": "오후",
    "time": "15:25~20:25"
   },
   {
    "route": "1500번",
    "order": "10",
    "driver": "옥현우",
    "car": "4518호",
    "shift": "오후",
    "time": "15:40~20:40"
   },
   {
    "route": "1500번",
    "order": "11",
    "driver": "차익민",
    "car": "4517호",
    "shift": "오후",
    "time": "15:55~20:55"
   },
   {
    "route": "1500번",
    "order": "12",
    "driver": "김재우",
    "car": "4614호",
    "shift": "오후",
    "time": "16:10~21:10"
   },
   {
    "route": "1500번",
    "order": "13",
    "driver": "김병훈",
    "car": "4708호",
    "shift": "오후",
    "time": "16:25~21:25"
   },
   {
    "route": "1500번",
    "order": "14",
    "driver": "김형수",
    "car": "4565호",
    "shift": "오후",
    "time": "16:35~21:40"
   },
   {
    "route": "1500번",
    "order": "15",
    "driver": "백승련",
    "car": "1674호",
    "shift": "오후",
    "time": "16:45~21:55"
   }
  ],
  "2026-12-30": [
   {
    "route": "9500번",
    "order": "01",
    "driver": "이수동",
    "car": "4591호",
    "shift": "오전",
    "time": "05:00~11:30"
   },
   {
    "route": "9500번",
    "order": "02",
    "driver": "석성근",
    "car": "4585호",
    "shift": "오전",
    "time": "05:10~11:50"
   },
   {
    "route": "9500번",
    "order": "03",
    "driver": "송준석",
    "car": "4559호",
    "shift": "오전",
    "time": "05:30~12:10"
   },
   {
    "route": "9500번",
    "order": "04",
    "driver": "이세주",
    "car": "4707호",
    "shift": "오전",
    "time": "05:50~12:30"
   },
   {
    "route": "9500번",
    "order": "05",
    "driver": "오경화",
    "car": "4590호",
    "shift": "오전",
    "time": "06:10~12:50"
   },
   {
    "route": "9500번",
    "order": "06",
    "driver": "김제학",
    "car": "4721호",
    "shift": "오전",
    "time": "06:30~13:20"
   },
   {
    "route": "9500번",
    "order": "07",
    "driver": "최현호",
    "car": "4541호",
    "shift": "오전",
    "time": "06:50~13:55"
   },
   {
    "route": "9500번",
    "order": "08",
    "driver": "최영현",
    "car": "4602호",
    "shift": "오전",
    "time": "07:10~09:30"
   },
   {
    "route": "9500번",
    "order": "09",
    "driver": "신윤환",
    "car": "4536호",
    "shift": "오전",
    "time": "07:30~09:50"
   },
   {
    "route": "9500번",
    "order": "10",
    "driver": "박국관",
    "car": "4566호",
    "shift": "오전",
    "time": "07:50~10:10"
   },
   {
    "route": "9500번",
    "order": "11",
    "driver": "이수용",
    "car": "4603호",
    "shift": "오전",
    "time": "08:10~10:30"
   },
   {
    "route": "9500번",
    "order": "12",
    "driver": "강신원",
    "car": "4516호",
    "shift": "오전",
    "time": "08:30~10:50"
   },
   {
    "route": "9500번",
    "order": "13",
    "driver": "김승범",
    "car": "4574호",
    "shift": "오전",
    "time": "08:50~11:10"
   },
   {
    "route": "9500번",
    "order": "01",
    "driver": "신범준",
    "car": "4591호",
    "shift": "오후",
    "time": "15:30~22:30"
   },
   {
    "route": "9500번",
    "order": "02",
    "driver": "권현태",
    "car": "4585호",
    "shift": "오후",
    "time": "15:50~22:50"
   },
   {
    "route": "9500번",
    "order": "03",
    "driver": "전진호",
    "car": "4559호",
    "shift": "오후",
    "time": "16:10~23:10"
   },
   {
    "route": "9500번",
    "order": "04",
    "driver": "조현수",
    "car": "4707호",
    "shift": "오후",
    "time": "16:30~23:30"
   },
   {
    "route": "9500번",
    "order": "05",
    "driver": "이성은",
    "car": "4590호",
    "shift": "오후",
    "time": "16:50~23:50"
   },
   {
    "route": "9500번",
    "order": "06",
    "driver": "김석봉",
    "car": "4721호",
    "shift": "오후",
    "time": "17:10~24:10"
   },
   {
    "route": "9500번",
    "order": "07",
    "driver": "이철범",
    "car": "4541호",
    "shift": "오후",
    "time": "18:00~24:30"
   },
   {
    "route": "9500번",
    "order": "08",
    "driver": "김대행",
    "car": "4602호",
    "shift": "오후",
    "time": "12:30~20:00"
   },
   {
    "route": "9500번",
    "order": "09",
    "driver": "정진승",
    "car": "4536호",
    "shift": "오후",
    "time": "13:10~20:50"
   },
   {
    "route": "9500번",
    "order": "10",
    "driver": "김철",
    "car": "4566호",
    "shift": "오후",
    "time": "13:45~21:10"
   },
   {
    "route": "9500번",
    "order": "11",
    "driver": "배정민",
    "car": "4603호",
    "shift": "오후",
    "time": "14:20~21:30"
   },
   {
    "route": "9500번",
    "order": "12",
    "driver": "최준영",
    "car": "4516호",
    "shift": "오후",
    "time": "14:45~21:50"
   },
   {
    "route": "9500번",
    "order": "13",
    "driver": "최남규",
    "car": "4574호",
    "shift": "오후",
    "time": "15:10~22:10"
   },
   {
    "route": "1000번",
    "order": "01",
    "driver": "김준영",
    "car": "4579호",
    "shift": "오전",
    "time": "05:00~10:25"
   },
   {
    "route": "1000번",
    "order": "02",
    "driver": "주정호",
    "car": "4502호",
    "shift": "오전",
    "time": "05:20~10:45"
   },
   {
    "route": "1000번",
    "order": "03",
    "driver": "고지한",
    "car": "4578호",
    "shift": "오전",
    "time": "05:40~11:05"
   },
   {
    "route": "1000번",
    "order": "04",
    "driver": "박철성",
    "car": "4595호",
    "shift": "오전",
    "time": "05:55~11:25"
   },
   {
    "route": "1000번",
    "order": "05",
    "driver": "최요셉",
    "car": "4601호",
    "shift": "오전",
    "time": "06:10~11:40"
   },
   {
    "route": "1000번",
    "order": "06",
    "driver": "임병수",
    "car": "4548호",
    "shift": "오전",
    "time": "06:25~12:00"
   },
   {
    "route": "1000번",
    "order": "07",
    "driver": "김덕권",
    "car": "1439호",
    "shift": "오전",
    "time": "06:45~12:15"
   },
   {
    "route": "1000번",
    "order": "08",
    "driver": "김성태",
    "car": "4515호",
    "shift": "오전",
    "time": "07:05~12:30"
   },
   {
    "route": "1000번",
    "order": "09",
    "driver": "한상천",
    "car": "4589호",
    "shift": "오전",
    "time": "07:25~12:45"
   },
   {
    "route": "1000번",
    "order": "10",
    "driver": "임성호",
    "car": "4784호",
    "shift": "오전",
    "time": "07:40~13:05"
   },
   {
    "route": "1000번",
    "order": "11",
    "driver": "유영옥",
    "car": "4587호",
    "shift": "오전",
    "time": "07:55~13:25"
   },
   {
    "route": "1000번",
    "order": "12",
    "driver": "이영호",
    "car": "4609호",
    "shift": "오전",
    "time": "08:10~13:45"
   },
   {
    "route": "1000번",
    "order": "13",
    "driver": "유정호",
    "car": "4569호",
    "shift": "오전",
    "time": "08:25~14:05"
   },
   {
    "route": "1000번",
    "order": "14",
    "driver": "이정제",
    "car": "4527호",
    "shift": "오전",
    "time": "08:40~14:25"
   },
   {
    "route": "1000번",
    "order": "01",
    "driver": "최재의",
    "car": "4579호",
    "shift": "오후",
    "time": "13:30~22:50"
   },
   {
    "route": "1000번",
    "order": "02",
    "driver": "임경환",
    "car": "4502호",
    "shift": "오후",
    "time": "13:50~23:05"
   },
   {
    "route": "1000번",
    "order": "03",
    "driver": "김봉석",
    "car": "4578호",
    "shift": "오후",
    "time": "14:10~23:20"
   },
   {
    "route": "1000번",
    "order": "04",
    "driver": "이광헌",
    "car": "4595호",
    "shift": "오후",
    "time": "14:30~23:35"
   },
   {
    "route": "1000번",
    "order": "05",
    "driver": "윤경상",
    "car": "4601호",
    "shift": "오후",
    "time": "14:50~23:50"
   },
   {
    "route": "1000번",
    "order": "06",
    "driver": "박기현",
    "car": "4548호",
    "shift": "오후",
    "time": "15:10~24:10"
   },
   {
    "route": "1000번",
    "order": "07",
    "driver": "이창수",
    "car": "1439호",
    "shift": "오후",
    "time": "15:30~24:30"
   },
   {
    "route": "1000번",
    "order": "08",
    "driver": "김태훈",
    "car": "4515호",
    "shift": "오후",
    "time": "15:50~21:05"
   },
   {
    "route": "1000번",
    "order": "09",
    "driver": "정상오",
    "car": "4589호",
    "shift": "오후",
    "time": "16:10~21:20"
   },
   {
    "route": "1000번",
    "order": "10",
    "driver": "강신천",
    "car": "4784호",
    "shift": "오후",
    "time": "16:25~21:35"
   },
   {
    "route": "1000번",
    "order": "11",
    "driver": "김기원",
    "car": "4587호",
    "shift": "오후",
    "time": "16:40~21:50"
   },
   {
    "route": "1000번",
    "order": "12",
    "driver": "신채완",
    "car": "4609호",
    "shift": "오후",
    "time": "16:55~22:05"
   },
   {
    "route": "1000번",
    "order": "13",
    "driver": "이상호",
    "car": "4569호",
    "shift": "오후",
    "time": "17:10~22:20"
   },
   {
    "route": "1000번",
    "order": "14",
    "driver": "김교일",
    "car": "4527호",
    "shift": "오후",
    "time": "17:25~22:35"
   },
   {
    "route": "1400번",
    "order": "01",
    "driver": "조한규",
    "car": "4561호",
    "shift": "오전",
    "time": "05:00~10:30"
   },
   {
    "route": "1400번",
    "order": "02",
    "driver": "추성호",
    "car": "4744호",
    "shift": "오전",
    "time": "05:15~10:50"
   },
   {
    "route": "1400번",
    "order": "03",
    "driver": "문건우",
    "car": "4726호",
    "shift": "오전",
    "time": "05:30~11:10"
   },
   {
    "route": "1400번",
    "order": "04",
    "driver": "김영석",
    "car": "4759호",
    "shift": "오전",
    "time": "05:45~11:30"
   },
   {
    "route": "1400번",
    "order": "05",
    "driver": "한흥석",
    "car": "4742호",
    "shift": "오전",
    "time": "06:00~11:50"
   },
   {
    "route": "1400번",
    "order": "06",
    "driver": "이창근",
    "car": "1677호",
    "shift": "오전",
    "time": "06:15~12:10"
   },
   {
    "route": "1400번",
    "order": "07",
    "driver": "한승연",
    "car": "4743호",
    "shift": "오전",
    "time": "06:30~12:30"
   },
   {
    "route": "1400번",
    "order": "08",
    "driver": "이건희",
    "car": "4732호",
    "shift": "오전",
    "time": "06:45~12:50"
   },
   {
    "route": "1400번",
    "order": "09",
    "driver": "이용석",
    "car": "1694호",
    "shift": "오전",
    "time": "07:00~13:10"
   },
   {
    "route": "1400번",
    "order": "10",
    "driver": "손혜연",
    "car": "4718호",
    "shift": "오전",
    "time": "07:15~13:30"
   },
   {
    "route": "1400번",
    "order": "11",
    "driver": "김영기",
    "car": "4719호",
    "shift": "오전",
    "time": "07:30~13:50"
   },
   {
    "route": "1400번",
    "order": "12",
    "driver": "권오화",
    "car": "4758호",
    "shift": "오전",
    "time": "07:45~14:10"
   },
   {
    "route": "1400번",
    "order": "13",
    "driver": "유송현",
    "car": "4740호",
    "shift": "오전",
    "time": "08:00~14:30"
   },
   {
    "route": "1400번",
    "order": "14",
    "driver": "배주영",
    "car": "4547호",
    "shift": "오전",
    "time": "08:15~14:50"
   },
   {
    "route": "1400번",
    "order": "15",
    "driver": "박수성",
    "car": "4738호",
    "shift": "오전",
    "time": "08:30~15:10"
   },
   {
    "route": "1400번",
    "order": "01",
    "driver": "우근제",
    "car": "4561호",
    "shift": "오후",
    "time": "14:00~20:25"
   },
   {
    "route": "1400번",
    "order": "02",
    "driver": "박태민",
    "car": "4744호",
    "shift": "오후",
    "time": "14:20~20:40"
   },
   {
    "route": "1400번",
    "order": "03",
    "driver": "최민혁",
    "car": "4726호",
    "shift": "오후",
    "time": "14:40~20:55"
   },
   {
    "route": "1400번",
    "order": "04",
    "driver": "이준표",
    "car": "4759호",
    "shift": "오후",
    "time": "15:00~21:10"
   },
   {
    "route": "1400번",
    "order": "05",
    "driver": "이남희",
    "car": "4742호",
    "shift": "오후",
    "time": "15:20~21:25"
   },
   {
    "route": "1400번",
    "order": "06",
    "driver": "추교안",
    "car": "1677호",
    "shift": "오후",
    "time": "15:40~21:40"
   },
   {
    "route": "1400번",
    "order": "07",
    "driver": "조용길",
    "car": "4743호",
    "shift": "오후",
    "time": "16:00~21:55"
   },
   {
    "route": "1400번",
    "order": "08",
    "driver": "이우관",
    "car": "4732호",
    "shift": "오후",
    "time": "16:20~22:15"
   },
   {
    "route": "1400번",
    "order": "09",
    "driver": "김대환",
    "car": "1694호",
    "shift": "오후",
    "time": "16:40~22:30"
   },
   {
    "route": "1400번",
    "order": "10",
    "driver": "김병두",
    "car": "4718호",
    "shift": "오후",
    "time": "17:00~22:50"
   },
   {
    "route": "1400번",
    "order": "11",
    "driver": "김필균",
    "car": "4719호",
    "shift": "오후",
    "time": "17:20~23:10"
   },
   {
    "route": "1400번",
    "order": "12",
    "driver": "정선우",
    "car": "4758호",
    "shift": "오후",
    "time": "17:40~23:25"
   },
   {
    "route": "1400번",
    "order": "13",
    "driver": "홍순헌",
    "car": "4740호",
    "shift": "오후",
    "time": "18:00~23:45"
   },
   {
    "route": "1400번",
    "order": "14",
    "driver": "주득균",
    "car": "4547호",
    "shift": "오후",
    "time": "18:15~24:05"
   },
   {
    "route": "1400번",
    "order": "15",
    "driver": "이후기",
    "car": "4738호",
    "shift": "오후",
    "time": "18:30~24:30"
   },
   {
    "route": "1500번",
    "order": "01",
    "driver": "이광희",
    "car": "4614호",
    "shift": "오전",
    "time": "05:00~09:50"
   },
   {
    "route": "1500번",
    "order": "02",
    "driver": "이지윤",
    "car": "4708호",
    "shift": "오전",
    "time": "05:15~10:05"
   },
   {
    "route": "1500번",
    "order": "03",
    "driver": "박영하",
    "car": "4565호",
    "shift": "오전",
    "time": "05:35~10:20"
   },
   {
    "route": "1500번",
    "order": "04",
    "driver": "구재훈",
    "car": "1674호",
    "shift": "오전",
    "time": "05:50~10:35"
   },
   {
    "route": "1500번",
    "order": "05",
    "driver": "박희철",
    "car": "1673호",
    "shift": "오전",
    "time": "06:00~10:50"
   },
   {
    "route": "1500번",
    "order": "06",
    "driver": "이종운",
    "car": "4586호",
    "shift": "오전",
    "time": "06:10~11:05"
   },
   {
    "route": "1500번",
    "order": "07",
    "driver": "구태준",
    "car": "4570호",
    "shift": "오전",
    "time": "06:20~11:20"
   },
   {
    "route": "1500번",
    "order": "08",
    "driver": "김운",
    "car": "4599호",
    "shift": "오전",
    "time": "06:30~11:35"
   },
   {
    "route": "1500번",
    "order": "09",
    "driver": "정재현",
    "car": "4540호",
    "shift": "오전",
    "time": "06:40~11:50"
   },
   {
    "route": "1500번",
    "order": "10",
    "driver": "윤병우",
    "car": "4576호",
    "shift": "오전",
    "time": "06:50~12:05"
   },
   {
    "route": "1500번",
    "order": "11",
    "driver": "최명배",
    "car": "4575호",
    "shift": "오전",
    "time": "07:05~12:20"
   },
   {
    "route": "1500번",
    "order": "12",
    "driver": "김희화",
    "car": "4558호",
    "shift": "오전",
    "time": "07:20~12:40"
   },
   {
    "route": "1500번",
    "order": "13",
    "driver": "김현",
    "car": "4709호",
    "shift": "오전",
    "time": "07:35~13:00"
   },
   {
    "route": "1500번",
    "order": "14",
    "driver": "김남수",
    "car": "4518호",
    "shift": "오전",
    "time": "07:50~13:25"
   },
   {
    "route": "1500번",
    "order": "15",
    "driver": "정진용",
    "car": "4517호",
    "shift": "오전",
    "time": "08:10~13:50"
   },
   {
    "route": "1500번",
    "order": "01",
    "driver": "김재우",
    "car": "4614호",
    "shift": "오후",
    "time": "13:00~22:10"
   },
   {
    "route": "1500번",
    "order": "02",
    "driver": "정영석",
    "car": "4708호",
    "shift": "오후",
    "time": "13:25~22:25"
   },
   {
    "route": "1500번",
    "order": "03",
    "driver": "김종식",
    "car": "4565호",
    "shift": "오후",
    "time": "13:50~22:40"
   },
   {
    "route": "1500번",
    "order": "04",
    "driver": "허원",
    "car": "1674호",
    "shift": "오후",
    "time": "14:10~22:55"
   },
   {
    "route": "1500번",
    "order": "05",
    "driver": "강대철",
    "car": "1673호",
    "shift": "오후",
    "time": "14:25~23:15"
   },
   {
    "route": "1500번",
    "order": "06",
    "driver": "김지현",
    "car": "4586호",
    "shift": "오후",
    "time": "14:40~23:40"
   },
   {
    "route": "1500번",
    "order": "07",
    "driver": "김병훈",
    "car": "4570호",
    "shift": "오후",
    "time": "14:55~24:05"
   },
   {
    "route": "1500번",
    "order": "08",
    "driver": "이창원",
    "car": "4599호",
    "shift": "오후",
    "time": "15:10~24:30"
   },
   {
    "route": "1500번",
    "order": "09",
    "driver": "박동환",
    "car": "4540호",
    "shift": "오후",
    "time": "15:25~20:25"
   },
   {
    "route": "1500번",
    "order": "10",
    "driver": "신대환",
    "car": "4576호",
    "shift": "오후",
    "time": "15:40~20:40"
   },
   {
    "route": "1500번",
    "order": "11",
    "driver": "정연수",
    "car": "4575호",
    "shift": "오후",
    "time": "15:55~20:55"
   },
   {
    "route": "1500번",
    "order": "12",
    "driver": "박희형",
    "car": "4558호",
    "shift": "오후",
    "time": "16:10~21:10"
   },
   {
    "route": "1500번",
    "order": "13",
    "driver": "김효철",
    "car": "4709호",
    "shift": "오후",
    "time": "16:25~21:25"
   },
   {
    "route": "1500번",
    "order": "14",
    "driver": "옥현우",
    "car": "4518호",
    "shift": "오후",
    "time": "16:35~21:40"
   },
   {
    "route": "1500번",
    "order": "15",
    "driver": "차익민",
    "car": "4517호",
    "shift": "오후",
    "time": "16:45~21:55"
   }
  ],
  "2026-12-31": [
   {
    "route": "9500번",
    "order": "01",
    "driver": "오경화",
    "car": "4590호",
    "shift": "오전",
    "time": "05:00~11:30"
   },
   {
    "route": "9500번",
    "order": "02",
    "driver": "나경채",
    "car": "4721호",
    "shift": "오전",
    "time": "05:10~11:50"
   },
   {
    "route": "9500번",
    "order": "03",
    "driver": "오현준",
    "car": "4541호",
    "shift": "오전",
    "time": "05:30~12:10"
   },
   {
    "route": "9500번",
    "order": "04",
    "driver": "강신원",
    "car": "4602호",
    "shift": "오전",
    "time": "05:50~12:30"
   },
   {
    "route": "9500번",
    "order": "05",
    "driver": "신윤환",
    "car": "4536호",
    "shift": "오전",
    "time": "06:10~12:50"
   },
   {
    "route": "9500번",
    "order": "06",
    "driver": "박국관",
    "car": "4566호",
    "shift": "오전",
    "time": "06:30~13:20"
   },
   {
    "route": "9500번",
    "order": "07",
    "driver": "추성호",
    "car": "4603호",
    "shift": "오전",
    "time": "06:50~13:55"
   },
   {
    "route": "9500번",
    "order": "08",
    "driver": "김현",
    "car": "4516호",
    "shift": "오전",
    "time": "07:10~09:30"
   },
   {
    "route": "9500번",
    "order": "09",
    "driver": "김승범",
    "car": "4574호",
    "shift": "오전",
    "time": "07:30~09:50"
   },
   {
    "route": "9500번",
    "order": "10",
    "driver": "김성화",
    "car": "4591호",
    "shift": "오전",
    "time": "07:50~10:10"
   },
   {
    "route": "9500번",
    "order": "11",
    "driver": "이세주",
    "car": "4585호",
    "shift": "오전",
    "time": "08:10~10:30"
   },
   {
    "route": "9500번",
    "order": "12",
    "driver": "송준석",
    "car": "4559호",
    "shift": "오전",
    "time": "08:30~10:50"
   },
   {
    "route": "9500번",
    "order": "13",
    "driver": "신원호",
    "car": "4707호",
    "shift": "오전",
    "time": "08:50~11:10"
   },
   {
    "route": "9500번",
    "order": "01",
    "driver": "이성은",
    "car": "4590호",
    "shift": "오후",
    "time": "15:30~22:30"
   },
   {
    "route": "9500번",
    "order": "02",
    "driver": "김석봉",
    "car": "4721호",
    "shift": "오후",
    "time": "15:50~22:50"
   },
   {
    "route": "9500번",
    "order": "03",
    "driver": "유희도",
    "car": "4541호",
    "shift": "오후",
    "time": "16:10~23:10"
   },
   {
    "route": "9500번",
    "order": "04",
    "driver": "이철범",
    "car": "4602호",
    "shift": "오후",
    "time": "16:30~23:30"
   },
   {
    "route": "9500번",
    "order": "05",
    "driver": "정진승",
    "car": "4536호",
    "shift": "오후",
    "time": "16:50~23:50"
   },
   {
    "route": "9500번",
    "order": "06",
    "driver": "김철",
    "car": "4566호",
    "shift": "오후",
    "time": "17:10~24:10"
   },
   {
    "route": "9500번",
    "order": "07",
    "driver": "김기세",
    "car": "4603호",
    "shift": "오후",
    "time": "18:00~24:30"
   },
   {
    "route": "9500번",
    "order": "08",
    "driver": "최준영",
    "car": "4516호",
    "shift": "오후",
    "time": "12:30~20:00"
   },
   {
    "route": "9500번",
    "order": "09",
    "driver": "최남규",
    "car": "4574호",
    "shift": "오후",
    "time": "13:10~20:50"
   },
   {
    "route": "9500번",
    "order": "10",
    "driver": "고해창",
    "car": "4591호",
    "shift": "오후",
    "time": "13:45~21:10"
   },
   {
    "route": "9500번",
    "order": "11",
    "driver": "조현수",
    "car": "4585호",
    "shift": "오후",
    "time": "14:20~21:30"
   },
   {
    "route": "9500번",
    "order": "12",
    "driver": "전진호",
    "car": "4559호",
    "shift": "오후",
    "time": "14:45~21:50"
   },
   {
    "route": "9500번",
    "order": "13",
    "driver": "정기만",
    "car": "4707호",
    "shift": "오후",
    "time": "15:10~22:10"
   },
   {
    "route": "1000번",
    "order": "01",
    "driver": "임성호",
    "car": "4784호",
    "shift": "오전",
    "time": "05:00~10:25"
   },
   {
    "route": "1000번",
    "order": "02",
    "driver": "유영옥",
    "car": "4587호",
    "shift": "오전",
    "time": "05:20~10:45"
   },
   {
    "route": "1000번",
    "order": "03",
    "driver": "김우섭",
    "car": "4609호",
    "shift": "오전",
    "time": "05:40~11:05"
   },
   {
    "route": "1000번",
    "order": "04",
    "driver": "김성태",
    "car": "4569호",
    "shift": "오전",
    "time": "05:55~11:25"
   },
   {
    "route": "1000번",
    "order": "05",
    "driver": "이정제",
    "car": "4527호",
    "shift": "오전",
    "time": "06:10~11:40"
   },
   {
    "route": "1000번",
    "order": "06",
    "driver": "김준영",
    "car": "4579호",
    "shift": "오전",
    "time": "06:25~12:00"
   },
   {
    "route": "1000번",
    "order": "07",
    "driver": "김현태",
    "car": "4502호",
    "shift": "오전",
    "time": "06:45~12:15"
   },
   {
    "route": "1000번",
    "order": "08",
    "driver": "정재현",
    "car": "4578호",
    "shift": "오전",
    "time": "07:05~12:30"
   },
   {
    "route": "1000번",
    "order": "09",
    "driver": "박철성",
    "car": "4595호",
    "shift": "오전",
    "time": "07:25~12:45"
   },
   {
    "route": "1000번",
    "order": "10",
    "driver": "이영호",
    "car": "4601호",
    "shift": "오전",
    "time": "07:40~13:05"
   },
   {
    "route": "1000번",
    "order": "11",
    "driver": "임병수",
    "car": "4548호",
    "shift": "오전",
    "time": "07:55~13:25"
   },
   {
    "route": "1000번",
    "order": "12",
    "driver": "김덕권",
    "car": "1439호",
    "shift": "오전",
    "time": "08:10~13:45"
   },
   {
    "route": "1000번",
    "order": "13",
    "driver": "이흥희",
    "car": "4515호",
    "shift": "오전",
    "time": "08:25~14:05"
   },
   {
    "route": "1000번",
    "order": "14",
    "driver": "주정호",
    "car": "4589호",
    "shift": "오전",
    "time": "08:40~14:25"
   },
   {
    "route": "1000번",
    "order": "01",
    "driver": "강신천",
    "car": "4784호",
    "shift": "오후",
    "time": "13:30~22:50"
   },
   {
    "route": "1000번",
    "order": "02",
    "driver": "신채완",
    "car": "4587호",
    "shift": "오후",
    "time": "13:50~23:05"
   },
   {
    "route": "1000번",
    "order": "03",
    "driver": "한영익",
    "car": "4609호",
    "shift": "오후",
    "time": "14:10~23:20"
   },
   {
    "route": "1000번",
    "order": "04",
    "driver": "한수홍",
    "car": "4569호",
    "shift": "오후",
    "time": "14:30~23:35"
   },
   {
    "route": "1000번",
    "order": "05",
    "driver": "김태훈",
    "car": "4527호",
    "shift": "오후",
    "time": "14:50~23:50"
   },
   {
    "route": "1000번",
    "order": "06",
    "driver": "최재의",
    "car": "4579호",
    "shift": "오후",
    "time": "15:10~24:10"
   },
   {
    "route": "1000번",
    "order": "07",
    "driver": "이영인",
    "car": "4502호",
    "shift": "오후",
    "time": "15:30~24:30"
   },
   {
    "route": "1000번",
    "order": "08",
    "driver": "김종식",
    "car": "4578호",
    "shift": "오후",
    "time": "15:50~21:05"
   },
   {
    "route": "1000번",
    "order": "09",
    "driver": "이광헌",
    "car": "4595호",
    "shift": "오후",
    "time": "16:10~21:20"
   },
   {
    "route": "1000번",
    "order": "10",
    "driver": "허원",
    "car": "4601호",
    "shift": "오후",
    "time": "16:25~21:35"
   },
   {
    "route": "1000번",
    "order": "11",
    "driver": "박기현",
    "car": "4548호",
    "shift": "오후",
    "time": "16:40~21:50"
   },
   {
    "route": "1000번",
    "order": "12",
    "driver": "이창수",
    "car": "1439호",
    "shift": "오후",
    "time": "16:55~22:05"
   },
   {
    "route": "1000번",
    "order": "13",
    "driver": "유선태",
    "car": "4515호",
    "shift": "오후",
    "time": "17:10~22:20"
   },
   {
    "route": "1000번",
    "order": "14",
    "driver": "김봉석",
    "car": "4589호",
    "shift": "오후",
    "time": "17:25~22:35"
   },
   {
    "route": "1400번",
    "order": "01",
    "driver": "권오화",
    "car": "4758호",
    "shift": "오전",
    "time": "05:00~10:30"
   },
   {
    "route": "1400번",
    "order": "02",
    "driver": "한흥석",
    "car": "4740호",
    "shift": "오전",
    "time": "05:15~10:50"
   },
   {
    "route": "1400번",
    "order": "03",
    "driver": "우기종",
    "car": "4547호",
    "shift": "오전",
    "time": "05:30~11:10"
   },
   {
    "route": "1400번",
    "order": "04",
    "driver": "박수성",
    "car": "4738호",
    "shift": "오전",
    "time": "05:45~11:30"
   },
   {
    "route": "1400번",
    "order": "05",
    "driver": "배주영",
    "car": "4561호",
    "shift": "오전",
    "time": "06:00~11:50"
   },
   {
    "route": "1400번",
    "order": "06",
    "driver": "김수원",
    "car": "4744호",
    "shift": "오전",
    "time": "06:15~12:10"
   },
   {
    "route": "1400번",
    "order": "07",
    "driver": "문건우",
    "car": "4726호",
    "shift": "오전",
    "time": "06:30~12:30"
   },
   {
    "route": "1400번",
    "order": "08",
    "driver": "고효식",
    "car": "4759호",
    "shift": "오전",
    "time": "06:45~12:50"
   },
   {
    "route": "1400번",
    "order": "09",
    "driver": "최석호",
    "car": "4742호",
    "shift": "오전",
    "time": "07:00~13:10"
   },
   {
    "route": "1400번",
    "order": "10",
    "driver": "이창근",
    "car": "1677호",
    "shift": "오전",
    "time": "07:15~13:30"
   },
   {
    "route": "1400번",
    "order": "11",
    "driver": "한승연",
    "car": "4743호",
    "shift": "오전",
    "time": "07:30~13:50"
   },
   {
    "route": "1400번",
    "order": "12",
    "driver": "김제학",
    "car": "4732호",
    "shift": "오전",
    "time": "07:45~14:10"
   },
   {
    "route": "1400번",
    "order": "13",
    "driver": "이용석",
    "car": "1694호",
    "shift": "오전",
    "time": "08:00~14:30"
   },
   {
    "route": "1400번",
    "order": "14",
    "driver": "손혜연",
    "car": "4718호",
    "shift": "오전",
    "time": "08:15~14:50"
   },
   {
    "route": "1400번",
    "order": "15",
    "driver": "김영기",
    "car": "4719호",
    "shift": "오전",
    "time": "08:30~15:10"
   },
   {
    "route": "1400번",
    "order": "01",
    "driver": "정선우",
    "car": "4758호",
    "shift": "오후",
    "time": "14:00~20:25"
   },
   {
    "route": "1400번",
    "order": "02",
    "driver": "이남희",
    "car": "4740호",
    "shift": "오후",
    "time": "14:20~20:40"
   },
   {
    "route": "1400번",
    "order": "03",
    "driver": "이세훈",
    "car": "4547호",
    "shift": "오후",
    "time": "14:40~20:55"
   },
   {
    "route": "1400번",
    "order": "04",
    "driver": "이후기",
    "car": "4738호",
    "shift": "오후",
    "time": "15:00~21:10"
   },
   {
    "route": "1400번",
    "order": "05",
    "driver": "임경환",
    "car": "4561호",
    "shift": "오후",
    "time": "15:20~21:25"
   },
   {
    "route": "1400번",
    "order": "06",
    "driver": "강부근",
    "car": "4744호",
    "shift": "오후",
    "time": "15:40~21:40"
   },
   {
    "route": "1400번",
    "order": "07",
    "driver": "최민혁",
    "car": "4726호",
    "shift": "오후",
    "time": "16:00~21:55"
   },
   {
    "route": "1400번",
    "order": "08",
    "driver": "주득균",
    "car": "4759호",
    "shift": "오후",
    "time": "16:20~22:15"
   },
   {
    "route": "1400번",
    "order": "09",
    "driver": "이시행",
    "car": "4742호",
    "shift": "오후",
    "time": "16:40~22:30"
   },
   {
    "route": "1400번",
    "order": "10",
    "driver": "추교안",
    "car": "1677호",
    "shift": "오후",
    "time": "17:00~22:50"
   },
   {
    "route": "1400번",
    "order": "11",
    "driver": "조용길",
    "car": "4743호",
    "shift": "오후",
    "time": "17:20~23:10"
   },
   {
    "route": "1400번",
    "order": "12",
    "driver": "박태민",
    "car": "4732호",
    "shift": "오후",
    "time": "17:40~23:25"
   },
   {
    "route": "1400번",
    "order": "13",
    "driver": "김대환",
    "car": "1694호",
    "shift": "오후",
    "time": "18:00~23:45"
   },
   {
    "route": "1400번",
    "order": "14",
    "driver": "김병두",
    "car": "4718호",
    "shift": "오후",
    "time": "18:15~24:05"
   },
   {
    "route": "1400번",
    "order": "15",
    "driver": "김필균",
    "car": "4719호",
    "shift": "오후",
    "time": "18:30~24:30"
   },
   {
    "route": "1500번",
    "order": "01",
    "driver": "김희화",
    "car": "4558호",
    "shift": "오전",
    "time": "05:00~09:50"
   },
   {
    "route": "1500번",
    "order": "02",
    "driver": "문명열",
    "car": "4709호",
    "shift": "오전",
    "time": "05:15~10:05"
   },
   {
    "route": "1500번",
    "order": "03",
    "driver": "구태준",
    "car": "4518호",
    "shift": "오전",
    "time": "05:35~10:20"
   },
   {
    "route": "1500번",
    "order": "04",
    "driver": "정진용",
    "car": "4517호",
    "shift": "오전",
    "time": "05:50~10:35"
   },
   {
    "route": "1500번",
    "order": "05",
    "driver": "김운",
    "car": "4614호",
    "shift": "오전",
    "time": "06:00~10:50"
   },
   {
    "route": "1500번",
    "order": "06",
    "driver": "이지윤",
    "car": "4708호",
    "shift": "오전",
    "time": "06:10~11:05"
   },
   {
    "route": "1500번",
    "order": "07",
    "driver": "김형수",
    "car": "4565호",
    "shift": "오전",
    "time": "06:20~11:20"
   },
   {
    "route": "1500번",
    "order": "08",
    "driver": "이수동",
    "car": "1674호",
    "shift": "오전",
    "time": "06:30~11:35"
   },
   {
    "route": "1500번",
    "order": "09",
    "driver": "박희철",
    "car": "1673호",
    "shift": "오전",
    "time": "06:40~11:50"
   },
   {
    "route": "1500번",
    "order": "10",
    "driver": "이종운",
    "car": "4586호",
    "shift": "오전",
    "time": "06:50~12:05"
   },
   {
    "route": "1500번",
    "order": "11",
    "driver": "박은영",
    "car": "4570호",
    "shift": "오전",
    "time": "07:05~12:20"
   },
   {
    "route": "1500번",
    "order": "12",
    "driver": "박영하",
    "car": "4599호",
    "shift": "오전",
    "time": "07:20~12:40"
   },
   {
    "route": "1500번",
    "order": "13",
    "driver": "박철희",
    "car": "4540호",
    "shift": "오전",
    "time": "07:35~13:00"
   },
   {
    "route": "1500번",
    "order": "14",
    "driver": "최현호",
    "car": "4576호",
    "shift": "오전",
    "time": "07:50~13:25"
   },
   {
    "route": "1500번",
    "order": "15",
    "driver": "최명배",
    "car": "4575호",
    "shift": "오전",
    "time": "08:10~13:50"
   },
   {
    "route": "1500번",
    "order": "01",
    "driver": "박희형",
    "car": "4558호",
    "shift": "오후",
    "time": "13:00~22:10"
   },
   {
    "route": "1500번",
    "order": "02",
    "driver": "조병배",
    "car": "4709호",
    "shift": "오후",
    "time": "13:25~22:25"
   },
   {
    "route": "1500번",
    "order": "03",
    "driver": "김효철",
    "car": "4518호",
    "shift": "오후",
    "time": "13:50~22:40"
   },
   {
    "route": "1500번",
    "order": "04",
    "driver": "차익민",
    "car": "4517호",
    "shift": "오후",
    "time": "14:10~22:55"
   },
   {
    "route": "1500번",
    "order": "05",
    "driver": "신범준",
    "car": "4614호",
    "shift": "오후",
    "time": "14:25~23:15"
   },
   {
    "route": "1500번",
    "order": "06",
    "driver": "정영석",
    "car": "4708호",
    "shift": "오후",
    "time": "14:40~23:40"
   },
   {
    "route": "1500번",
    "order": "07",
    "driver": "이현우",
    "car": "4565호",
    "shift": "오후",
    "time": "14:55~24:05"
   },
   {
    "route": "1500번",
    "order": "08",
    "driver": "이일석",
    "car": "1674호",
    "shift": "오후",
    "time": "15:10~24:30"
   },
   {
    "route": "1500번",
    "order": "09",
    "driver": "강대철",
    "car": "1673호",
    "shift": "오후",
    "time": "15:25~20:25"
   },
   {
    "route": "1500번",
    "order": "10",
    "driver": "김지현",
    "car": "4586호",
    "shift": "오후",
    "time": "15:40~20:40"
   },
   {
    "route": "1500번",
    "order": "11",
    "driver": "박준혁",
    "car": "4570호",
    "shift": "오후",
    "time": "15:55~20:55"
   },
   {
    "route": "1500번",
    "order": "12",
    "driver": "이창원",
    "car": "4599호",
    "shift": "오후",
    "time": "16:10~21:10"
   },
   {
    "route": "1500번",
    "order": "13",
    "driver": "김석주",
    "car": "4540호",
    "shift": "오후",
    "time": "16:25~21:25"
   },
   {
    "route": "1500번",
    "order": "14",
    "driver": "김병훈",
    "car": "4576호",
    "shift": "오후",
    "time": "16:35~21:40"
   },
   {
    "route": "1500번",
    "order": "15",
    "driver": "정연수",
    "car": "4575호",
    "shift": "오후",
    "time": "16:45~21:55"
   }
  ],
  "2027-01-01": [
   {
    "route": "9500번",
    "order": "01",
    "driver": "박국관",
    "car": "4566호",
    "shift": "오전",
    "time": "05:00~11:45"
   },
   {
    "route": "9500번",
    "order": "02",
    "driver": "배정민",
    "car": "4603호",
    "shift": "오전",
    "time": "05:25~12:15"
   },
   {
    "route": "9500번",
    "order": "03",
    "driver": "김승범",
    "car": "4574호",
    "shift": "오전",
    "time": "05:50~12:45"
   },
   {
    "route": "9500번",
    "order": "04",
    "driver": "김성화",
    "car": "4591호",
    "shift": "오전",
    "time": "06:15~13:20"
   },
   {
    "route": "9500번",
    "order": "05",
    "driver": "권현태",
    "car": "4516호",
    "shift": "오전",
    "time": "06:40~13:55"
   },
   {
    "route": "9500번",
    "order": "06",
    "driver": "송준석",
    "car": "4559호",
    "shift": "오전",
    "time": "07:05~09:20"
   },
   {
    "route": "9500번",
    "order": "07",
    "driver": "신원호",
    "car": "4707호",
    "shift": "오전",
    "time": "07:30~09:50"
   },
   {
    "route": "9500번",
    "order": "08",
    "driver": "나경채",
    "car": "4721호",
    "shift": "오전",
    "time": "08:00~10:20"
   },
   {
    "route": "9500번",
    "order": "09",
    "driver": "오현준",
    "car": "4541호",
    "shift": "오전",
    "time": "08:20~10:50"
   },
   {
    "route": "9500번",
    "order": "10",
    "driver": "김대행",
    "car": "4590호",
    "shift": "오전",
    "time": "08:50~11:15"
   },
   {
    "route": "9500번",
    "order": "01",
    "driver": "김철",
    "car": "4566호",
    "shift": "오후",
    "time": "15:00~22:05"
   },
   {
    "route": "9500번",
    "order": "02",
    "driver": "이수용",
    "car": "4603호",
    "shift": "오후",
    "time": "15:30~22:35"
   },
   {
    "route": "9500번",
    "order": "03",
    "driver": "최남규",
    "car": "4574호",
    "shift": "오후",
    "time": "16:00~23:05"
   },
   {
    "route": "9500번",
    "order": "04",
    "driver": "고해창",
    "car": "4591호",
    "shift": "오후",
    "time": "16:35~23:45"
   },
   {
    "route": "9500번",
    "order": "05",
    "driver": "석성근",
    "car": "4516호",
    "shift": "오후",
    "time": "17:40~24:30"
   },
   {
    "route": "9500번",
    "order": "06",
    "driver": "전진호",
    "car": "4559호",
    "shift": "오후",
    "time": "12:30~19:30"
   },
   {
    "route": "9500번",
    "order": "07",
    "driver": "정기만",
    "car": "4707호",
    "shift": "오후",
    "time": "13:00~20:25"
   },
   {
    "route": "9500번",
    "order": "08",
    "driver": "김석봉",
    "car": "4721호",
    "shift": "오후",
    "time": "13:30~20:50"
   },
   {
    "route": "9500번",
    "order": "09",
    "driver": "유희도",
    "car": "4541호",
    "shift": "오후",
    "time": "14:00~21:15"
   },
   {
    "route": "9500번",
    "order": "10",
    "driver": "최영현",
    "car": "4590호",
    "shift": "오후",
    "time": "14:30~21:40"
   },
   {
    "route": "1000번",
    "order": "01",
    "driver": "윤경상",
    "car": "4601호",
    "shift": "오전",
    "time": "05:00~10:40"
   },
   {
    "route": "1000번",
    "order": "02",
    "driver": "정재현",
    "car": "4548호",
    "shift": "오전",
    "time": "05:25~11:00"
   },
   {
    "route": "1000번",
    "order": "03",
    "driver": "김덕권",
    "car": "1439호",
    "shift": "오전",
    "time": "05:50~11:20"
   },
   {
    "route": "1000번",
    "order": "04",
    "driver": "이흥희",
    "car": "4515호",
    "shift": "오전",
    "time": "06:15~11:40"
   },
   {
    "route": "1000번",
    "order": "05",
    "driver": "정상오",
    "car": "4589호",
    "shift": "오전",
    "time": "06:35~12:00"
   },
   {
    "route": "1000번",
    "order": "06",
    "driver": "유영옥",
    "car": "4587호",
    "shift": "오전",
    "time": "06:55~12:20"
   },
   {
    "route": "1000번",
    "order": "07",
    "driver": "김우섭",
    "car": "4609호",
    "shift": "오전",
    "time": "07:15~12:40"
   },
   {
    "route": "1000번",
    "order": "08",
    "driver": "이상호",
    "car": "4569호",
    "shift": "오전",
    "time": "07:40~13:00"
   },
   {
    "route": "1000번",
    "order": "09",
    "driver": "박영하",
    "car": "4579호",
    "shift": "오전",
    "time": "08:00~13:20"
   },
   {
    "route": "1000번",
    "order": "10",
    "driver": "최현호",
    "car": "4502호",
    "shift": "오전",
    "time": "08:20~13:40"
   },
   {
    "route": "1000번",
    "order": "11",
    "driver": "심서준",
    "car": "4578호",
    "shift": "오전",
    "time": "08:40~14:00"
   },
   {
    "route": "1000번",
    "order": "12",
    "driver": "주정호",
    "car": "4595호",
    "shift": "오전",
    "time": "09:00~14:20"
   },
   {
    "route": "1000번",
    "order": "01",
    "driver": "김봉석",
    "car": "4601호",
    "shift": "오후",
    "time": "13:25~22:45"
   },
   {
    "route": "1000번",
    "order": "02",
    "driver": "이일석",
    "car": "4548호",
    "shift": "오후",
    "time": "13:50~23:00"
   },
   {
    "route": "1000번",
    "order": "03",
    "driver": "이창수",
    "car": "1439호",
    "shift": "오후",
    "time": "14:15~23:20"
   },
   {
    "route": "1000번",
    "order": "04",
    "driver": "유선태",
    "car": "4515호",
    "shift": "오후",
    "time": "14:40~23:40"
   },
   {
    "route": "1000번",
    "order": "05",
    "driver": "한상천",
    "car": "4589호",
    "shift": "오후",
    "time": "15:00~24:05"
   },
   {
    "route": "1000번",
    "order": "06",
    "driver": "한수홍",
    "car": "4587호",
    "shift": "오후",
    "time": "15:20~24:30"
   },
   {
    "route": "1000번",
    "order": "07",
    "driver": "한영익",
    "car": "4609호",
    "shift": "오후",
    "time": "15:40~21:00"
   },
   {
    "route": "1000번",
    "order": "08",
    "driver": "유정호",
    "car": "4569호",
    "shift": "오후",
    "time": "16:00~21:20"
   },
   {
    "route": "1000번",
    "order": "09",
    "driver": "최재의",
    "car": "4579호",
    "shift": "오후",
    "time": "16:20~21:40"
   },
   {
    "route": "1000번",
    "order": "10",
    "driver": "이영인",
    "car": "4502호",
    "shift": "오후",
    "time": "16:40~22:00"
   },
   {
    "route": "1000번",
    "order": "11",
    "driver": "고지한",
    "car": "4578호",
    "shift": "오후",
    "time": "17:00~22:15"
   },
   {
    "route": "1000번",
    "order": "12",
    "driver": "신채완",
    "car": "4595호",
    "shift": "오후",
    "time": "17:20~22:30"
   },
   {
    "route": "1400번",
    "order": "01",
    "driver": "이우관",
    "car": "4732호",
    "shift": "오전",
    "time": "05:00~10:25"
   },
   {
    "route": "1400번",
    "order": "02",
    "driver": "손혜연",
    "car": "4718호",
    "shift": "오전",
    "time": "05:25~10:55"
   },
   {
    "route": "1400번",
    "order": "03",
    "driver": "권오화",
    "car": "4758호",
    "shift": "오전",
    "time": "05:50~11:25"
   },
   {
    "route": "1400번",
    "order": "04",
    "driver": "홍순헌",
    "car": "4740호",
    "shift": "오전",
    "time": "06:10~11:55"
   },
   {
    "route": "1400번",
    "order": "05",
    "driver": "우기종",
    "car": "4547호",
    "shift": "오전",
    "time": "06:30~12:25"
   },
   {
    "route": "1400번",
    "order": "06",
    "driver": "우근제",
    "car": "4561호",
    "shift": "오전",
    "time": "06:50~12:55"
   },
   {
    "route": "1400번",
    "order": "07",
    "driver": "김수원",
    "car": "4744호",
    "shift": "오전",
    "time": "07:10~13:25"
   },
   {
    "route": "1400번",
    "order": "08",
    "driver": "문건우",
    "car": "4726호",
    "shift": "오전",
    "time": "07:30~13:50"
   },
   {
    "route": "1400번",
    "order": "09",
    "driver": "이준표",
    "car": "4759호",
    "shift": "오전",
    "time": "07:50~14:15"
   },
   {
    "route": "1400번",
    "order": "10",
    "driver": "최석호",
    "car": "4742호",
    "shift": "오전",
    "time": "08:10~14:40"
   },
   {
    "route": "1400번",
    "order": "11",
    "driver": "고효식",
    "car": "1677호",
    "shift": "오전",
    "time": "08:30~15:00"
   },
   {
    "route": "1400번",
    "order": "01",
    "driver": "이건희",
    "car": "4732호",
    "shift": "오후",
    "time": "14:00~20:20"
   },
   {
    "route": "1400번",
    "order": "02",
    "driver": "김병두",
    "car": "4718호",
    "shift": "오후",
    "time": "14:30~20:40"
   },
   {
    "route": "1400번",
    "order": "03",
    "driver": "정선우",
    "car": "4758호",
    "shift": "오후",
    "time": "15:00~21:00"
   },
   {
    "route": "1400번",
    "order": "04",
    "driver": "주득균",
    "car": "4740호",
    "shift": "오후",
    "time": "15:30~21:20"
   },
   {
    "route": "1400번",
    "order": "05",
    "driver": "이세훈",
    "car": "4547호",
    "shift": "오후",
    "time": "16:00~21:45"
   },
   {
    "route": "1400번",
    "order": "06",
    "driver": "조한규",
    "car": "4561호",
    "shift": "오후",
    "time": "16:25~22:10"
   },
   {
    "route": "1400번",
    "order": "07",
    "driver": "강부근",
    "car": "4744호",
    "shift": "오후",
    "time": "16:50~22:35"
   },
   {
    "route": "1400번",
    "order": "08",
    "driver": "최민혁",
    "car": "4726호",
    "shift": "오후",
    "time": "17:15~23:00"
   },
   {
    "route": "1400번",
    "order": "09",
    "driver": "김영석",
    "car": "4759호",
    "shift": "오후",
    "time": "17:40~23:30"
   },
   {
    "route": "1400번",
    "order": "10",
    "driver": "이시행",
    "car": "4742호",
    "shift": "오후",
    "time": "18:05~24:00"
   },
   {
    "route": "1400번",
    "order": "11",
    "driver": "추교안",
    "car": "1677호",
    "shift": "오후",
    "time": "18:30~24:30"
   },
   {
    "route": "1500번",
    "order": "01",
    "driver": "김운",
    "car": "4599호",
    "shift": "오전",
    "time": "05:00~10:20"
   },
   {
    "route": "1500번",
    "order": "02",
    "driver": "박철희",
    "car": "4540호",
    "shift": "오전",
    "time": "05:20~10:35"
   },
   {
    "route": "1500번",
    "order": "03",
    "driver": "신대환",
    "car": "4576호",
    "shift": "오전",
    "time": "05:40~10:50"
   },
   {
    "route": "1500번",
    "order": "04",
    "driver": "김희화",
    "car": "4558호",
    "shift": "오전",
    "time": "06:00~11:05"
   },
   {
    "route": "1500번",
    "order": "05",
    "driver": "문명열",
    "car": "4709호",
    "shift": "오전",
    "time": "06:20~11:20"
   },
   {
    "route": "1500번",
    "order": "06",
    "driver": "옥현우",
    "car": "4518호",
    "shift": "오전",
    "time": "06:40~11:40"
   },
   {
    "route": "1500번",
    "order": "07",
    "driver": "김재우",
    "car": "4614호",
    "shift": "오전",
    "time": "07:00~12:05"
   },
   {
    "route": "1500번",
    "order": "08",
    "driver": "이지윤",
    "car": "4708호",
    "shift": "오전",
    "time": "07:20~12:30"
   },
   {
    "route": "1500번",
    "order": "09",
    "driver": "김형수",
    "car": "4565호",
    "shift": "오전",
    "time": "07:40~12:55"
   },
   {
    "route": "1500번",
    "order": "10",
    "driver": "백승련",
    "car": "1674호",
    "shift": "오전",
    "time": "08:00~13:20"
   },
   {
    "route": "1500번",
    "order": "11",
    "driver": "이종운",
    "car": "4586호",
    "shift": "오전",
    "time": "08:20~13:45"
   },
   {
    "route": "1500번",
    "order": "12",
    "driver": "박은영",
    "car": "4570호",
    "shift": "오전",
    "time": "08:40~14:10"
   },
   {
    "route": "1500번",
    "order": "01",
    "driver": "이창원",
    "car": "4599호",
    "shift": "오후",
    "time": "13:15~22:20"
   },
   {
    "route": "1500번",
    "order": "02",
    "driver": "김석주",
    "car": "4540호",
    "shift": "오후",
    "time": "13:40~22:45"
   },
   {
    "route": "1500번",
    "order": "03",
    "driver": "윤병우",
    "car": "4576호",
    "shift": "오후",
    "time": "14:05~23:10"
   },
   {
    "route": "1500번",
    "order": "04",
    "driver": "조현수",
    "car": "4558호",
    "shift": "오후",
    "time": "14:30~23:35"
   },
   {
    "route": "1500번",
    "order": "05",
    "driver": "조병배",
    "car": "4709호",
    "shift": "오후",
    "time": "14:55~24:00"
   },
   {
    "route": "1500번",
    "order": "06",
    "driver": "김남수",
    "car": "4518호",
    "shift": "오후",
    "time": "15:20~24:30"
   },
   {
    "route": "1500번",
    "order": "07",
    "driver": "이광희",
    "car": "4614호",
    "shift": "오후",
    "time": "15:40~20:30"
   },
   {
    "route": "1500번",
    "order": "08",
    "driver": "정영석",
    "car": "4708호",
    "shift": "오후",
    "time": "16:00~20:45"
   },
   {
    "route": "1500번",
    "order": "09",
    "driver": "이현우",
    "car": "4565호",
    "shift": "오후",
    "time": "16:20~21:00"
   },
   {
    "route": "1500번",
    "order": "10",
    "driver": "구재훈",
    "car": "1674호",
    "shift": "오후",
    "time": "16:40~21:20"
   },
   {
    "route": "1500번",
    "order": "11",
    "driver": "김지현",
    "car": "4586호",
    "shift": "오후",
    "time": "17:00~21:40"
   },
   {
    "route": "1500번",
    "order": "12",
    "driver": "박준혁",
    "car": "4570호",
    "shift": "오후",
    "time": "17:20~22:00"
   }
  ],
  "2027-01-02": [
   {
    "route": "9500번",
    "order": "01",
    "driver": "허원",
    "car": "4591호",
    "shift": "오전",
    "time": "05:00~11:45"
   },
   {
    "route": "9500번",
    "order": "02",
    "driver": "권현태",
    "car": "4585호",
    "shift": "오전",
    "time": "05:25~12:15"
   },
   {
    "route": "9500번",
    "order": "03",
    "driver": "신원호",
    "car": "4707호",
    "shift": "오전",
    "time": "05:50~12:45"
   },
   {
    "route": "9500번",
    "order": "04",
    "driver": "이성은",
    "car": "4590호",
    "shift": "오전",
    "time": "06:15~13:20"
   },
   {
    "route": "9500번",
    "order": "05",
    "driver": "최현호",
    "car": "4721호",
    "shift": "오전",
    "time": "06:40~13:55"
   },
   {
    "route": "9500번",
    "order": "06",
    "driver": "오현준",
    "car": "4541호",
    "shift": "오전",
    "time": "07:05~09:20"
   },
   {
    "route": "9500번",
    "order": "07",
    "driver": "김대행",
    "car": "4602호",
    "shift": "오전",
    "time": "07:30~09:50"
   },
   {
    "route": "9500번",
    "order": "08",
    "driver": "정진승",
    "car": "4536호",
    "shift": "오전",
    "time": "08:00~10:20"
   },
   {
    "route": "9500번",
    "order": "09",
    "driver": "배정민",
    "car": "4603호",
    "shift": "오전",
    "time": "08:20~10:50"
   },
   {
    "route": "9500번",
    "order": "10",
    "driver": "최준영",
    "car": "4516호",
    "shift": "오전",
    "time": "08:50~11:15"
   },
   {
    "route": "9500번",
    "order": "01",
    "driver": "고해창",
    "car": "4591호",
    "shift": "오후",
    "time": "15:00~22:05"
   },
   {
    "route": "9500번",
    "order": "02",
    "driver": "석성근",
    "car": "4585호",
    "shift": "오후",
    "time": "15:30~22:35"
   },
   {
    "route": "9500번",
    "order": "03",
    "driver": "정기만",
    "car": "4707호",
    "shift": "오후",
    "time": "16:00~23:05"
   },
   {
    "route": "9500번",
    "order": "04",
    "driver": "오경화",
    "car": "4590호",
    "shift": "오후",
    "time": "16:35~23:45"
   },
   {
    "route": "9500번",
    "order": "05",
    "driver": "김성태",
    "car": "4721호",
    "shift": "오후",
    "time": "17:40~24:30"
   },
   {
    "route": "9500번",
    "order": "06",
    "driver": "유희도",
    "car": "4541호",
    "shift": "오후",
    "time": "12:30~19:30"
   },
   {
    "route": "9500번",
    "order": "07",
    "driver": "최영현",
    "car": "4602호",
    "shift": "오후",
    "time": "13:00~20:25"
   },
   {
    "route": "9500번",
    "order": "08",
    "driver": "신윤환",
    "car": "4536호",
    "shift": "오후",
    "time": "13:30~20:50"
   },
   {
    "route": "9500번",
    "order": "09",
    "driver": "이수용",
    "car": "4603호",
    "shift": "오후",
    "time": "14:00~21:15"
   },
   {
    "route": "9500번",
    "order": "10",
    "driver": "조큰빛",
    "car": "4516호",
    "shift": "오후",
    "time": "14:30~21:40"
   },
   {
    "route": "1000번",
    "order": "01",
    "driver": "정재현",
    "car": "4527호",
    "shift": "오전",
    "time": "05:00~10:40"
   },
   {
    "route": "1000번",
    "order": "02",
    "driver": "박영하",
    "car": "4502호",
    "shift": "오전",
    "time": "05:25~11:05"
   },
   {
    "route": "1000번",
    "order": "03",
    "driver": "주정호",
    "car": "4578호",
    "shift": "오전",
    "time": "05:50~11:30"
   },
   {
    "route": "1000번",
    "order": "04",
    "driver": "이광헌",
    "car": "4595호",
    "shift": "오전",
    "time": "06:15~11:55"
   },
   {
    "route": "1000번",
    "order": "05",
    "driver": "윤경상",
    "car": "4601호",
    "shift": "오전",
    "time": "06:35~12:20"
   },
   {
    "route": "1000번",
    "order": "06",
    "driver": "박기현",
    "car": "4548호",
    "shift": "오전",
    "time": "06:55~12:40"
   },
   {
    "route": "1000번",
    "order": "07",
    "driver": "이흥희",
    "car": "4515호",
    "shift": "오전",
    "time": "07:15~12:55"
   },
   {
    "route": "1000번",
    "order": "08",
    "driver": "정상오",
    "car": "4589호",
    "shift": "오전",
    "time": "07:40~13:10"
   },
   {
    "route": "1000번",
    "order": "09",
    "driver": "강신천",
    "car": "4784호",
    "shift": "오전",
    "time": "08:00~13:30"
   },
   {
    "route": "1000번",
    "order": "10",
    "driver": "김운",
    "car": "4587호",
    "shift": "오전",
    "time": "08:20~13:50"
   },
   {
    "route": "1000번",
    "order": "11",
    "driver": "김우섭",
    "car": "4609호",
    "shift": "오전",
    "time": "08:40~14:10"
   },
   {
    "route": "1000번",
    "order": "12",
    "driver": "이상호",
    "car": "4569호",
    "shift": "오전",
    "time": "09:00~14:30"
   },
   {
    "route": "1000번",
    "order": "01",
    "driver": "이정제",
    "car": "4527호",
    "shift": "오후",
    "time": "13:30~22:45"
   },
   {
    "route": "1000번",
    "order": "02",
    "driver": "이영인",
    "car": "4502호",
    "shift": "오후",
    "time": "13:55~23:05"
   },
   {
    "route": "1000번",
    "order": "03",
    "driver": "고지한",
    "car": "4578호",
    "shift": "오후",
    "time": "14:20~23:25"
   },
   {
    "route": "1000번",
    "order": "04",
    "driver": "박철성",
    "car": "4595호",
    "shift": "오후",
    "time": "14:45~23:45"
   },
   {
    "route": "1000번",
    "order": "05",
    "driver": "신채완",
    "car": "4601호",
    "shift": "오후",
    "time": "15:05~24:05"
   },
   {
    "route": "1000번",
    "order": "06",
    "driver": "임병수",
    "car": "4548호",
    "shift": "오후",
    "time": "15:25~24:30"
   },
   {
    "route": "1000번",
    "order": "07",
    "driver": "유선태",
    "car": "4515호",
    "shift": "오후",
    "time": "15:45~21:05"
   },
   {
    "route": "1000번",
    "order": "08",
    "driver": "한상천",
    "car": "4589호",
    "shift": "오후",
    "time": "16:05~21:20"
   },
   {
    "route": "1000번",
    "order": "09",
    "driver": "임성호",
    "car": "4784호",
    "shift": "오후",
    "time": "16:25~21:40"
   },
   {
    "route": "1000번",
    "order": "10",
    "driver": "이일석",
    "car": "4587호",
    "shift": "오후",
    "time": "16:45~22:00"
   },
   {
    "route": "1000번",
    "order": "11",
    "driver": "한영익",
    "car": "4609호",
    "shift": "오후",
    "time": "17:05~22:15"
   },
   {
    "route": "1000번",
    "order": "12",
    "driver": "유정호",
    "car": "4569호",
    "shift": "오후",
    "time": "17:25~22:30"
   },
   {
    "route": "1400번",
    "order": "01",
    "driver": "이준표",
    "car": "4759호",
    "shift": "오전",
    "time": "05:00~10:25"
   },
   {
    "route": "1400번",
    "order": "02",
    "driver": "최석호",
    "car": "4742호",
    "shift": "오전",
    "time": "05:25~10:55"
   },
   {
    "route": "1400번",
    "order": "03",
    "driver": "조용길",
    "car": "4743호",
    "shift": "오전",
    "time": "05:50~11:25"
   },
   {
    "route": "1400번",
    "order": "04",
    "driver": "이우관",
    "car": "4732호",
    "shift": "오전",
    "time": "06:10~11:55"
   },
   {
    "route": "1400번",
    "order": "05",
    "driver": "김대환",
    "car": "1694호",
    "shift": "오전",
    "time": "06:30~12:25"
   },
   {
    "route": "1400번",
    "order": "06",
    "driver": "김필균",
    "car": "4719호",
    "shift": "오전",
    "time": "06:50~12:55"
   },
   {
    "route": "1400번",
    "order": "07",
    "driver": "홍순헌",
    "car": "4740호",
    "shift": "오전",
    "time": "07:10~13:25"
   },
   {
    "route": "1400번",
    "order": "08",
    "driver": "우기종",
    "car": "4547호",
    "shift": "오전",
    "time": "07:30~13:50"
   },
   {
    "route": "1400번",
    "order": "09",
    "driver": "이후기",
    "car": "4738호",
    "shift": "오전",
    "time": "07:50~14:15"
   },
   {
    "route": "1400번",
    "order": "10",
    "driver": "우근제",
    "car": "4561호",
    "shift": "오전",
    "time": "08:10~14:40"
   },
   {
    "route": "1400번",
    "order": "11",
    "driver": "김수원",
    "car": "4744호",
    "shift": "오전",
    "time": "08:30~15:00"
   },
   {
    "route": "1400번",
    "order": "01",
    "driver": "김영석",
    "car": "4759호",
    "shift": "오후",
    "time": "14:00~20:20"
   },
   {
    "route": "1400번",
    "order": "02",
    "driver": "이시행",
    "car": "4742호",
    "shift": "오후",
    "time": "14:30~20:40"
   },
   {
    "route": "1400번",
    "order": "03",
    "driver": "한승연",
    "car": "4743호",
    "shift": "오후",
    "time": "15:00~21:00"
   },
   {
    "route": "1400번",
    "order": "04",
    "driver": "이건희",
    "car": "4732호",
    "shift": "오후",
    "time": "15:30~21:20"
   },
   {
    "route": "1400번",
    "order": "05",
    "driver": "이수동",
    "car": "1694호",
    "shift": "오후",
    "time": "16:00~21:45"
   },
   {
    "route": "1400번",
    "order": "06",
    "driver": "김영기",
    "car": "4719호",
    "shift": "오후",
    "time": "16:25~22:10"
   },
   {
    "route": "1400번",
    "order": "07",
    "driver": "유송현",
    "car": "4740호",
    "shift": "오후",
    "time": "16:50~22:35"
   },
   {
    "route": "1400번",
    "order": "08",
    "driver": "이세훈",
    "car": "4547호",
    "shift": "오후",
    "time": "17:15~23:00"
   },
   {
    "route": "1400번",
    "order": "09",
    "driver": "박수성",
    "car": "4738호",
    "shift": "오후",
    "time": "17:40~23:30"
   },
   {
    "route": "1400번",
    "order": "10",
    "driver": "조한규",
    "car": "4561호",
    "shift": "오후",
    "time": "18:05~24:00"
   },
   {
    "route": "1400번",
    "order": "11",
    "driver": "강부근",
    "car": "4744호",
    "shift": "오후",
    "time": "18:30~24:30"
   },
   {
    "route": "1500번",
    "order": "01",
    "driver": "백승련",
    "car": "1674호",
    "shift": "오전",
    "time": "05:00~10:50"
   },
   {
    "route": "1500번",
    "order": "02",
    "driver": "강대철",
    "car": "1673호",
    "shift": "오전",
    "time": "05:25~11:10"
   },
   {
    "route": "1500번",
    "order": "03",
    "driver": "박은영",
    "car": "4570호",
    "shift": "오전",
    "time": "05:50~11:30"
   },
   {
    "route": "1500번",
    "order": "04",
    "driver": "박철희",
    "car": "4540호",
    "shift": "오전",
    "time": "06:15~11:50"
   },
   {
    "route": "1500번",
    "order": "05",
    "driver": "신대환",
    "car": "4576호",
    "shift": "오전",
    "time": "06:40~12:10"
   },
   {
    "route": "1500번",
    "order": "06",
    "driver": "정연수",
    "car": "4575호",
    "shift": "오전",
    "time": "07:05~12:30"
   },
   {
    "route": "1500번",
    "order": "07",
    "driver": "김태훈",
    "car": "4709호",
    "shift": "오전",
    "time": "07:30~12:50"
   },
   {
    "route": "1500번",
    "order": "08",
    "driver": "옥현우",
    "car": "4518호",
    "shift": "오전",
    "time": "07:50~13:10"
   },
   {
    "route": "1500번",
    "order": "09",
    "driver": "차익민",
    "car": "4517호",
    "shift": "오전",
    "time": "08:10~13:30"
   },
   {
    "route": "1500번",
    "order": "10",
    "driver": "김재우",
    "car": "4614호",
    "shift": "오전",
    "time": "08:30~13:50"
   },
   {
    "route": "1500번",
    "order": "11",
    "driver": "고효식",
    "car": "4708호",
    "shift": "오전",
    "time": "08:50~14:10"
   },
   {
    "route": "1500번",
    "order": "12",
    "driver": "김형수",
    "car": "4565호",
    "shift": "오전",
    "time": "09:10~14:30"
   },
   {
    "route": "1500번",
    "order": "01",
    "driver": "구재훈",
    "car": "1674호",
    "shift": "오후",
    "time": "13:30~22:40"
   },
   {
    "route": "1500번",
    "order": "02",
    "driver": "박희철",
    "car": "1673호",
    "shift": "오후",
    "time": "13:50~23:00"
   },
   {
    "route": "1500번",
    "order": "03",
    "driver": "박준혁",
    "car": "4570호",
    "shift": "오후",
    "time": "14:10~23:20"
   },
   {
    "route": "1500번",
    "order": "04",
    "driver": "김석주",
    "car": "4540호",
    "shift": "오후",
    "time": "14:30~23:40"
   },
   {
    "route": "1500번",
    "order": "05",
    "driver": "윤병우",
    "car": "4576호",
    "shift": "오후",
    "time": "14:50~24:05"
   },
   {
    "route": "1500번",
    "order": "06",
    "driver": "최명배",
    "car": "4575호",
    "shift": "오후",
    "time": "15:15~24:30"
   },
   {
    "route": "1500번",
    "order": "07",
    "driver": "조병배",
    "car": "4709호",
    "shift": "오후",
    "time": "15:40~21:05"
   },
   {
    "route": "1500번",
    "order": "08",
    "driver": "김남수",
    "car": "4518호",
    "shift": "오후",
    "time": "16:05~21:20"
   },
   {
    "route": "1500번",
    "order": "09",
    "driver": "정진용",
    "car": "4517호",
    "shift": "오후",
    "time": "16:30~21:35"
   },
   {
    "route": "1500번",
    "order": "10",
    "driver": "이광희",
    "car": "4614호",
    "shift": "오후",
    "time": "16:55~21:50"
   },
   {
    "route": "1500번",
    "order": "11",
    "driver": "조현수",
    "car": "4708호",
    "shift": "오후",
    "time": "17:20~22:05"
   },
   {
    "route": "1500번",
    "order": "12",
    "driver": "이현우",
    "car": "4565호",
    "shift": "오후",
    "time": "17:40~22:20"
   }
  ],
  "2027-01-03": [
   {
    "route": "9500번",
    "order": "01",
    "driver": "이성은",
    "car": "4590호",
    "shift": "오전",
    "time": "05:00~11:45"
   },
   {
    "route": "9500번",
    "order": "02",
    "driver": "김석봉",
    "car": "4721호",
    "shift": "오전",
    "time": "05:25~12:15"
   },
   {
    "route": "9500번",
    "order": "03",
    "driver": "이철범",
    "car": "4602호",
    "shift": "오전",
    "time": "05:50~12:45"
   },
   {
    "route": "9500번",
    "order": "04",
    "driver": "정진승",
    "car": "4536호",
    "shift": "오전",
    "time": "06:15~13:20"
   },
   {
    "route": "9500번",
    "order": "05",
    "driver": "김철",
    "car": "4566호",
    "shift": "오전",
    "time": "06:40~13:55"
   },
   {
    "route": "9500번",
    "order": "06",
    "driver": "배정민",
    "car": "4603호",
    "shift": "오전",
    "time": "07:05~09:20"
   },
   {
    "route": "9500번",
    "order": "07",
    "driver": "최준영",
    "car": "4516호",
    "shift": "오전",
    "time": "07:30~09:50"
   },
   {
    "route": "9500번",
    "order": "08",
    "driver": "최남규",
    "car": "4574호",
    "shift": "오전",
    "time": "08:00~10:20"
   },
   {
    "route": "9500번",
    "order": "09",
    "driver": "권현태",
    "car": "4585호",
    "shift": "오전",
    "time": "08:20~10:50"
   },
   {
    "route": "9500번",
    "order": "10",
    "driver": "전진호",
    "car": "4559호",
    "shift": "오전",
    "time": "08:50~11:15"
   },
   {
    "route": "9500번",
    "order": "01",
    "driver": "오경화",
    "car": "4590호",
    "shift": "오후",
    "time": "15:00~22:05"
   },
   {
    "route": "9500번",
    "order": "02",
    "driver": "나경채",
    "car": "4721호",
    "shift": "오후",
    "time": "15:30~22:35"
   },
   {
    "route": "9500번",
    "order": "03",
    "driver": "최영현",
    "car": "4602호",
    "shift": "오후",
    "time": "16:00~23:05"
   },
   {
    "route": "9500번",
    "order": "04",
    "driver": "신윤환",
    "car": "4536호",
    "shift": "오후",
    "time": "16:35~23:45"
   },
   {
    "route": "9500번",
    "order": "05",
    "driver": "박국관",
    "car": "4566호",
    "shift": "오후",
    "time": "17:40~24:30"
   },
   {
    "route": "9500번",
    "order": "06",
    "driver": "이수용",
    "car": "4603호",
    "shift": "오후",
    "time": "12:30~19:30"
   },
   {
    "route": "9500번",
    "order": "07",
    "driver": "조큰빛",
    "car": "4516호",
    "shift": "오후",
    "time": "13:00~20:25"
   },
   {
    "route": "9500번",
    "order": "08",
    "driver": "김승범",
    "car": "4574호",
    "shift": "오후",
    "time": "13:30~20:50"
   },
   {
    "route": "9500번",
    "order": "09",
    "driver": "석성근",
    "car": "4585호",
    "shift": "오후",
    "time": "14:00~21:15"
   },
   {
    "route": "9500번",
    "order": "10",
    "driver": "송준석",
    "car": "4559호",
    "shift": "오후",
    "time": "14:30~21:40"
   },
   {
    "route": "1000번",
    "order": "01",
    "driver": "정상오",
    "car": "4589호",
    "shift": "오전",
    "time": "05:00~10:40"
   },
   {
    "route": "1000번",
    "order": "02",
    "driver": "강신천",
    "car": "4784호",
    "shift": "오전",
    "time": "05:25~11:00"
   },
   {
    "route": "1000번",
    "order": "03",
    "driver": "김기원",
    "car": "4587호",
    "shift": "오전",
    "time": "05:50~11:20"
   },
   {
    "route": "1000번",
    "order": "04",
    "driver": "이상호",
    "car": "4569호",
    "shift": "오전",
    "time": "06:15~11:40"
   },
   {
    "route": "1000번",
    "order": "05",
    "driver": "김교일",
    "car": "4527호",
    "shift": "오전",
    "time": "06:35~12:00"
   },
   {
    "route": "1000번",
    "order": "06",
    "driver": "최재의",
    "car": "4579호",
    "shift": "오전",
    "time": "06:55~12:20"
   },
   {
    "route": "1000번",
    "order": "07",
    "driver": "심서준",
    "car": "4578호",
    "shift": "오전",
    "time": "07:15~12:40"
   },
   {
    "route": "1000번",
    "order": "08",
    "driver": "이광헌",
    "car": "4595호",
    "shift": "오전",
    "time": "07:40~13:00"
   },
   {
    "route": "1000번",
    "order": "09",
    "driver": "이영호",
    "car": "4601호",
    "shift": "오전",
    "time": "08:00~13:20"
   },
   {
    "route": "1000번",
    "order": "10",
    "driver": "박기현",
    "car": "4548호",
    "shift": "오전",
    "time": "08:20~13:40"
   },
   {
    "route": "1000번",
    "order": "11",
    "driver": "이창수",
    "car": "1439호",
    "shift": "오전",
    "time": "08:40~14:00"
   },
   {
    "route": "1000번",
    "order": "12",
    "driver": "허원",
    "car": "4515호",
    "shift": "오전",
    "time": "09:00~14:20"
   },
   {
    "route": "1000번",
    "order": "01",
    "driver": "한상천",
    "car": "4589호",
    "shift": "오후",
    "time": "13:25~22:45"
   },
   {
    "route": "1000번",
    "order": "02",
    "driver": "임성호",
    "car": "4784호",
    "shift": "오후",
    "time": "13:50~23:00"
   },
   {
    "route": "1000번",
    "order": "03",
    "driver": "유영옥",
    "car": "4587호",
    "shift": "오후",
    "time": "14:15~23:20"
   },
   {
    "route": "1000번",
    "order": "04",
    "driver": "김현",
    "car": "4569호",
    "shift": "오후",
    "time": "14:40~23:40"
   },
   {
    "route": "1000번",
    "order": "05",
    "driver": "이정제",
    "car": "4527호",
    "shift": "오후",
    "time": "15:00~24:05"
   },
   {
    "route": "1000번",
    "order": "06",
    "driver": "김준영",
    "car": "4579호",
    "shift": "오후",
    "time": "15:20~24:30"
   },
   {
    "route": "1000번",
    "order": "07",
    "driver": "고지한",
    "car": "4578호",
    "shift": "오후",
    "time": "15:40~21:00"
   },
   {
    "route": "1000번",
    "order": "08",
    "driver": "박철성",
    "car": "4595호",
    "shift": "오후",
    "time": "16:00~21:20"
   },
   {
    "route": "1000번",
    "order": "09",
    "driver": "구태준",
    "car": "4601호",
    "shift": "오후",
    "time": "16:20~21:40"
   },
   {
    "route": "1000번",
    "order": "10",
    "driver": "임병수",
    "car": "4548호",
    "shift": "오후",
    "time": "16:40~22:00"
   },
   {
    "route": "1000번",
    "order": "11",
    "driver": "김덕권",
    "car": "1439호",
    "shift": "오후",
    "time": "17:00~22:15"
   },
   {
    "route": "1000번",
    "order": "12",
    "driver": "김성태",
    "car": "4515호",
    "shift": "오후",
    "time": "17:20~22:30"
   },
   {
    "route": "1400번",
    "order": "01",
    "driver": "이후기",
    "car": "4738호",
    "shift": "오전",
    "time": "05:00~10:25"
   },
   {
    "route": "1400번",
    "order": "02",
    "driver": "한흥석",
    "car": "4561호",
    "shift": "오전",
    "time": "05:25~10:55"
   },
   {
    "route": "1400번",
    "order": "03",
    "driver": "최민혁",
    "car": "4726호",
    "shift": "오전",
    "time": "05:50~11:25"
   },
   {
    "route": "1400번",
    "order": "04",
    "driver": "주득균",
    "car": "1677호",
    "shift": "오전",
    "time": "06:10~11:55"
   },
   {
    "route": "1400번",
    "order": "05",
    "driver": "조용길",
    "car": "4743호",
    "shift": "오전",
    "time": "06:30~12:25"
   },
   {
    "route": "1400번",
    "order": "06",
    "driver": "김태훈",
    "car": "4732호",
    "shift": "오전",
    "time": "06:50~12:55"
   },
   {
    "route": "1400번",
    "order": "07",
    "driver": "김대환",
    "car": "1694호",
    "shift": "오전",
    "time": "07:10~13:25"
   },
   {
    "route": "1400번",
    "order": "08",
    "driver": "김병두",
    "car": "4718호",
    "shift": "오전",
    "time": "07:30~13:50"
   },
   {
    "route": "1400번",
    "order": "09",
    "driver": "김필균",
    "car": "4719호",
    "shift": "오전",
    "time": "07:50~14:15"
   },
   {
    "route": "1400번",
    "order": "10",
    "driver": "정선우",
    "car": "4758호",
    "shift": "오전",
    "time": "08:10~14:40"
   },
   {
    "route": "1400번",
    "order": "11",
    "driver": "홍순헌",
    "car": "4740호",
    "shift": "오전",
    "time": "08:30~15:00"
   },
   {
    "route": "1400번",
    "order": "01",
    "driver": "박수성",
    "car": "4738호",
    "shift": "오후",
    "time": "14:00~20:20"
   },
   {
    "route": "1400번",
    "order": "02",
    "driver": "추성호",
    "car": "4561호",
    "shift": "오후",
    "time": "14:30~20:40"
   },
   {
    "route": "1400번",
    "order": "03",
    "driver": "문건우",
    "car": "4726호",
    "shift": "오후",
    "time": "15:00~21:00"
   },
   {
    "route": "1400번",
    "order": "04",
    "driver": "이창근",
    "car": "1677호",
    "shift": "오후",
    "time": "15:30~21:20"
   },
   {
    "route": "1400번",
    "order": "05",
    "driver": "한승연",
    "car": "4743호",
    "shift": "오후",
    "time": "16:00~21:45"
   },
   {
    "route": "1400번",
    "order": "06",
    "driver": "이건희",
    "car": "4732호",
    "shift": "오후",
    "time": "16:25~22:10"
   },
   {
    "route": "1400번",
    "order": "07",
    "driver": "김제학",
    "car": "1694호",
    "shift": "오후",
    "time": "16:50~22:35"
   },
   {
    "route": "1400번",
    "order": "08",
    "driver": "손혜연",
    "car": "4718호",
    "shift": "오후",
    "time": "17:15~23:00"
   },
   {
    "route": "1400번",
    "order": "09",
    "driver": "김영기",
    "car": "4719호",
    "shift": "오후",
    "time": "17:40~23:30"
   },
   {
    "route": "1400번",
    "order": "10",
    "driver": "권오화",
    "car": "4758호",
    "shift": "오후",
    "time": "18:05~24:00"
   },
   {
    "route": "1400번",
    "order": "11",
    "driver": "유송현",
    "car": "4740호",
    "shift": "오후",
    "time": "18:30~24:30"
   },
   {
    "route": "1500번",
    "order": "01",
    "driver": "차익민",
    "car": "4517호",
    "shift": "오전",
    "time": "05:00~10:20"
   },
   {
    "route": "1500번",
    "order": "02",
    "driver": "김재우",
    "car": "4614호",
    "shift": "오전",
    "time": "05:20~10:35"
   },
   {
    "route": "1500번",
    "order": "03",
    "driver": "정영석",
    "car": "4708호",
    "shift": "오전",
    "time": "05:40~10:50"
   },
   {
    "route": "1500번",
    "order": "04",
    "driver": "백승련",
    "car": "1674호",
    "shift": "오전",
    "time": "06:00~11:05"
   },
   {
    "route": "1500번",
    "order": "05",
    "driver": "강대철",
    "car": "1673호",
    "shift": "오전",
    "time": "06:20~11:20"
   },
   {
    "route": "1500번",
    "order": "06",
    "driver": "김지현",
    "car": "4586호",
    "shift": "오전",
    "time": "06:40~11:40"
   },
   {
    "route": "1500번",
    "order": "07",
    "driver": "이창원",
    "car": "4599호",
    "shift": "오전",
    "time": "07:00~12:05"
   },
   {
    "route": "1500번",
    "order": "08",
    "driver": "신대환",
    "car": "4576호",
    "shift": "오전",
    "time": "07:20~12:30"
   },
   {
    "route": "1500번",
    "order": "09",
    "driver": "정연수",
    "car": "4575호",
    "shift": "오전",
    "time": "07:40~12:55"
   },
   {
    "route": "1500번",
    "order": "10",
    "driver": "박희형",
    "car": "4558호",
    "shift": "오전",
    "time": "08:00~13:20"
   },
   {
    "route": "1500번",
    "order": "11",
    "driver": "김효철",
    "car": "4709호",
    "shift": "오전",
    "time": "08:20~13:45"
   },
   {
    "route": "1500번",
    "order": "12",
    "driver": "옥현우",
    "car": "4518호",
    "shift": "오전",
    "time": "08:40~14:10"
   },
   {
    "route": "1500번",
    "order": "01",
    "driver": "정진용",
    "car": "4517호",
    "shift": "오후",
    "time": "13:15~22:20"
   },
   {
    "route": "1500번",
    "order": "02",
    "driver": "박태민",
    "car": "4614호",
    "shift": "오후",
    "time": "13:40~22:45"
   },
   {
    "route": "1500번",
    "order": "03",
    "driver": "이지윤",
    "car": "4708호",
    "shift": "오후",
    "time": "14:05~23:10"
   },
   {
    "route": "1500번",
    "order": "04",
    "driver": "구재훈",
    "car": "1674호",
    "shift": "오후",
    "time": "14:30~23:35"
   },
   {
    "route": "1500번",
    "order": "05",
    "driver": "박희철",
    "car": "1673호",
    "shift": "오후",
    "time": "14:55~24:00"
   },
   {
    "route": "1500번",
    "order": "06",
    "driver": "이종운",
    "car": "4586호",
    "shift": "오후",
    "time": "15:20~24:30"
   },
   {
    "route": "1500번",
    "order": "07",
    "driver": "한수홍",
    "car": "4599호",
    "shift": "오후",
    "time": "15:40~20:30"
   },
   {
    "route": "1500번",
    "order": "08",
    "driver": "윤병우",
    "car": "4576호",
    "shift": "오후",
    "time": "16:00~20:45"
   },
   {
    "route": "1500번",
    "order": "09",
    "driver": "최명배",
    "car": "4575호",
    "shift": "오후",
    "time": "16:20~21:00"
   },
   {
    "route": "1500번",
    "order": "10",
    "driver": "김희화",
    "car": "4558호",
    "shift": "오후",
    "time": "16:40~21:20"
   },
   {
    "route": "1500번",
    "order": "11",
    "driver": "김병훈",
    "car": "4709호",
    "shift": "오후",
    "time": "17:00~21:40"
   },
   {
    "route": "1500번",
    "order": "12",
    "driver": "이수동",
    "car": "4518호",
    "shift": "오후",
    "time": "17:20~22:00"
   }
  ],
  "2027-01-04": [
   {
    "route": "9500번",
    "order": "01",
    "driver": "조현수",
    "car": "4602호",
    "shift": "오전",
    "time": "05:00~11:30"
   },
   {
    "route": "9500번",
    "order": "02",
    "driver": "정진승",
    "car": "4536호",
    "shift": "오전",
    "time": "05:10~11:50"
   },
   {
    "route": "9500번",
    "order": "03",
    "driver": "김철",
    "car": "4566호",
    "shift": "오전",
    "time": "05:30~12:10"
   },
   {
    "route": "9500번",
    "order": "04",
    "driver": "김기세",
    "car": "4603호",
    "shift": "오전",
    "time": "05:50~12:30"
   },
   {
    "route": "9500번",
    "order": "05",
    "driver": "최준영",
    "car": "4516호",
    "shift": "오전",
    "time": "06:10~12:50"
   },
   {
    "route": "9500번",
    "order": "06",
    "driver": "최남규",
    "car": "4574호",
    "shift": "오전",
    "time": "06:30~13:20"
   },
   {
    "route": "9500번",
    "order": "07",
    "driver": "이세주",
    "car": "4591호",
    "shift": "오전",
    "time": "06:50~13:55"
   },
   {
    "route": "9500번",
    "order": "08",
    "driver": "이철범",
    "car": "4585호",
    "shift": "오전",
    "time": "07:10~09:30"
   },
   {
    "route": "9500번",
    "order": "09",
    "driver": "전진호",
    "car": "4559호",
    "shift": "오전",
    "time": "07:30~09:50"
   },
   {
    "route": "9500번",
    "order": "10",
    "driver": "정기만",
    "car": "4707호",
    "shift": "오전",
    "time": "07:50~10:10"
   },
   {
    "route": "9500번",
    "order": "11",
    "driver": "이성은",
    "car": "4590호",
    "shift": "오전",
    "time": "08:10~10:30"
   },
   {
    "route": "9500번",
    "order": "12",
    "driver": "김석봉",
    "car": "4721호",
    "shift": "오전",
    "time": "08:30~10:50"
   },
   {
    "route": "9500번",
    "order": "13",
    "driver": "유희도",
    "car": "4541호",
    "shift": "오전",
    "time": "08:50~11:10"
   },
   {
    "route": "9500번",
    "order": "01",
    "driver": "한수홍",
    "car": "4602호",
    "shift": "오후",
    "time": "15:30~22:30"
   },
   {
    "route": "9500번",
    "order": "02",
    "driver": "신윤환",
    "car": "4536호",
    "shift": "오후",
    "time": "15:50~22:50"
   },
   {
    "route": "9500번",
    "order": "03",
    "driver": "박국관",
    "car": "4566호",
    "shift": "오후",
    "time": "16:10~23:10"
   },
   {
    "route": "9500번",
    "order": "04",
    "driver": "강신원",
    "car": "4603호",
    "shift": "오후",
    "time": "16:30~23:30"
   },
   {
    "route": "9500번",
    "order": "05",
    "driver": "조큰빛",
    "car": "4516호",
    "shift": "오후",
    "time": "16:50~23:50"
   },
   {
    "route": "9500번",
    "order": "06",
    "driver": "김승범",
    "car": "4574호",
    "shift": "오후",
    "time": "17:10~24:10"
   },
   {
    "route": "9500번",
    "order": "07",
    "driver": "김성화",
    "car": "4591호",
    "shift": "오후",
    "time": "18:00~24:30"
   },
   {
    "route": "9500번",
    "order": "08",
    "driver": "김병훈",
    "car": "4585호",
    "shift": "오후",
    "time": "12:30~20:00"
   },
   {
    "route": "9500번",
    "order": "09",
    "driver": "송준석",
    "car": "4559호",
    "shift": "오후",
    "time": "13:10~20:50"
   },
   {
    "route": "9500번",
    "order": "10",
    "driver": "신원호",
    "car": "4707호",
    "shift": "오후",
    "time": "13:45~21:10"
   },
   {
    "route": "9500번",
    "order": "11",
    "driver": "오경화",
    "car": "4590호",
    "shift": "오후",
    "time": "14:20~21:30"
   },
   {
    "route": "9500번",
    "order": "12",
    "driver": "나경채",
    "car": "4721호",
    "shift": "오후",
    "time": "14:45~21:50"
   },
   {
    "route": "9500번",
    "order": "13",
    "driver": "오현준",
    "car": "4541호",
    "shift": "오후",
    "time": "15:10~22:10"
   },
   {
    "route": "1000번",
    "order": "01",
    "driver": "이광헌",
    "car": "4595호",
    "shift": "오전",
    "time": "05:00~10:25"
   },
   {
    "route": "1000번",
    "order": "02",
    "driver": "김종식",
    "car": "4601호",
    "shift": "오전",
    "time": "05:20~10:45"
   },
   {
    "route": "1000번",
    "order": "03",
    "driver": "박기현",
    "car": "4548호",
    "shift": "오전",
    "time": "05:40~11:05"
   },
   {
    "route": "1000번",
    "order": "04",
    "driver": "이창수",
    "car": "1439호",
    "shift": "오전",
    "time": "05:55~11:25"
   },
   {
    "route": "1000번",
    "order": "05",
    "driver": "유선태",
    "car": "4515호",
    "shift": "오전",
    "time": "06:10~11:40"
   },
   {
    "route": "1000번",
    "order": "06",
    "driver": "이영호",
    "car": "4589호",
    "shift": "오전",
    "time": "06:25~12:00"
   },
   {
    "route": "1000번",
    "order": "07",
    "driver": "강신천",
    "car": "4784호",
    "shift": "오전",
    "time": "06:45~12:15"
   },
   {
    "route": "1000번",
    "order": "08",
    "driver": "김기원",
    "car": "4587호",
    "shift": "오전",
    "time": "07:05~12:30"
   },
   {
    "route": "1000번",
    "order": "09",
    "driver": "한영익",
    "car": "4609호",
    "shift": "오전",
    "time": "07:25~12:45"
   },
   {
    "route": "1000번",
    "order": "10",
    "driver": "허원",
    "car": "4569호",
    "shift": "오전",
    "time": "07:40~13:05"
   },
   {
    "route": "1000번",
    "order": "11",
    "driver": "김교일",
    "car": "4527호",
    "shift": "오전",
    "time": "07:55~13:25"
   },
   {
    "route": "1000번",
    "order": "12",
    "driver": "최재의",
    "car": "4579호",
    "shift": "오전",
    "time": "08:10~13:45"
   },
   {
    "route": "1000번",
    "order": "13",
    "driver": "이영인",
    "car": "4502호",
    "shift": "오전",
    "time": "08:25~14:05"
   },
   {
    "route": "1000번",
    "order": "14",
    "driver": "김봉석",
    "car": "4578호",
    "shift": "오전",
    "time": "08:40~14:25"
   },
   {
    "route": "1000번",
    "order": "01",
    "driver": "박철성",
    "car": "4595호",
    "shift": "오후",
    "time": "13:30~22:50"
   },
   {
    "route": "1000번",
    "order": "02",
    "driver": "김성태",
    "car": "4601호",
    "shift": "오후",
    "time": "13:50~23:05"
   },
   {
    "route": "1000번",
    "order": "03",
    "driver": "임병수",
    "car": "4548호",
    "shift": "오후",
    "time": "14:10~23:20"
   },
   {
    "route": "1000번",
    "order": "04",
    "driver": "김덕권",
    "car": "1439호",
    "shift": "오후",
    "time": "14:30~23:35"
   },
   {
    "route": "1000번",
    "order": "05",
    "driver": "이흥희",
    "car": "4515호",
    "shift": "오후",
    "time": "14:50~23:50"
   },
   {
    "route": "1000번",
    "order": "06",
    "driver": "주정호",
    "car": "4589호",
    "shift": "오후",
    "time": "15:10~24:10"
   },
   {
    "route": "1000번",
    "order": "07",
    "driver": "임성호",
    "car": "4784호",
    "shift": "오후",
    "time": "15:30~24:30"
   },
   {
    "route": "1000번",
    "order": "08",
    "driver": "유영옥",
    "car": "4587호",
    "shift": "오후",
    "time": "15:50~21:05"
   },
   {
    "route": "1000번",
    "order": "09",
    "driver": "김우섭",
    "car": "4609호",
    "shift": "오후",
    "time": "16:10~21:20"
   },
   {
    "route": "1000번",
    "order": "10",
    "driver": "김운",
    "car": "4569호",
    "shift": "오후",
    "time": "16:25~21:35"
   },
   {
    "route": "1000번",
    "order": "11",
    "driver": "이정제",
    "car": "4527호",
    "shift": "오후",
    "time": "16:40~21:50"
   },
   {
    "route": "1000번",
    "order": "12",
    "driver": "김준영",
    "car": "4579호",
    "shift": "오후",
    "time": "16:55~22:05"
   },
   {
    "route": "1000번",
    "order": "13",
    "driver": "김현태",
    "car": "4502호",
    "shift": "오후",
    "time": "17:10~22:20"
   },
   {
    "route": "1000번",
    "order": "14",
    "driver": "신채완",
    "car": "4578호",
    "shift": "오후",
    "time": "17:25~22:35"
   },
   {
    "route": "1400번",
    "order": "01",
    "driver": "김필균",
    "car": "4719호",
    "shift": "오전",
    "time": "05:00~10:30"
   },
   {
    "route": "1400번",
    "order": "02",
    "driver": "정선우",
    "car": "4758호",
    "shift": "오전",
    "time": "05:15~10:50"
   },
   {
    "route": "1400번",
    "order": "03",
    "driver": "주득균",
    "car": "4740호",
    "shift": "오전",
    "time": "05:30~11:10"
   },
   {
    "route": "1400번",
    "order": "04",
    "driver": "이세훈",
    "car": "4547호",
    "shift": "오전",
    "time": "05:45~11:30"
   },
   {
    "route": "1400번",
    "order": "05",
    "driver": "이후기",
    "car": "4738호",
    "shift": "오전",
    "time": "06:00~11:50"
   },
   {
    "route": "1400번",
    "order": "06",
    "driver": "김태훈",
    "car": "4561호",
    "shift": "오전",
    "time": "06:15~12:10"
   },
   {
    "route": "1400번",
    "order": "07",
    "driver": "강부근",
    "car": "4744호",
    "shift": "오전",
    "time": "06:30~12:30"
   },
   {
    "route": "1400번",
    "order": "08",
    "driver": "최민혁",
    "car": "4726호",
    "shift": "오전",
    "time": "06:45~12:50"
   },
   {
    "route": "1400번",
    "order": "09",
    "driver": "이남희",
    "car": "4759호",
    "shift": "오전",
    "time": "07:00~13:10"
   },
   {
    "route": "1400번",
    "order": "10",
    "driver": "이시행",
    "car": "4742호",
    "shift": "오전",
    "time": "07:15~13:30"
   },
   {
    "route": "1400번",
    "order": "11",
    "driver": "임경환",
    "car": "1677호",
    "shift": "오전",
    "time": "07:30~13:50"
   },
   {
    "route": "1400번",
    "order": "12",
    "driver": "조용길",
    "car": "4743호",
    "shift": "오전",
    "time": "07:45~14:10"
   },
   {
    "route": "1400번",
    "order": "13",
    "driver": "한흥석",
    "car": "4732호",
    "shift": "오전",
    "time": "08:00~14:30"
   },
   {
    "route": "1400번",
    "order": "14",
    "driver": "김대환",
    "car": "1694호",
    "shift": "오전",
    "time": "08:15~14:50"
   },
   {
    "route": "1400번",
    "order": "15",
    "driver": "김병두",
    "car": "4718호",
    "shift": "오전",
    "time": "08:30~15:10"
   },
   {
    "route": "1400번",
    "order": "01",
    "driver": "김영기",
    "car": "4719호",
    "shift": "오후",
    "time": "14:00~20:25"
   },
   {
    "route": "1400번",
    "order": "02",
    "driver": "권오화",
    "car": "4758호",
    "shift": "오후",
    "time": "14:20~20:40"
   },
   {
    "route": "1400번",
    "order": "03",
    "driver": "김제학",
    "car": "4740호",
    "shift": "오후",
    "time": "14:40~20:55"
   },
   {
    "route": "1400번",
    "order": "04",
    "driver": "우기종",
    "car": "4547호",
    "shift": "오후",
    "time": "15:00~21:10"
   },
   {
    "route": "1400번",
    "order": "05",
    "driver": "박수성",
    "car": "4738호",
    "shift": "오후",
    "time": "15:20~21:25"
   },
   {
    "route": "1400번",
    "order": "06",
    "driver": "박태민",
    "car": "4561호",
    "shift": "오후",
    "time": "15:40~21:40"
   },
   {
    "route": "1400번",
    "order": "07",
    "driver": "김수원",
    "car": "4744호",
    "shift": "오후",
    "time": "16:00~21:55"
   },
   {
    "route": "1400번",
    "order": "08",
    "driver": "문건우",
    "car": "4726호",
    "shift": "오후",
    "time": "16:20~22:15"
   },
   {
    "route": "1400번",
    "order": "09",
    "driver": "고효식",
    "car": "4759호",
    "shift": "오후",
    "time": "16:40~22:30"
   },
   {
    "route": "1400번",
    "order": "10",
    "driver": "최석호",
    "car": "4742호",
    "shift": "오후",
    "time": "17:00~22:50"
   },
   {
    "route": "1400번",
    "order": "11",
    "driver": "이창근",
    "car": "1677호",
    "shift": "오후",
    "time": "17:20~23:10"
   },
   {
    "route": "1400번",
    "order": "12",
    "driver": "한승연",
    "car": "4743호",
    "shift": "오후",
    "time": "17:40~23:25"
   },
   {
    "route": "1400번",
    "order": "13",
    "driver": "김현",
    "car": "4732호",
    "shift": "오후",
    "time": "18:00~23:45"
   },
   {
    "route": "1400번",
    "order": "14",
    "driver": "추성호",
    "car": "1694호",
    "shift": "오후",
    "time": "18:15~24:05"
   },
   {
    "route": "1400번",
    "order": "15",
    "driver": "손혜연",
    "car": "4718호",
    "shift": "오후",
    "time": "18:30~24:30"
   },
   {
    "route": "1500번",
    "order": "01",
    "driver": "정연수",
    "car": "4575호",
    "shift": "오전",
    "time": "05:00~09:50"
   },
   {
    "route": "1500번",
    "order": "02",
    "driver": "박희형",
    "car": "4558호",
    "shift": "오전",
    "time": "05:15~10:05"
   },
   {
    "route": "1500번",
    "order": "03",
    "driver": "조병배",
    "car": "4709호",
    "shift": "오전",
    "time": "05:35~10:20"
   },
   {
    "route": "1500번",
    "order": "04",
    "driver": "신범준",
    "car": "4518호",
    "shift": "오전",
    "time": "05:50~10:35"
   },
   {
    "route": "1500번",
    "order": "05",
    "driver": "차익민",
    "car": "4517호",
    "shift": "오전",
    "time": "06:00~10:50"
   },
   {
    "route": "1500번",
    "order": "06",
    "driver": "박동환",
    "car": "4614호",
    "shift": "오전",
    "time": "06:10~11:05"
   },
   {
    "route": "1500번",
    "order": "07",
    "driver": "정영석",
    "car": "4708호",
    "shift": "오전",
    "time": "06:20~11:20"
   },
   {
    "route": "1500번",
    "order": "08",
    "driver": "이현우",
    "car": "4565호",
    "shift": "오전",
    "time": "06:30~11:35"
   },
   {
    "route": "1500번",
    "order": "09",
    "driver": "김효철",
    "car": "1674호",
    "shift": "오전",
    "time": "06:40~11:50"
   },
   {
    "route": "1500번",
    "order": "10",
    "driver": "강대철",
    "car": "1673호",
    "shift": "오전",
    "time": "06:50~12:05"
   },
   {
    "route": "1500번",
    "order": "11",
    "driver": "김지현",
    "car": "4586호",
    "shift": "오전",
    "time": "07:05~12:20"
   },
   {
    "route": "1500번",
    "order": "12",
    "driver": "박준혁",
    "car": "4570호",
    "shift": "오전",
    "time": "07:20~12:40"
   },
   {
    "route": "1500번",
    "order": "13",
    "driver": "이창원",
    "car": "4599호",
    "shift": "오전",
    "time": "07:35~13:00"
   },
   {
    "route": "1500번",
    "order": "14",
    "driver": "김석주",
    "car": "4540호",
    "shift": "오전",
    "time": "07:50~13:25"
   },
   {
    "route": "1500번",
    "order": "15",
    "driver": "이일석",
    "car": "4576호",
    "shift": "오전",
    "time": "08:10~13:50"
   },
   {
    "route": "1500번",
    "order": "01",
    "driver": "최명배",
    "car": "4575호",
    "shift": "오후",
    "time": "13:00~22:10"
   },
   {
    "route": "1500번",
    "order": "02",
    "driver": "김희화",
    "car": "4558호",
    "shift": "오후",
    "time": "13:25~22:25"
   },
   {
    "route": "1500번",
    "order": "03",
    "driver": "문명열",
    "car": "4709호",
    "shift": "오후",
    "time": "13:50~22:40"
   },
   {
    "route": "1500번",
    "order": "04",
    "driver": "구태준",
    "car": "4518호",
    "shift": "오후",
    "time": "14:10~22:55"
   },
   {
    "route": "1500번",
    "order": "05",
    "driver": "정진용",
    "car": "4517호",
    "shift": "오후",
    "time": "14:25~23:15"
   },
   {
    "route": "1500번",
    "order": "06",
    "driver": "이수동",
    "car": "4614호",
    "shift": "오후",
    "time": "14:40~23:40"
   },
   {
    "route": "1500번",
    "order": "07",
    "driver": "이지윤",
    "car": "4708호",
    "shift": "오후",
    "time": "14:55~24:05"
   },
   {
    "route": "1500번",
    "order": "08",
    "driver": "김형수",
    "car": "4565호",
    "shift": "오후",
    "time": "15:10~24:30"
   },
   {
    "route": "1500번",
    "order": "09",
    "driver": "박영하",
    "car": "1674호",
    "shift": "오후",
    "time": "15:25~20:25"
   },
   {
    "route": "1500번",
    "order": "10",
    "driver": "박희철",
    "car": "1673호",
    "shift": "오후",
    "time": "15:40~20:40"
   },
   {
    "route": "1500번",
    "order": "11",
    "driver": "이종운",
    "car": "4586호",
    "shift": "오후",
    "time": "15:55~20:55"
   },
   {
    "route": "1500번",
    "order": "12",
    "driver": "박은영",
    "car": "4570호",
    "shift": "오후",
    "time": "16:10~21:10"
   },
   {
    "route": "1500번",
    "order": "13",
    "driver": "최현호",
    "car": "4599호",
    "shift": "오후",
    "time": "16:25~21:25"
   },
   {
    "route": "1500번",
    "order": "14",
    "driver": "박철희",
    "car": "4540호",
    "shift": "오후",
    "time": "16:35~21:40"
   },
   {
    "route": "1500번",
    "order": "15",
    "driver": "정재현",
    "car": "4576호",
    "shift": "오후",
    "time": "16:45~21:55"
   }
  ]
 },
 "myDates": [
  {
   "key": "2026-12-29",
   "label": "12/29",
   "dow": "화",
   "type": "휴무",
   "route": "9500번",
   "order": "-",
   "car": "-",
   "trips": [],
   "note": "고정 근무자 휴무"
  },
  {
   "key": "2026-12-30",
   "label": "12/30",
   "dow": "수",
   "type": "오전",
   "route": "9500번",
   "order": "03",
   "car": "4559호",
   "firstStart": "05:30",
   "trips": [
    "1회차 05:30~09:10",
    "2회차 09:50~13:40"
   ],
   "note": ""
  },
  {
   "key": "2026-12-31",
   "label": "12/31",
   "dow": "목",
   "type": "오전",
   "route": "9500번",
   "order": "12",
   "car": "4559호",
   "firstStart": "08:30",
   "trips": [
    "1회차 08:30~12:20",
    "2회차 없음"
   ],
   "note": "마니버스 온라인 교육 마감일 · 예비차 4613호"
  },
  {
   "key": "2027-01-01",
   "label": "1/1",
   "dow": "금",
   "type": "오전",
   "route": "9500번",
   "order": "06",
   "car": "4559호",
   "firstStart": "07:05",
   "trips": [
    "1회차 07:05~09:20",
    "2회차 없음"
   ],
   "note": ""
  },
  {
   "key": "2027-01-02",
   "label": "1/2",
   "dow": "토",
   "type": "휴무",
   "route": "9500번",
   "order": "-",
   "car": "-",
   "trips": [],
   "note": "고정 근무자 휴무"
  },
  {
   "key": "2027-01-03",
   "label": "1/3",
   "dow": "일",
   "type": "오후",
   "route": "9500번",
   "order": "10",
   "car": "4559호",
   "firstStart": "14:30",
   "trips": [
    "2회차 14:30~16:55",
    "3회차 19:50~21:40",
    "4회차 없음"
   ],
   "note": ""
  },
  {
   "key": "2027-01-04",
   "label": "1/4",
   "dow": "월",
   "type": "오후",
   "route": "9500번",
   "order": "09",
   "car": "4559호",
   "firstStart": "13:10",
   "trips": [
    "2회차 13:10~17:20",
    "3회차 18:35~22:30",
    "4회차 없음"
   ],
   "note": ""
  }
 ]
};
