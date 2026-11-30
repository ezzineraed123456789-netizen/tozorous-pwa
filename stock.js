// Stock logic. run=(fn)=>runTransaction(db,fn), R=(col,id)=>doc(db,col,id). All ops are idempotent (deterministic movement/sale ids).
export const r6=x=>Math.round(x*1e6)/1e6;
const F={kg:{g:1000},g:{kg:.001},L:{ml:1000},ml:{L:.001}};
export const conv=(q,f,t)=>f==t?q:(F[f]&&F[f][t]!=null?r6(q*F[f][t]):null);
// change an item's qty inside a transaction: writes the movement (before/after) + low-stock alert state. Reads must already be done.
export function move(tx,R,s,delta,m){const d=s.data(),before=d.qty,after=r6(before+delta),low=after<=(d.min||0),up={qty:after,updatedAt:Date.now(),...(m.extra||{})};
tx.set(R("stockMovements",m.id),{id:m.id,itemId:s.id,name:d.name,type:m.type,qty:r6(delta),unit:d.unit,before,after,reason:m.reason||"",ref:m.ref||"",note:m.note||"",by:m.by||"",at:Date.now()});
if(low&&!d.alert){const a=s.id+"_"+Date.now();tx.set(R("alerts",a),{id:a,itemId:s.id,name:d.name,qty:after,min:d.min||0,at:Date.now(),resolvedAt:null});up.alert=true;up.alertId=a}
else if(!low&&d.alert&&!m.keep){if(d.alertId)tx.update(R("alerts",d.alertId),{resolvedAt:Date.now()});up.alert=false;up.alertId=null}
tx.update(R("inventory",s.id),up)}
// sale + recipe deduction, atomically; same sale id twice => "dup", nothing changes. Sales never blocked by low/negative stock.
export const saleTx=(run,R,s,by)=>run(async tx=>{const sr=R("sales",s.id);if((await tx.get(sr)).exists())return"dup";
const need={};for(const it of s.items){const rs=await tx.get(R("recipes",it.id));if(rs.exists())for(const l of rs.data().lines)need[l.itemId]=r6((need[l.itemId]||0)+l.qty*it.q)}
const sn=[];for(const id in need)sn.push([await tx.get(R("inventory",id)),need[id]]);
const ok=sn.filter(([x])=>x.exists());tx.set(sr,{...s,deducted:ok.map(([x,q])=>({itemId:x.id,qty:q}))});
for(const[x,q]of ok)move(tx,R,x,-q,{id:s.id+"_"+x.id,type:"sale",ref:s.id,by,keep:1});return"ok"});
// full cancellation/refund: restores exactly what that sale deducted, reverses loyalty, keeps the sale (flagged), logs it in cancellations. 2nd call => "dup"
export const cancelTx=(run,R,id,by,reason,ts)=>run(async tx=>{const sr=R("sales",id),ss=await tx.get(sr);if(!ss.exists())return"nf";const s=ss.data();if(s.cancelled)return"dup";
const sn=[];for(const d of s.deducted||[])sn.push([await tx.get(R("inventory",d.itemId)),d.qty]);
const cid=s.customer&&s.customer.id,cs=cid?await tx.get(R("customers",cid)):null,sh=s.shiftId?await tx.get(R("shifts",s.shiftId)):null;
for(const[x,q]of sn)if(x.exists())move(tx,R,x,q,{id:"cancel_"+id+"_"+x.id,type:"cancel",ref:id,by,reason});
if(cs&&cs.exists()){const d=cs.data();let st=d.stamps,fr=d.free,l=s.loyalty||{};if(l.stamp){if(st>0)st--;else if(fr>0){fr--;st=9}}if(l.reward)fr++;tx.update(R("customers",cid),{stamps:st,free:fr})}
if(sh&&sh.exists()&&sh.data().status=="open"){const tt=sh.data().totals,m=(s.pay&&s.pay.method)||"",q3=x=>Math.round(x*1000)/1000;tx.update(R("shifts",s.shiftId),{totals:{count:Math.max(0,tt.count-1),total:q3(tt.total-s.total),cash:q3(tt.cash-(m=="cash"?s.total:0)),byMethod:{...tt.byMethod,[m]:q3((tt.byMethod[m]||0)-s.total)}}})}
tx.update(sr,{cancelled:true,status:"refunded",cancelReason:reason||"",cancelledAt:Date.now(),cancelledBy:by||""});
tx.set(R("cancellations","c_"+id),{id:"c_"+id,saleId:id,receipt:s.receipt||"",total:s.total||0,reason:reason||"",by:by||"",at:Date.now()});return"ok"});
// ---- POS ----
const m3=x=>Math.round(x*1000);
export function calc(lines,disc){const subM=lines.reduce((s,l)=>s+Math.round(l.unitM*l.q),0);let d=0;
if(disc&&disc.v>0)d=disc.type=="pct"?Math.round(subM*Math.min(disc.v,100)/100):Math.min(m3(disc.v),subM);return{subM,discM:d,totalM:subM-d}}
// Whole ticket in ONE transaction: prices/recipes/discount limits come from the DB (client prices ignored), receipt number, stock deduction, loyalty, sale record.
export const posSaleTx=(run,R,s,by,ts)=>run(async tx=>{const sr=R("sales",s.id);if((await tx.get(sr)).exists())return{status:"dup"};
const cs=await tx.get(R("counters","receipts")),st=await tx.get(R("settings","pos")),cfg=st.exists()?st.data():{};
const ss=await tx.get(R("shiftState","current")),oid=ss.exists()?ss.data().openId:null,sh=oid?await tx.get(R("shifts",oid)):null,shOpen=!!(sh&&sh.exists()&&sh.data().status=="open");
const P={},Rc={};for(const id of new Set(s.items.map(i=>i.id))){const p=await tx.get(R("products",id));if(!p.exists())throw new Error("product?");P[id]=p.data();const r=await tx.get(R("recipes",id));Rc[id]=r.exists()?r.data().lines:[]}
const cuS=s.customerId?await tx.get(R("customers",s.customerId)):null;if(cuS&&!cuS.exists())throw new Error("customer?");const cu=cuS&&cuS.data();
const lines=s.items.map(i=>{if(!(i.q>0))throw new Error("qty");const p=P[i.id];return{id:i.id,name:p.name,price:p.price,c:p.cost||0,q:i.q,note:i.note||"",cat:p.cat||"",loy:!!p.loy,unitM:m3(p.price)}});
const dsc=s.discount||{};if(dsc.type=="pct"&&dsc.v>(cfg.maxDiscountPct??100))throw new Error("discount above limit");
let{subM,discM}=calc(lines,dsc),reward=false;
if(s.reward){if(!cu||!(cu.free>0))throw new Error("no reward");const l=lines.filter(x=>x.loy).sort((a,b)=>a.unitM-b.unitM)[0];if(!l)throw new Error("no loyalty item");discM=Math.min(subM,discM+l.unitM);reward=true}
const totalM=subM-discM,pay=s.pay||{};if(!pay.method)throw new Error("payment method");let change=0,received=null;
if(pay.method=="cash"){received=pay.received;if(!(m3(received)>=totalM))throw new Error("received < total");change=(m3(received)-totalM)/1000}
const need={};for(const l of lines)for(const r of Rc[l.id])need[r.itemId]=r6((need[r.itemId]||0)+r.qty*l.q);
const sn=[];for(const id in need)sn.push([await tx.get(R("inventory",id)),need[id]]);
const num=(cs.exists()?cs.data().n:0)+1,receipt="T"+s.date.replace(/-/g,"")+"-"+String(num).padStart(5,"0"),ok=sn.filter(([x])=>x.exists());
const stamp=cu&&!reward&&lines.some(l=>l.loy)?1:0,sale={id:s.id,receipt,receiptNo:num,date:s.date,h:s.h,at:Date.now(),by:by||"",
items:lines.map(l=>({id:l.id,name:l.name,price:l.price,c:l.c,q:l.q,note:l.note,cat:l.cat})),sub:subM/1000,discount:{type:dsc.type||"",v:dsc.v||0,reason:dsc.reason||"",amount:discM/1000,reward},
total:totalM/1000,pay:{method:pay.method,received,change},customer:cu?{id:s.customerId,name:cu.name}:null,loyalty:{stamp,reward},note:s.note||"",credit:"",status:"paid",shiftId:shOpen?oid:null,deducted:ok.map(([x,q])=>({itemId:x.id,qty:q}))};
tx.set(sr,sale);tx.set(R("counters","receipts"),{n:num});
if(shOpen){const tt=sh.data().totals,q3=x=>Math.round(x*1000)/1000;tx.update(R("shifts",oid),{totals:{count:tt.count+1,total:q3(tt.total+totalM/1000),cash:q3(tt.cash+(pay.method=="cash"?totalM/1000:0)),byMethod:{...tt.byMethod,[pay.method]:q3((tt.byMethod[pay.method]||0)+totalM/1000)}}})}
for(const[x,q]of ok)move(tx,R,x,-q,{id:s.id+"_"+x.id,type:"sale",ref:s.id,by,keep:1});
if(cu){let sc=cu.stamps+stamp,fr=cu.free;if(sc>=10){sc=0;fr++}if(reward)fr--;const up={stamps:sc,free:fr};if(ts!==undefined)up.lastVisit=ts;tx.update(R("customers",s.customerId),up)}
return{status:"ok",sale}});
export const addStockTx=(run,R,o)=>run(async tx=>{if((await tx.get(R("stockMovements",o.opId))).exists())return"dup";const s=await tx.get(R("inventory",o.id));if(!s.exists())throw new Error("item?");
move(tx,R,s,o.qty,{id:o.opId,type:"purchase",reason:o.supp||"",ref:o.ref||"",note:o.note||"",by:o.by,extra:o.price!=null?{price:o.price,...(o.supp?{supplier:o.supp}:{})}:{}});return"ok"});
export const adjustTx=(run,R,o)=>run(async tx=>{if((await tx.get(R("stockMovements",o.opId))).exists())return"dup";const s=await tx.get(R("inventory",o.id));if(!s.exists())throw new Error("item?");
const d=r6(o.counted-s.data().qty);if(d==0)return"same";move(tx,R,s,d,{id:o.opId,type:"adjust",reason:o.reason,by:o.by});return"ok"});
// ---- coffee shots (estimates only) ----
// movements of the coffee item since cfg.since -> shots from sales (net of cancellations), shots wasted, totals. Item unit must be kg or g.
export function shotStats(mv,cfg){const spk=cfg.shotsPerKg||0,since=cfg.since||0;let sold=0,waste=0;
for(const m of mv){if(m.at<since)continue;const kg=m.unit=="g"?m.qty/1000:m.qty;if(m.type=="sale")sold-=kg;else if(m.type=="cancel")sold-=kg;else if(m.type=="waste")waste-=kg}
const sh=x=>Math.round(x*spk*100)/100;return{sold:sh(sold),waste:sh(waste),total:sh(sold+waste),kg:r6(sold+waste),grams:r6((sold+waste)*1000)}}
export const limitShots=c=>Math.round((c.shotsPerKg||0)*(c.bagKg||1));
export const isDue=(c,total)=>(c.shotsPerKg||0)>0&&total>=(c.nextAsk??limitShots(c));
export const answerNo=(c,total)=>({nextAsk:Math.round(total)+(c.extraShots||5)});   // keep selling, ask again later
export const answerYes=(c,now)=>({since:now,nextAsk:limitShots(c)});                // new count; stock itself is NOT changed here
// waste (not a sale, not revenue): deducts stock, writes movement + waste log in one transaction; same opId twice => "dup"
export const wasteTx=(run,R,o)=>run(async tx=>{const lr=R("wasteLogs",o.opId);if((await tx.get(lr)).exists())return"dup";const s=await tx.get(R("inventory",o.itemId));if(!s.exists())throw new Error("item?");const d=s.data();
move(tx,R,s,-o.qty,{id:o.opId,type:"waste",reason:o.reason,note:o.note,by:o.by});
tx.set(lr,{id:o.opId,itemId:o.itemId,name:d.name,unit:d.unit,qty:o.qty,shots:o.shots||0,reason:o.reason||"",note:o.note||"",by:o.by||"",at:Date.now()});return"ok"});
