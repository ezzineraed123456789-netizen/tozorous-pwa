import{createRequire}from"module";const{sendBroadcast}=createRequire(import.meta.url)("../functions/lib.js");
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:(fail++,console.log("FAIL:",m))};
const tokens=Array.from({length:1203},(_,i)=>"tok"+i),calls=[],dead=new Set(["tok5","tok600","tok1201"]),deleted=[];
const send=async m=>{calls.push(m);return{responses:m.tokens.map(t=>dead.has(t)?{success:false,error:{code:"messaging/registration-token-not-registered"}}:t=="tok7"?{success:false,error:{code:"messaging/internal-error"}}:{success:true})}};
const r=await sendBroadcast({tokens,payload:{title:"Event",body:"Soirée ce soir",url:"https://x.y",tag:"a1"},send,del:async t=>{deleted.push(t)}});
ok(calls.length==3&&calls[0].tokens.length==500&&calls[2].tokens.length==203,"batches of 500 (500/500/203)");
ok(r.sent==1199&&r.failed==4,"sent/failed counts "+JSON.stringify(r));
ok(deleted.sort().join()==["tok1201","tok5","tok600"].sort().join(),"only dead tokens removed (tok7 internal error kept)");
ok(calls[0].data.title=="Event"&&calls[0].data.tag=="a1"&&calls[0].webpush.headers.Urgency=="high","payload built");
const e=await sendBroadcast({tokens:[],payload:{title:"x",body:"y"},send,del:async()=>{}});ok(e.sent==0&&calls.length==3,"no tokens => nothing sent");
console.log(`broadcast tests: ${pass} passed, ${fail} failed`);process.exit(fail?1:0)
