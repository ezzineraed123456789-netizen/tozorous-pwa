import{posSaleTx,cancelTx}from"../stock.js";import{openShiftTx,moveCashTx,closeShiftTx}from"../shift.js";import{buildReport}from"../reports.js";
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:(fail++,console.log("FAIL:",m))};const bad=async(f,m)=>{try{await f();fail++;console.log("FAIL (no error):",m)}catch(e){pass++}};
function mk(init){const db=new Map(Object.entries(init));const R=(c,i)=>c+"/"+i;const snap=p=>({id:p.split("/")[1],exists:()=>db.has(p),data:()=>structuredClone(db.get(p))});
const run=async fn=>{const w=[];let wr=false;const tx={get:async p=>{if(wr)throw new Error("read after write");return snap(p)},set:(p,v)=>{wr=true;w.push(["s",p,v])},update:(p,v)=>{wr=true;w.push(["u",p,v])}};
const r=await fn(tx);for(const[k,p,v]of w){if(k=="s"){if(/^(stockMovements|cancellations)\//.test(p)&&db.has(p))throw new Error("overwrite "+p);db.set(p,v)}else{if(!db.has(p))throw new Error("update missing "+p);db.set(p,{...db.get(p),...v})}}return r};return{db,R,run}}
const E=mk({"products/esp":{name:"Espresso",price:2.5,cost:0.6,cat:"Cafés"},"products/cap":{name:"Cappuccino",price:3.2,cat:"Cafés"},"recipes/esp":{lines:[{itemId:"coffee",qty:0.012}]},"inventory/coffee":{name:"Café",qty:1,unit:"kg",min:0.1,price:30,alert:false}});
const{run,R}=E,D="2026-11-19";
const sale=(id,it,m,rec)=>posSaleTx(run,R,{id,date:D,h:10,items:it,pay:{method:m,received:rec}},"Ali");
await sale("pre",[{id:"esp",q:1}],"cash",2.5);ok(E.db.get("sales/pre").shiftId===null,"no open shift: sale works, shiftId null");
ok((await openShiftTx(run,R,{id:"sh1",by:"Ali",startCash:50,now:1})).status=="ok","open shift");
ok((await openShiftTx(run,R,{id:"sh2",by:"B",startCash:10,now:2})).status=="open-exists"&&!E.db.has("shifts/sh2"),"second open shift refused");
await sale("a",[{id:"esp",q:2},{id:"cap",q:1}],"cash",10);await sale("b",[{id:"cap",q:1}],"card");
ok(E.db.get("sales/a").shiftId=="sh1","sale linked to shift");
let t=E.db.get("shifts/sh1").totals;ok(t.count==2&&t.total==11.4&&t.cash==8.2&&t.byMethod.card==3.2,"shift totals "+JSON.stringify(t));
ok(await moveCashTx(run,R,{shiftId:"sh1",opId:"m1",type:"in",amt:20,now:3,by:"Ali"})=="ok","cash in");
await moveCashTx(run,R,{shiftId:"sh1",opId:"m2",type:"out",amt:5,now:4,by:"Ali"});await moveCashTx(run,R,{shiftId:"sh1",opId:"m3",type:"exp",amt:10.5,note:"lait",now:5,by:"Ali"});
ok(await moveCashTx(run,R,{shiftId:"sh1",opId:"m1",type:"in",amt:20,now:3,by:"Ali"})=="dup"&&E.db.get("shifts/sh1").moves.length==3,"duplicate cash move ignored");
await bad(()=>moveCashTx(run,R,{shiftId:"sh1",opId:"m4",type:"in",amt:-1,now:3,by:"A"}),"negative amount refused");
await cancelTx(run,R,"a","Admin","err");t=E.db.get("shifts/sh1").totals;ok(t.count==1&&t.total==3.2&&t.cash==0,"refund adjusts open shift totals "+JSON.stringify(t));
await sale("c",[{id:"cap",q:1}],"cash",3.2);// cash sales 3.2
const r=await closeShiftTx(run,R,{shiftId:"sh1",counted:57.7,notes:"ok",now:9,by:"Ali"});
// expected = 50 + 3.2 + 20 - 5 - 10.5 = 57.7
ok(r.status=="ok"&&r.summary.expected==57.7&&r.diff==0,"expected cash 57.7, diff 0 ("+JSON.stringify([r.summary.expected,r.diff])+")");
ok((await closeShiftTx(run,R,{shiftId:"sh1",counted:1,now:10,by:"A"})).status=="dup","double close ignored");
await bad(()=>moveCashTx(run,R,{shiftId:"sh1",opId:"m9",type:"in",amt:1,now:11,by:"A"}),"no cash move on closed shift");
await sale("d",[{id:"esp",q:1}],"cash",2.5);ok(E.db.get("sales/d").shiftId===null&&E.db.get("shifts/sh1").totals.count==2,"after close: new sales are not added to the closed shift");
ok((await openShiftTx(run,R,{id:"sh3",by:"Ali",startCash:0,now:12})).status=="ok","new shift after close");
// shortage case
await sale("e",[{id:"esp",q:1}],"cash",2.5);const r2=await closeShiftTx(run,R,{shiftId:"sh3",counted:2,now:13,by:"Ali"});ok(r2.diff==-0.5,"shortage diff -0.5");
// reports
const sales=["pre","a","b","c","d","e"].map(i=>E.db.get("sales/"+i));
const rp=buildReport(sales,{products:{esp:E.db.get("products/esp")},recipes:{esp:E.db.get("recipes/esp")},inventory:{coffee:E.db.get("inventory/coffee")},waste:[{itemId:"coffee",qty:0.1}],shifts:[]});
ok(rp.refunds.count==1&&rp.refunds.amount==8.2&&rp.count==5,"report: refund separate, 5 live sales");
ok(rp.revenue==13.9&&rp.avg==2.78,"report revenue 13.9 / avg 2.78 ("+rp.revenue+","+rp.avg+")");
ok(rp.byMethod.cash.total==10.7&&rp.byMethod.card.total==3.2,"report by payment method");
ok(rp.byProduct.Espresso.recipe===true&&Math.abs(rp.byProduct.Espresso.cost-3*0.36)<1e-9,"profit uses recipe cost (0.012kg x 30 = 0.36/unit)");
ok(rp.byProduct.Cappuccino.recipe===false&&rp.byCat["Cafés"].qty==5&&rp.byCashier.Ali.count==5&&rp.byHour["10"].count==5,"by category / cashier / hour");
ok(rp.waste.count==1&&rp.waste.cost==3,"waste cost reported separately (0.1 kg x 30)");
console.log(`shift/report tests: ${pass} passed, ${fail} failed`);process.exit(fail?1:0)
