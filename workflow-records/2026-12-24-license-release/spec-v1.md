# LICENSE 與發行設定

狀態:已確認   大小:一般   版本:v1
目前階段:Phase 0 於 2026-12-24 通過(使用者對 D1~D9 回覆「全部照建議」)。Phase 1 調查後有兩處補充,後續看 `spec-v2.md`

## 要解決什麼

這是公開 repo,`package.json` 寫了 MIT,但根目錄沒有 `LICENSE` 檔,別人沒有可依據的授權條文(延後清單 B17c,`_bmad-output/implementation-artifacts/deferred-work.md:22-24`,當時留言「LICENSE 需要著作權人名稱,由使用者決定後新增」)。

安裝檔從來沒有做出來過,也沒有發行流程:沒有版本標籤、沒有 publishers、CI 不建置安裝檔。要讓別人下載來用,得先決定發哪些平台、要不要簽章、怎麼發、版本號叫什麼。

## 做完會看到什麼


- GitHub 的 repo 頁面顯示授權條款。
- 推一個版本標籤後,GitHub 上出現一份草稿 Release,附 macOS 與 Windows 的安裝檔;使用者按下發布才公開。
- 安裝檔裡附這個專案的授權條文,以及用到的第三方套件的授權聲明。
- README 多兩段:怎麼下載安裝(包含沒簽章時第一次怎麼開)、授權。
- 桌寵本身:只有設定面板狀態列的版本號變成 0.1.0。其他畫面與行為都不變。

## 需求與驗收

2026-12-24 依 D1~D9 的決定定稿(每列對應哪個決定見「已決定」)。

| 編號 | 需求 | 怎麼看出做到了 |
|---|---|---|
| R1 | 根目錄有 `LICENSE`:MIT 標準全文,著作權行寫「AI Watchdog Pet contributors」;`package.json` 的 `license` 維持 `MIT` | 檔案存在、條文與標準 MIT 逐字相同;GitHub repo 頁面認得出條款 |
| R2 | `package.json` 的 `author` 只留名稱「AI Watchdog Pet contributors」,沒有 email;Windows 上顯示的發行者與著作權字串是這個名稱 | 讀檔;Windows 安裝檔的檔案內容與「已安裝的應用程式」清單 |
| R3 | 版本號改成 0.1.0,`package.json`、`package-lock.json` 一致 | 讀檔;面板狀態列顯示「版本 0.1.0」 |
| R4 | 做得出 macOS(Apple Silicon)的 ZIP 與 Windows x64 的安裝檔 `Setup.exe`;不做 Intel Mac、Windows arm64 原生版、Linux;Rpm、Deb 兩個 maker 不動;不加簽章與公證設定 | `npm run make` 的產物清單;`forge.config.mts` 的 makers 沒變 |
| R5 | 發行流程:推版本標籤後自動建置並建立草稿 Release;repo 裡沒有任何金鑰;不會自動公開 | workflow 的執行紀錄與草稿 Release 頁面 |
| R6 | 安裝檔附專案的 `LICENSE` 與第三方授權清單;清單由腳本產生,套件變了而清單沒更新時 CI 會失敗 | 解開安裝檔看得到這兩個檔;故意改清單後檢查指令失敗 |
| R7 | README 有「下載與安裝」(含未簽章時 macOS、Windows 怎麼放行)與「授權」兩段 | 讀檔 |
| R8 | 既有檢查全部通過 | `typecheck`、`lint`、`codemap:check`、`vitest`(6788 通過、2 略過)、`depcruise`;main 的 CI(Windows 的 check 與 e2e)全綠 |

## 影響層面

| 層 | 有 / 沒有 | 說明與依據 |
|---|---|---|
| 畫面:設定面板 | 沒有改程式 | 狀態列顯示 `版本 ${app.getVersion()}`(`src/panels/App.tsx:200-207`、`src/main/main.ts:428`),版本號改了它自己會跟著變 |
| 畫面:桌面角色 | 沒有 | |
| preload 與通道合約 | 沒有 | |
| main 業務邏輯 | 沒有 | 版本號只用在啟動紀錄與上面那個通道(`src/main/main.ts:280`、`:428`),沒有任何判斷依賴它 |
| 存檔格式 | 沒有 | 存檔用各自的 `schemaVersion`,跟 app 版本號無關;`src/` 裡沒有寫死 `1.0.0` |
| 角色包 API 與作者文件 | 沒有 | |
| (本單實際會動的)建置與發行設定 | 有 | `LICENSE`(新)、`package.json`、`package-lock.json`、`forge.config.mts`、`.github/workflows/`、`scripts/`(新腳本)、`README.md` |

## 已查到的事實(2026-12-24)

### 授權與個人資料

