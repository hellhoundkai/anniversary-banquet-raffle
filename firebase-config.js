/**
 * Firebase Firestore 雲端同步設定檔
 * ---------------------------------------------------------
 * 1. 若尚未填入設定（維持空字串），系統會自動以本機瀏覽器 localStorage
 *    高速運作，開箱即可使用。
 * 2. 若需啟用多台電腦／平板毫秒級即時同步（例如控台＋大螢幕同步），
 *    請至 Firebase Console 建立專案與 Firestore 資料庫，並將下方設定貼入。
 */
window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyATFndvohxEbICCa9ZXY9k9HxHAp3WoHT8",
  authDomain: "anniversary-banquet-raffle.firebaseapp.com",
  projectId: "anniversary-banquet-raffle",
  storageBucket: "anniversary-banquet-raffle.firebasestorage.app",
  messagingSenderId: "850433399993",
  appId: "1:850433399993:web:5720167d9c61f7b2b04f68"
};

// 預設活動房間代碼（同一場晚宴共用同一個代碼即可即時同步）
window.DEFAULT_EVENT_ID = "anniversary-banquet-2026";
