// Cash register / shifts. One open shift at a time (shiftState/current). Totals are updated atomically by posSaleTx / cancelTx (stock.js).
export const r3=x=>Math.round(x*1000)/1000;
export const openShiftTx=(run,R,o)=>run(async tx=>{const st=await tx.get(R("shiftState","current"));if(st.exists()&&st.data().openId)return{status:"open-exists",id:st.data().openId};
if((await tx.get(R("shifts",o.id))).exists())return{status:"dup"};if(!(o.startCash>=0))throw new Error("start cash");
tx.set(R("shifts",o.id),{id:o.id,status:"open",openedAt:o.now,openedBy:o.by,startCash:r3(o.startCash),moves:[],totals:{count:0,total:0,cash:0,byMethod:{}}});tx.set(R("shiftState","current"),{openId:o.id});return{status:"ok"}});
export const moveCashTx=(run,R,o)=>run(async tx=>{const s=await tx.get(R("shifts",o.shiftId));if(!s.exists()||s.data().status!="open")throw new Error("no open shift");const d=s.data();
if(d.moves.some(m=>m.id==o.opId))return"dup";if(!(o.amt>0)||!["in","out","exp"].includes(o.type))throw new Error("amount/type");
tx.update(R("shifts",o.shiftId),{moves:[...d.moves,{id:o.opId,type:o.type,amt:r3(o.amt),note:o.note||"",at:o.now,by:o.by}]});return"ok"});
export function shiftSummary(d){const mv=t=>r3(d.moves.filter(m=>m.type==t).reduce((s,m)=>s+m.amt,0)),inn=mv("in"),out=mv("out"),exp=mv("exp"),other=r3(d.totals.total-d.totals.cash);
return{start:d.startCash,cashSales:r3(d.totals.cash),otherSales:other,total:r3(d.totals.total),count:d.totals.count,byMethod:d.totals.byMethod,in:inn,out,exp,expected:r3(d.startCash+d.totals.cash+inn-out-exp)}}
export const closeShiftTx=(run,R,o)=>run(async tx=>{const s=await tx.get(R("shifts",o.shiftId));if(!s.exists())throw new Error("shift?");const d=s.data();if(d.status!="open")return{status:"dup"};
if(!(o.counted>=0))throw new Error("counted");const sm=shiftSummary(d),diff=r3(o.counted-sm.expected);
tx.update(R("shifts",o.shiftId),{status:"closed",closedAt:o.now,closedBy:o.by,counted:r3(o.counted),expected:sm.expected,diff,notes:o.notes||"",report:sm});tx.set(R("shiftState","current"),{openId:null});return{status:"ok",diff,summary:sm}});
