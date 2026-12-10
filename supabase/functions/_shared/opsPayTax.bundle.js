// 자동 생성 — 손대지 말 것. src/lib/opsPayTax.ts 를 고친 뒤: bun build src/lib/opsPayTax.ts --target=browser --format=esm --outfile=supabase/functions/_shared/opsPayTax.bundle.js (그리고 이 줄을 다시 맨 위에)
// src/lib/opsWork.ts
var OPS_LATE_GRACE_MIN = 10;
var hmToMin = (hm) => {
  const [h, m] = hm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};
var monthDates = (month) => {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: last }, (_, i) => `${y}-${String(m).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`);
};
var weekdayOf = (date) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};
var rulesOn = (staff, rules, date) => {
  if (staff.start_date && date < staff.start_date)
    return [];
  if (staff.end_date && date > staff.end_date)
    return [];
  const wd = weekdayOf(date);
  return rules.filter((r) => r.staff_id === staff.id && r.weekday === wd && r.valid_from <= date && (!r.valid_to || r.valid_to >= date)).sort((a, b) => a.start_time.localeCompare(b.start_time)).map((r) => ({ start: r.start_time, end: r.end_time }));
};
var segMin = (s) => Math.max(0, hmToMin(s.end) - hmToMin(s.start));
var overlaps = (a, b) => hmToMin(a.start) < hmToMin(b.end) && hmToMin(b.start) < hmToMin(a.end);
var computeDay = (staff, date, ctx) => {
  const mineEntries = ctx.entries.filter((e) => e.work_date === date && e.staff_id === staff.id);
  const approved = mineEntries.filter((e) => e.status === "approved");
  const off = approved.find((e) => e.kind === "off") ?? null;
  const adjust = approved.filter((e) => e.kind === "adjust").at(-1) ?? null;
  const givenAway = approved.filter((e) => e.kind === "cover");
  const overtimeMin = approved.filter((e) => e.kind === "overtime").reduce((s, e) => s + (e.minutes ?? 0), 0);
  const pending = ctx.entries.filter((e) => e.work_date === date && e.status === "pending" && (e.staff_id === staff.id || e.cover_staff_id === staff.id));
  let segs = off ? [] : rulesOn(staff, ctx.rules, date);
  for (const g of givenAway) {
    if (!g.start_time || !g.end_time)
      continue;
    segs = segs.filter((s) => !overlaps(s, { start: g.start_time, end: g.end_time }));
  }
  const coverIn = ctx.entries.filter((e) => e.work_date === date && e.kind === "cover" && e.status === "approved" && e.cover_staff_id === staff.id && e.start_time && e.end_time);
  for (const c of coverIn) {
    segs.push({ start: c.start_time, end: c.end_time, coverFor: ctx.staffById.get(c.staff_id)?.name ?? "동료" });
  }
  segs.sort((a, b) => a.start.localeCompare(b.start));
  const scheduledMin = segs.reduce((s, x) => s + segMin(x), 0);
  const checkin = ctx.checkins.find((c) => c.staff_id === staff.id && c.work_date === date)?.at_hm ?? null;
  const present = !!checkin || !staff.checkin_required;
  let creditedMin = 0;
  let status = "none";
  if (adjust) {
    creditedMin = adjust.minutes ?? 0;
    status = "adjusted";
  } else if (off) {
    status = "off";
  } else if (date > ctx.today) {
    status = scheduledMin > 0 ? "future" : "none";
  } else if (scheduledMin > 0) {
    if (present) {
      creditedMin = scheduledMin;
      const late = !!checkin && segs.length > 0 && hmToMin(checkin) > hmToMin(segs[0].start) + OPS_LATE_GRACE_MIN;
      status = date === ctx.today && ctx.nowHm && hmToMin(ctx.nowHm) < hmToMin(segs[segs.length - 1].end) ? "today" : late ? "late" : "ok";
    } else if (date === ctx.today) {
      status = "today";
    } else {
      status = "missing";
    }
  } else if (checkin) {
    status = "extra";
  }
  creditedMin += overtimeMin;
  return {
    date,
    weekday: weekdayOf(date),
    segs,
    scheduledMin,
    checkin,
    creditedMin,
    overtimeMin,
    status,
    adjust,
    pending,
    givenAway
  };
};
var weeklyScheduledMin = (staff, rules, date) => [0, 1, 2, 3, 4, 5, 6].reduce((sum, wd) => {
  const segs = rules.filter((r) => r.staff_id === staff.id && r.weekday === wd && r.valid_from <= date && (!r.valid_to || r.valid_to >= date));
  return sum + segs.reduce((s, r) => s + Math.max(0, hmToMin(r.end_time) - hmToMin(r.start_time)), 0);
}, 0);
var computeStaffMonth = (staff, month, ctx) => {
  const days = monthDates(month).map((d) => computeDay(staff, d, ctx));
  const creditedMin = days.reduce((s, d) => s + d.creditedMin, 0);
  const overtimeMin = days.reduce((s, d) => s + d.overtimeMin, 0);
  const workDays = days.filter((d) => d.creditedMin > 0).length;
  const missing = days.filter((d) => d.status === "missing").length;
  const late = days.filter((d) => d.status === "late").length;
  const pending = ctx.entries.filter((e) => e.status === "pending" && e.staff_id === staff.id).length;
  let basePay = null;
  if (staff.pay_type === "hourly" && staff.hourly_wage != null)
    basePay = Math.round(creditedMin / 60 * staff.hourly_wage);
  else if (staff.pay_type === "monthly" && staff.monthly_salary != null)
    basePay = staff.monthly_salary;
  else if (staff.pay_type === "none")
    basePay = 0;
  const ref = ctx.today >= month && ctx.today <= monthDates(month).at(-1) ? ctx.today : month;
  return {
    days,
    workDays,
    creditedMin,
    overtimeMin,
    missing,
    late,
    pending,
    basePay,
    weeklyScheduledMin: weeklyScheduledMin(staff, ctx.rules, ref)
  };
};