- 根目錄沒有 `LICENSE`、`NOTICE`、第三方授權清單(`git ls-files` 搜尋不到)。
- `package.json:8` 是 `"license": "MIT"`,從建專案那個 commit(`f03882d`,2026-11-04)就有,之後沒改過。
- `package.json:9-12` 的 `author`:`name` 是一個帳號代號,`email` 是空字串。任務說明寫「有 email」,實際上是空的。
- 追蹤中的檔案沒有任何地方寫到這個 repo 自己的 GitHub 位址;`package.json` 沒有 `repository`、`homepage`、`bugs` 欄位。
- 追蹤中的圖片只有 6 張 PNG:內建角色包 2 張(由 `scripts/gen-default-pack.mjs` 用純幾何形狀畫出來,見檔頭 1-19 行)、契約測試包 4 張。沒有音訊、字型、第三方美術素材。
- 正式相依套件(lock 檔裡不是 dev 的)共 29 個:MIT 21、Apache-2.0 5、BSD-3-Clause 2、ISC 1。沒有 GPL、LGPL、MPL。28 個套件自帶授權檔,`@pixi/colord` 沒有(只在 `package.json` 標 MIT)。5 個 Apache-2.0 套件都沒有 `NOTICE` 檔。
- commit 前的掃描(`scripts/scan-sensitive.mjs`)擋金鑰、`/Users/<本機帳號>` 這類路徑、本機名稱清單裡的字。單獨寫帳號名稱不會被路徑規則擋,會不會被名稱清單擋要看本機清單(不在 repo 裡,沒有讀)。

### `author` 會出現在哪裡

- Windows 執行檔的「公司」欄位:打包器在沒設 `win32metadata.CompanyName` 時取 `author.name`(`node_modules/@electron/packager/dist/infer.js:70-107`)。
- Windows 安裝檔的作者、擁有者、著作權字串:取 `author.name`,著作權是「Copyright © 年份 名稱」(`node_modules/electron-winstaller/lib/index.js:205-216`)。
- 安裝後「已安裝的應用程式」的發行者、開始功能表的資料夾名稱也來自這兩個值。這一點是網路上的說明,沒有在 Windows 上實測。
- Linux 的 deb 維護者欄位:`名稱 <email>`,email 是空的就只有名稱(`node_modules/electron-installer-debian/src/installer.js:210-220`)。
- 所以 `author` 不能整個拿掉,名稱要留一個非空的值,或另外在設定裡明寫。

### 打包與安裝檔

- 工具版本:Electron Forge 8.0.1、`@electron/packager` 20.3.0、`electron-winstaller` 5.4.4、Electron 45.2.1。
- `forge.config.mts:11-20` 的 `packagerConfig` 只有 `asar`、`executableName`、`extendInfo`;沒有圖示、`appBundleId`、著作權字串、簽章、公證。
- `forge.config.mts:22-27` 的 makers:Squirrel(Windows)、ZIP(只給 macOS)、Rpm、Deb。沒有 `publishers`。
- 產物檔名:Windows 是 `AI Watchdog Pet-<版本> Setup.exe`(`node_modules/@electron-forge/maker-squirrel/dist/MakerSquirrel.js`);macOS 是 `AI Watchdog Pet-darwin-arm64-<版本>.zip`,只壓 `.app`(`node_modules/@electron-forge/maker-zip/dist/MakerZIP.js`)。
- Deb、Rpm 只在 Linux 上跑,還要系統裝 `dpkg`、`rpmbuild`;在 macOS、Windows 上 `make` 會跳過它們。
- Squirrel 安裝檔要在 Windows 上做(或另裝 Wine 與 Mono)。開發機是 macOS arm64。
- `package.json:21` 的 `npm run release` 是 `electron-forge release`(Forge 8 把 `publish` 改名成 `release`,`node_modules/@electron-forge/cli/dist/electron-forge.js:19-28`)。現在沒有 publishers,跑了等於 `make`,最後顯示「No publishers configured」(`node_modules/@electron-forge/core/dist/api/release.js:36-37`)。
- 主資料夾的 `out/` 留有 2026-11-24 `npm run package` 的成品,沒有 `out/make/`(安裝檔沒做過,或做了已清掉)。那個 `.app`:簽章是 `adhoc`、沒有 Team ID;識別碼 `com.electron.ai-watchdog-pet`(打包器的預設,`node_modules/@electron/packager/dist/mac.js:146-151`);版本 1.0.0;圖示是 Electron 預設的 `electron.icns`;沒有著作權字串。
- Apple Silicon 上沒設簽章時,Fuses 外掛會補一個臨時簽章(`node_modules/@electron-forge/plugin-fuses/dist/FusesPlugin.js`,`resetAdHocDarwinSignature`),所以自己打包的 app 在本機開得起來。
- Electron 自己的 `LICENSE` 與 `LICENSES.chromium.html` 由打包器放在成品資料夾;macOS 的 zip 只壓 `.app`,不含這兩個檔。Windows 安裝檔的範本會帶 `LICENSE` 與整個 `resources/`(`node_modules/electron-winstaller/template.nuspectemplate`)。
- `test/main/windows-panel-window.test.ts:589` 起的測試會載入 `forge.config.mts`,檢查 Vite 外掛的 preload 與 renderer 名稱。改設定檔時這幾項不能動。
- CI 的 e2e 用 Forge 的 API 在 Windows 上打包一次(`scripts/e2e-build.mjs`),所以 `package.json` 與 `forge.config.mts` 的改動會被 CI 的 e2e 走到。

