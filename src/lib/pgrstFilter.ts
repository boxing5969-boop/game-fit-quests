/**
 * 🔒 PostgREST 필터 글(.or() 등)에 넣는 값 — 큰따옴표로 감싸고 \ · " 를 이스케이프한다
 * (2026-12-15 보안 5가지 ① 입력값 검사 · 문서 90). 주소 · 입력값에 , ( ) . 가 들어 있어도 필터 문법을 바꾸지 못하게.
 *   supabase.from("branches").select("name").or(`code.eq.${pgrstValue(code)},name.eq.${pgrstValue(name)}`)
 */
export const pgrstValue = (v: string): string => `"${String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

/** decodeURIComponent 가 깨진 % 글자에서 던지지 않게 — 못 풀면 원래 글 그대로 */
export const safeDecodeURIComponent = (v: string): string => {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
};
