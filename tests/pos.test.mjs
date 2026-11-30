import{posSaleTx,cancelTx,calc,r6}from"../stock.js";
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:(fail++,console.log("FAIL:",m))};
const bad=async(f,m)=>{try{await f();fail++;console.log("FAIL (no error):",m)}catch(e){pass++}};
function mk(init){const db=new Map(Object.entries(init));const R=(c,i)=>c+"/"+i;const snap=p=>({id:p.split("/")[1],exists:()=>db.has(p),data:()=>structuredClone(db.get(p))});
const run=async fn=>{const w=[];let wr=false;const tx={get:async p=>{if(wr)throw new Error("read after write");return snap(p)},set:(p,v)=>{wr=true;w.push(["s",p,v])},update:(p,v)=>{wr=true;w.push(["u",p,v])}};
const r=await fn(tx);for(const[k,p,v]of w){if(k=="s"){if(/^(stockMovements|cancellations)\//.test(p)&&db.has(p))throw new Error("overwrite "+p);db.set(p,v)}else{if(!db.has(p))throw new Error("update missing "+p);db.set(p,{...db.get(p),...v})}}return r};
return{db,R,run,q:id=>db.get("inventory/"+id).qty}}
const E=mk({"products/esp":{name:"Espresso",price:2.5,cost:0.6,cat:"Cafés",loy:true},"products/cap":{name:"Cappuccino",price:3.2,cost:0.9,cat:"Cafés",loy:true},"products/cake":{name:"Gâteau",price:4.125,cat:"Gâteaux"},
"recipes/esp":{lines:[{itemId:"coffee",qty:0.012}]},"recipes/cap":{lines:[{itemId:"coffee",qty:0.012},{itemId:"milk",qty:0.15}]},
"inventory/coffee":{name:"Café",qty:1,unit:"kg",min:0.1,alert:false},"inventory/milk":{name:"Lait",qty:5,unit:"L",min:1,alert:false},
"settings/pos":{maxDiscountPct:50},"customers/c1":{name:"Sami",stamps:8,free:0},"customers/c2":{name:"Rim",stamps:3,free:1}});
const{run,R}=E,D="2026-11-19",items=[{id:"esp",q:2,price:0.001},{id:"cap",q:1}];
ok(calc([{unitM:2500,q:2},{unitM:3200,q:1}],{type:"pct",v:10}).totalM==7380,"calc decimals 8.2 - 10% = 7.38");
let r=await posSaleTx(run,R,{id:"s1",date:D,h:9,items,discount:{type:"pct",v:10},pay:{method:"cash",received:10}},"Ali","TS");
ok(r.status=="ok"&&r.sale.sub==8.2&&r.sale.discount.amount==0.82&&r.sale.total==7.38&&r.sale.pay.change==2.62,"totals: "+JSON.stringify([r.sale.sub,r.sale.discount.amount,r.sale.total,r.sale.pay.change]));
ok(r.sale.items[0].price==2.5,"client price ignored (server uses product price)");
ok(r.sale.receipt=="T20261119-00001"&&E.db.get("counters/receipts").n==1,"receipt number");
ok(E.q("coffee")==0.964&&E.q("milk")==4.85,"stock deducted from recipes ("+E.q("coffee")+","+E.q("milk")+")");
ok(E.db.get("stockMovements/s1_coffee").ref=="s1","movement linked to sale");
ok((await posSaleTx(run,R,{id:"s1",date:D,h:9,items,pay:{method:"cash",received:10}},"Ali")).status=="dup"&&E.q("coffee")==0.964&&E.db.get("counters/receipts").n==1,"duplicate sale id ignored (no stock/counter change)");
r=await posSaleTx(run,R,{id:"s2",date:D,h:9,items:[{id:"cake",q:0.5}],pay:{method:"card"}},"Ali");
ok(r.sale.receipt.endsWith("00002")&&r.sale.total==2.063||r.sale.total==2.062,"decimal qty/price, 2nd receipt number ("+r.sale.total+")");
await bad(()=>posSaleTx(run,R,{id:"s3",date:D,h:9,items,pay:{method:"cash",received:5}},"Ali"),"cash received < total rejected");
ok(!E.db.has("sales/s3")&&E.db.get("counters/receipts").n==2,"rejected sale wrote nothing");
await bad(()=>posSaleTx(run,R,{id:"s4",date:D,h:9,items,discount:{type:"pct",v:60},pay:{method:"card"}},"Ali"),"discount above max rejected");
r=await posSaleTx(run,R,{id:"s5",date:D,h:9,items:[{id:"cake",q:1}],discount:{type:"fix",v:99},pay:{method:"card"}},"Ali");ok(r.sale.total==0,"fixed discount capped at subtotal");
// loyalty
r=await posSaleTx(run,R,{id:"l1",date:D,h:9,items:[{id:"esp",q:1}],customerId:"c1",pay:{method:"card"}},"Ali","TS");ok(E.db.get("customers/c1").stamps==9&&E.db.get("customers/c1").lastVisit=="TS","stamp added");
await posSaleTx(run,R,{id:"l2",date:D,h:9,items:[{id:"esp",q:1}],customerId:"c1",pay:{method:"card"}},"Ali","TS");ok(E.db.get("customers/c1").stamps==0&&E.db.get("customers/c1").free==1,"10th stamp -> free coffee");
r=await posSaleTx(run,R,{id:"l3",date:D,h:9,items:[{id:"cap",q:1},{id:"esp",q:1}],customerId:"c1",reward:true,pay:{method:"cash",received:3.2}},"Ali","TS");
ok(r.sale.discount.amount==2.5&&r.sale.total==3.2&&E.db.get("customers/c1").free==0&&E.db.get("customers/c1").stamps==0,"reward = cheapest loyalty item free, no new stamp");
await bad(()=>posSaleTx(run,R,{id:"l4",date:D,h:9,items:[{id:"esp",q:1}],customerId:"c1",reward:true,pay:{method:"card"}},"Ali"),"reward without balance rejected");
// refunds
const c1=structuredClone(E.db.get("customers/c1")),cq=E.q("coffee");
ok(await cancelTx(run,R,"l3","Admin","erreur","TS")=="ok"&&E.db.get("customers/c1").free==1&&r6(E.q("coffee")-cq)==0.024,"refund restores stock + gives back the reward");
ok(await cancelTx(run,R,"l3","Admin","x")=="dup"&&E.db.get("customers/c1").free==1&&r6(E.q("coffee")-cq)==0.024,"duplicate refund ignored (no double stock/reward)");
ok(E.db.get("sales/l3").cancelled===true&&E.db.get("sales/l3").total==3.2&&E.db.get("cancellations/c_l3").reason=="erreur","sale kept + cancellation history");
await cancelTx(run,R,"l1","Admin","r");ok(E.db.get("customers/c1").stamps==9&&E.db.get("customers/c1").free==0,"refund reverses stamp incl. rollover (9, free 0)");
console.log(`pos tests: ${pass} passed, ${fail} failed`);process.exit(fail?1:0)
