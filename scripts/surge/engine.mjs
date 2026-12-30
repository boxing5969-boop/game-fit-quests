/**
 * 가상 몰림 시험 — 회원 N명이 한꺼번에 앱을 켤 때 얼마나 걸리나 (2026-12-30 대표님 「회원이 많이 몰리는걸 가상으로 테스트 해보자」 · 문서 85)
 *   진짜 서버를 건드리지 않는다. 진짜 서버에서 잰 값(costs.json · 신호 1초 약 900개)으로 똑같이 움직이는 가상 서버 + 실제 앱 열기 46번(opens.json)을 따라 하는 가상 회원.
 *   돌리기: node scripts/surge/run.mjs 700 60  (= 700명이 60초에 걸쳐)
 *   앱을 켤 때 부르는 요청이 바뀌면 opens.json 을, 서버 함수가 무거워지면 costs.json(함수 · 첫 호출 ms · 다시 부를 때 ms)을 새로 잰 값으로.
 */
// 가상 서버: CPU 2개를 나눠 쓰고(일이 많으면 함께 느려짐) · DB 연결 10개 · 자리가 없으면 줄 서기 · 10초 넘게 기다리면 실패(504)
import fs from 'node:fs';
const C=new Map(JSON.parse(fs.readFileSync(new URL('./costs.json',import.meta.url))).map(([k,a,b])=>[k,[Math.max(a,b),b]]));
export class Server{
  constructor(o={}){ Object.assign(this,{cores:2,pool:10,acquire:10000,idle:30000,over:1.85,conn:14,rls:.6,speed:1,bg:.08,wait:1.2,costs:C,seed:1},o); this.t=0; this.jobs=new Set(); this.q=[]; this.free=[]; this.open=0; this.timers=[]; this.seq=0; this.stat={n:0,fail:0,cpu:0,maxq:0}; this.last=0; }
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
  // --- 요청 하나 --- done({ok,start,end})
  request(key,done){ const t0=this.t; this.stat.n++; const ov=this.over*this.speed;
    if(key==='a:token'){ this.cpu(7*this.speed,()=>this.at(this.t+45,()=>done({ok:true,start:t0,end:this.t}))); return; }
    this.cpu(ov*.4,()=>{ const job={key,t0,done,dead:false}; const c=this.take(); if(c) this.exec(c,job); else { this.q.push(job); this.stat.maxq=Math.max(this.stat.maxq,this.q.length); job.to=this.t+this.acquire; this.at(job.to,()=>{ if(job.started||job.dead) return; job.dead=true; this.stat.fail++; done({ok:false,start:t0,end:this.t}); }); } }); }
  take(){ while(this.free.length){ const c=this.free.pop(); if(this.t-c.since<=this.idle) return c; this.open--; } if(this.open<this.pool){ this.open++; return {seen:new Set(),fresh:true}; } return null; }
  exec(c,job){ job.started=true; const [a,b]=this.costs.get(job.key)||[4,1.5]; let ms=(c.seen.has(job.key)?b:a)*this.noise()*this.speed; if(job.key[0]==='t') ms+=this.rls*this.speed; if(c.fresh){ ms+=this.conn*this.speed; c.fresh=false; } c.seen.add(job.key);
    this.at(this.t+this.wait,()=>this.cpu(ms,()=>{ // 자리를 돌려주고 다음 사람
      let nx; while((nx=this.q.shift())&&nx.dead); if(nx) this.exec(c,nx); else { c.since=this.t; this.free.push(c); }
      this.cpu(this.over*this.speed*.6,()=>job.done({ok:true,start:job.t0,end:this.t})); })); }
}
// --- 가상 회원: 실제 열기 기록을 그대로 따라 한다(앞 요청이 늦어지면 뒤 요청도 늦어짐 · 한 휴대폰 동시에 4개) ---
const raw=JSON.parse(fs.readFileSync(new URL('./opens.json',import.meta.url)));
export const traces=raw.opens.map(x=>{ const w=x.map(([o,k,ms])=>({o,key:raw.keys[k].replace(/^[A-Z]{2} /,''),c:o+ms})); return w.map((e,j)=>{ let dep=-1,best=-1; for(let i=0;i<j;i++) if(w[i].c<=e.o+8&&w[i].c>best){ best=w[i].c; dep=i; } const gap=dep>=0?Math.max(0,e.o-w[dep].c):0; return {o:e.o,key:e.key,dep:dep>=0&&gap<=400?dep:-1,gap}; }); });
export function device(S,tr,t0,out,{max=4,filter=null}={}){ const ev=filter?filter(tr):tr; const D={t0,main:0,first:0,all:0,fail:0,n:ev.length,mainN:ev.filter(e=>e.o<=3500).length}; out.push(D); let act=0; const wait=[],kids=ev.map(()=>[]); let left=D.mainN,first=Math.min(10,ev.length);
  ev.forEach((e,j)=>{ if(e.dep>=0) kids[e.dep].push(j); });
  const pump=()=>{ while(act<max&&wait.length){ const j=wait.shift(); act++; S.request(ev[j].key,r=>{ act--; if(!r.ok) D.fail++; const el=S.t-t0; D.all=el; if(ev[j].o<=3500&&--left===0) D.main=el; if(--first===0) D.first=el; for(const k of kids[j]) S.at(S.t+ev[k].gap,()=>{wait.push(k);pump();}); pump(); }); } };
  ev.forEach((e,j)=>{ if(e.dep<0) S.at(t0+e.o,()=>{wait.push(j);pump();}); }); return D; }
export const Q=(a,p)=>{a=[...a].sort((x,y)=>x-y);return a.length?a[Math.min(a.length-1,Math.floor((a.length-1)*p+.5))]:NaN};
export function surge(N,win,o={},d={}){ const S=new Server({seed:o.seed||7,...o}); const out=[]; const r=()=>S.rnd(); const cap=[]; for(let i=0;i<N;i++) device(S,traces[Math.floor(r()*traces.length)],1000+r()*win,out,d); S.run(); return {S,out,main:out.map(x=>x.main),first:out.map(x=>x.first),fail:out.reduce((a,x)=>a+x.fail,0),req:out.reduce((a,x)=>a+x.n,0)}; }