### 版本、CI、規劃文件

- 沒有任何版本標籤(`git log --all --decorate` 看不到 tag)。分支只有 `main` 與 `Demo`(舊版)。
- 版本 `1.0.0` 是模板預設值(`f03882d`)。README 第 9 行寫新版「開發中」。
- CI 只有 `.github/workflows/ci.yml`:Windows 的 `check` 與 `e2e`,權限 `contents: read`。macOS 在 2026-12-23 拿掉,原因是常排不到機器(`ci.yml:16-17`)。
- NFR6(`_bmad-output/planning-artifacts/epics.md:55`):macOS 13+、Windows x64／arm64 為主,Linux 次要。
- NFR5、AD-26(`epics.md:54`、`ARCHITECTURE-SPINE.md:333`):第一版完全不連網;加入自動更新時必須修訂。
- 架構文件的延後表(`ARCHITECTURE-SPINE.md:483`):開機自動啟動、自動更新、簽章、makers 選擇、appId 前綴都列為延後,appId 以 `ai-watchdog-pet` 結尾。
- README 第 12-19 行:Windows、Linux 的行為尚未在實機確認;Linux 上角色接不到滑鼠。

### 沒簽章時使用者會遇到什麼(網路查到,沒有實測)

- macOS 15 起,按住 Control 點「打開」的捷徑拿掉了。下載的未公證 app 第一次開會被擋,要到「系統設定 → 隱私權與安全性」按「仍要打開」,再輸入密碼(Apple 支援文件 mh40616)。
- Windows 會跳 SmartScreen,要按「其他資訊 → 仍要執行」。
- Apple 的簽章與公證要加入開發者計畫(年費,官方定價 99 美元)。Windows 要買程式碼簽章憑證或用簽章服務,微軟的服務對個人有地區限制;台灣能不能申請沒有核對。

## 固定問題

| # | 問題 | 答案與依據 |
|---|---|---|
| Q1 | 畫面上會看到什麼不一樣 | 只有面板狀態列的版本號。其他在 repo 頁面、Release 頁面、安裝檔的系統資訊上 |
| Q2 | 什麼情況觸發 | 桌寵執行時沒有新行為。發行流程只在推版本標籤(或手動觸發)時跑,平常 push 不跑 |
| Q3 | 跟正在發生的事撞在一起 | 不適用。發行用的 workflow 與現有 CI 是兩個檔,互不影響 |
| Q4 | 已存的設定和角色包維持原樣 | 是。版本號不參與任何存檔判斷;userData 路徑看 app 名稱,名稱不改 |
| Q5 | 不能被改到的 | `src/`、`test/` 既有檔案不動;`forge.config.mts` 的 Vite 外掛與 Fuses 設定不動;`package.json` 只改授權與發行相關欄位 |
| Q6 | 這次不做 | 見「這次不做」;2026-12-24 隨 D1~D9 一起請使用者確認,他沒有提出要加做的項目 |

## 還沒決定

沒有。

## 已決定

| 日期 | 問題 | 決定 | 誰決定 | 落實在 |
|---|---|---|---|---|
| 2026-12-24 | D1 授權條款 | MIT | 使用者(回覆「全部照建議」) | R1 |
| 2026-12-24 | D2 著作權人與發行者名稱 | 「AI Watchdog Pet contributors」;`author.email` 這個空鍵拿掉 | 同上 | R1、R2 |
| 2026-12-24 | D3 平台 | macOS(Apple Silicon)+ Windows x64;不做 Intel Mac、Windows arm64 原生版、Linux;Rpm、Deb maker 留著不動 | 同上 | R4 |
| 2026-12-24 | D4 檔案格式 | 維持 macOS ZIP、Windows Squirrel 安裝檔 | 同上 | R4 |
| 2026-12-24 | D5 簽章與公證 | 都不做;README 寫怎麼放行 | 同上 | R4、R7 |
| 2026-12-24 | D6 怎麼發行 | GitHub Actions:推標籤 → 建置 → 草稿 Release,使用者按發布 | 同上 | R5 |
| 2026-12-24 | D7 版本號 | 0.1.0 | 同上 | R3 |
| 2026-12-24 | D8 第三方套件授權清單 | 用腳本產生、隨安裝檔附上、CI 檢查 | 同上 | R6 |
| 2026-12-24 | D9 app 圖示 | 這次不做,先用 Electron 預設圖示 | 同上 | 不改;`forge.config.mts` 不加 `icon` |
| 2026-12-24 | 「這次不做」清單 | 隨 D1~D9 一起請他確認;他回覆「全部照建議」,沒有提出要加做的項目 | 同上 | — |

