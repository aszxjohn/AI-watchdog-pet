# LICENSE 與發行設定

狀態:已確認(2026-12-24 使用者回覆「照 A 開始寫」)   大小:一般   版本:v2
目前階段:Phase 7 交付,等 commit、等 CI(CI 全綠後改成「完成」)。Phase 1~3 於 2026-12-24 通過(方案 A)。Phase 4 的看成品與打包實測由使用者在 2026-12-30 決定不做,紀錄一律寫「沒有實際看過」「沒有實測」。Phase 5、6 於 2026-12-31 完成

## 跟 v1 的差別

v1 在 2026-12-24 確認(D1~D9 全部照建議)。Phase 1 調查後有兩處要補,所以開 v2:

1. **R4:** v1 寫「不加簽章與公證設定」。調查發現現在打包出來的 macOS app 簽章檢查不通過(成因見「調查結果」),下載的人很可能看到「已損毀」,而不是可以放行的警告。v2 加一步不需要憑證的臨時簽章,並把「簽章檢查通過」列入驗收。不買憑證、不公證的決定(D5)不變。
2. **R6:** v1 只寫專案的 `LICENSE` 與第三方套件清單。調查發現 macOS 的 zip 與 Windows 安裝檔預設都不含 Chromium 的授權檔。v2 把 Electron 寫進清單,並把 Electron 內附的 `LICENSES.chromium.html` 一起放進安裝檔。
3. **R5:** 補兩點說明,不改內容:發行步驟寫在 `docs/release.md`;workflow 可以手動試跑(只建置,不建 Release)。

使用者在 2026-12-24 選了方案 A,以上三點都生效。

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

2026-12-24 依 D1~D9 的決定定稿(每列對應哪個決定見「已決定」)。R4、R5、R6 是 v2 改過的。

| 編號 | 需求 | 怎麼看出做到了 |
|---|---|---|
| R1 | 根目錄有 `LICENSE`:MIT 標準全文,著作權行寫「AI Watchdog Pet contributors」;`package.json` 的 `license` 維持 `MIT` | 檔案存在、條文與標準 MIT 逐字相同;GitHub repo 頁面認得出條款 |
| R2 | `package.json` 的 `author` 只留名稱「AI Watchdog Pet contributors」,沒有 email;Windows 上顯示的發行者與著作權字串是這個名稱 | 讀檔;Windows 安裝檔的檔案內容與「已安裝的應用程式」清單 |
| R3 | 版本號改成 0.1.0,`package.json`、`package-lock.json` 一致 | 讀檔;面板狀態列顯示「版本 0.1.0」 |
| R4 | 做得出 macOS(Apple Silicon)的 ZIP 與 Windows x64 的安裝檔 `Setup.exe`;不做 Intel Mac、Windows arm64 原生版、Linux;Rpm、Deb 兩個 maker 不動;不加需要憑證的簽章與公證。macOS 的成品在打包最後補一次不需要憑證的臨時簽章 | `npm run make` 的產物清單;`forge.config.mts` 的 makers 沒變;對打包出來的 app 跑 `codesign --verify --deep --strict` 通過;用暫存資料夾開得起來 |
| R5 | 發行流程:推版本標籤後自動建置並建立草稿 Release;repo 裡沒有任何金鑰;不會自動公開。可以手動試跑,只建置、不建 Release。步驟寫在 `docs/release.md` | workflow 的執行紀錄與草稿 Release 頁面;照 `docs/release.md` 做得出來 |
| R6 | 安裝檔附三個檔:專案的 `LICENSE`、第三方授權清單(含 Electron)、Chromium 的授權檔 `LICENSES.chromium.html`。清單由腳本產生,套件變了而清單沒更新時 CI 會失敗 | 解開安裝檔看得到這三個檔;故意改清單後檢查指令失敗 |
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

## 調查結果(Phase 1,2026-12-24)

### 參考模式