// src/lib/opsContract.ts
var WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
var weekSort = (a, b) => WEEK_ORDER.indexOf(a) - WEEK_ORDER.indexOf(b);
var segMin2 = (s) => Math.max(0, hmToMin(s.end) - hmToMin(s.start));
var dayWorkMin = (d) => Math.max(0, d.segs.reduce((s, x) => s + segMin2(x), 0) - Math.max(0, d.breakMin));
var weeklyWorkMin = (days) => days.reduce((s, d) => s + dayWorkMin(d), 0);
var weeklyHolidayMin = (weeklyMin) => weeklyMin < 15 * 60 ? 0 : Math.min(8 * 60, Math.round(weeklyMin / (40 * 60) * 8 * 60));
var dayGapMin = (d) => {
  const segs = [...d.segs].sort((a, b) => a.start.localeCompare(b.start));
  let gap = 0;
  for (let i = 1;i < segs.length; i++)
    gap += Math.max(0, hmToMin(segs[i].start) - hmToMin(segs[i - 1].end));
  return gap;
};
var requiredBreakMin = (d) => {
  const work = dayWorkMin(d);
  return work >= 480 ? 60 : work >= 240 ? 30 : 0;
};
var breakShortMin = (d) => Math.max(0, requiredBreakMin(d) - (dayGapMin(d) + Math.max(0, d.breakMin)));
var autoBreakMin = (segs) => [0, 30, 60].find((b) => breakShortMin({ weekday: 0, segs, breakMin: b }) === 0) ?? 60;
var monthlyWorkHours = (weeklyMin) => weeklyMin / 60 * 4.345;
var daysFromRules = (staffId, rules, date) => {
  const mine = rules.filter((r) => r.staff_id === staffId);
  let use = mine.filter((r) => r.valid_from <= date && (!r.valid_to || r.valid_to >= date));
  if (use.length === 0) {
    const next = mine.filter((r) => r.valid_from > date && !r.valid_to).map((r) => r.valid_from).sort()[0];
    use = next ? mine.filter((r) => r.valid_from === next) : [];
  }
  const byDay = new Map;
  for (const r of use)
    byDay.set(r.weekday, [...byDay.get(r.weekday) ?? [], { start: r.start_time.slice(0, 5), end: r.end_time.slice(0, 5) }]);
  return [...byDay.entries()].map(([weekday, segs]) => {
    const sorted = segs.sort((a, b) => a.start.localeCompare(b.start));
    const day = { weekday, segs: sorted, breakMin: autoBreakMin(sorted) };
    return day;
  }).sort((a, b) => weekSort(a.weekday, b.weekday));
};
var defaultWeeklyHoliday = (days) => {
  const work = new Set(days.filter((d) => d.segs.length > 0).map((d) => d.weekday));
  return [0, 6, 5, 4, 3, 2, 1].find((w) => !work.has(w)) ?? null;
};
var defaultInsurance = (days) => {
  const all = monthlyWorkHours(weeklyWorkMin(days)) >= 60;
  return { employment: all, accident: true, pension: all, health: all };
};

