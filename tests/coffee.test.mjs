import{saleTx,cancelTx,wasteTx,shotStats,limitShots,isDue,answerNo,answerYes,r6}from"../stock.js";
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:(fail++,console.log("FAIL:",m))};
function mk(init){const db=new Map(Object.entries(init));const R=(c,i)=>c+"/"+i;const snap=p=>({id:p.split("/")[1],exists:()=>db.has(p),data:()=>structuredClone(db.get(p))});
const run=async fn=>{const w=[];let wrote=false;const tx={get:async p=>{if(wrote)throw new Error("read after write");return snap(p)},set:(p,v)=>{wrote=true;w.push(["s",p,v])},update:(p,v)=>{wrote=true;w.push(["u",p,v])}};
const r=await fn(tx);for(const[k,p,v]of w){if(k=="s"){if((p.startsWith("stockMovements")||p.startsWith("wasteLogs"))&&db.has(p))throw new Error("overwrite "+p);db.set(p,v)}else db.set(p,{...db.get(p),...v})}return r};
return{db,R,run,cm:()=>[...db.entries()].filter(([k,v])=>k.startsWith("stockMovements/")&&v.itemId=="coffee").map(([,v])=>v)}}
const spk=85,shot=1/spk;
const E=mk({"inventory/coffee":{name:"Café",qty:1,unit:"kg",min:0.1,price:30,alert:false,alertId:null},"recipes/esp":{lines:[{itemId:"coffee",qty:r6(shot)}]},"recipes/dbl":{lines:[{itemId:"coffee",qty:r6(2*shot)}]}});
const {run,R}=E;let cfg={itemId:"coffee",shotsPerKg:spk,bagKg:1,extraShots:5,since:0};cfg.nextAsk=limitShots(cfg);
const sell=(id,p)=>saleTx(run,R,{id,date:"d",items:[{id:p,name:p,q:1}],total:2},"Ali");
ok(limitShots(cfg)==85,"limit = shotsPerKg x bagKg");
for(let i=0;i<84;i++)await sell("a"+i,"esp");
let s=shotStats(E.cm(),cfg);ok(Math.abs(s.total-84)<0.05&&!isDue(cfg,s.total),"84 shots: not due ("+s.total+")");
await sell("a84","esp");s=shotStats(E.cm(),cfg);ok(isDue(cfg,s.total),"85 shots: question due ("+s.total+")");
ok(isDue(cfg,s.total),"question stays due until answered (no silent reset)");
ok((await sell("a85","esp"))=="ok","sales continue while question pending");
s=shotStats(E.cm(),cfg);cfg={...cfg,...answerNo(cfg,s.total)};ok(!isDue(cfg,s.total)&&cfg.nextAsk==Math.round(s.total)+5,"NO: not due now, next ask +5 shots (at "+cfg.nextAsk+")");
for(let i=0;i<4;i++)await sell("b"+i,"esp");s=shotStats(E.cm(),cfg);ok(!isDue(cfg,s.total),"4 more shots: still not due");
await sell("b4",'esp');s=shotStats(E.cm(),cfg);ok(isDue(cfg,s.total),"5 more shots: asked again");
const stockBefore=E.db.get("inventory/coffee").qty;const mx=Math.max(...E.cm().map(m=>m.at));
cfg={...cfg,...answerYes(cfg,mx+1)};ok(E.db.get("inventory/coffee").qty==stockBefore,"YES does not modify stock");
s=shotStats(E.cm(),cfg);ok(s.total==0&&cfg.nextAsk==85&&!isDue(cfg,s.total),"YES: new count from 0, threshold reset");
// waste
await new Promise(r=>setTimeout(r,3));
const q0=E.db.get("inventory/coffee").qty;
ok(await wasteTx(run,R,{opId:"w1",itemId:"coffee",qty:r6(2*shot),shots:2,reason:"burn",note:"n",by:"Sami"})=="ok","waste recorded");
ok(r6(q0-E.db.get("inventory/coffee").qty)==r6(2*shot),"waste deducted stock");
ok(E.db.get("stockMovements/w1").type=="waste"&&E.db.get("wasteLogs/w1").shots==2&&E.db.get("wasteLogs/w1").by=="Sami","waste movement + waste log");
ok(await wasteTx(run,R,{opId:"w1",itemId:"coffee",qty:r6(2*shot),by:"Sami"})=="dup"&&r6(q0-E.db.get("inventory/coffee").qty)==r6(2*shot),"duplicate waste not deducted twice");
ok(![...E.db.keys()].some(k=>k=="sales/w1"),"waste is not a sale (no revenue)");
s=shotStats(E.cm(),cfg);ok(Math.abs(s.waste-2)<0.01&&s.sold==0&&Math.abs(s.total-2)<0.01,"waste counted in shots, not in sold ("+JSON.stringify(s)+")");
// cancel lowers sold shots
await sell("c1","dbl");let s2=shotStats(E.cm(),cfg);ok(Math.abs(s2.sold-2)<0.01,"double espresso = 2 shots");
await new Promise(r=>setTimeout(r,3));await cancelTx(run,R,"c1","Admin");s2=shotStats(E.cm(),cfg);ok(Math.abs(s2.sold)<0.01,"cancelled sale returns its shots");
ok(Math.abs(s2.grams-s2.kg*1000)<1e-6,"grams = kg x 1000");
console.log(`coffee tests: ${pass} passed, ${fail} failed`);process.exit(fail?1:0)
