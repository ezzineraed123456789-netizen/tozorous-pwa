# Tozorous Coffee – الولاء + القرب + الإشعارات (v8)
المشروع تبسّط: **حريف** (ختمات، قهوة مجانية، QR)، **قرب من القهوة** (إشعار)، **إشعارات لكل الحرفاء**. كل شي آخر (المخزون، POS، التقارير...) تشال من الكود (بيانات Firestore القديمة ما تتمسحش).

## الصفحات
- `index.html` الحريف: تسجيل/دخول برقم التلفون، QR، الختمات، القهوة المجانية، الموقع والإشعارات (يطلبهم أوتوماتيكي مرة وحدة).
- `cashier.html` الكاشي/الأدمين: سكان QR، +1 قهوة، استعمال قهوة مجانية.
- `admin.html` الأدمين: الحرفاء + القهوة المجانية المستحقة + روابط (GPS، إشعارات، سكان، ورقة QR).
- `gps.html` موقع القهوة، الشعاع، الرسالة (FR/AR/EN)، تشخيص. `broadcast.html` إشعار لكل الحرفاء. `poster.html` QR للطبع.

## النشر
1. حط `config.js` الحقيقي (نموذج: `config.example.js` فيه `vapidKey` و`messagingSenderId`).
2. `firebase deploy --only hosting,firestore:rules` (ولـ push حقيقي: `cd functions && npm install` ثم `firebase deploy --only functions`، وبدّل REGION في functions/index.js).
3. لكل موظف: document في `staff/{UID}` فيه `role` (`admin` ولا `cashier`) و`name`.
## الاختبار
`node tests/broadcast.test.mjs`
