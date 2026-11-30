import{saleTx,cancelTx,addStockTx,adjustTx,conv,r6}from"../stock.js";
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:(fail++,console.log("FAIL:",m))};
function mk(init){const db=new Map(Object.entries(init));const R=(c,i)=>c+"/"+i;
const snap=p=>({id:p.split("/")[1],exists:()=>db.has(p),data:()=>structuredClone(db.get(p))});
const run=async fn=>{const w=[];let wrote=false;const tx={get:async p=>{if(wrote)throw new Error("read after write");return snap(p)},set:(p,v)=>{wrote=true;w.push(["s",p,v])},update:(p,v)=>{wrote=true;w.push(["u",p,v])}};
const r=await fn(tx);for(const[k,p,v]of w){if(k=="s"){if(p.startsWith("stockMovements")&&db.has(p))throw new Error("movement overwrite");db.set(p,v)}else{if(!db.has(p))throw new Error("update missing "+p);db.set(p,{...db.get(p),...v})}}return r};
return{db,R,run,q:id=>db.get("inventory/"+id).qty,alerts:()=>[...db.keys()].filter(k=>k.startsWith("alerts/")),mv:()=>[...db.keys()].filter(k=>k.startsWith("stockMovements/"))}}
const E=mk({"inventory/coffee":{name:"Café",qty:1,unit:"kg",min:0.5,price:30,alert:false,alertId:null},"inventory/milk":{name:"Lait",qty:5,unit:"L",min:1,price:1.2,alert:false,alertId:null},
"recipes/esp":{lines:[{itemId:"coffee",qty:0.009}]},"recipes/cap":{lines:[{itemId:"coffee",qty:0.009},{itemId:"milk",qty:0.15}]}});
const {run,R}=E,sale=(id,items)=>({id,date:"2026-11-19",items,total:3});
ok(conv(250,"g","kg")==0.25&&conv(500,"ml","L")==0.5&&conv(1,"kg","L")===null,"unit conversion");
ok(await saleTx(run,R,sale("s1",[{id:"esp",name:"Espresso",q:2},{id:"cap",name:"Cap",q:1}]),"Ali")=="ok","sale ok");
ok(E.q("coffee")==0.973&&E.q("milk")==4.85,"decimal deduction "+E.q("coffee")+" "+E.q("milk"));
ok(await saleTx(run,R,sale("s1",[{id:"esp",name:"Espresso",q:2},{id:"cap",name:"Cap",q:1}]),"Ali")=="dup"&&E.q("coffee")==0.973,"duplicate sale ignored");
ok(E.mv().length==2&&E.db.get("stockMovements/s1_coffee").before==1&&E.db.get("stockMovements/s1_coffee").after==0.973&&E.db.get("stockMovements/s1_coffee").ref=="s1","movement history linked to sale");
ok(await saleTx(run,R,sale("p0",[{id:"unknown",name:"NoRecipe",q:1}]),"Ali")=="ok"&&E.q("coffee")==0.973,"product without recipe: sale ok, no deduction");
let i=0;while(!E.db.get("inventory/coffee").alert&&i<200)await saleTx(run,R,sale("x"+i++,[{id:"esp",name:"E",q:1}]),"Ali");
ok(E.alerts().length==1&&E.q("coffee")<=0.5,"low-stock alert created once at threshold (after "+i+" sales, qty "+E.q("coffee")+")");
for(let k=0;k<5;k++)await saleTx(run,R,sale("y"+k,[{id:"esp",name:"E",q:1}]),"Ali");
ok(E.alerts().length==1,"no repeated alert while still low");
ok(await addStockTx(run,R,{opId:"op1",id:"coffee",qty:2,price:32,supp:"Sup",by:"Admin"})=="ok"&&E.db.get("inventory/coffee").alert===false&&E.db.get(E.alerts()[0]).resolvedAt,"replenish resets alert + resolves alert doc");
const after=E.q("coffee");ok(await addStockTx(run,R,{opId:"op1",id:"coffee",qty:2,by:"Admin"})=="dup"&&E.q("coffee")==after,"duplicate add-stock (same opId) ignored");
ok(E.db.get("inventory/coffee").price==32,"purchase price updated");
await adjustTx(run,R,{opId:"j1",id:"milk",counted:3.5,reason:"count",by:"A"});ok(E.q("milk")==3.5&&E.db.get("stockMovements/j1").qty==-1.35&&E.db.get("stockMovements/j1").type=="adjust","adjustment creates movement (diff -1.35)");
ok(await adjustTx(run,R,{opId:"j2",id:"milk",counted:3.5,reason:"c",by:"A"})=="same","no-op adjustment");
for(let k=0;k<400&&E.alerts().length<2;k++)await saleTx(run,R,sale("z"+k,[{id:"cap",name:"C",q:1}]),"Ali");
ok(E.alerts().length>=2,"threshold reached again => new alert event ("+E.alerts().length+")");
const cb=E.q("coffee"),mb=E.q("milk");ok(await cancelTx(run,R,"s1","Admin")=="ok"&&r6(E.q("coffee")-cb)==0.027&&r6(E.q("milk")-mb)==0.15,"cancel restores exact deducted quantities");
ok(await cancelTx(run,R,"s1","Admin")=="dup"&&r6(E.q("coffee")-cb)==0.027,"duplicate cancel ignored");
ok(E.db.get("sales/s1").cancelled===true&&E.db.get("stockMovements/cancel_s1_coffee").type=="cancel","cancel recorded + linked");
ok(await cancelTx(run,R,"nope","A")=="nf","cancel unknown sale");
console.log(`stock tests: ${pass} passed, ${fail} failed`);process.exit(fail?1:0)