// src/lib/opsPayroll.ts
var PAY_RATES_2026 = {
  pension: 0.0475,
  health: 0.03595,
  ltcOfHealth: 0.1314,
  employment: 0.009,
  pensionMin: 400000,
  pensionMax: 6370000,
  durunuriRate: 0.8,
  durunuriMonths: 36
};
function durunuriActive(month, from) {
  if (!from)
    return false;
  const ym = (iso) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
  const d = ym(month) - ym(from);
  return d >= 0 && d < PAY_RATES_2026.durunuriMonths;
}
var afterDurunuri = (premium) => premium - floor10(premium * PAY_RATES_2026.durunuriRate);
var floor10 = (n) => Math.max(0, Math.floor(n / 10) * 10);
var addDays = (iso, d) => {
  const t = new Date(`${iso}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + d);
  return t.toISOString().slice(0, 10);
};
var weekdayOfIso = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay();
var monthDays = (month) => {
  const [y, m] = month.split("-").map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month.slice(0, 7)}-${String(i + 1).padStart(2, "0")}`);
};
function holidayWeeks(opts) {
  const byDate = new Map(opts.days.map((d) => [d.date, d]));
  const out = [];
  for (const h of monthDays(opts.month)) {
    if (weekdayOfIso(h) !== opts.holidayWeekday)
      continue;
    const from = addDays(h, -6);
    const to = addDays(h, -1);
    const scheduledMin = opts.weeklyScheduledMinAt(from);
    const absentDays = [];
    for (let i = 0;i < 6; i++) {
      const d = byDate.get(addDays(from, i));
      if (d && d.status === "missing" && d.scheduledMin > 0)
        absentDays.push(d.date);
    }
    let state;
    if (opts.startDate && opts.startDate > from)
      state = "before_start";
    else if (opts.endDate && opts.endDate < h)
      state = "after_end";
    else if (scheduledMin < 15 * 60)
      state = "short";
    else if (h > opts.today)
      state = "notyet";
    else if (absentDays.length > 0)
      state = "absent";
    else
      state = "paid";
    const amount = Math.round(weeklyHolidayMin(scheduledMin) / 60 * opts.hourly);
    out.push({ holiday: h, from, to, scheduledMin, state, absentDays, pay: state === "paid" || state === "notyet" ? amount : 0 });
  }
  return out;
}
var holidayPayTotal = (weeks) => ({
  earned: weeks.filter((w) => w.state === "paid").reduce((s, w) => s + w.pay, 0),
  upcoming: weeks.filter((w) => w.state === "notyet").reduce((s, w) => s + w.pay, 0)
});
function insuranceDeduction(gross, ins, month, startDate, durunuri = false) {
  const firstMonthSkip = !!startDate && startDate.slice(0, 7) === month.slice(0, 7) && startDate.slice(8, 10) !== "01";
  const r = PAY_RATES_2026;
  const pBase = Math.min(r.pensionMax, Math.max(r.pensionMin, Math.floor(gross / 1000) * 1000));
  const pension0 = ins.pension && !firstMonthSkip && gross > 0 ? floor10(pBase * r.pension) : 0;
  const health = ins.health && !firstMonthSkip && gross > 0 ? floor10(gross * r.health) : 0;
  const ltc = health > 0 ? floor10(health * r.ltcOfHealth) : 0;
  const employment0 = ins.employment && gross > 0 ? floor10(gross * r.employment) : 0;
  const pension = durunuri ? afterDurunuri(pension0) : pension0;
  const employment = durunuri ? afterDurunuri(employment0) : employment0;
  return {
    pension,
    health,
    ltc,
    employment,
    total: pension + health + ltc + employment,
    firstMonthSkip,
    durunuri,
    durunuriSaved: pension0 - pension + (employment0 - employment)
  };
}
var earnedIncomeDeduction = (g) => {
  if (g <= 5000000)
    return g * 0.7;
  if (g <= 15000000)
    return 3500000 + (g - 5000000) * 0.4;
  if (g <= 45000000)
    return 7500000 + (g - 15000000) * 0.15;
  if (g <= 1e8)
    return 12000000 + (g - 45000000) * 0.05;
  return Math.min(20000000, 14750000 + (g - 1e8) * 0.02);
};
var specialDeduction = (g, fam) => {
  if (fam >= 3) {
    if (g <= 30000000)
      return 5000000 + g * 0.07;
    if (g <= 45000000)
      return 5000000 + g * 0.07 - (g - 30000000) * 0.05;
    if (g <= 70000000)
      return 5000000 + g * 0.05;
    if (g <= 120000000)
      return 5000000 + g * 0.03;
    return 5000000;
  }
  const base = fam === 2 ? 3600000 : 3100000;
  if (g <= 30000000)
    return base + g * 0.04;
  if (g <= 45000000)
    return base + g * 0.04 - (g - 30000000) * 0.05;
  if (g <= 70000000)
    return base + g * 0.015;
  if (g <= 120000000)
    return base + g * 0.005;
  return base;
};
var baseTax = (t) => {
  const brackets = [
    [14000000, 0.06, 0],
    [50000000, 0.15, 1260000],
    [88000000, 0.24, 5760000],
    [150000000, 0.35, 15440000],
    [300000000, 0.38, 19940000],
    [500000000, 0.4, 25940000],
    [1e9, 0.42, 35940000],
    [Infinity, 0.45, 65940000]
  ];
  for (const [cap, rate, minus] of brackets)
    if (t <= cap)
      return Math.max(0, t * rate - minus);
  return 0;
};
var earnedTaxCredit = (tax, g) => {
  const credit = tax <= 1300000 ? tax * 0.55 : 715000 + (tax - 1300000) * 0.3;
  const cap = g <= 33000000 ? 740000 : g <= 70000000 ? Math.max(660000, 740000 - (g - 33000000) * 0.008) : g <= 120000000 ? Math.max(500000, 660000 - (g - 70000000) * 0.5) : Math.max(200000, 500000 - (g - 120000000) * 0.5);
  return Math.min(credit, cap);
};
function estimateIncomeTax(monthlyTaxable, dependents = 1) {
  if (monthlyTaxable <= 0)
    return { income: 0, local: 0 };
  const g = monthlyTaxable * 12;
  const fam = Math.max(1, Math.round(dependents));
  const earned = g - earnedIncomeDeduction(g);
  const pension = Math.min(PAY_RATES_2026.pensionMax, Math.max(PAY_RATES_2026.pensionMin, monthlyTaxable)) * PAY_RATES_2026.pension * 12;
  const taxBase = Math.max(0, earned - 1500000 * fam - pension - specialDeduction(g, fam));
  const calc = baseTax(taxBase);
  const annual = Math.max(0, calc - earnedTaxCredit(calc, g));
  const raw = floor10(annual / 12);
  const income = raw < 1000 ? 0 : raw;
  return { income, local: floor10(income * 0.1) };
}
function buildPayStatement(opts) {
  const gross = Math.max(0, Math.round(opts.basePay + opts.holidayPay));
  const dependents = opts.confirm?.dependents ?? 1;
  if (opts.freelance) {
    const income = floor10(gross * 0.03);
    const local = floor10(income * 0.1);
    const none = { pension: 0, health: 0, ltc: 0, employment: 0, total: 0, firstMonthSkip: false, durunuri: false, durunuriSaved: 0 };
    return {
      basePay: opts.basePay,
      holidayPay: opts.holidayPay,
      holidayUpcoming: opts.holidayUpcoming ?? 0,
      gross,
      insurance: none,
      incomeTax: income,
      localTax: local,
      taxConfirmed: false,
      dependents,
      deductTotal: income + local,
      net: gross - income - local,
      freelance: true
    };
  }
  const insurance = insuranceDeduction(gross, opts.insurance, opts.month, opts.startDate, !!opts.durunuri);
  const est = estimateIncomeTax(gross, dependents);
  const incomeTax = opts.confirm ? opts.confirm.income_tax : est.income;
  const localTax = opts.confirm ? opts.confirm.local_tax : est.local;
  const deductTotal = insurance.total + incomeTax + localTax;
  return {
    basePay: opts.basePay,
    holidayPay: opts.holidayPay,
    holidayUpcoming: opts.holidayUpcoming ?? 0,
    gross,
    insurance,
    incomeTax,
    localTax,
    taxConfirmed: !!opts.confirm,
    dependents,
    deductTotal,
    net: gross - deductTotal,
    freelance: false
  };
}
function staffPay(opts) {
  const { staff, rules, summary, month, today } = opts;
  if (summary.basePay == null || staff.kind === "volunteer" || staff.pay_type === "none")
    return null;
  const ref = today.slice(0, 7) === month.slice(0, 7) ? today : month;
  const days = daysFromRules(staff.id, rules, ref);
  const fromContract = !!opts.terms;
  const holidayWeekday = opts.terms ? opts.terms.weekly_holiday ?? null : defaultWeeklyHoliday(days);
  const ins0 = opts.terms?.insurance ?? defaultInsurance(days);
  const insurance = { employment: !!ins0.employment, pension: !!ins0.pension, health: !!ins0.health };
  const freelance = staff.kind === "freelancer";
  const hourly = staff.pay_type === "hourly" && staff.hourly_wage != null && !freelance;
  const weeks = hourly && holidayWeekday != null ? holidayWeeks({
    month,
    today,
    holidayWeekday,
    hourly: staff.hourly_wage ?? 0,
    startDate: staff.start_date,
    endDate: staff.end_date,
    days: summary.days,
    weeklyScheduledMinAt: (date) => weeklyWorkMin(daysFromRules(staff.id, rules, date))
  }) : [];
  const hp = holidayPayTotal(weeks);
  const statement = buildPayStatement({
    basePay: summary.basePay,
    holidayPay: hp.earned,
    holidayUpcoming: hp.upcoming,
    freelance,
    insurance,
    month,
    startDate: staff.start_date,
    confirm: opts.confirm ?? null,
    durunuri: !freelance && durunuriActive(month, opts.durunuriFrom)
  });
  return { fromContract, holidayWeekday, insurance, weeks, statement, durunuriFrom: opts.durunuriFrom ?? null };
}

