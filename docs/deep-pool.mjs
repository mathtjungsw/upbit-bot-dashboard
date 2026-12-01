// Display authenticated snapshots. This module does not fetch or send orders.
const n = x => typeof x === 'number' && Number.isFinite(x);
const labels = {held:'보유 중',flat:'현금 대기',cooling:'재진입 대기',pending:'주문 확인 중',blocked:'확인 필요'};
const checks = {
  OPEN_ORDER_RECONCILIATION:'미결 주문 확인 중', ACCOUNT_CHECK_FAILED:'계좌 대사 확인 필요',
  SELL_FIRST:'매도 주문을 먼저 처리 중', ENTRY_PAUSED:'신규 매수 중지', COOLDOWN:'재진입 대기',
  BAR_DEADLINE:'이번 5분봉 주문 시한 경과', NO_CANDIDATE:'낙폭 조건을 충족한 후보 없음',
  POOL_EXHAUSTED:'중복 없이 선택할 후보 소진', LOW_TURNOVER:'선택 후보의 거래대금 부족',
  WARNING_OR_UNKNOWN:'유의 종목 또는 유의 여부 미확인', STALE_QUOTE:'호가가 오래됨',
  ASK_ABOVE_CHASE_LIMIT:'매도 호가가 추격 매수 제한 초과', ASK_ABOVE_DRAWDOWN_LIMIT:'매도 호가가 낙폭 기준을 벗어남',
  BELOW_MIN_ORDER:'최소 주문금액 미달', ORDER_PENDING:'매수 주문 체결 확인 중',
  PREVIOUS_ORDER_PENDING:'앞선 분할 주문 확인 대기', NO_FILL:'종료된 주문의 체결 수량 없음',
  SCAN_ERROR:'시세 스캔 중 오류', CHECK_ERROR:'후보 또는 주문 확인 중 오류',
  PREVIOUS_CHECK_ERROR:'앞선 분할 처리 중 오류', HELD_QUOTES_UNAVAILABLE:'보유 종목의 최신 호가 대기',
};
const f = (x, digits=0) => x.toLocaleString('ko-KR',{maximumFractionDigits:digits});
const unit = (x, suffix, digits=0) => n(x) ? f(x,digits)+suffix : '—';
const signed = (x, suffix) => !n(x) ? '—' : (x>0?'+':x<0?'−':'')+(suffix==='%'?Math.abs(x).toFixed(2):f(Math.abs(x)))+suffix;
const tone = x => !n(x)||x===0?'neutral':x>0?'up':'down';
const market = s => typeof s==='string'&&/^KRW-[A-Z0-9]{1,24}$/.test(s)?s:null;
const metric = (label,value,style='neutral') => `<div><dt>${label}</dt><dd class="dp-${style}">${value}</dd></div>`;
const sum = (rows,key) => rows?.every(r=>n(r[key]))?rows.reduce((v,r)=>v+r[key],0):null;
const num = x => n(x)?x:typeof x==='string'&&/^\d+(\.\d+)?(?:e[-+]?\d+)?$/i.test(x)?Number(x):null;
const date = x => {
  const t=typeof x==='string' ? Date.parse(x) : NaN;
  if(!Number.isFinite(t))return '시각 미확인';
  const parts = new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(t);
  const get = k => parts.find(p=>p.type===k)?.value;
  return `${get('month')}.${get('day')} ${get('hour')}:${get('minute')}`;
};
const stamp = x => n(x)&&Math.abs(x)<8640000000000?date(new Date(x*1000).toISOString()):null;
export function holdingNumbers(x){
  const p=x.position_metrics;
  const value=n(x.holdings_value_krw)?x.holdings_value_krw:null;
  // Older snapshots already report both gross mark and mark minus remaining cost.
  const derived=n(value)&&n(x.unrealized_krw)?value-x.unrealized_krw:null;
  const cost=n(p?.cost_krw)&&p.cost_krw>0?p.cost_krw:derived>0?derived:null;
  const current=x.status==='pending'?null:p?(n(p.current_pct)?p.current_pct:null):
    n(value)&&n(cost)?(value/cost-1)*100:null;
  return {value,cost,current,high:p?.highest_pct,low:p?.lowest_pct,since:stamp(p?.observed_since),
    hasLegacyHigh:p?.high_includes_legacy_peak===true};
}
function card(x, paused) {
  const key=Object.hasOwn(labels,x.status)?x.status:'unknown', m=market(x.market);
  const label=paused&&key==='flat'?'신규 매수 중지':labels[key]??'상태 미확인';
  const title=m?m.slice(4):key==='pending'?'주문 확인 중':key==='unknown'||key==='held'?'종목 확인 중':'미보유';
  const supporting=m?'KRW 마켓':key==='cooling'?(n(x.cooldown_minutes)?`재진입까지 ${f(x.cooldown_minutes)}분`:'대기 시간 미확인'):key==='blocked'?'계좌 또는 주문 상태 확인 필요':key==='flat'?(paused?'가용 현금 유지':'조건 충족 시 매수'):'';
  const last=x.entry_check, check=last&&Object.hasOwn(checks,last.reason)?checks[last.reason]:null;
  const at=stamp(last?.at), markAt=stamp(x.holdings_marked_at);
  const h=m?holdingNumbers(x):null;
  return `<article class="dp-slot dp-state-${key}">
    <header class="dp-slot-head"><span class="dp-slot-id">분할 ${String(x.slot).padStart(2,'0')}</span><span class="dp-chip">${label}</span></header>
    <div class="dp-slot-main"><div><h3>${title}</h3><span>${supporting}</span></div></div>
    ${h?`<dl class="dp-slot-cash dp-position-now">${metric('보유분 투입 원금',unit(h.cost,'원'))}${metric('현재 평가액',unit(h.value,'원'))}<div class="dp-position-return"><dt>현재 수익률</dt><dd class="dp-${tone(h.current)}">${signed(h.current,'%')}</dd></div></dl>
    ${markAt?`<p class="dp-slot-meta">가격 기준 ${markAt} KST</p>`:''}
    <dl class="dp-slot-stats dp-position-extrema">${metric('최고 수익률',signed(h.high,'%'),tone(h.high))}${metric('최저 수익률',signed(h.low,'%'),tone(h.low))}</dl>
    <p class="dp-slot-meta">${h.since?`최저 관측 시작 ${h.since} KST`:'최고·최저 기록 — 미수집'}${h.hasLegacyHigh?' · 최고는 기존 기록 포함':''}</p>`:''}
    <dl class="dp-slot-stats">${metric('남은 원화',unit(x.cash_krw,'원'))}${metric('실현손익',signed(x.realized_krw,'원'),tone(x.realized_krw))}${h?metric('평가손익',signed(n(h.current)?h.value-h.cost:null,'원'),tone(n(h.current)?h.value-h.cost:null)):''}</dl>
    ${m?`<dl class="dp-slot-trail">${metric('트레일 청산선',unit(x.trail_floor,'원',8))}</dl>`:''}
    ${!m&&check?`<p class="dp-slot-meta dp-slot-check">최근 매수 검사 · ${check}${market(last.market)?` (${market(last.market)})`:''}${at?` · ${at} KST`:''}</p>`:''}
  </article>`;
}
export function deepOverview(d) {
  const s=d?.deep_pool;
  if(s?.version!=='deep-pool-v1'|| !['paper','live'].includes(s.mode))return null;
  const rows=Array.isArray(s.slots)&&s.slots.length===5&&s.slots.every((x,i)=>x?.slot===i+1)?s.slots:null;
  const realized=sum(rows,'realized_krw'), unrealized=sum(rows,'unrealized_krw');
  const pnl=n(realized)&&n(unrealized)?realized+unrealized:null;
  const ret=n(pnl)&&n(s.initial)&&s.initial>0?pnl/s.initial*100:null;
  const held=rows?.filter(x=>market(x.market)).length;
  return `<div class="dp-view">
    <section class="dp-hero" aria-labelledby="dp-title">
      <header class="dp-hero-head"><div><p class="dp-kicker">업비트 · ${s.mode==='live'?'실계좌':'가상 연구'}</p><h2 id="dp-title">고점 낙폭 5분할</h2></div><span class="dp-hero-tag">KRW 현물</span></header>
      <dl class="dp-hero-result">${metric('누적 수익률',signed(ret,'%'),tone(ret))}${metric('누적 손익',signed(pnl,'원'),tone(pnl))}</dl>
      <dl class="dp-hero-basis">${metric('시작 원금',unit(s.initial,'원'))}${metric('합계 원화 잔액',unit(sum(rows,'cash_krw'),'원'))}${rows?.some(x=>Object.hasOwn(x,'holdings_value_krw'))?metric('합계 보유 코인 평가액',unit(sum(rows,'holdings_value_krw'),'원')):''}</dl>
      <p class="dp-hero-note">공통 예비금 제외 · 코인 평가액은 매도 수수료 차감 전</p>
    </section>
    <section aria-labelledby="dp-positions"><div class="dp-section-head"><div><p class="dp-eyebrow">운용 현황</p><h2 id="dp-positions">분할별 계좌</h2></div>${rows?`<span class="dp-counter">보유 ${held} / 5</span>`:''}</div>
      ${rows?`<div class="dp-slot-grid">${rows.map(x=>card(x,s.paused===true)).join('')}</div>`:'<p class="dp-empty">5개 분할의 원장 자료를 확인할 수 없습니다.</p>'}
    </section>
    <section class="dp-rule" aria-labelledby="dp-rules"><div class="dp-section-head"><div><p class="dp-eyebrow">전략 기준</p><h2 id="dp-rules">어떻게 운용하나요?</h2></div></div>
      <dl>${metric('진입','180일 고점 대비 50% 이상 하락')}${metric('트레일링','+15% 발동 · 고점 수익률에서 4%p 하락')}${metric('재진입','전량 매도 후 해당 분할만 1시간 대기')}${metric('손절','없음')}</dl>
      <p>코인별 수익률은 매수 수수료를 포함한 남은 보유분의 투입 원금 기준이며, 매도 수수료는 반영하지 않습니다. 최고·최저는 기록된 값으로 관측 공백은 포함하지 않습니다.</p>
      <p>트레일 청산선은 별도의 매도 판단 기준이며 실제 체결가와 다를 수 있습니다.</p>
    </section>
  </div>`;
}
export function deepHistory(d){
  const arr=d?.deep_pool?.recent;
  const rows=Array.isArray(arr)?arr.slice(0,30).filter(o=>o&&['BUY','SELL'].includes(o.side)):[];
  return `<section class="dp-view dp-history">
    <div class="dp-section-head"><div><p class="dp-eyebrow">실전 5분할</p><h2>최근 주문</h2></div><span class="dp-counter">최대 30건</span></div>
    ${rows.length?`<ul>${rows.map(o=>{
      const qty=num(o.qty), selling=o.side==='SELL',side=selling?'매도':'매수';
      const rate=qty>0&&n(o.realized_return_pct)?o.realized_return_pct:null;
      return `<li><span class="dp-order-side dp-order-${selling?'sell':'buy'}">${side}</span><div><strong>${market(o.market)??'종목 미확인'}</strong><small>${Number.isInteger(o.slot)&&o.slot>=1&&o.slot<=5?`분할 ${o.slot} · `:''}<span class="dp-order-date">${date(o.at)} KST</span></small></div><div><strong>${qty===0?'체결 없음':unit(qty,'개',8)}</strong><small>수수료 <span class="dp-order-fee">${unit(num(o.fee),'원',8)}</span></small></div>
        <dl class="dp-order-money"><div><dt>${side} 체결금액</dt><dd>${unit(qty>0?num(o.executed_krw):null,'원',2)}</dd></div>
          <div><dt>${selling?'실수령액':'실지출액'}</dt><dd>${unit(qty>0?num(o.cash_flow_krw):null,'원',2)}</dd></div>
          ${selling?`<div class="dp-order-return"><dt>실현 수익률</dt><dd class="dp-${tone(rate)}">${signed(rate,'%')}</dd></div>`:''}
        </dl></li>`;
    }).join('')}</ul>`:'<div class="dp-empty"><strong>아직 완료된 주문이 없습니다.</strong><p>주문 결과가 원장에 반영되면 여기에 표시됩니다.</p></div>'}
    <p class="dp-slot-meta dp-history-note">실지출·실수령과 매도 수익률은 수수료 반영. 부분 매도는 체결된 수량만 계산하며, 확인할 수 없는 값은 —로 표시합니다.</p>
  </section>`;
}
export function deepResearch(){
  return `<section class="dp-view"><div class="dp-section-head"><div><p class="dp-eyebrow">과거 데이터 검증</p><h2>5분할 검증 기록</h2></div><span class="dp-counter">실전과 별도</span></div>
    <div class="dp-research"><p>조건 선택에 사용하지 않은 6개월 · 2026년 5~10월</p><dl>${metric('가상 계좌 수익률 중앙값','−21.74%','down')}${metric('낙폭 제한 없는 비교군','−16.88%','down')}</dl><p>과거 가상 결과는 현재 계좌 수익률이 아닙니다. 손절이 없어 자금이 장기간 묶일 수 있습니다.</p></div>
  </section>`;
}
