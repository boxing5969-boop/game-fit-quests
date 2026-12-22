/**
 * 📢 라이브보드 TV 2번 「체육관 공지사항」 탭 — 공지 글 정본 (2026-11-26 대표님 「우리 런칭이벤트 했던 사이니지 모니터에 체육관 공지사항
 *    탭하나 만들자 · 샤워실 최신형 린나이 대용량보일러 업그레이드를 통해 온수 끊김 문제 해결 · 회원님들이 사용하면 좋을 마이복서 153 기능
 *    공지사항은 총 3개정도만 돌아가게 만들자」 — 시간표 · 고르기는 lib/gymNotices.ts · 그리기는 components/liveBoard/GymNoticeBoard.tsx)
 *
 * 쓰는 법
 *   · 적은 차례대로 돈다(5장이면 12초씩 · 4장이면 15초씩) · 한 지점에 5장까지. 지점은 정식 이름(branches) · 기간은 from / until('YYYY-MM-DD', 둘 다 그날 포함).
 *   · 내리려면 그 칸을 지우거나 until 을 어제로. 고칠 땐 글만(id 는 그대로).
 *   · 회원 말 · 해요체 · 2~4m 거리에서 읽히게 짧게 — 글자 칸 수(TV 폭) · 153 금칙 · 긴 줄표는 시험(gymNotices.test.ts)이 본다.
 *   · 앱 기능 공지의 내용은 그 기능의 앱 업데이트 글(data/appUpdates.ts)과 같은 사실만 — 숫자는 코드 값(성향 검사 84문항 ·
 *     타이머 틀 · 마일리지 10%)과 시험이 맞춰 본다. 마일리지는 '원'으로 말하지 않는다. 예시 막대에는 그림에 「예시」가 붙는다.
 *   · 한글 AI 티 지우기(공용 스킬 im-not-ai) 거친 글 — 줄표 · 연결어미 쉼표 · 같은 끝맺음 반복 없이.
 */
import type { GymNotice } from "@/lib/gymNotices";
import { BOXRAW_CODE, BOXRAW_LINK } from "@/data/boxraw";

const SEOLLEUNG = ["153복싱짐 선릉역점"] as const;
/** 153복싱짐 네 지점 — 전 지점 행사(대회 단체 참가 등) */
const ALL_153 = ["153복싱짐 선릉역점", "153복싱짐 칠금점", "153복싱짐 잠실점", "153복싱짐 역삼점"] as const;
/** NO KO NO WIN 대회 카드 1차 · 2차가 같이 쓰는 줄(차수 · 마감 줄만 다르다) */
const NOKONOWIN_CARD = {
  branches: ALL_153,
  tag: "대회 신청",
  kicker: "1월 23일 토요일 전국 생활체육 대회",
  hook: ["153복싱짐 전 지점,", "같이 대회 나가요"],
  proofs: ["경기는 1분 30초 2라운드예요", "153 코치가 세컨으로 함께 가요", "생활체육으로 운동하면 나갈 수 있어요"],
  ease: "QR 찍고 1분이면 신청 끝나요",
  visual: { kind: "event", badge: "NO KO NO WIN", date: "1월 23일 토", time: "오전 9시", sub: "서울과기대 체육관", name: "NO KO NO WIN 대회" },
  qr: { path: "/events/nokonowin", caption: ["대회 신청", "바로 가기"] },
} as const;