// src/lib/opsPt.ts
var classifyTicket = (name) => {
  const s = (name ?? "").replace(/\s+/g, " ");
  const sessions = Number(s.match(/(\d+)\s*회/)?.[1] ?? NaN);
  const team = Number(s.match(/(\d+)\s*인/)?.[1] ?? NaN) || Number(s.match(/(\d+)\s*:\s*1/)?.[1] ?? NaN) || (/팀|세미|그룹/.test(s) ? 4 : 1);
  return {
    teamSize: team >= 1 && team <= 10 ? team : 1,
    sessions: Number.isFinite(sessions) && sessions > 0 ? sessions : null,
    .../수업당/.test(s) ? { perClass: true } : {}
  };
};
var sessionRateFor = (rates, kind, date, coachId) => {
  const pick = (size, own) => rates.filter((r) => r.team_size === size && (kind.sessions == null || r.sessions === kind.sessions) && r.valid_from <= date && (own ? !!coachId && r.coach_staff_id === coachId : !r.coach_staff_id)).sort((a, b) => b.valid_from.localeCompare(a.valid_from));
  const first = (size) => pick(size, true)[0] ?? pick(size, false)[0] ?? null;
  const hit = first(kind.teamSize);
  if (!hit && kind.teamSize === 2)
    return first(1)?.session_rate ?? null;
  return hit?.session_rate ?? null;
};
var ptModeSizeAt = (modes, userId, date) => {
  if (!modes?.length || !userId)
    return 1;
  let best = null;
  for (const m of modes) {
    if (m.user_id !== userId || m.from_date > date)
      continue;
    if (!best || m.from_date > best.from_date)
      best = m;
  }
  return best ? Math.max(1, Math.min(5, best.team_size)) : 1;
};
var ptTicketWithMode = (ticket, size) => {
  if (size < 2 || classifyTicket(ticket).teamSize !== 1)
    return ticket;
  return `${size}:1 ${ticket ?? "PT"}`;
};
var applyPtModes = (d, modes, today) => {
  if (!modes?.some((m) => m.team_size >= 2))
    return d;
  return {
    ...d,
    ...d.members ? { members: d.members.map((m) => ({ ...m, ticket: ptTicketWithMode(m.ticket, ptModeSizeAt(modes, m.user_id, today)) })) } : {},
    ...d.events ? { events: d.events.map((e) => ({ ...e, ticket_name: ptTicketWithMode(e.ticket_name, ptModeSizeAt(modes, e.member_user_id, e.work_date)) })) } : {},
    ...d.sessions ? {
      sessions: d.sessions.map((s) => ({ ...s, ticket_name: ptTicketWithMode(s.ticket_name, ptModeSizeAt(modes, s.member_user_id, s.session_date)) }))
    } : {}
  };
};
var perUseRate = (rates, ticket, date, coachId) => {
  const kind = classifyTicket(ticket);
  const rate = sessionRateFor(rates, kind, date, coachId);
  if (rate == null)
    return null;
  return kind.perClass ? rate : Math.round(rate / kind.teamSize);
};
var countsForPay = (e) => e.status === "auto" || e.status === "confirmed";
var withholding33 = (gross) => {
  const income = Math.floor(gross * 3 / 1000) * 10;
  const local = Math.floor(income / 100) * 10;
  return { income, local, total: income + local, net: gross - income - local };
};
var computePtMonth = (events, members, rates, coachId) => {
  const mine = coachId ? events.filter((e) => e.coach_staff_id === coachId) : events;
  const byKey = new Map;
  const keyOf = (userId, name) => userId ?? `name:${name}`;
  for (const m of members) {
    byKey.set(keyOf(m.user_id, m.name), {
      key: keyOf(m.user_id, m.name),
      name: m.name,
      ticket: m.ticket,
      usedThisMonth: 0,
      remaining: m.remaining,
      endDate: m.end_date,
      pay: rates ? 0 : null
    });
  }
  let uses = 0;
  let gross = 0;
  let unpriced = 0;
  const teams = new Map;
  for (const e of mine) {
    if (!countsForPay(e))
      continue;
    const key = keyOf(e.member_user_id, e.member_name);
    const row = byKey.get(key) ?? (() => {
      const r = { key, name: e.member_name, ticket: e.ticket_name, usedThisMonth: 0, remaining: e.after, endDate: null, pay: rates ? 0 : null };
      byKey.set(key, r);
      return r;
    })();
    row.usedThisMonth += e.used;
    uses += e.used;
    const tk = classifyTicket(e.ticket_name ?? row.ticket);
    if (rates && tk.teamSize >= 2 && !tk.perClass) {
      const rate = sessionRateFor(rates, tk, e.work_date, e.coach_staff_id);
      if (rate == null)
        unpriced += e.used;
      else {
        const gk = `${e.coach_staff_id ?? ""}|${e.work_date}|${tk.teamSize}|${tk.sessions ?? ""}`;
        const g = teams.get(gk) ?? { rate, size: tk.teamSize, items: [] };
        g.items.push({ row, used: e.used, key });
        teams.set(gk, g);
      }
      continue;
    }
    if (rates) {
      const per = perUseRate(rates, e.ticket_name ?? row.ticket, e.work_date, e.coach_staff_id);
      if (per == null)
        unpriced += e.used;
      else {
        gross += per * e.used;
        row.pay = (row.pay ?? 0) + per * e.used;
      }
    }
  }
  for (const g of teams.values()) {
    const total = g.items.reduce((n, x) => n + x.used, 0);
    const perMember = new Map;
    for (const x of g.items)
      perMember.set(x.key, (perMember.get(x.key) ?? 0) + x.used);
    const classes = Math.max(Math.max(...perMember.values()), Math.ceil(total / g.size));
    const pay = classes * g.rate;
    gross += pay;
    let left = pay;
    g.items.forEach((x, i) => {
      const part = i === g.items.length - 1 ? left : Math.round(pay * x.used / total);
      left -= part;
      x.row.pay = (x.row.pay ?? 0) + part;
    });
  }
  const list = [...byKey.values()].filter((r) => r.usedThisMonth > 0 || r.remaining != null).sort((a, b) => b.usedThisMonth - a.usedThisMonth || (a.remaining ?? 999) - (b.remaining ?? 999) || a.name.localeCompare(b.name));
  return {
    uses,
    gross: rates ? gross : null,
    unpriced,
    toCheck: mine.filter((e) => e.status === "check"),
    members: list
  };
};