### 當時的選項與理由

| 編號 | 問題 | 選項(★ 是建議,使用者全部選了建議) | 必答? |
|---|---|---|---|
| D1 | 授權條款 | ★A MIT;B Apache-2.0;C GPL-3.0;D 先不授權 | 必答 |
| D2 | 著作權人與發行者名稱(`LICENSE` 的著作權行、`author.name`);`author.email` 這個空鍵要不要拿掉 | ★A「AI Watchdog Pet contributors」,空鍵拿掉;B GitHub 帳號名稱;C 真實姓名;D 維持現有的帳號代號 | 必答 |
| D3 | 發哪些平台;Intel Mac、Windows arm64 原生版要不要;不發 Linux 時 Rpm、Deb maker 留或拿掉 | ★A macOS(Apple Silicon)+ Windows x64,不做 Intel 與 Windows arm64 原生版,maker 留著不動;B 只發 macOS;C 三個平台都發 | 必答 |
| D4 | 檔案格式 | ★A 維持 macOS ZIP、Windows Squirrel 安裝檔;B macOS 加 DMG(要加一個套件);C Windows 另給免安裝 ZIP | 可先用建議值 |
| D5 | 簽章與公證 | ★A 都不做,README 寫怎麼放行;B 只做 macOS(要使用者自己的 Apple 開發者帳號與憑證);C 兩邊都做 | 必答 |
| D6 | 怎麼發行 | ★A GitHub Actions:推標籤 → 建置 → 草稿 Release,使用者按發布;B 全手動;C 這次不做發行流程 | 必答 |
| D7 | 版本號 | ★A 0.1.0;B 維持 1.0.0 | 可先用建議值 |
| D8 | 第三方套件授權清單 | ★A 用腳本產生、隨安裝檔附上、CI 檢查;B 不附 | 發安裝檔就必答 |
| D9 | app 圖示 | ★A 這次不做,先用 Electron 預設圖示;B 使用者提供一張圖,這次接上 | 可先用建議值 |

建議的理由:

- D1:`package.json` 一開始就宣告 MIT;29 個相依套件都是寬鬆授權,不限制選擇;MIT 條文最短,只要求保留聲明。
- D2:公開 repo 的規則是不寫帳號與個人資料,用專案名稱最乾淨;授權效力不受影響,實際作者是誰由 commit 紀錄佐證。選 B、C、D 都會讓帳號或姓名出現在 Windows 安裝檔的發行者欄位。
- D3:macOS 是開發機實測過的,Windows 有 CI 的 e2e(GitHub 的 Windows 機器是 x64);Linux 是次要平台、沒有任何實測,而且角色接不到滑鼠。Intel Mac、Windows arm64 都沒有機器可以測;arm64 的 Windows 11 能用模擬執行 x64 版(沒有實測)。maker 留著不影響建置,少一項刪除。
- D4:現有設定就做得出來,不用加套件。
- D5:簽章要花錢,而且要使用者自己的帳號與憑證;個人專案先用說明文件帶過。之後要加時,設定只從環境變數讀,金鑰不進 repo。
- D6:Windows 安裝檔要在 Windows 上做,開發機是 Mac,用 GitHub 的機器最省事;用內建權杖不需要金鑰;草稿不會自動公開。
- D7:README 寫開發中,0.x 表示還會大改;1.0.0 只是模板預設,沒發行過。
- D8:安裝檔裡含這 29 個套件的程式碼,它們的授權都要求散布時保留著作權與授權聲明。
- D9:圖示需要設計,跟這張單無關;選單列圖示另有一張單在做。

## 這次不做

- 自動更新(牴觸 NFR5 與 AD-26 的離線規則)、開機自動啟動。
- 上架 Mac App Store 或 Microsoft Store、Linux 套件庫。
- 面板裡的「關於」或授權畫面。
- `.awpet` 檔案關聯。
- 改 app 的識別碼,維持打包器預設的 `com.electron.ai-watchdog-pet`(符合架構文件「以 `ai-watchdog-pet` 結尾」)。
- `Demo` 分支(舊版)的授權:`LICENSE` 只放 `main`。
- `package.json` 不加 `repository`、`homepage`、`bugs`(會寫到帳號名稱);發行流程用 GitHub 內建的 repo 變數,檔案裡不出現帳號。
- 建立帳號、憑證、金鑰,以及實際上傳或發布:都由使用者自己做。

## 使用者給的素材

沒有。
