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
  photoUploaded(userId) { return this.rpc("broj_photo_mark_uploaded", { p_user: userId, p_by: this.by }); }
  photoWithdrawDone(userId) { return this.rpc("broj_photo_withdraw_done", { p_user: userId }); }

  /** 대표님 휴대폰 앱 알림(마이복서153 알림함 + 휴대폰 알림) — 함수가 아직 없으면 false */
  async notify(title, body) {
    try {
      await this.rpc("broj_robot_notify", { p_title: title, p_body: body });
      return true;
    } catch {
      return false;
    }
  }

  /** 판매 한 건 기록 — 종류에 맞는 함수로 */
  markJob(job, status, note, customer = null, detail = null) {
    if (job.kind === "kwsa") return this.kwsaMark(job.id, status, note, customer);
    if (job.kind === "naver") return this.naverMark(job.id, status, note, customer);
    return this.entryMark(job.id, status, note, customer, detail);
  }
}
