// 🗂 마이복서153 전체 메뉴 — 한 곳에서 정의한다 (2026-09-29 대표님: 처음 접속하면 전체 메뉴가 먼저 보이게).
//
// 홈 첫 화면의 메뉴 그리드(HomeMenuGrid)와 하단 '전체' 탭 시트가 같은 목록·같은 버튼을 쓴다.
// 메뉴를 더하거나 빼면 여기만 고치면 두 곳이 같이 바뀐다.
// 2026-10-18 대표님: "연관성 있는 메뉴는 하나에 붙여줘" → 묶음(folder) 칸 6개 + 단독 칸 (21칸 → 10~11칸).
// 하단 탭에 이미 있는 홈·훈련·랭킹은 넣지 않는다 (전체메뉴 중복 제거 — 기존 규칙 유지).
// 2026-10-18 대표님: "전체 메뉴에서 수강권 결제·양도·환불·홀딩 메뉴 하나로" → '수강권' 칸 (/membership 한 화면에 다 있다).
// 2026-09-29 대표님: 로그인하면 전체 메뉴만 — 예전 홈 화면(라이센스 카드·오늘의 할 일·순위)은 1번 메뉴 'MY복서'(/myboxer) 안으로.
//
// glyph = 153 글리프 이름 (components/icons/menuGlyphs.ts) — 이모지 대신 우리 스타일로 직접 그린 아이콘.
// 2026-11-08: 사람마다 순서 · 폴더 · 이름을 고치고 바로가기를 더 넣는다 — lib/menuLayout.ts (여기는 기본 목록).
//   여기에 새 칸을 넣으면 메뉴를 고친 사람에게도 끝(또는 그 묶음 끝)에 저절로 붙는다.
import type { MenuGlyphName } from "@/components/icons/menuGlyphs";

export interface AppMenuItem {
  path: string;
  label: string;
  glyph: MenuGlyphName;
  /** 이 조건이 켜진 사람에게만 보인다 — diet: 다이어트 프로그램 회원 · staff: 코치님·지점장·운영진 ·
   *  office: 지점 회의실이 켜진 지점의 지도진 · 대표님 (서버 office_me) ·
   *  market: 우리 지점 153 마켓이 켜져 있다 (서버 market_home — 2026-11-17) ·
   *  crm: 관장 · 지점장 · 본사이고 CRM 켠 지점 (서버 crm_scope — 2026-11-27) ·
   *  money: 돈을 보는 분 — 대표님 · 회계매니저 (서버 biz_home — 2026-11-28 사업자 가계부) ·
   *  ringcam: 볼 수 있는 링 카메라가 있는 분 (서버 ringcam_view — 처음엔 대표님만 · 2026-12-02) ·
   *  ringrec: 우리 지점에 링 카메라가 있다 — 영상 찍기 (서버 sparvid_self_status.available — 2026-12-03) ·
   *  team153: 153 대표선수단이 켜져 있다 — 대회 기간(서버 team153_me.on · app_settings team153 · 2026-12-10) ·
   *  world: 웰니스 월드에 들어갈 수 있다 (서버 world_me.why — 처음엔 대표님만 · 2026-12-29) */
  requires?: "diet" | "staff" | "office" | "market" | "crm" | "money" | "ringcam" | "ringrec" | "team153" | "world";
}

/**
 * 묶음 — 연관 메뉴를 한 칸에 모은다 (2026-10-18 대표님: "전체 메뉴 정리 — 연관성 있는 메뉴는 하나에 붙여줘").
 * 누르면 그 줄 아래에 안의 메뉴가 펼쳐진다 (HomeMenuGrid). 남은 메뉴가 하나뿐이면 묶음 없이 그 메뉴로 바로 간다.
 */
export interface AppMenuFolder {
  folder: string;
  label: string;
  items: readonly AppMenuItem[];
}

export type AppMenuEntry = AppMenuItem | AppMenuFolder;

