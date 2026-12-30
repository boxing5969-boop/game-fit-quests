/**
 * 가상 몰림 시험 — 회원 N명이 한꺼번에 앱을 켤 때 얼마나 걸리나 (2026-12-30 대표님 「회원이 많이 몰리는걸 가상으로 테스트 해보자」 · 문서 85)
 *   진짜 서버를 건드리지 않는다. 진짜 서버에서 잰 값(costs.json · 신호 1초 약 900개)으로 똑같이 움직이는 가상 서버 + 실제 앱 열기 46번(opens.json)을 따라 하는 가상 회원.
 *   돌리기: node scripts/surge/run.mjs 700 60  (= 700명이 60초에 걸쳐)
 *   앱을 켤 때 부르는 요청이 바뀌면 opens.json 을, 서버 함수가 무거워지면 costs.json(함수 · 첫 호출 ms · 다시 부를 때 ms)을 새로 잰 값으로.
 */
// 2026-12-30 「요청 한 번에 받기」(src/lib/rpcBatch.ts · 서버 app_batch) 뒤로 가상 회원도 같은 때 나가는 읽기를 묶어 보낸다. 예전 앱처럼 하나씩: run.mjs 끝에 old
// 가상 서버: CPU 2개를 나눠 쓰고(일이 많으면 함께 느려짐) · DB 연결 10개 · 자리가 없으면 줄 서기 · 10초 넘게 기다리면 실패(504)
import fs from 'node:fs';
const C=new Map(JSON.parse(fs.readFileSync(new URL('./costs.json',import.meta.url))).map(([k,a,b])=>[k,[Math.max(a,b),b]]));
export class Server{
  constructor(o={}){ Object.assign(this,{cores:2,pool:10,acquire:10000,idle:30000,over:1.85,conn:14,rls:.6,speed:1,bg:.08,wait:1.2,costs:C,seed:1},o); this.slot=0; this.nextAt=0; this.t=0; this.jobs=new Set(); this.q=[]; this.free=[]; this.open=0; this.timers=[]; this.seq=0; this.stat={n:0,fail:0,cpu:0,maxq:0}; this.last=0; }
  rnd(){ let x=this.seed=(this.seed*1664525+1013904223)>>>0; return x/4294967296; }
  noise(){ const u=Math.sqrt(-2*Math.log(this.rnd()+1e-12))*Math.cos(6.283185*this.rnd()); return Math.exp(.35*u-.061); }
  // --- 시간 ---
  rate(){ const n=this.jobs.size; return n? Math.min(1,(this.cores*(1-this.bg))/n):1; }
  adv(t){ const d=t-this.last; if(d>0){ const r=this.rate()*d; for(const j of this.jobs) j.rem-=r; this.stat.cpu+=Math.min(this.jobs.size,this.cores*(1-this.bg))*d; } this.last=t; this.t=t; }
  nextCpu(){ let m=Infinity; for(const j of this.jobs) if(j.rem<m) m=j.rem; return m===Infinity?Infinity:this.last+Math.max(0,m)/this.rate(); }
  at(t,fn){ const h=this.timers,e=[t,this.seq++,fn]; let i=h.push(e)-1; while(i){ const p=(i-1)>>1; if(h[p][0]<e[0]||(h[p][0]===e[0]&&h[p][1]<e[1])) break; h[i]=h[p]; i=p; } h[i]=e; }
  pop(){ const h=this.timers,top=h[0],e=h.pop(); if(h.length){ let i=0; for(;;){ let c=2*i+1; if(c>=h.length) break; if(c+1<h.length&&(h[c+1][0]<h[c][0]||(h[c+1][0]===h[c][0]&&h[c+1][1]<h[c][1]))) c++; if(h[c][0]>e[0]||(h[c][0]===e[0]&&h[c][1]>e[1])) break; h[i]=h[c]; i=c; } h[i]=e; } return top; }
  step(limit=Infinity){ const a=this.timers.length?this.timers[0][0]:Infinity,b=this.nextCpu(),t=Math.min(a,b); if(t>limit||t===Infinity) return false; this.adv(Math.max(t,this.last)); if(b<=a){ const done=[]; for(const j of this.jobs) if(j.rem<=1e-7) done.push(j); if(!done.length){ let m=null; for(const j of this.jobs) if(!m||j.rem<m.rem) m=j; done.push(m);} for(const j of done) this.jobs.delete(j); for(const j of done) j.fn(); } else this.pop()[2](); return true; }
  run(until=Infinity){ while(this.step(until)); if(until<Infinity) this.adv(until); }
  cpu(ms,fn){ ms>0?this.jobs.add({rem:ms,fn}):fn(); }
  // --- 요청 하나 --- done({ok,start,end}) · key 가 배열이면 묶음(app_batch) — 받는 값은 한 번, 안의 함수 값은 모두 더한다
  //   묶음 칸이 [이름, true] 면 기다려도 되는 칸: 그런 묶음은 함께 slots 개까지만 돌리고, 넘치면 급한 칸만 하고 {later:ms, skip:[칸]} (서버 app_batch 와 같게)
  request(key,done){ const t0=this.t; this.stat.n++; const ov=this.over*this.speed;
    if(key==='a:token'){ this.cpu(7*this.speed,()=>this.at(this.t+45,()=>done({ok:true,start:t0,end:this.t}))); return; }
    this.cpu(ov*.4,()=>{ const job={key,t0,done,dead:false}; const c=this.take(); if(c) this.exec(c,job); else { this.q.push(job); this.stat.maxq=Math.max(this.stat.maxq,this.q.length); job.to=this.t+this.acquire; this.at(job.to,()=>{ if(job.started||job.dead) return; job.dead=true; this.stat.fail++; done({ok:false,start:t0,end:this.t}); }); } }); }
  take(){ while(this.free.length){ const c=this.free.pop(); if(this.t-c.since<=this.idle) return c; this.open--; } if(this.open<this.pool){ this.open++; return {seen:new Set(),fresh:true}; } return null; }
  exec(c,job){ job.started=true; let ms=0; const many=Array.isArray(job.key); let keys=many?job.key:[job.key]; let slot=false; job.extra={}; if(many&&keys.some(k=>Array.isArray(k))){ if(this.slot<(this.slots??4)){ this.slot++; slot=true; } else { job.extra.skip=keys.map((k,i)=>Array.isArray(k)?i:-1).filter(i=>i>=0); keys=keys.filter(k=>!Array.isArray(k)); } } for(const k0 of keys){ const k=Array.isArray(k0)?k0[0]:k0; const [a,b]=this.costs.get(k)||[4,1.5]; ms+=(c.seen.has(k)?b:a)*this.noise()*this.speed; if(k[0]==='t') ms+=this.rls*this.speed; if(many) ms+=.02*this.speed; c.seen.add(k); } if(many) ms+=.1*this.speed; if(c.fresh){ ms+=this.conn*this.speed; c.fresh=false; }
    this.at(this.t+this.wait,()=>this.cpu(ms,()=>{ // 자리를 돌려주고 다음 사람
      if(slot) this.slot--; if(job.extra.skip){ this.nextAt=Math.max(this.nextAt,this.t)+(this.ticket??24); job.extra.later=Math.min(60000,Math.max(40,this.nextAt-this.t)); }
      let nx; while((nx=this.q.shift())&&nx.dead); if(nx) this.exec(c,nx); else { c.since=this.t; this.free.push(c); }
      this.cpu(this.over*this.speed*.6,()=>job.done({ok:true,start:job.t0,end:this.t,...job.extra})); })); }
}
// --- 가상 회원: 실제 열기 기록을 그대로 따라 한다(앞 요청이 늦어지면 뒤 요청도 늦어짐 · 한 휴대폰 동시에 4개) ---
const raw=JSON.parse(fs.readFileSync(new URL('./opens.json',import.meta.url)));
export const traces=raw.opens.map(x=>{ const w=x.map(([o,k,ms])=>({o,key:raw.keys[k].replace(/^[A-Z]{2} /,''),c:o+ms})); return w.map((e,j)=>{ let dep=-1,best=-1; for(let i=0;i<j;i++) if(w[i].c<=e.o+8&&w[i].c>best){ best=w[i].c; dep=i; } const gap=dep>=0?Math.max(0,e.o-w[dep].c):0; return {o:e.o,key:e.key,dep:dep>=0&&gap<=400?dep:-1,gap}; }); });
// 묶어 보내는 것(앱 CALLS · TABLES 와 같은 이름) — 표 읽기는 묶음 안에서 더 가볍다(계획을 다시 세우지 않는다)
const TABLE={'t:profiles':'@profile','t:user_roles':'@role','t:member_progress':'@progress','t:notifications':'@unread','t:activity_sessions':'@active_session','t:level_status':'@level_status','t:member_card_display':'@card_mode','t:member_character_assignments':'@character','t:missions':'@level_videos','t:levels':'@levels','t:branches':'@branches','t:branch_survey_links':'@survey_links','t:app_settings':'@mileage_rules','t:world_me':'@world_why'};
const ALONE=/^r:(record_attendance|claim_|log_app_speed|mark_|push_|update_|finish_|dm_get|dm_list|dm_peer|get_community_feed|get_my_calendar|get_my_mileage|get_time_crew|get_my_received_cheers|training_card_event|event_entry|market_home|mind_|member_style|my_calendar|my_learn|get_test153|get_my_fitness_profile|get_my_promise|get_card_decos|get_member_cheer|growth_mark|get_push|ringcam_power|get_today_boxing)/;
export const batchName=k=>k[0]==='r'?(ALONE.test(k)?null:k):TABLE[k]||null;
export function device(S,tr,t0,out,o={}){ return o.old?deviceOld(S,tr,t0,out,o):deviceNew(S,tr,t0,out,o); }
/** 늘 바로 받는 것 — 처음 켜는 휴대폰은 내 정보도(다시 켠 휴대폰은 지난 내용이 떠 있다) */
const NOW=new Set(['@active_session','r:get_my_workout_today','r:get_my_marketing_consent','r:sparvid_self_status']), NEW=new Set(['@profile','@role','@progress']);
/** 켠 뒤 누르는 사람(tap 비율)이 여는 화면 — 랭킹 */
const TAP=['r:get_division_ranking','r:get_weekly_activity_ranking','r:get_streak_ranking','r:get_boss_conquerors','r:get_monthly_risers_v2','r:get_my_ranking_positions','r:get_153_records','r:get_my_received_153'];
/** 새 앱 — 기록의 시각은 예전 앱이 넷씩 줄 서던 시각이다. 잇달아(0.3초 안) 나간 것은 화면이 한꺼번에 물은 것이니 한 무리로 보고, 무리마다 size 개씩 묶어(함께 fly 묶음까지) 보낸다 */
export function deviceNew(S,tr,t0,out,{filter=null,size=24,fly=2,gapMs=300,tap=.3,first:isNew=S.rnd()<.1}={}){ const ev=(filter?filter(tr):tr).map(e=>({...e})).sort((x,y)=>x.o-y.o); const D={t0,main:0,first:0,now:0,all:0,fail:0,n:0,mainN:ev.filter(e=>e.o<=3500).length}; out.push(D);
  const urgent=e=>{ const n=batchName(e.key); return NOW.has(n)||(isNew&&NEW.has(n)); };
  let left=D.mainN,first=Math.min(10,ev.length),act=0,flying=0,hold=0; let nowN=ev.filter(e=>e.o<=3500&&urgent(e)).length; const wait=[]; let box=[];
  const token=ev.find(e=>e.key==='a:token'); const rest=ev.filter(e=>e!==token); const groups=[]; rest.forEach((e,i)=>{ if(!i||e.o-rest[i-1].o>gapMs) groups.push([]); groups[groups.length-1].push(e); });
  const end=(e,r)=>{ if(!r.ok) D.fail++; if(e.tap){ e.tap(); return; } const el=S.t-t0; D.all=el; if(e.o<=3500&&--left===0) D.main=el; if(--first===0) D.first=el; if(e.o<=3500&&urgent(e)&&--nowN===0) D.now=el; };
  const send=(key,g,isBox)=>{ act++; D.n++; if(isBox) flying++; S.request(key,r=>{ act--; if(isBox) flying--; const back=[]; for(const e of g){ if(r.skip?.some(i=>key[i][0]===batchName(e.key))){ e.w=(e.w||0)+1; e.at=S.t+r.later; back.push(e); } else end(e,r); } if(back.length){ hold=Math.max(hold,S.t+r.later); box.push(...back); S.at(hold,()=>{ flush(); pump(); }); } flush(); pump(); }); };
  const pump=()=>{ while(act<4&&wait.length){ const e=wait.shift(); send(e.key,[e],false); } };
  // 급한 것 → 눌렀거나 두 번 기다린 것 → 나머지 차례로 따로 묶는다. 앞의 둘은 자리가 다 차도 한 자리 더 (rpcBatch.ts flush 와 같게)
  const level=e=>urgent(e)?0:e.tap||(e.w||0)>=2?1:2;
  const flush=()=>{ for(;;){ const due=box.filter(e=>S.t>=(e.at||0)-1e-6&&(S.t>=hold-1e-6||level(e)<2)); if(!due.length) return; const top=Math.min(...due.map(level)); if(act>=4||flying>=fly+(top<2?1:0)) return; const can=due.filter(e=>level(e)===top).slice(0,size); box=box.filter(e=>!can.includes(e)); const names=new Map(); for(const e of can) names.set(batchName(e.key),top===2); send([...names].map(([n,w])=>w?[n,true]:n),can,true); } };
  if(S.rnd()<tap) S.at(t0+800+S.rnd()*4000,()=>{ const at=S.t; let n=TAP.length; D.tap=0; const names=TAP.map(key=>({key,o:9e9,tap:()=>{ if(--n===0) D.tap=S.t-at; }})); box.push(...names); S.at(S.t+8,()=>{ flush(); pump(); }); });
  const go=g=>{ for(const e of g){ if(S.t<hold) e.w=1; (batchName(e.key)?box:wait).push(e); } S.at(S.t+8,()=>{ flush(); pump(); }); };
  const start=at=>groups.forEach((g,i)=>S.at(Math.max(at+(i?0:20),t0+(i?g[0].o:0)),()=>go(g)));
  if(token) S.at(t0,()=>{ D.n++; S.request('a:token',r=>{ end(token,r); start(S.t); }); }); else S.at(t0,()=>start(S.t+(groups[0]?.[0].o||0)));
  return D; }
