// Pure report builder (tested in Node). sales = sale docs (incl. cancelled ones, flagged); ctx = {products:{id:doc}, recipes:{id:doc}, inventory:{id:doc}, waste:[...], shifts:[...]}
const r3=x=>Math.round(x*1000)/1000;
export function buildReport(sales,ctx){ctx=ctx||{};const P=ctx.products||{},RC=ctx.recipes||{},INV=ctx.inventory||{};
const rcost=id=>{const r=RC[id];return r?r.lines.reduce((s,l)=>s+l.qty*((INV[l.itemId]||{}).price||0),0):null};
const live=sales.filter(s=>!s.cancelled),ref=sales.filter(s=>s.cancelled),sum=(a,f)=>r3(a.reduce((x,s)=>x+f(s),0));
const grp=(key,val)=>{const o={};for(const s of live){const k=key(s)||"—",x=o[k]=o[k]||{total:0,count:0};x.total=r3(x.total+val(s));x.count++}return o};
const byProduct={},byCat={};
for(const s of live)for(const i of s.items||[]){const rc=rcost(i.id),unit=rc!=null?rc:(i.c||0),rev=i.price*i.q,k=i.name,p=byProduct[k]=byProduct[k]||{qty:0,rev:0,cost:0,recipe:false},cat=i.cat||(P[i.id]||{}).cat||"—",c=byCat[cat]=byCat[cat]||{qty:0,rev:0};
p.qty=r3(p.qty+i.q);p.rev=r3(p.rev+rev);p.cost=r3(p.cost+unit*i.q);if(rc!=null)p.recipe=true;c.qty=r3(c.qty+i.q);c.rev=r3(c.rev+rev)}
for(const k in byProduct)byProduct[k].profit=r3(byProduct[k].rev-byProduct[k].cost);
const waste=ctx.waste||[];
return{revenue:sum(live,s=>s.total),count:live.length,avg:live.length?r3(sum(live,s=>s.total)/live.length):0,discounts:sum(live,s=>(s.discount&&s.discount.amount)||0),
refunds:{count:ref.length,amount:sum(ref,s=>s.total)},itemsQty:r3(live.reduce((x,s)=>x+(s.items||[]).reduce((y,i)=>y+i.q,0),0)),
byDay:grp(s=>s.date,s=>s.total),byHour:grp(s=>s.h==null?null:String(s.h).padStart(2,"0"),s=>s.total),byMethod:grp(s=>s.pay&&s.pay.method,s=>s.total),byCashier:grp(s=>s.by,s=>s.total),byCat,byProduct,
waste:{count:waste.length,cost:r3(waste.reduce((x,w)=>x+w.qty*((INV[w.itemId]||{}).price||0),0))},shifts:ctx.shifts||[]}}