export const isMenuFolder = (e: AppMenuEntry): e is AppMenuFolder => "items" in e;

export const APP_MENU: readonly AppMenuEntry[] = [
  // MY복서 — 예전 홈 화면(내 라이센스·오늘의 할 일·순위). 1번 자리 고정.
  { path: "/myboxer", label: "MY복서", glyph: "myboxer" },
  // 153 대표선수단 — 대회에 나가는 153 팀(준비물 체크 · 일정 · 필승 가이드 · 대회 안내 · 대표선수 명단). 대회 기간에만 (2026-12-10 · 문서 86)
  { path: "/team", label: "대표선수단", glyph: "medal", requires: "team153" },
  // 지점 회의실 — 코치님·지점장·운영진만 (회원에게는 칸 자체가 없다 · 서버도 office_* · strategy_* 를 코치진만 받는다).
  //   탭 두 개: 사무실(지도진 가상 사무실 · 회의 채팅 — 사무실이 켜진 지점만, 지금은 선릉역점) · 전략 회의(지시·전략 · 오늘 프로그램 · 수업 기록 · 영상).
  //   2026-10-29 대표님 "둘다 비슷한 기능이라 지점회의실에 전략 회의실 기능을 넣어주고 전략회의실은 메뉴에서 빼줘"
  //   → 예전 '전략 회의실' 칸(/messages?tab=strategy)을 빼고, 이 칸을 코치진 모두에게(사무실이 없는 지점은 전략 회의만).
  //   같은 날 대표님 "지점 회의실이란 이름 153운영본부라고 이름 바꾸고" → 이름 153운영본부 · 탭 「근무」(근무 시간 · 시간표 · 대타 · 연장)
  { path: "/office", label: "153운영본부", glyph: "chat", requires: "staff" },
  // 153OS CRM — 153운영본부 「CRM」 탭 바로가기(할 일 · 회원 · 고객 · 회원 카드, 읽기만). 관장 · 지점장 · 본사만
  //   2026-11-27 대표님 「다음가자」(관장님 앱 ② · 결정 4 「운영본부 새 탭 + 메뉴 바로가기」 · 선릉역점부터)
  { path: "/office?tab=crm", label: "153OS CRM", glyph: "idcard", requires: "crm" },
  // 사업자 가계부 — 153운영본부 「매출」 › 사업자 가계부 바로가기(사업자마다 통장 · 카드 내역 · 비용 · 순이익 연결). 대표님 · 회계매니저만
  //   2026-11-28 대표님 「전체 메뉴에 사업자 별로 153복싱짐 칠금점 153복싱짐 선릉역점 등등 사업자 가계부 내역을 만들고 따로 관리할수있는 도록 메뉴 만들어줘」
  // 지점 매출 — 153운영본부 「매출」 탭 바로가기(선릉 · 칠금 + 매출만 보는 역삼 · 잠실 · 1년 1개월 달마다). 대표님 · 회계매니저만
  //   2026-12-22 대표님 「마이복서 153에 역삼이랑 잠실도 매출 내가 알 수 있도록 메뉴 만들어줘」 · 「1년 1개월 매달 집계」
  { path: "/office?tab=sales", label: "지점 매출", glyph: "membership", requires: "money" },
  { path: "/office?tab=sales&view=ledger", label: "사업자 가계부", glyph: "ledger", requires: "money" },
  // 링 카메라 — 링 위 지금 화면 · 10초 영상 · 경기 영상 · 유튜브 보관 연결. 볼 수 있는 카메라가 있는 분만(처음엔 대표님)
  //   2026-12-02 대표님 「타이머쪽에 배치말고 따로 메뉴만들어서 볼수있게 해줘」 → 타이머 「스파링 기록」 맨 위 카드를 이 칸으로(훈련 탭 + ?ringcam=1)
  { path: "/missions?ringcam=1", label: "링 카메라", glyph: "camera", requires: "ringcam" },
  // 영상 칸 두 개 — 회원은 MY복서 바로 다음(위 칸들은 코치진 · 관장 · 대표님만), 코치진은 153운영본부 · 링 카메라 다음(2026-12-04).
  // 영상 찍기 — 링 카메라가 있는 지점 회원 · 코치님. 누르면 훈련 탭 「링 영상 찍기 · 받기」 창이 「지금 찍기」로 바로 열린다
  //   2026-12-03 밤 대표님 「회원님들이 영상 촬영 홈화면에도 있고 전체 화면에도 있고 직관적이고 심플하게」
  { path: "/missions?selfrec=live", label: "영상 찍기", glyph: "camera", requires: "ringrec" },
  // 내 영상 — 내가 찍은 · 받은 · 올린 훈련 영상만 바로(훈련 탭 「훈련 영상」 창이 「내 영상」 칸으로 열린다). 회원 모두
  //   2026-12-04 대표님 「메뉴를 만들어서 회원님들이 본인의 영상을 볼수있도록 하자」 · 묶음 「훈련 도구 › 훈련 영상」은 그대로(우리 지점 영상부터)
  { path: "/missions?sparvid=mine", label: "내 영상", glyph: "play" },
  // 로드맵 — 랭크업(/rank-up): 40단계 길 · 리그별 레벨업 기준 · 타이틀매치 · 단증 도전.
  //   2026-10-10 하단 '랭크업' 탭을 뺀 뒤 MY복서 라이센스 카드 승급 막대로만 들어갈 수 있었다.
  //   2026-10-30 대표님 "로드맵 메뉴가 안 보여" → 회원 메뉴 2번째 칸(코치진은 153운영본부 다음).
  //   2026-12-04 그 앞에 영상 칸(「영상 찍기」 · 「내 영상」) — 회원은 3~4번째 · 코치진은 영상 칸 다음.
  { path: "/rank-up", label: "로드맵", glyph: "roadmap" },
  // 성향 검사 — 나의 153 성향(84문항) · 마음 지도(2부). 내 운동 기록 아래쪽에만 있어 찾기 어렵던 것을 따로 뺐다
  //   2026-12-24 대표님 「성향검사 메뉴를 따로 만들어서 전체메뉴에 보이게 해줘」 · 묶음 없이 단독 칸
  { path: "/my-style", label: "성향 검사", glyph: "style" },
  // 웰니스 월드 — 온라인 체육관(걸어 다니며 만나고 운동 · 음식 · 마음을 돌보는 3D). 문을 연 사람에게만(처음엔 대표님)
  //   2026-12-29 대표님 「선릉역 회원님들이 접속하면 같이 모일수있도록」 · 문서 107
  { path: "/world", label: "웰니스 월드", glyph: "world", requires: "world" },
  // 영상 미션 — 153플레이(레벨 미션 영상, 월드 탭은 관리자만) + 타이틀매치(레벨 10·20·30·40 심사 동작 영상, 2026-10-01)
  {
    folder: "videos",
    label: "영상 미션",
    items: [
      { path: "/library", label: "153플레이", glyph: "play" },
      { path: "/title-match", label: "타이틀매치", glyph: "titlematch" },
    ],
  },
  // 영상으로 배우기 — 실전 기술(관장님 시합 · 스파링 기술 영상 · 최근 것이 맨 위) + 동작 배우기(훈련 탭 동작 카드)
  //   2026-12-24 대표님 「실전 기술 메뉴 전체메뉴에 넣어줘 영상으로 배우기 실전기술 안에 넣어주고」 · 문서 98
  {
    folder: "learn",
    label: "영상으로 배우기",
    items: [
      { path: "/missions?learn=1&shelf=real", label: "실전 기술", glyph: "glove" },
      { path: "/missions?learn=1&shelf=basics", label: "동작 배우기", glyph: "play" },
    ],
  },
  // 훈련 도구 — 복싱 트레이닝 · 붕대 감기(12단계 설명서·집 연습 미션, 칸 그림 = 붕대 감은 주먹) · 훈련 라이브러리 · 수업 루틴
  {
    folder: "training",
    label: "훈련 도구",
    items: [
      { path: "/minigame", label: "복싱 트레이닝", glyph: "glove" },
      // 금고 탈출 (2026-12-14) — 키즈 수업 체력훈련 방탈출 · 로그인 없이도 열리는 주소(체육관 태블릿 · TV) · 문서 89
      { path: "/kids/vault", label: "금고 탈출", glyph: "vault" },
      // 복싱 타이머 (2026-11-22) — 훈련 탭 위에 뜨는 라운드 타이머 화면 (주소는 훈련 탭 + ?timer=1)
      { path: "/missions?timer=1", label: "복싱 타이머", glyph: "bell" },
      // 콤보 구령 (2026-12-31 · 문서 110) — 코치 목소리가 연타 · 샌드백 · 섀도 콤보를 부른다 (타이머 화면의 두 번째 칸)
      { path: "/missions?timer=combo", label: "콤보 구령", glyph: "glove" },
      // 훈련 영상 (2026-11-25 스파링 영상 → 11-26 회원이 직접 올리기) — 레벨 상관없이 우리 지점 · 내 영상 (훈련 탭 + ?sparvid=1)
      { path: "/missions?sparvid=1", label: "훈련 영상", glyph: "play" },
      { path: "/handwrap", label: "붕대 감기", glyph: "handwrap" },
      // 2026-11-13 회원은 훈련 탭 「영상으로 배우기」로 옮겼다 — 코치진만 (카드 보기 · 고치기). 옛 주소 · 내 바로가기는 그리로 넘겨 준다
      { path: "/training-library", label: "훈련 라이브러리", glyph: "books", requires: "staff" },
      { path: "/routines", label: "수업 루틴", glyph: "clipboard" },
    ],
  },
  // 스케줄러 — 예전 홈 첫 화면 '운동 달력'(출석 도장 · 오늘의 체크 · 나만의 체크 · 운동 약속 · 153 일정)
  //   2026-12-03 대표님 「마이복서153 스케줄러 기능 홈화면에서 빼주고 전체메뉴에 넣어줘」
  { path: "/scheduler", label: "스케줄러", glyph: "calendar" },
  // 153 챌린지 — 킹 보드(왕좌). 라우트는 /myboxer/quest 유지 (DB anchor 호환).
  { path: "/myboxer/quest", label: "153 챌린지", glyph: "crown" },
  // 커뮤니티 — 153 커뮤니티 + 메시지(DM, 같은 지점 회원·코치님과 1:1). 안 읽은 메시지 수가 칸 오른쪽 위에 뜬다.
  {
    folder: "community",
    label: "커뮤니티",
    items: [
      { path: "/myboxer/community", label: "153 커뮤니티", glyph: "chat" },
      { path: "/messages", label: "메시지", glyph: "dm" },
    ],
  },
  { path: "/myboxer/visualization", label: "153마인드셋", glyph: "mind" },
  // 수강권 — 결제 · 양도 · 환불 · 홀딩을 한 칸에서 (2026-10-18). 하단 탭에서 빠진 뒤 내정보 안에만 있던 것을 다시 메뉴로.
  { path: "/membership", label: "수강권", glyph: "membership" },
  // 153 마켓 — 복싱 용품(주문 → 데스크 결제 → 체육관 수령). 우리 지점 마켓이 켜져 있을 때만 (2026-11-17 · 선릉역점 시범).
  { path: "/market", label: "153 마켓", glyph: "market", requires: "market" },
  // 153다이어트 — profiles.diet_program_enabled 가 켜진 회원만.
  { path: "/diet", label: "153다이어트", glyph: "bowl", requires: "diet" },
  // 153 안내 — 공지사항 · 우리 지점 · 가이드 · 153이란? · 단증혜택
  //   2026-11-02: 공지사항(/notices) · 우리 지점(/branch — 소개 · 코치 · 후기)은 일일경영리포트(153OS)에서 쓴 것을 보여 준다.
  {
    folder: "about",
    label: "153 안내",
    items: [
      { path: "/notices", label: "공지사항", glyph: "bell" },
      { path: "/branch", label: "우리 지점", glyph: "glove" },
      { path: "/guide", label: "가이드", glyph: "compass" },
      { path: "/about/153", label: "153이란?", glyph: "fish" },
      { path: "/cert-benefits", label: "단증혜택", glyph: "medal" },
    ],
  },
  // 의견·신고 — 1:1 문의(지점 운영진 창구 · 153OS 문의함, 2026-11-02) + 설문·고객의 소리(경영리포트 만족도 조사·소리함, 참여 보상)
  //   + 앱 오류 신고(대표님에게 바로)
  {
    folder: "voice",
    label: "의견·신고",
    items: [
      { path: "/inquiries", label: "1:1 문의", glyph: "dm" },
      { path: "/survey", label: "설문·소리함", glyph: "survey" },
      { path: "/feedback", label: "오류 신고", glyph: "bell" },
    ],
  },
  // 내 정보 — 내정보 · 캐릭터 · 설정
  {
    folder: "me",
    label: "내 정보",
    items: [
      { path: "/mypage", label: "내정보", glyph: "idcard" },
      { path: "/character-studio", label: "캐릭터", glyph: "avatar" },
      { path: "/settings", label: "설정", glyph: "gear" },
    ],
  },
];

