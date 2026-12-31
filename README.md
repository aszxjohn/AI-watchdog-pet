# AI Watchdog Pet

把 AI coding session 的狀態變成桌面寵物：每個 Claude Code session 一隻，依狀態（等你回覆、思考中、工作中、要你批准……）做不同動作，不用切視窗就知道哪個 session 在等你。

## 現況

新版（Electron／TypeScript）在 `main` 分支，開發中。

## 下載與安裝

到這個 repo 的 [Releases 頁](../../releases)下載最新版。

| 系統 | 下載哪個檔 |
|---|---|
| macOS 13 以上，Apple Silicon（M 系列） | `AI-Watchdog-Pet-<版本>-macos-arm64.zip` |
| Windows 10、11（x64） | `AI-Watchdog-Pet-<版本>-windows-x64-Setup.exe` |

目前沒有 Intel Mac、Windows arm64 原生版與 Linux 的安裝檔。桌寵不連網，沒有自動更新，新版要自己再下載一次。

安裝檔沒有 Apple 與 Microsoft 的開發者簽章，第一次打開會被系統擋下，照下面的步驟放行。

**macOS**

1. 解壓縮 zip，把 `AI Watchdog Pet.app` 拖進「應用程式」。
2. 打開它。系統會說無法驗證這個 App，先關掉提示。
3. 到「蘋果」選單 →「系統設定」→「隱私權與安全性」，往下捲到「安全性」，在那裡找到這個 App，按「強制打開」，再輸入登入密碼。這個按鈕在你試著打開 App 之後大約一小時內才有；按鈕的字樣依 macOS 版本略有不同。

如果提示說的是 App「已損毀」或「已損壞」、無法打開，改在「終端機」執行下面這一行，再打開一次。它會拿掉下載時系統加上的隔離標記。

```bash
xattr -cr "/Applications/AI Watchdog Pet.app"
```

**Windows**

1. 執行下載的 `Setup.exe`。
2. 出現「Windows 已保護您的電腦」時，按「其他資訊」，再按「仍要執行」。

Windows 的安裝檔還沒有在實機上確認過，遇到問題請回報。

## 已知限制

桌寵的畫布平常讓滑鼠穿透，只有游標在角色的命中範圍（角色包 manifest 的 `hitbox` 乘上「大小」，通常比畫出來的圖小）內才接住滑鼠；圖超出命中範圍的地方，點擊照樣落到底下的視窗。角色自己走到沒在動的游標底下時不會馬上接住滑鼠，要等滑鼠動一下才判斷，以免擋掉你原本要點的視窗。

這要靠畫布持續收到游標位置，以下情況收不到。這兩點依 Electron 與架構文件整理，尚未在 Windows、Linux 實機確認。

- **Windows：** 前景是權限比桌寵高的視窗（例如以系統管理員身分執行的終端機）時，系統不把游標位置轉給畫布，這段期間角色點不到，點擊會落到底下的視窗。
- **Linux：** Electron 在 Linux 不支援把游標位置轉給穿透中的視窗，所以畫布整個視窗都讓滑鼠穿透，角色接不到滑鼠，操作改從系統匣圖示的選單。桌面環境不顯示系統匣圖示時（例如沒裝 AppIndicator 擴充的 GNOME）就沒有這個選單；Wayland 下畫布也可能無法保持在最上層。

## 開發方式

用 Claude Code 開發，流程寫在 `.claude/skills/dev-workflow/`。在專案資料夾開 Claude Code，直接說想做什麼就會從 Phase 0 開始。

| 階段 | 做什麼 | 誰放行 |
|---|---|---|
| Phase 0 需求確認 | 問清楚要什麼，寫成規格 | 使用者 |
| Phase 1 程式調查 | 查現有程式，提出方案 | 使用者 |
| Phase 2 實作計畫 | 拆成任務 | 使用者 |
| Phase 3 測試計畫 | 每條需求對應測試 | 使用者說可以開始寫 |
| Phase 4 實作與看成品 | 寫程式，給使用者看成品 | 使用者 |
| Phase 5 審查與完整測試 | 對照規格、審查、跑全套測試 | 沒有嚴重問題 |
| Phase 6 逐條簽收 | 每條需求附證據 | 每條都有證據 |
| Phase 7 交付 | commit、確認 CI | CI 全綠 |

### 開發指令

需要 Node.js（版本見 `.nvmrc`）。

| 指令 | 用途 |
|---|---|
| `npm ci` | 安裝套件，第一次或 `package-lock.json` 變了才要跑 |
| `npm start` | 開發模式啟動桌寵 |
| `npm run preview -- <a.awpet> [<b.awpet> …]` | 預覽角色包：不用真的 session，畫面上只有那個包的 4 隻角色，狀態自己輪流變。給多個包時，結束一個 app 就開下一個；全部停掉按 Ctrl+C |
| `npm run notices` | 重新產生 `THIRD-PARTY-NOTICES.txt`（第三方授權清單）。`package-lock.json` 裡會打包進安裝檔的套件變了才要跑；沒跑的話 CI 的 `notices:check` 會失敗 |
| `npm run make` | 做出這台電腦的安裝檔，放在 `out/make/`。發行步驟見 [`docs/release.md`](docs/release.md) |

`npm run preview` 用暫存資料夾，不碰平常的設定與角色包，平常在跑的桌寵也不用先關。它跟 `npm start`、`npm run e2e` 共用 `.vite/`，所以同一個資料夾裡這幾個指令不能同時跑。

角色包怎麼寫見 [`docs/pack-api-v1.md`](docs/pack-api-v1.md)。

### commit 前掃描

這是公開 repo，commit 前會掃描這次新增的內容，有金鑰、密碼、本機的個人路徑或名稱清單裡的字就取消 commit。clone 之後執行一次才會生效：

```bash
git config core.hooksPath .githooks
```

- 名稱清單在 `.git/info/sensitive-names.txt`，一行一個，只存在本機。
- 確定是假資料時，在那一行加上 `scan-allow: 原因`。
- 掃描整個 repo：`node scripts/scan-sensitive.mjs --all`。

### 目錄

| 路徑 | 內容 |
|---|---|
| `.claude/skills/dev-workflow/` | 開發流程 |
| `workflow-records/` | 每張單的規格、計畫與報告（有第一張單後才會出現） |
| `_bmad-output/` | 架構文件（AD 編號）、舊的規格與回顧、延後清單、常見錯誤表。早期用 BMAD-METHOD 規劃時產生，仍在使用 |
| `CODEMAP.md` | 程式地圖，用 `npm run codemap` 產生 |
| `docs/` | 長期專案知識 |

## 不在 repo 裡的東西

`assets/`、`backups/`、`build/`、`characters/`、`locks/`、`preview/`、`shelved/` 是舊版的本機資料，用 `.git/info/exclude` 排除，不會上傳。遊戲素材版權屬原遊戲公司，不隨 repo 散布。

## 授權

本專案以 MIT 授權釋出，條文見 [`LICENSE`](LICENSE)。

桌寵用到的第三方軟體（Electron 與打包進去的 npm 套件）各自的授權列在 [`THIRD-PARTY-NOTICES.txt`](THIRD-PARTY-NOTICES.txt)。安裝檔裡附這兩個檔，以及 Chromium 的授權檔 `LICENSES.chromium.html`：macOS 在 `.app` 裡的 `Contents/Resources/`（對 App 按右鍵 →「顯示套件內容」），Windows 在安裝資料夾裡的 `app-<版本>\resources\`。