export const GYM_NOTICES: readonly GymNotice[] = [
  // ⓪ 서민제 선수 방문 — 날짜 12/4 → 12/11(2026-12-02 밤 대표님 「이번주 금요일이 아니라 다음주 금요일이랴」) (2026-12-02 대표님 「이번주 금요일에 국가대표 복싱선수 서민재 선수가 방문해서 저녁에 회원님들과 함께 운동도 하고
  //    기술도 전수해준다 … 7시~부터 11시까지 운동예정 … 사이니지와 공지사항에서 홍보하자」) — 이름은 기사 표기 「서민제」(김해시체육회 복싱단).
  //    약력은 기사로 확인한 것만: 2027년 국가대표 선발 남자 60kg급(노컷뉴스 · 뉴스경남 2026-12) · 12체급 석권(2026-02) ·
  //    전국체전 금 제103회(2022) · 제105회(2024). 금요일 하루가 지나면 저절로 내려가고, 그동안 5장 상한이라 수강권 결제 공지가 잠시 빠진다.
  //    앱 팝업 글은 data/guestEvents.ts — 같은 사실만.
  //    2026-12-09 대표님 「시간을 7시 30분에서 11시로 … 사이니지 공지사항 그리고 문자 모두」 → 저녁 7시 30분~11시(문자 · 앱 공지도 같이 고침).
  {
    id: "20261202-guest-seominje",
    branches: SEOLLEUNG,
    from: "2026-12-02",
    until: "2026-12-11",
    // 2026-12-02 대표님 「서민재 선수 공지를 광고 2개마다 1번씩 나오게 배치하자」 — 그동안 수강권 결제 공지도 다시 돈다(5장 상한은 나머지에만)
    repeatEvery: 2,
    tag: "선수 방문",
    kicker: "12월 11일 금요일 저녁 7시 30분~11시",
    hook: ["국가대표 서민제 선수,", "선릉역점에 와요"],
    answer: "같이 운동하고 기술도 알려 줘요",
    proofs: ["현 복싱 국가대표 · 60kg급", "국내 최초 10체급 석권 · 지금 12체급", "전국체전 금메달 2022 · 2024"],
    ease: "그 시간에 운동하러 오시면 돼요",
    // 사진 = 2026-12-02 대표님이 채팅으로 준 사진(김해시 보도 사진 · 대통령배 10체급 석권 때) · 10체급 = CNB뉴스 2021 「한국 복싱 사상 최초」
    visual: {
      kind: "event",
      badge: "국가대표 선수 방문",
      date: "12월 11일 금",
      time: "저녁 7시 30분~11시",
      sub: "153복싱짐 선릉역점",
      name: "서민제",
      photo: "/notices/seominje-2.webp", // 2026-12-08 대표님 증명사진으로 교체 · 「현 국가대표」 = 대한복싱협회 2026 국가대표 명단
      photoAlt: "서민제 선수",
    },
  },
  // ⓪-1 NO KO NO WIN 전국 생활체육 복싱 대회 · 153복싱짐 전 지점 단체 참가 신청 (2026-12-07 대표님 「이대회 153복싱짐 전지점 참가하려고하는데
  //    참가신청 받자 … 사이니지 공지사항에 올리고 마이복서 153 앱에도 공지하자」 · 작업판 myboxer:events-nokonowin)
  //    요강: 2027-01-23(토) 오전 9시 · 서울과학기술대학교 체육관 · 1분 30초 2라운드. 대표님 결정: 코치가 세컨으로 동행 ·
  //    참가비 10만원(대회 참가비 1차 5만원 · 2차 6만원 + 대회 당일 경비, 남으면 돌려줌) — TV 에는 금액을 쓰지 않는다('원' 금액 금칙 · 금액은 신청 페이지에).
  //    QR = 정적 신청 페이지 public/events/nokonowin(로그인 없이 · 지점별 명단 · DB event_entries · 문서 81).
  //    12/7~12/9 = 1차 카드(서민제 선수 공지가 행사 자리라 일반 칸 · 그동안 5장 상한에 걸려 수강권 결제 공지가 잠시 빠진다)
  //    → 12/10~1/3 = 2차 카드. 서민제 공지가 끝나는 12/12 부터 다른 공지 2개마다 한 번(행사 자리).
  { ...NOKONOWIN_CARD, id: "20261207-nokonowin-r1", from: "2026-12-07", until: "2026-12-09", answer: "1차 신청은 12월 9일 수요일까지" },
  { ...NOKONOWIN_CARD, id: "20261210-nokonowin-r2", from: "2026-12-10", until: "2027-01-03", repeatEvery: 2, answer: "2차 신청은 1월 3일 일요일까지" },
  // ⓪-2 12월 25일(금) 크리스마스 — 레슨은 쉬고 체육관은 열려 있음 (2026-12-22 대표님 「사이니지랑 마이복서153 공지사항에 12월25일 휴무라서
  //    레슨은 없고 체육관은 개방되어있다고 안내하자」 · 앱 공지는 153OS app_notices 선릉역점 고정 · 12/25 까지)
  //    '휴무'만 크게 쓰면 체육관이 닫는 줄 알아서 칩 · 알약은 「레슨 휴무」로. 여는 시간 · 26일 이후 운영은 받은 말이 없어 쓰지 않는다.
  //    그동안 5장 상한에 걸려 수강권 결제 공지가 12/22~12/25 잠시 빠진다 · 칸 색은 산호(바로 앞 대회 카드가 금색이라).
  {
    id: "20261222-xmas-lesson-off",
    branches: SEOLLEUNG,
    from: "2026-12-22",
    until: "2026-12-25",
    tag: "레슨 휴무",
    kicker: "12월 25일 금요일 크리스마스",
    hook: ["크리스마스 하루,", "레슨은 쉬어요"],
    answer: "체육관 문은 열려 있어요",
    proofs: ["자율 운동은 마음껏 하셔도 돼요", "코치님도 하루 쉬는 날이에요", "연휴에도 땀 한 번 흘려 봐요"],
    ease: "따뜻한 성탄절 보내세요",
    visual: {
      kind: "event",
      badge: "크리스마스 레슨 휴무",
      date: "12월 25일 금",
      time: "체육관은 열어요",
      sub: "운동하러 오셔도 돼요",
      name: "크리스마스 레슨 휴무",
      icon: "gift",
    },
    tone: "coral",
  },
  // ① 체육관 소식 — 샤워실 보일러 (대표님 말: 최신형 · 린나이 · 대용량 · 온수 끊김 해결 — 그 밖의 사양은 쓰지 않는다)
  {
    id: "20261126-shower-boiler",
    branches: SEOLLEUNG,
    tag: "샤워실",
    kicker: "운동 끝나고 샤워할 때",
    hook: ["샤워실 온수,", "이제 끊기지 않아요"],
    answer: "새 보일러로 바꿨어요",
    proofs: ["최신형 린나이 보일러예요", "대용량이라 온수가 넉넉해요", "따뜻한 물로 개운하게 씻고 가세요"],
    ease: "기다려 주셔서 감사해요",
    // 그림 = 린나이 공식 제품 사진(2026-12-02 대표님이 「린나이 공식 제품 사진」 고름 · public/notices/rinnai-boiler.webp)
    visual: { kind: "shower", status: "보일러 교체 완료", photo: "/notices/rinnai-boiler.webp", photoAlt: "린나이 보일러", photoNote: "제품 이미지" },
  },
  // ② BOXRAW 공식 앰버서더 체육관 (2026-11-26 23시 대표님 「이부분도 체육관 회원님들에게는 좋은 소식이니까 공지하자」 · 「복싱계의 명품 브랜드라고
  //    소개해줘」 — MOU · 영국 대표 미팅 · 인터뷰와 사전 심사 · 300만 원 상당 장비 · 샌드백 전면 교체 · 코치 트레이닝복 지원 · 전용 링크 · 코드)
  //    QR = 대표님이 준 앰버서더 전용 링크 그대로(추적 값) · 글 · 링크 정본은 data/boxraw.ts
  {
    id: "20261126-boxraw-ambassador",
    branches: SEOLLEUNG,
    tag: "BOXRAW",
    kicker: "인터뷰와 사전 심사를 거쳐",
    hook: ["BOXRAW 공식", "앰버서더 체육관"],
    answer: "복싱계 명품 브랜드와 MOU를 맺었어요",
    proofs: ["영국 BOXRAW 대표님과 직접 미팅", "300만 원 상당 장비 · 샌드백 전면 교체", "코치님 트레이닝복도 BOXRAW 지원"],
    ease: `결제할 때 코드 ${BOXRAW_CODE} 으로 할인받아요`,
    // 제품 사진 = 153 마켓 BOXRAW 상품 사진(public/market/boxraw · 2026-12-22 TV 2번 새 판 「제품 사진」)
    visual: {
      kind: "brand",
      logo: "/market/boxraw/logo.svg",
      logoAlt: "BOXRAW",
      badge: "공식 앰버서더 체육관",
      sub: "153복싱짐 선릉역점",
      photos: ["/market/boxraw/glove-sweatband.webp", "/market/boxraw/impello-2.webp"],
    },
    qr: { path: BOXRAW_LINK, caption: ["BOXRAW", "공식몰 가기"] },
  },
  // ③ 나의 153 성향 검사 (2026-11-25 · 내 운동 기록 카드 MemberStyleCard — QR 은 ?style=1 로 카드까지 내려와 검사 창을 연다)
  {
    id: "20261126-app-style",
    branches: SEOLLEUNG,
    tag: "성향 검사",
    kicker: "같은 동작도 사람마다 배우는 법이 달라요",
    hook: ["나에게 맞는 지도법,", "코치님이 알까요?"],
    answer: "「나의 153 성향」 검사로 알려 드려요",
    proofs: ["84문항 · 10분이면 끝나요", "결과는 지도 카드로 코치님께 가요", "64가지 성향으로 알려 드려요"],
    ease: "고른 답은 나만 봐요",
    visual: {
      kind: "style",
      title: "나의 153 성향",
      // 이름은 검사의 다섯 가지 성격 이름(supabase/functions/_shared/memberStyle.ts BIG5_NAMES) 그대로 · 값은 예시
      bars: [
        { label: "꾸준함", value: 82 },
        { label: "에너지 · 사교", value: 64 },
        { label: "배려", value: 74 },
      ],
      foot: "64가지 성향 중 하나",
    },
    qr: { path: "/mypage/attendance?style=1", caption: ["성향 검사", "시작하기"] },
  },
  // ④ 복싱 타이머 (2026-11-22 · 훈련 탭 「오늘 할 것」 BoxingTimerEntry · ?timer=1 로 바로 열린다)
  {
    id: "20261126-app-timer",
    branches: SEOLLEUNG,
    tag: "복싱 타이머",
    kicker: "수업 전후로 혼자 운동할 때",
    hook: ["라운드 시간,", "누가 재 줄까요?"],
    answer: "앱 복싱 타이머가 대신 재요",
    proofs: ["라운드 · 쉬는 시간을 큰 공 소리로", "10초 전 「딱딱」으로 미리 알려 줘요", "시간 · 라운드 수도 직접 정해요"],
    ease: "훈련 탭 「오늘 할 것」에서 열어요",
    // 앱의 첫 틀 「자율 운동」(lib/boxingTimer.ts TIMER_PRESETS free) 그대로
    visual: { kind: "timer", preset: "자율 운동", clock: "3:00", round: "1라운드", rounds: 6, sub: "3분 · 쉬기 30초 · 6라운드" },
    qr: { path: "/missions?timer=1", caption: ["복싱 타이머", "열기"] },
  },
  // ⑤ 수강권 앱 결제 — 시작일 고르기(2026-11-21 · 선릉역점) · 마일리지 10%(lib/cartPricing.ts)
  {
    id: "20261126-app-pass",
    branches: SEOLLEUNG,
    tag: "수강권 결제",
    kicker: "수강권 끝나는 날이 다가오면",
    hook: ["미리 결제하면", "기간이 줄어들까요?"],
    answer: "끝난 다음 날부터 이어져요",
    proofs: ["앱 결제 때 시작일을 직접 정해요", "다음 주부터 다녀도 그날을 고르면 돼요", "마일리지로 수강료 10%까지 할인받아요"],
    ease: "결제 전에 이용 기간을 먼저 보여 줘요",
    visual: { kind: "pass", nowLabel: "지금 수강권", nowSub: "끝나는 날까지", nextLabel: "새 수강권", nextSub: "다음 날부터 이어서" },
    qr: { path: "/membership", caption: ["다음 수강권", "보기"] },
  },
];