/** 회원에게 보일 메뉴 — 조건에 안 맞는 메뉴를 빼고, 하나만 남은 묶음은 그 메뉴로 펼친다 */
export const buildAppMenu = (opts: {
  diet: boolean;
  staff?: boolean;
  office?: boolean;
  market?: boolean;
  crm?: boolean;
  money?: boolean;
  ringcam?: boolean;
  ringrec?: boolean;
  team153?: boolean;
  world?: boolean;
  hide?: (path: string) => boolean;
}): AppMenuEntry[] => {
  const visible = (m: AppMenuItem) =>
    (m.requires !== "diet" || opts.diet) &&
    (m.requires !== "staff" || opts.staff === true) &&
    (m.requires !== "office" || opts.office === true) &&
    (m.requires !== "market" || opts.market === true) &&
    (m.requires !== "crm" || opts.crm === true) &&
    (m.requires !== "money" || opts.money === true) &&
    (m.requires !== "ringcam" || opts.ringcam === true) &&
    (m.requires !== "ringrec" || opts.ringrec === true) &&
    (m.requires !== "team153" || opts.team153 === true) &&
    (m.requires !== "world" || opts.world === true) &&
    !opts.hide?.(m.path);
  const out: AppMenuEntry[] = [];
  for (const e of APP_MENU) {
    if (!isMenuFolder(e)) {
      if (visible(e)) out.push(e);
      continue;
    }
    const items = e.items.filter(visible);
    if (items.length === 1) out.push(items[0]);
    else if (items.length > 1) out.push({ ...e, items });
  }
  return out;
};

/** 펼친 목록 — 묶음 안의 메뉴까지 한 줄로 (검색·테스트용) */
export const flatAppMenu = (opts: {
  diet: boolean;
  staff?: boolean;
  office?: boolean;
  market?: boolean;
  crm?: boolean;
  money?: boolean;
  ringcam?: boolean;
  ringrec?: boolean;
  team153?: boolean;
  world?: boolean;
}): AppMenuItem[] =>
  buildAppMenu(opts).flatMap((e) => (isMenuFolder(e) ? [...e.items] : [e]));
