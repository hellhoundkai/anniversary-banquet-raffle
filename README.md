# 🏆 校慶晚宴摸彩系統（Anniversary Banquet Raffle）

專為校慶晚宴投影大螢幕打造的摸彩系統，純前端靜態架構可直接部署於 **GitHub Pages**，並內建 **Firebase Firestore** 毫秒級即時雲端同步（未設定雲端前亦可直接以本機瀏覽器高速離線運作）。

## ✨ 功能特色

1. **尊榮晚宴投影大螢幕**：支援尊榮黑金、皇室酒紅金、典雅午夜藍三款配色、全螢幕模式、空白鍵快速控場（開始滾動／停止揭曉）、內建合成音效與金色彩帶慶祝特效。
2. **彈性匯入 Excel / CSV**：
   - **來賓名單**：支援 `.xlsx`、`.xls`、`.csv`（欄位：`姓名`、`身分`〔教職員工／志工〕、`處室單位`），支援覆蓋或追加，內建範本下載。
   - **禮品清單**：支援 `.xlsx`、`.xls`、`.csv`（欄位：`禮品名稱`、`價值`、`數量`、`贊助單位`），可隨時上下調整抽獎順序。
3. **單抽／批次抽獎與放棄補抽**：支援一次抽 1 位、2/3/5/10 位或一次抽完本獎項剩餘名額；若得獎者不在現場，可一鍵撤銷資格釋放名額補抽。
4. **一鍵匯出得獎清冊**：活動結束後可一鍵匯出完整 Excel 得獎名單（含禮品價值、得獎者身分與抽出時間）。
5. **Firebase Firestore 高速雲端資料庫**：毫秒級讀寫、支援多台裝置即時同步（例如控台電腦＋投影大螢幕同步）。

---

## ☁️ 啟用 Firebase Firestore 高速雲端同步（選用，約 3 分鐘）

1. 前往 [Firebase Console](https://console.firebase.google.com/) 建立免費 Spark 專案。
2. 左側選單點選 **建構 → Firestore Database → 建立資料庫**（建議選 `asia-east1` 台灣區域）。
3. 切換至 **規則（Rules）** 分頁，貼上以下規則並發布：
   ```firestore
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /raffle_events/{eventId} {
         allow read, write: if true;
       }
     }
   }
   ```
4. 點選 **專案設定 → 您的應用程式 → 新增網頁（`</>`）應用程式**，複製 `firebaseConfig`。
5. 可直接貼入系統中「**⚙️ 活動管理 → ☁️ 雲端與外觀**」一鍵連線，或寫入 `firebase-config.js` 後推送至 GitHub。

---

## 🚀 部署至 GitHub Pages

```bash
git add .
git commit -m "init: anniversary banquet raffle system"
git branch -M main
git remote add origin https://github.com/<你的帳號>/<儲存庫名稱>.git
git push -u origin main
```

至 GitHub 儲存庫的 **Settings → Pages**，將 **Source** 設為 `Deploy from a branch`，分支選擇 `main` / `/ (root)` 儲存即可取得公開網址。
