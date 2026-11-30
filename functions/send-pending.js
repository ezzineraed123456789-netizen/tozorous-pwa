// Free alternative to the Cloud Function (works on Firebase Spark, no billing needed).
// Run every few minutes by GitHub Actions (.github/workflows/send-announcements.yml).
// It finds announcements that were never sent, sends them through FCM, then stores the result.
// Needs the env var FIREBASE_SA = the full service account JSON (stored as a GitHub secret).
const admin = require("firebase-admin");
const { sendBroadcast } = require("./lib");

const sa = JSON.parse(process.env.FIREBASE_SA || "null");
if (!sa || !sa.project_id || !sa.private_key) {
  console.error("FIREBASE_SA secret missing or invalid");
  process.exit(1);
}
admin.initializeApp({ credential: admin.credential.cert(sa) });

const db = admin.firestore();
const messaging = admin.messaging();
const MAX_AGE_MS = 24 * 60 * 60 * 1000; // never send announcements older than 24h

(async () => {
  // Latest 30 announcements; keep only the ones that were never processed.
  const snap = await db.collection("announcements").orderBy("at", "desc").limit(30).get();
  const pending = snap.docs.filter(d => {
    const a = d.data();
    return a.sent === undefined && typeof a.at === "number" && Date.now() - a.at < MAX_AGE_MS;
  });

  console.log(`pending announcements: ${pending.length}`);
  for (const d of pending) {
    const a = d.data();
    let q = db.collection("fcmTokens");
    if (a.targetUid) q = q.where("uid", "==", a.targetUid);
    const tokensSnap = await q.get();
    const tokens = tokensSnap.docs.map(t => t.id);

    const r = await sendBroadcast({
      tokens,
      payload: { title: a.title, body: a.body, url: a.url || "./index.html", tag: d.id },
      send: m => messaging.sendEachForMulticast(m),
      del: t => db.collection("fcmTokens").doc(t).delete()
    });

    await d.ref.update({ sent: r.sent, failed: r.failed, tokens: tokens.length, sentAt: Date.now() });
    console.log(`${d.id}: sent ${r.sent}, failed ${r.failed}, tokens ${tokens.length}`);
  }
  process.exit(0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