- **產生檔加檢查模式:** `scripts/gen-codemap.mjs`。`npm run codemap` 重寫 `CODEMAP.md`,`npm run codemap:check` 發現過期就失敗(`package.json:27-28`),CI 在 `ci.yml:44-45` 跑檢查。第三方授權清單照這個模式做。
- **可測試的腳本:** `scripts/scan-sensitive.mjs` 匯出純函式,檔尾才判斷是不是被直接執行;`test/tooling/scan-sensitive.test.ts` 直接匯入測試。新腳本照這個寫法。
- **隨 app 出貨的建置產物:** `scripts/default-pack-plugin.ts` 把內建角色包放進 `.vite/build/`,最後在 asar 裡。授權檔要讓人直接打得開,所以不走這條,改用打包器的 `extraResource`(放在 asar 旁邊)。
- **workflow:** `.github/workflows/ci.yml`:`actions/checkout@v7`、`actions/setup-node@v7`(讀 `.nvmrc`、快取 npm)、`npm ci`、`actions/upload-artifact@v4`。發行用的 workflow 用同一組版本。

### 打包流程(讀安裝的套件原始碼確認的順序)

1. Vite 外掛把 `packagerConfig.ignore` 設成只留 `/.vite`(`node_modules/@electron-forge/plugin-vite/dist/VitePlugin.js` 的 `resolveForgeConfig`)。舊成品的 asar 裡也只有 `/.vite` 與 `/package.json`。所以根目錄的 `LICENSE` 不會自己進安裝檔。
2. 解開 Electron 後觸發 `packageAfterExtract(buildPath, electronVersion, platform, arch)`(`node_modules/@electron/packager/dist/packager.js:92-100`;Forge 在 `node_modules/@electron-forge/core/dist/api/package.js:162-164` 接上,設定檔的掛鉤以 `hooks[name](forgeConfig, ...args)` 呼叫,見 `util/hook.js`)。`buildPath` 根目錄有 Electron 的 `LICENSE` 與 `LICENSES.chromium.html`(5.6 MB)。資源資料夾在 macOS 是 `Electron.app/Contents/Resources`,其他平台是 `resources`(`platform.js:36-38`、`mac.js:152-157`)。這個資料夾之後整個改名成成品(`platform.js:107-111`),放進去的檔會留著。
3. 複製 app 後觸發 `packageAfterCopy`。Fuses 外掛在這裡改 fuse,並在 Apple Silicon、沒設 `osxSign` 時對整個 `.app` 做一次臨時簽章(`node_modules/@electron-forge/plugin-fuses/dist/FusesPlugin.js`、`node_modules/@electron/fuses/dist/index.js:191-204`)。
4. macOS 接著改 Info.plist、把 `Electron.app` 改名、把 `extraResource` 複製到資源資料夾(保留檔名,`platform.js:299-311`)、把 asar 的雜湊寫進框架,然後只重簽框架(`mac.js:581-596` 的 `create()`、`:432-443` 的 `applyIntegrityDigest`、`:526-545` 的 `resetFrameworkAdHocSignature`)。
5. 沒設 `osxSign` 就不再簽(`mac.js:546-570`)。第 3 步的簽章跟第 4 步改過的 Info.plist 對不上。
6. 最後觸發 `postPackage({ platform, arch, outputPaths })`(`node_modules/@electron-forge/shared-types/dist/index.d.ts:40-46`)。`make` 在這之後才壓 zip、做安裝檔。
7. `extraResource` 的路徑直接交給 `fs.promises.cp`,相對路徑是相對於執行時的工作目錄,Forge 不會幫忙解析,所以設定檔要給絕對路徑。
8. `forge.config.mts` 由 jiti 載入(`node_modules/@electron-forge/core/dist/util/forge-config.js:110-112`),可以匯入 `scripts/` 裡的 `.mjs`。

### macOS 簽章實測

| 做了什麼 | 結果 |
|---|---|
| 對主資料夾 `out/` 裡 2026-11-24 的成品跑 `codesign --verify --deep --strict` | `invalid Info.plist (plist or signature have been modified)` |
| 同一個成品跑 `spctl --assess --type execute` | 同樣的錯誤訊息 |
| 把成品複製到暫存區,用工具鏈同一組參數補簽:`codesign --sign - --force --preserve-metadata=entitlements,requirements,flags,runtime --deep` | 成功 |
| 補簽後再跑 `codesign --verify --deep --strict` | `valid on disk`、`satisfies its Designated Requirement`;識別碼變成 `com.electron.ai-watchdog-pet` |
| 補簽後跑 `spctl --assess --type execute` | `rejected`(沒公證的正常結果,不再是簽章錯誤) |

還沒確認的:下載後帶著隔離標記的 app,系統實際跳哪一種對話框。網路上的說法不一致:有的說有效的臨時簽章可以到「隱私權與安全性」放行,有的說一樣顯示「已損毀」。可以確定的是簽章無效一定最糟。這一點要在使用者的 Mac 上實測,README 兩種放行方式都寫。

