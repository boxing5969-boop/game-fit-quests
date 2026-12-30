// 앱 DB 열쇠 함수 — REST rpc 로 부른다(클로드 execute_sql 대신). 열쇠는 본문에만 싣고 로그에 찍지 않는다.

export class Db {
  constructor(cfg, key, fetchImpl = globalThis.fetch) {
    this.url = cfg.supabaseUrl.replace(/\/$/, "");
    this.anon = cfg.anonKey;
    this.key = key;
    this.by = cfg.by;
    this.fetch = fetchImpl;
  }

  async rpc(name, args = {}) {
    const res = await this.fetch(`${this.url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        apikey: this.anon,
        Authorization: `Bearer ${this.anon}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_key: this.key, ...args }),
      signal: AbortSignal.timeout(30000), // 답이 안 오면 회차가 40분 제한까지 매달리지 않게(12/30)
    });
    const text = await res.text();
    if (!res.ok) {
      const err = new Error(`DB ${name} ${res.status}: ${text.slice(0, 160)}`);
      err.status = res.status;
      throw err;
    }
    return text ? JSON.parse(text) : null;
  }

  runBegin() { return this.rpc("broj_run_begin"); }
  /** 실행 방식 program · program_claude · claude (12/17 — 앱 「브로제이」 칸 옵션) */
  robotMode() { return this.rpc("broj_robot_mode"); }
  runFinish(runId, result, note) {
    return this.rpc("broj_run_finish", { p_run: runId, p_result: result, p_note: note ?? null });
  }
  entryPending() { return this.rpc("broj_entry_pending"); }
  kwsaPending() { return this.rpc("kwsa_broj_pending"); }
  naverPending() { return this.rpc("naver_broj_pending"); }
  photoPending() { return this.rpc("broj_photo_pending"); }

  entryMark(orderId, status, note, customer = null, detail = null) {
    return this.rpc("broj_entry_mark", {
      p_order: orderId, p_status: status, p_note: note, p_customer: customer, p_detail: detail, p_by: this.by,
    });
  }
  kwsaMark(phone, status, note, customer = null) {
    return this.rpc("kwsa_broj_mark", { p_phone: phone, p_status: status, p_note: note, p_customer: customer, p_by: this.by });
  }
  naverMark(id, status, note, customer = null) {
    return this.rpc("naver_broj_mark", { p_id: id, p_status: status, p_note: note, p_customer: customer, p_by: this.by });
  }
  holdMark(requestId, status, note, customer = null, detail = null) {
    return this.rpc("broj_hold_mark", {
      p_request: requestId, p_status: status, p_note: note, p_customer: customer, p_detail: detail, p_by: this.by,
    });
  }
  /** 양도 기록(12/17) — done · skipped · desk · failed(3번이면 데스크) */
  transferMark(requestId, status, note, customer = null, detail = null) {
    return this.rpc("broj_transfer_mark", {
      p_request: requestId, p_status: status, p_note: note, p_customer: customer, p_detail: detail, p_by: this.by,
    });
  }
  /** 사진을 올렸다 — sentAt 은 그 사진을 보낸 때(올리는 사이 새로 찍어 보냈으면 새것을 「올림」으로 적고 지우지 않게 · 12/31) */
  photoUploaded(userId, sentAt = null) { return this.rpc("broj_photo_mark_uploaded", { p_user: userId, p_by: this.by, ...(sentAt ? { p_sent: sentAt } : {}) }); }
  /** 락커 · 운동복 날짜 맞추기(12/30) — 오늘 할 차례인가 → { due, mode } */
  rentalDue(force = false) { return this.rpc("broj_rental_due", { p_force: force }); }
  /** 번호마다 끝나는 날(tap.rentalRows)을 보낸다 — 적을지(apply) 세기만 할지(report)는 DB 설정이 정한다 */
  rentalSync(rows, meta) { return this.rpc("broj_rental_sync", { p_rows: rows, p_meta: meta, p_by: this.by }); }
  photoWithdrawDone(userId) { return this.rpc("broj_photo_withdraw_done", { p_user: userId }); }

  /** 대표님 휴대폰 앱 알림(마이복서153 알림함 + 휴대폰 알림) — 함수가 아직 없으면 false */
  async notify(title, body) {
    for (let i = 0; i < 2; i += 1) { // 잠깐 끊긴 것이면 한 번 더(같은 글은 DB 가 10분 안에 두 번 보내지 않는다)
      try {
        await this.rpc("broj_robot_notify", { p_title: title, p_body: body });
        return true;
      } catch {
        if (i === 0) await new Promise((r) => setTimeout(r, 1500));
      }
    }
    return false;
  }

  /** 판매 한 건 기록 — 종류에 맞는 함수로 */
  markJob(job, status, note, customer = null, detail = null) {
    if (job.kind === "kwsa") return this.kwsaMark(job.id, status, note, customer);
    if (job.kind === "naver") return this.naverMark(job.id, status, note, customer);
    return this.entryMark(job.id, status, note, customer, detail);
  }
}
