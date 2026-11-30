// Sends one announcement to many tokens (batches of 500), removes dead tokens. Pure: `send` and `del` are injected (tested in Node).
exports.sendBroadcast=async({tokens,payload,send,del})=>{let sent=0,failed=0;
for(let i=0;i<tokens.length;i+=500){const chunk=tokens.slice(i,i+500);
const res=await send({tokens:chunk,data:{title:String(payload.title||""),body:String(payload.body||""),url:String(payload.url||""),tag:String(payload.tag||"")},webpush:{headers:{Urgency:"high",TTL:"86400"}}});
const dead=[];res.responses.forEach((r,j)=>{if(r.success)sent++;else{failed++;const c=r.error&&r.error.code;if(c==="messaging/registration-token-not-registered"||c==="messaging/invalid-registration-token")dead.push(chunk[j])}});
for(const t of dead)await del(t)}
return{sent,failed}};