export function deviceOld(S,tr,t0,out,{max=4,filter=null}={}){ const ev=filter?filter(tr):tr; const D={t0,main:0,first:0,all:0,fail:0,n:ev.length,mainN:ev.filter(e=>e.o<=3500).length}; out.push(D); let act=0; const wait=[],kids=ev.map(()=>[]); let left=D.mainN,first=Math.min(10,ev.length);
  ev.forEach((e,j)=>{ if(e.dep>=0) kids[e.dep].push(j); });
  const pump=()=>{ while(act<max&&wait.length){ const j=wait.shift(); act++; S.request(ev[j].key,r=>{ act--; if(!r.ok) D.fail++; const el=S.t-t0; D.all=el; if(ev[j].o<=3500&&--left===0) D.main=el; if(--first===0) D.first=el; for(const k of kids[j]) S.at(S.t+ev[k].gap,()=>{wait.push(k);pump();}); pump(); }); } };
  ev.forEach((e,j)=>{ if(e.dep<0) S.at(t0+e.o,()=>{wait.push(j);pump();}); }); return D; }
export const Q=(a,p)=>{a=[...a].sort((x,y)=>x-y);return a.length?a[Math.min(a.length-1,Math.floor((a.length-1)*p+.5))]:NaN};
export function surge(N,win,o={},d={}){ const S=new Server({seed:o.seed||7,...o}); const out=[]; const r=()=>S.rnd(); const cap=[]; for(let i=0;i<N;i++) device(S,traces[Math.floor(r()*traces.length)],1000+r()*win,out,d); S.run(); return {S,out,main:out.map(x=>x.main),now:out.map(x=>x.now).filter(x=>x>0),tap:out.map(x=>x.tap).filter(x=>x>0),first:out.map(x=>x.first),fail:out.reduce((a,x)=>a+x.fail,0),req:out.reduce((a,x)=>a+x.n,0)}; }