// src/lib/opsPayTax.ts
var PAY_TAX_MAX_CHARS = 1200;
var won = (n) => Math.round(n).toLocaleString("ko-KR");
var hours = (min) => {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h}시간 ${m}분` : `${h}시간`;
};
function buildPayTaxText(input, opts = {}) {
  const byId = new Map;
  for (const s of input.staff)
    byId.set(s.id, s);
  const ctx = { rules: input.rules, entries: input.entries, checkins: input.checkins, staffById: byId, today: input.today };
  const lines = [];
  for (const st of input.staff) {
    const summary = computeStaffMonth(st, input.month, ctx);
    const terms = input.terms.find((t) => t.staff_id === st.id) ?? null;
    const confirm = input.confirms.find((c) => c.staff_id === st.id) ?? null;
    const durunuriFrom = input.durunuri?.find((d) => d.staff_id === st.id)?.from_month ?? null;
    const p = staffPay({ staff: st, rules: input.rules, summary, month: input.month, today: input.today, terms, confirm, durunuriFrom });
    if (!p || p.statement.gross <= 0)
      continue;
    const s = p.statement;
    lines.push({
      name: st.name,
      freelance: s.freelance,
      min: summary.creditedMin,
      base: s.basePay,
      holiday: s.holidayPay,
      gross: s.gross,
      ins: s.insurance.total,
      tax: s.incomeTax + s.localTax,
      taxConfirmed: s.taxConfirmed,
      net: s.net,
      firstMonthSkip: s.insurance.firstMonthSkip,
      durunuri: s.insurance.durunuri
    });
  }
  const pts = [];
  if (input.pt && input.pt.rates.length) {
    const pt = applyPtModes({ members: input.pt.members, events: input.pt.events }, input.pt.modes ?? [], input.today);
    for (const st of input.staff.filter((x) => x.pt_freelancer)) {
      const sum = computePtMonth(pt.events ?? [], pt.members ?? [], input.pt.rates, st.id);
      const g = sum.gross ?? 0;
      if (g <= 0)
        continue;
      const w = withholding33(g);
      pts.push({ name: st.name, uses: sum.uses, gross: g, tax: w.total, net: w.net });
    }
  }
  if (!lines.length && !pts.length)
    return null;
  const mm = Number(input.month.slice(5, 7));
  const yy = input.month.slice(0, 4);
  const head = `[${input.branch}] ${yy}년 ${mm}월 급여 지급 내역${opts.revised ? " (수정본)" : ""}`;
  const sub = opts.revised ? "앞서 보낸 내역을 고쳤어요. 이 내역으로 신고해 주세요." : "마이복서153 근무 기록으로 셈한 지급액이에요. 이 금액대로 입금했어요.";
  const full = (l) => l.freelance ? [`■ ${l.name} (프리랜서 3.3%)`, `입금 ${won(l.net)} · 지급 ${won(l.gross)} · 원천 ${won(l.tax)} · ${hours(l.min)}`] : [
    `■ ${l.name}`,
    `입금 ${won(l.net)} · 세전 ${won(l.gross)} · ${hours(l.min)}`,
    `기본급 ${won(l.base)} · 주휴 ${won(l.holiday)} · 4대보험 ${won(l.ins)}${l.firstMonthSkip ? "(입사월)" : ""}${l.durunuri ? "(두루누리)" : ""} · 소득세 ${won(l.tax)}`
  ];
  const short = (l) => l.freelance ? [`■ ${l.name}(3.3%) 입금 ${won(l.net)} · 지급 ${won(l.gross)}`] : [`■ ${l.name} 입금 ${won(l.net)} · 세전 ${won(l.gross)}`];
  const ptFull = (p) => [`■ ${p.name} PT ${p.uses}회`, `입금 ${won(p.net)} · 수당 ${won(p.gross)} · 3.3% ${won(p.tax)}`];
  const ptShort = (p) => [`■ ${p.name} PT ${p.uses}회 입금 ${won(p.net)} · 수당 ${won(p.gross)}`];
  const ptBlock = (fmt) => pts.length ? ["", "[PT 수당 · 프리랜서 3.3%]", ...pts.flatMap(fmt)] : [];
  const payGross = lines.reduce((a, l) => a + l.gross, 0);
  const payNet = lines.reduce((a, l) => a + l.net, 0);
  const ptGross = pts.reduce((a, p) => a + p.gross, 0);
  const ptNet = pts.reduce((a, p) => a + p.net, 0);
  const gross = payGross + ptGross;
  const net = payNet + ptNet;
  const tail = pts.length ? [`급여 ${lines.length}명 입금 ${won(payNet)} · PT ${pts.length}명 입금 ${won(ptNet)}`, `총 입금 ${won(net)} · 세전 ${won(gross)}`] : [`합계 ${lines.length}명 · 입금 ${won(net)} · 세전 ${won(gross)}`];
  const compose = (fmt, pf = ptFull) => [head, sub, "", ...lines.flatMap(fmt), ...ptBlock(pf), "", ...tail].join(`
`);
  let text = compose(full);
  if (text.length > PAY_TAX_MAX_CHARS)
    text = compose(short, ptShort);
  if (text.length > PAY_TAX_MAX_CHARS) {
    const more = "…(나머지는 마이복서153 운영본부 > 근무)";
    const body = [head, sub, ""];
    for (const l of lines) {
      const next = [...body, ...short(l)];
      if ([...next, "", ...tail, more].join(`
`).length > PAY_TAX_MAX_CHARS)
        break;
      body.push(...short(l));
    }
    text = [...body, more, ...ptBlock(ptShort), "", ...tail].join(`
`);
  }
  return { text, people: lines.length + pts.length, gross, net };
}
export {
  PAY_TAX_MAX_CHARS,
  buildPayTaxText
};
