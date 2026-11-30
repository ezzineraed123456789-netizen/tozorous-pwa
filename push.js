// Web push (FCM). Needs vapidKey in config.js. Token saved in fcmTokens/{token}; the Cloud Function sends to those tokens.
import{getMessaging,getToken,isSupported}from"https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js";
import{doc,setDoc}from"https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
export async function pushState(){if(!("Notification"in window)||!("serviceWorker"in navigator)||!("PushManager"in window))return"pushNo";
if(!(await isSupported().catch(()=>false)))return"pushNo";return Notification.permission=="denied"?"pushDenied":(Notification.permission=="granted"&&localStorage.fcmTok)?"pushOn":"pushOff"}
export async function enablePush(app,db,uid,lang,vapidKey){if(!vapidKey)return"pushNoKey";if((await pushState())=="pushNo")return"pushNo";
if(Notification.permission=="default")await Notification.requestPermission();if(Notification.permission!="granted")return"pushDenied";
const reg=await navigator.serviceWorker.ready,token=await getToken(getMessaging(app),{vapidKey,serviceWorkerRegistration:reg});if(!token)return"pushErr";
await setDoc(doc(db,"fcmTokens",token),{token,uid,lang,at:Date.now(),ua:navigator.userAgent.slice(0,120)});localStorage.fcmTok=token;return"pushOn"}