### Windows

- 沒設 `appCopyright` 時,執行檔的著作權欄位會保留 Electron 原本的字串:打包器遇到空字串不覆寫(`node_modules/@electron/packager/dist/resedit.js:76-90`)。
- 安裝檔的範本只帶成品根目錄的 `LICENSE`(Electron 的)與整個 `resources/`,不帶 `LICENSES.chromium.html`(`node_modules/electron-winstaller/template.nuspectemplate`)。
- `make` 只挑平台相符的 maker(`node_modules/@electron-forge/core/dist/api/make.js:74`、`:95`),所以 Deb、Rpm 在 macOS、Windows 上會被跳過,不會報錯。
- `make` 支援 `--platform`、`--arch`(`node_modules/@electron-forge/cli/dist/electron-forge-make.js:19-20`)。

### 發行 workflow 用到的事實

- 執行機內建 `gh`。用它建立草稿 Release,不需要第三方的 action,檔案裡也不用寫 repo 擁有者的名稱(用內建的 `github.repository`)。
- 在工作之間傳成品用 `actions/upload-artifact@v4` 與 `actions/download-artifact@v4`。選 v4 的理由:`ci.yml` 的 e2e 工作每次都跑 `upload-artifact@v4`(`if: always()`)而且 CI 是綠的。GitHub 在 2026-09 的公告說執行機現在一律用 Node 24 跑 JavaScript action(https://github.blog/changelog/2026-09-24-node-20-is-no-longer-available-in-github-actions/);兩個 action 目前最新是 upload v7.0.2、download v8.0.2(https://github.com/actions/upload-artifact/releases、https://github.com/actions/download-artifact/releases),沒有看到 v4 的停用日期。升級留到之後跟 `ci.yml` 一起做。
- 下載成品不用 `gh run download`:那需要 `actions: read` 權限,而 `download-artifact` 用執行期內建的權杖,不用多開權限。
- 本機沒有 `actionlint`,只能用系統內建的 Ruby 檢查 YAML 語法(`ruby -ryaml`);Actions 的欄位對不對要等第一次試跑。
- `ci.yml:16-17` 的註解記錄了過去的經驗:macOS 的工作常常排不到執行機,在第一步之前就被取消。所以草稿 Release 不能等 macOS 建置完才建立。

### 影響檔案清單

| 檔案:行號 | 層 | 改 / 不改,原因 | 驗證指令 | 輸出重點 |
|---|---|---|---|---|
| `LICENSE` | 發行設定 | 新增:MIT 全文 | `git ls-files \| grep -Ei 'licen[sc]e\|notice'` | 沒有輸出,確定不存在 |
| `package.json:4`、`:9-12`、`:17-33` | 發行設定 | 改:版本、`author`、加 `notices` 與 `notices:check` 兩個 script | 讀檔 | `"version": "1.0.0"`;`author` 有 `name` 與空的 `email` |
| `package-lock.json:3`、`:9` | 發行設定 | 改:兩處版本號 | `sed -n 1,14p package-lock.json` | 兩處都是 `1.0.0`;lock 檔不存 `author` |
| `forge.config.mts:11-20` | 發行設定 | 改:`packagerConfig` 加 `appCopyright`、`extraResource`;新增 `hooks` | 讀檔 | 現在只有 `asar`、`executableName`、`extendInfo`,沒有 `hooks` |
| `scripts/gen-notices.mjs` | 工具 | 新增:產生與檢查第三方授權清單 | `git grep -n -i 'notices' -- scripts package.json` | 沒有命中,名稱沒被用過 |
| `scripts/package-hooks.mjs` | 工具 | 新增:複製 Chromium 授權檔、補臨時簽章 | 同上搜尋 `package-hooks` | 沒有命中 |
| `THIRD-PARTY-NOTICES.txt` | 發行設定 | 新增:腳本產生,約 90 KB | 用唯讀腳本數 lock 檔裡的正式相依套件 | 29 個套件、32 個授權檔、共 85141 位元組 |
| `.github/workflows/release.yml` | CI | 新增:發行用 | `find .github -type f` | 只有 `ci.yml` |
| `.github/workflows/ci.yml:45` | CI | 改:在 `codemap:check` 後加一步 `notices:check` | `sed -n 40,46p .github/workflows/ci.yml` | 第 45 行是 `npm run codemap:check` |
| `README.md` | 文件 | 改:加「下載與安裝」「授權」兩段,開發指令表加兩列 | `grep -n -E '^## \|^### ' README.md` | 現有 4 個大段,沒有安裝或授權 |
| `docs/release.md` | 文件 | 新增:怎麼發一版 | `find docs -type f` | 只有 `pack-api-v1.md` |
| `test/tooling/gen-notices.test.ts`、`test/tooling/package-hooks.test.ts`、`test/tooling/release-config.test.ts` | 測試 | 新增 3 個檔 | `ls test/tooling` | 現有 4 個測試檔,沒有同名的 |
| `CODEMAP.md` | 文件 | 改:`npm run codemap` 重新產生(它涵蓋 `scripts/`) | 讀 `scripts/gen-codemap.mjs` 的 `render()` | 列入 `src`、`test` 的非測試檔、`scripts` |
| `_bmad-output/implementation-artifacts/deferred-work.md` | 文件 | 改:只在檔尾加新項目;既有的 B17c 那一條不動,由整理延後清單的那條線處理 | `sed -n 22,24p` 該檔 | B17c:宣告 MIT 但沒有 LICENSE 檔 |
| `test/main/windows-panel-window.test.ts:589-660` | 測試 | 不改:它檢查 Vite 外掛的進入點,這次不動那一段。新的設定檢查另開檔,避免跟改 `src/main/windows` 的那條線撞在同一個檔 | `sed -n 585,660p` 該檔 | 只讀 `config.plugins` 裡名叫 `vite` 的外掛 |
| `scripts/e2e-build.mjs:40` | 工具 | 不改:它呼叫 `api.package`,新掛鉤會跟著跑 | 讀檔 | `await api.package({ dir: ROOT, outDir, interactive: false })` |
| `src/forge-env.d.ts`、`src/main/main.ts:201`、`src/main/windows/panel-window.ts:43`(3 個檔) | main | 不改:只是在註解或錯誤訊息裡提到 `forge.config.mts` | `git grep -c 'forge\.config' -- src` | 各 1 次 |
| `src/main/main.ts:280`、`:428`、`src/panels/App.tsx:200-207`、`src/preload/panels.ts:33`、`src/shared/preload-api.ts:57`(5 個檔) | 畫面到 main | 不改:版本號從 `app.getVersion()` 讀,沒有寫死 | `git grep -n -F '1.0.0' -- src` | 沒有命中 |
| `test/main/ipc-register.test.ts`、`test/main/windows-main.test.ts`、`test/preload/panels.test.ts`、`test/shared/ipc.test.ts`(4 個檔) | 測試 | 不改:測通道名稱與假的版本值,不讀 `package.json` | `git grep -n 'getVersion' -- test` | `windows-main.test.ts:270` 是 `getVersion: () => '1.0.0'` 這個假值 |
| `test/e2e/crash.spec.ts`、`face.spec.ts`、`helpers.ts`、`move.spec.ts`、`sandbox.spec.ts`、`state-move.spec.ts`、`stuck.spec.ts`、`test/main/run-log.test.ts`、`settings-characters.test.ts`、`test/overlay/looks.test.ts`、`scene.test.ts`(11 個檔) | 測試 | 不改:裡面的 `1.0.0` 是角色包的版本或測試字串,不是 app 版本 | `git grep -n -E '1\.0\.0' -- test` 後逐行看 | `sandbox.spec.ts:195` 是測試包的版本;e2e 沒有檢查面板的版本列 |
| `scripts/resolve-bin.mjs`、`scripts/sandbox-plugin.ts`、`test/sandbox/build.test.ts`(3 個檔) | 工具 | 不改:它們讀的是別的套件的 `package.json`,不讀根目錄那份的欄位 | `git grep -n 'package\.json' -- src test scripts` | 沒有任何地方讀 `author`、`license`、`version` 欄位 |

### 同時發生的情況

- **其他線加了正式相依套件:** 清單會過期,合併後 `notices:check` 在 CI 失敗。處理方式是跑 `npm run notices` 重新產生,寫進 `docs/release.md` 與共用筆記。
- **e2e 的建置每次都會打包:** 新掛鉤會跟著跑。Windows 的 CI 會多複製三個授權檔;macOS 本機多一次臨時簽章,幾秒。成品馬上被刪,不影響測試。
- **三次簽章的先後:** Fuses 外掛先簽整包,打包器重簽框架,新掛鉤最後再簽整包。順序固定,最後一次蓋過前面的。
- **共用檔案的合併:** `package.json` 的 scripts 區塊、`ci.yml`、`README.md` 可能跟其他線衝突,交付前把 `main` 合進來解;`CODEMAP.md` 在自己的分支重新產生。

### IPC

沒有新增或修改通道,不適用。

## 方案

### 方案 A(建議):完整做

- 授權清單:進 repo 的 `THIRD-PARTY-NOTICES.txt`,`npm run notices` 產生,CI 檢查過期。
- 安裝檔內附:專案的 `LICENSE`、授權清單(含 Electron)、Chromium 的授權檔。
- macOS:打包最後補一次臨時簽章,並檢查簽章有效。
- 發行:新的 workflow 用 `gh` 建立草稿 Release。Windows 與 macOS 各一個建置工作,只有讀取權限。另外兩個小工作把做好的檔放上草稿,只有它們有寫入 Release 的權限,而且不執行專案的程式。Windows 的檔一做好就建立草稿;macOS 的檔做好後再補上去,macOS 排不到執行機時草稿仍然會出現。
- 複雜度中等:2 支新腳本、3 個新測試檔、`forge.config.mts` 多兩個掛鉤。
- 風險:補簽後 app 能不能正常開要實測;workflow 要等合併後第一次試跑才知道對不對。
- 相容性:設定檔、角色包、userData 都不受影響。

### 方案 B:最少改動

- 跟 A 一樣有 `LICENSE`、版本號、授權清單、發行 workflow。
- 不補臨時簽章,不帶 Chromium 的授權檔。`forge.config.mts` 只加兩個欄位,沒有掛鉤,少一支腳本與一個測試檔。
- 代價:macOS 下載的人很可能看到「已損毀」,只能開終端機打指令放行;安裝檔裡沒有 Chromium 的授權聲明。
- 規格回到 v1 的 R4、R6。

### 考慮過、不採用的做法

- **用 Forge 內建的 GitHub 發布器:** 要多裝一個套件,設定檔要寫 repo 擁有者的名稱,而且每個建置工作都要有寫入權限。
- **打包時才產生授權清單、不進 repo:** 不會過期,但 repo 裡看不到清單,也跟已確認的 R6(CI 檢查過期)不一樣。
- **用 `osxSign` 設臨時身分:** 會連帶打開 hardened runtime,臨時簽章下有啟動失敗的風險;直接用工具鏈已經在用的那組 `codesign` 參數比較穩。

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

| # | 問題 | 選項(第一個是建議) | 狀態 |
|---|---|---|---|
| E3 | 任務 8 的 `npm run make`(打包)要不要跑、由誰跑 | 我在自己的 worktree 跑一次:只產生 `out/` 的檔案,不啟動 app / 使用者跑 / 不跑,照實記「打包與補簽沒有實測」 | 2026-12-24 問過一次沒有回答。2026-12-30 主對話轉達:他沒有明講要不要跑,不要預設他會跑,回報時列成選項由他決定。**2026-12-30 使用者回答:「不跑,照實記」。** `npm run make` 不跑;報告與簽收寫「打包與補簽沒有實測」;延後清單記之後要補驗什麼 |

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
| 2026-12-24 | E1 用哪個方案 | 方案 A:補臨時簽章,安裝檔多帶 Chromium 的授權檔 | 使用者(回覆「照 A 開始寫」) | R4、R6(v2 的寫法) |
| 2026-12-24 | E2 計畫與測試計畫 | 同意 `plan-v1.md`,可以開始寫程式 | 同上 | `plan-v1.md` |
| 2026-12-30 | 看成品與本機試跑 | 所有線都先不跑本機 e2e、也不試跑:不啟動打包出來的 app,不跑 `npm run e2e`、`npm start`、`npm run preview`。報告與簽收照實寫「沒有實際看過」「打包與補簽沒有實測」,不寫通過;延後清單檔尾記一筆之後要補驗什麼。自己能跑的檢查照跑。push 之後 Windows CI 仍是完成的門檻 | 使用者(主對話 2026-12-30 轉達) | 看成品 V1、V5 不做;測試計畫的 T6、T11 記「沒有實際看過」,T25 留給 CI;T9、T21 看 E3 的答案(同日回答:不跑,兩項都記「沒有實測」) |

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
