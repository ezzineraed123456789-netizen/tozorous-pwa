// Runs on Google's servers when the admin creates a document in "announcements". No secret keys are ever in the browser.
// IMPORTANT: set REGION to the same region as your Firestore database (Firebase Console > Firestore > location), e.g. "europe-west1", "us-central1".
const REGION="europe-west1";
const{onDocumentCreated}=require("firebase-functions/v2/firestore");
const{initializeApp}=require("firebase-admin/app");const{getFirestore}=require("firebase-admin/firestore");const{getMessaging}=require("firebase-admin/messaging");
const{sendBroadcast}=require("./lib");initializeApp();
exports.onAnnouncement=onDocumentCreated({document:"announcements/{id}",region:REGION},async ev=>{
const a=ev.data.data(),db=getFirestore();let q=db.collection("fcmTokens");if(a.targetUid)q=q.where("uid","==",a.targetUid);
const snap=await q.get(),tokens=snap.docs.map(d=>d.id);
const r=await sendBroadcast({tokens,payload:{title:a.title,body:a.body,url:a.url||"./index.html",tag:ev.params.id},send:m=>getMessaging().sendEachForMulticast(m),del:t=>db.collection("fcmTokens").doc(t).delete()});
await ev.data.ref.update({sent:r.sent,failed:r.failed,tokens:tokens.length,sentAt:Date.now()})});
