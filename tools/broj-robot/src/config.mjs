// 설정 — 노트북 %USERPROFILE%\.153broj\robot.json (없어도 기본값으로 돈다) + 환경변수.
// 비밀값(브로제이 열쇠)은 저장소에 두지 않는다: %USERPROFILE%\.153broj\export-key.txt 또는 환경변수 BROJ_EXPORT_KEY.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const HOME_DIR = process.env.BROJ_HOME || join(homedir(), ".153broj");

const DEFAULTS = {
  // 앱 DB(마이복서153) — 공개 앱 키(누구나 보는 키 · 열쇠 함수만 부른다)
  supabaseUrl: "https://whnczhxyjmyywhlfbgsd.supabase.co",
  anonKey: "sb_publishable_FeW9OXw5ZzQ4jDGzpo2rvw_GILQCOeX",
  brojBase: "https://crm.broj.co.kr",
  os153Url: "https://153-boxing-os.pages.dev/",
  os153SyncUrl: "https://153-boxing-os-api.boxing5969.workers.dev/api/broj/sync/members",
  os153BranchId: "5a4e9165-38b6-4e4e-8e6d-62d5cf1ce850", // 선릉역점
  // 브라우저: 노트북에 깔린 크롬('chrome') · 로봇 전용 프로필 폴더(대표님 평소 크롬과 따로)
  browserChannel: "chrome",
  headless: true,
  slowMoMs: 0,
  // 환불 기록: 'skip'(건너뛰고 알림 · 월요일 시험 전 기본) | 'auto'(지시문 6번대로 기록)
  refundMode: "skip",
  // 기록에 남는 이름(앱 「브로제이」 칸 · 실행 기록)
  by: "프로그램·노트북",
  // 한 동작 기다림(ms)
  stepTimeoutMs: 15000,
};

export function loadConfig(env = process.env) {
  const file = join(HOME_DIR, "robot.json");
  let fromFile = {};
  if (existsSync(file)) {
    fromFile = JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, ""));
  }
  const cfg = { ...DEFAULTS, ...fromFile };
  if (env.BROJ_HEADLESS) cfg.headless = env.BROJ_HEADLESS !== "0";
  cfg.homeDir = HOME_DIR;
  cfg.profileDir = cfg.profileDir || join(HOME_DIR, "browser-profile");
  cfg.photoDir = cfg.photoDir || join(HOME_DIR, "photos");
  cfg.logDir = cfg.logDir || join(HOME_DIR, "logs");
  cfg.shotDir = cfg.shotDir || join(HOME_DIR, "shots");
  cfg.lockFile = join(HOME_DIR, "robot.lock"); // PC 문지기와 같은 이름 — 두 로봇이 겹치지 않게
  cfg.journalFile = join(HOME_DIR, "journal.json"); // 결제 단추 기록(12/30 · journal.mjs)
  cfg.toldFile = join(HOME_DIR, "told.json"); // 하루 한 번만 하는 부탁(사진 지우기 · 환불 기록) — 회차마다 같은 알림이 가지 않게
  return cfg;
}

/** 브로제이 열쇠 — 화면 · 로그에 찍지 않는다 */
export function loadExportKey(env = process.env) {
  if (env.BROJ_EXPORT_KEY && env.BROJ_EXPORT_KEY.trim()) return env.BROJ_EXPORT_KEY.trim();
  const file = join(HOME_DIR, "export-key.txt");
  if (!existsSync(file)) {
    throw new Error(`열쇠 파일이 없어요: ${file} (README 「설치」 3번)`);
  }
  const key = readFileSync(file, "utf8").replace(/^﻿/, "").trim();
  if (key.length < 16) throw new Error("열쇠 파일이 비었거나 짧아요");
  return key;
}
