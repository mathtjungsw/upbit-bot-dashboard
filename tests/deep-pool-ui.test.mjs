import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deepOverview,deepHistory,deepResearch,holdingNumbers} from '../docs/deep-pool.mjs';

const slots=()=>Array.from({length:5},(_,i)=>({slot:i+1,status:'flat',cash_krw:10000,realized_krw:0,unrealized_krw:0}));
const state=(s=slots())=>({deep_pool:{slots:s,version:'deep-pool-v1',mode:'live',initial:50000}});
test('snapshot controls count and money; zero is readable',()=>{
 const r=deepOverview(state());
 assert.match(r,/보유 0 \/ 5/);
 assert.match(r,/0\.00%/);
 assert.match(r,/50,000원/);
 assert.equal((r.match(/<article /g)||[]).length,5);
});
test('unknown marks are not treated as zero; untrusted slot fields are not rendered',()=>{
 const s=slots();Object.assign(s[0],{status:'held',market:'<img onerror=alert(1)>',unrealized_krw:null});
 s[1].status='constructor';
 const r=deepOverview(state(s));
 assert.match(r,/누적 수익률<\/dt><dd class="dp-neutral">—/);
 assert.match(r,/상태 미확인/);
 assert.doesNotMatch(r,/<img|onerror|constructor/);
 assert.match(deepOverview(state([])),/원장 자료를 확인할 수 없습니다/);
 assert.equal(deepOverview({}),null);
});
test('pause, per-slot return and cooling are separate',()=>{
 const s=slots();Object.assign(s[0],{status:'cooling',cooldown_minutes:18});
 Object.assign(s[1],{status:'held',market:'KRW-TOKEN',position_pct:-2.46,trail_floor:44.76,unrealized_krw:-246,holdings_value_krw:9754});
 const r=deepOverview({deep_pool:{...state(s).deep_pool,paused:true}});
 assert.match(r,/재진입까지 18분/);
 assert.match(r,/보유 1 \/ 5/);
 assert.match(r,/−2\.46%/);
 assert.match(r,/44\.76원/);
 assert.match(r,/신규 매수 중지/);
});
test('history is KST and distinguishes no fills from amounts',()=>{
 const r=deepHistory({deep_pool:{recent:[{slot:3,market:'KRW-C',side:'SELL',qty:'0',fee:'0',at:'2026-11-28T16:20:00Z'},
   {side:'BUY',market:'<script>',qty:null,fee:null}]}});
 assert.match(r,/11\.29 01:20 KST/);
 assert.match(r,/체결 없음/);
 assert.match(r,/수수료 <span class="dp-order-fee">—/);
 assert.doesNotMatch(r,/<script>/);
 assert.match(deepResearch(),/실전과 별도/);
});
test('recent orders show KRW fills and fee-aware realized returns for sells only',()=>{
 const row={slot:1,market:'KRW-A',qty:'1',fee:'50',at:'2026-11-28T16:20:00Z'};
 const html=deepHistory({deep_pool:{recent:[
   {...row,side:'BUY',executed_krw:100000,cash_flow_krw:100050},
   {...row,side:'SELL',executed_krw:98800,cash_flow_krw:98750,realized_return_pct:-1.3},
   {...row,side:'SELL'},
   {...row,side:'SELL',qty:'0',realized_return_pct:0},
 ]}});
 assert.match(html,/매수 체결금액<\/dt><dd>100,000원/);
 assert.match(html,/실지출액<\/dt><dd>100,050원/);
 assert.match(html,/매도 체결금액<\/dt><dd>98,800원/);
 assert.match(html,/실수령액<\/dt><dd>98,750원/);
 assert.match(html,/실현 수익률<\/dt><dd class="dp-down">−1\.30%/);
 assert.equal((html.match(/실현 수익률<\/dt>/g)||[]).length,3);
 assert.equal((html.match(/실현 수익률<\/dt><dd class="dp-neutral">—/g)||[]).length,2);
});
test('coin valuation is distinct from cash and no unknown mark is counted as zero',()=>{
 const s=slots();
 s.forEach(x=>x.holdings_value_krw=0);
 Object.assign(s[0],{status:'held',market:'KRW-T',holdings_value_krw:12345,holdings_marked_at:Date.parse('2026-11-28T11:10:00Z')/1000});
 s[3].entry_check={at:Date.parse('2026-11-28T11:10:00Z')/1000,reason:'LOW_TURNOVER',market:'KRW-A'};
 let r=deepOverview(state(s));
 assert.match(r,/합계 보유 코인 평가액<\/dt><dd class="dp-neutral">12,345원/);
 assert.match(r,/가격 기준 11\.28 20:10 KST/);
 assert.match(r,/선택 후보의 거래대금 부족 \(KRW-A\)/);
 s[0].holdings_value_krw=null;
 r=deepOverview(state(s));
 assert.match(r,/합계 보유 코인 평가액<\/dt><dd class="dp-neutral">—/);
});
test('position cards display fee-aware cost and all three percent returns',()=>{
 const s=slots();
 Object.assign(s[0],{status:'held',market:'KRW-T',holdings_value_krw:108000,
   position_metrics:{cost_krw:100000,current_pct:8,highest_pct:12.5,lowest_pct:-4.25,
     observed_since:Date.parse('2026-12-01T02:10:00Z')/1000,high_includes_legacy_peak:true}});
 const r=deepOverview(state(s));
 for(const txt of ['보유분 투입 원금','100,000원','현재 평가액','108,000원','+8.00%',
                   '최고 수익률','+12.50%','최저 수익률','−4.25%','최저 관측 시작 12.01 11:10 KST','최고는 기존 기록 포함'])
   assert.ok(r.includes(txt),txt);
});
test('older server snapshots show cost when derivable but never assign unknown extrema',()=>{
 const row={holdings_value_krw:96000,unrealized_krw:-4000};
 const h=holdingNumbers(row);
 assert.equal(h.cost,100000);
 assert.ok(Math.abs(h.current+4)<1e-8);
 assert.equal(h.high,undefined);
 assert.equal(h.low,undefined);
 assert.equal(holdingNumbers({...row,status:'pending'}).current,null);
 assert.equal(holdingNumbers({holdings_value_krw:null,unrealized_krw:0}).cost,null);
});
