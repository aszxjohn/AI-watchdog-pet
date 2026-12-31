# 實作報告:LICENSE 與發行設定

狀態:完成(2026-12-31,commit `4aab095`,CI 全綠;看成品與打包實測沒有做,見「2026-12-30 的決定」與簽收表)   版本:v1
對應:`spec-v2.md`(方案 A)、`plan-v1.md`
日期:2026-12-24

## 開工檢查

| 項目 | 結果 |
|---|---|
| 規格已確認、計畫已同意 | 是。使用者 2026-12-24 回覆「照 A 開始寫」 |
| `git status` | 只有這張單的紀錄檔,沒有別人的未存檔改動 |
| `npm run typecheck` | 通過 |
| 主線有沒有新的 commit | 有 2 個:`eb61e60`(改 `README.md` 的「現況」)、`761c70e`(延後清單整理成兩個檔)。還沒合進這個分支;跟我改過的已追蹤檔案沒有重疊 |
| `node_modules` | 已存在,`npm ls --depth=0` 沒有缺漏 |

## 誰寫的

計畫有 8 個任務。任務 1~3(腳本、設定、測試)派給一個實作子代理;任務 4、5、6、7 由主對話直接寫。子代理的回報不當證據:主對話讀過它的每個新檔與差異,並重跑了下面表格裡的所有指令。

## 任務紀錄

| 任務 | 做了什麼 | 驗證指令 | 結果 |
|---|---|---|---|
| 1 | 新增 `LICENSE`(MIT,著作權人「AI Watchdog Pet contributors」);`package.json` 版本 0.1.0、`author` 只留 `name`;`package-lock.json` 兩處版本 | `diff <(tail -n +5 LICENSE) <(tail -n +5 node_modules/react/LICENSE)`;`git diff -- package.json package-lock.json` | `diff` 沒有輸出;差異只有版本兩處、`author`、兩行 script |
| 2 | 新增 `scripts/gen-notices.mjs`、`THIRD-PARTY-NOTICES.txt`(30 筆、33 個授權檔、93,218 位元組)、兩個 script、`test/tooling/gen-notices.test.ts`(22 個測試) | `npx vitest run test/tooling/gen-notices.test.ts`;`npm run notices:check` | 通過;`THIRD-PARTY-NOTICES.txt is up to date (30 packages).` |
| 2(交叉比對) | 用另一支獨立寫的腳本從 lock 檔算出「應該有哪些套件、各有哪些授權檔」 | 比對清單檔裡每一筆的名稱、版本、授權、授權檔名 | 30 筆完全一致;檔案沒有 `\r`,結尾一個換行 |
| 2(過期檢查,T19) | 在清單檔尾加一行再檢查,然後重新產生 | `npm run notices:check` 跑三次 | 結束碼依序 0、1、0;最後檔案跟測試前逐位元組相同 |
| 3 | 新增 `scripts/package-hooks.mjs`;`forge.config.mts` 加 `appCopyright`、`extraResource`、`hooks`;新增 `test/tooling/package-hooks.test.ts`(29 個測試)、`test/tooling/release-config.test.ts`(9 個測試) | `npx vitest run test/tooling/gen-notices.test.ts test/tooling/package-hooks.test.ts test/tooling/release-config.test.ts test/main/windows-panel-window.test.ts`;`npm run typecheck`;`npm run lint` | 4 個檔 101 個測試全過(既有的那個檔 41 個);typecheck、lint 結束碼 0 |
| 3(載入檢查) | 用 Forge 實際的載入方式(jiti)讀 `forge.config.mts`,不打包 | 暫存腳本印出新欄位 | `appCopyright` 正確;`extraResource` 兩個都是絕對路徑;兩個掛鉤都是函式;makers 是 squirrel、zip、rpm、deb;外掛是 vite、fuses。差異裡沒有任何一行動到 makers 或外掛 |
| 4 | `.github/workflows/ci.yml`:`check` 工作在 `npm run codemap:check` 後面加一步 `npm run notices:check` | `ruby -ryaml` 列出 `check` 工作的步驟 | 依序是 `npm ci`、`npm run typecheck`、`npm run lint`、`npm run codemap:check`、`npm run notices:check`、`npm test`、`npm run depcruise` |
| 5 | 新增 `.github/workflows/release.yml`:`windows`、`macos` 兩個建置工作(只讀),`draft`、`add-macos` 兩個放檔案的工作(可寫 Release,只在標籤上跑) | `ruby -ryaml` 讀檔後列出工作、權限、步驟;`release-config.test.ts` 的兩條 | 語法正確;最上層權限只讀;兩個建置工作的 7 個步驟只差 artifact 名稱;每個 `gh release create` 都帶 `--draft`;沒有 `secrets.` |
| 6(一部分) | 新增 `docs/release.md` | 掃描 | 0 筆 |
| 7 | `npm run codemap` 重新產生 `CODEMAP.md`(多兩行:兩支新腳本) | `npm run codemap:check` | `CODEMAP.md is up to date (202 files).` |
| T4 | 用 repo 的掃描規則(含本機名稱清單)掃這次新增與修改的 15 個檔 | 暫存的掃描腳本 | `findings: 0` |

## 計畫沒寫到、實作時定的細節

都在計畫規則的範圍內,沒有改變使用者看得到的行為:

1. 清單腳本對 lock 檔標了 `devOptional` 的套件也會報錯(計畫只寫 `optional`、`link`)。理由相同:這種套件不一定有安裝。目前沒有這種套件。
2. 授權檔裡單獨的 `\r` 也統一成換行(計畫只寫 CRLF)。檢查模式讀檔時會去掉所有 `\r`,不統一就永遠比對不過。
3. lock 檔沒寫授權名稱時,改讀套件自己的 `package.json`;兩邊都沒有才報錯。
4. lock 檔裡沒有 Electron、或套件沒有版本時也報錯。
5. 沒有授權檔的套件(`@pixi/colord`)的替代內容格式:一行說明,再列 `license`、`author`、`repository` 三行。
6. 掛鉤的錯誤訊息格式、同一個資料夾有多個 `.app` 時依名稱排序處理。
7. `release-config.test.ts` 比計畫多兩處:實際呼叫設定檔的 `packageAfterExtract` 確認有複製;`gh release create` 至少要有一行(否則「每一行都帶 `--draft`」會空過)。

## 跟計畫不一樣的地方

1. **README 的按鈕名稱。** 計畫任務 6 寫 macOS 的放行按鈕是「仍要打開」。查 Apple 台灣的說明頁(https://support.apple.com/zh-tw/guide/mac-help/mh40616/mac),繁體中文介面的字樣是「強制打開」,路徑是「系統設定」→「隱私權與安全性」→「安全性」,按鈕在嘗試打開後約一小時內可用,要輸入登入密碼。README 會照官方字樣寫。這是用字更正,步驟不變。
2. **README 還沒改。** 主線的 `eb61e60` 改了 `README.md` 的「現況」。在暫存區模擬三方合併的結果:把新的一段接在「現況」後面,合併不會報衝突,但會吃掉一行空白,兩段黏在一起。所以先請使用者把 `main` 快轉進這個分支,合完再照計畫加。草稿已經寫好。

## 已知的限制(交付時寫進延後清單)

- 補簽只在打包目標是 `darwin`/`mas` 加 `arm64` 時做。`--arch=all` 或逗號清單時掛鉤拿到的不是 `arm64`,不會補簽。發行 workflow 固定用 `--arch=arm64`,Apple Silicon 本機預設也是,目前不受影響。**2026-12-30 審查後已修(V3):** 多個架構時逐個資料夾判斷;只剩通用版(`universal`)不補簽,那一點進延後清單。
- 清單檔有 8 行行尾空白,來自某個套件的授權檔原文。編輯器存檔時自動去行尾空白的話,`notices:check` 會失敗,重跑 `npm run notices` 即可。**2026-12-30:** 已寫進 `docs/release.md`(「這個檔不要手動改」),不進延後清單。
- 清單檔裡有第三方作者的姓名與 email,來自授權條文與 `@pixi/colord` 的 `author` 欄位。這是授權聲明本來就要帶的內容。不是待辦,不進延後清單;repo 的掃描規則對這個檔是 0 筆。

## 2026-12-30 的決定:不試跑、不看成品

主對話轉達使用者的決定:所有線都先不跑本機 e2e、也不試跑。

- 不啟動打包出來的 app,不跑 `npm run e2e`、`npm start`、`npm run preview`。12-24 給的那一批三條指令作廢(查過:沒有被跑過,worktree 裡沒有 `out/`,分支還在 `1f7e397`)。
- `npm run make`(打包)要不要跑,他沒有明講,列成選項由他決定(規格的 E3)。在他回答之前我不跑。**同日他回答:「不跑,照實記」。** 所以這張單從頭到尾沒有跑過 `npm run make`;T9(zip 做得出來、簽章有效)、T21(zip 裡有三個授權檔)記「沒有實測」。
- 沒看過、沒實測的項目照實寫,不寫通過;延後清單檔尾記一筆之後要補驗什麼。
- 我自己能跑的檢查照跑。push 之後 Windows CI 仍是完成的門檻。

所以 Phase 4 的關卡(使用者看過成品、選 A)**沒有通過,是使用者決定跳過**。計畫的看成品 V1、V5 不做;T6、T11、T23 記「沒有實際看過」;T25(本機 e2e)不跑,留給 CI;T9、T21 記「沒有實測」(E3 的答案是不跑)。

## Phase 5:審查與完整測試(2026-12-30)

### 範圍

`git status --short` 列出的全部:修改 5 個(`.github/workflows/ci.yml`、`CODEMAP.md`、`forge.config.mts`、`package-lock.json`、`package.json`),新增 9 個檔加這個紀錄資料夾。`README.md` 還沒改,不在這一輪的範圍。

### 規格 → 程式

行號是審查修正之後的。

| 規格 | 實作在哪 | 結果 |
|---|---|---|
| R1 | `LICENSE:1,3`;`package.json:8`(沒改) | 有實作 |
| R2 | `package.json:9-11`;`forge.config.mts:29` | 有實作 |
| R3 | `package.json:4`;`package-lock.json:3,9` | 有實作 |
| R4 | makers 沒動(`forge.config.mts:55-60`);何時補簽 `scripts/package-hooks.mjs:81-87`、`:99-103`,簽章與檢查 `:143-165`(參數 `:34-41`),掛在 `forge.config.mts:46-53`;兩個平台的建置 `.github/workflows/release.yml:24-77`、`:79-132` | 有實作 |
| R5 | `release.yml:9-12`(推標籤或手動)、`:14-15`(預設只讀)、`:135-172` 與 `:177-217`(兩個放檔案的工作,只在標籤上跑)、`:162`(唯一建立 Release 的地方,帶 `--draft`);`docs/release.md` | 有實作 |
| R6 | 清單:`scripts/gen-notices.mjs:118`(收哪些套件)、`:237`(讀授權檔)、`:276`(排版)、`:306`(檢查模式),`package.json:28-29`,`.github/workflows/ci.yml:46-48`,發行的建置也檢查(`release.yml:46`、`:101`)。帶進安裝檔:`forge.config.mts:33-36`(兩個檔)、`:41-43` 加 `scripts/package-hooks.mjs:68-73`(Chromium 的授權檔) | 有實作 |
| R7 | `README.md:9-39`、`:74-75`、`:107-111`(2026-12-31 合併 `main` 後加的) | 有實作 |
| R8 | 見「全套檢查(正式結果,基準 `5858da0`)」 | 通過;CI 等 push |

### 程式 → 規格

| 新增的東西 | 對回哪一條 |
|---|---|
| `scripts/gen-notices.mjs` 的匯出 `shippedPackages`、`licenseFiles`、`collect`、`renderNotices` | R6,計畫任務 2 |
| `scripts/package-hooks.mjs` 的匯出 `CHROMIUM_LICENSES`、`resourcesDir`、`copyChromiumLicenses` | R6,計畫任務 3 |
| 同檔的 `needsAdHocSign`、`signPackagedApps` | R4,計畫任務 3 |
| `forge.config.mts` 的 `appCopyright` | R2 |
| `forge.config.mts` 的 `extraResource`、`hooks.packageAfterExtract` | R6 |
| `forge.config.mts` 的 `hooks.postPackage` | R4 |
| `package.json` 的 script `notices`、`notices:check`;`ci.yml` 多的一步 | R6 |
| `.github/workflows/release.yml`、`docs/release.md` | R4、R5 |
| 三個新測試檔 | 測試計畫 T1、T3、T5、T7、T8、T13、T17、T18、T20,加上審查後補的(見「兩個審查子代理」) |

沒有新增 IPC 通道、設定欄位、相依套件,也沒有動到 `src/`。沒有多做的東西。

### 自我檢查

| 項目 | 結果 |
|---|---|
| 沒有 `TODO`、除錯輸出、被註解掉的舊程式 | 是。搜尋到的 `console.*` 只有清單腳本給人看的三行訊息(`scripts/gen-notices.mjs:311,316,320`) |
| IPC 失敗時畫面有反應 | 不適用,沒有動 IPC |
| 丟出例外後旗標和計時器會復原 | 兩支腳本沒有常駐狀態;`codesign` 設了 120 秒逾時(`scripts/package-hooks.mjs:44-48`),逾時或失敗都丟例外讓打包失敗 |
| 舊的設定檔和已匯入的角色包還能用 | 沒有動存檔與角色包;版本號只用來顯示與寫啟動紀錄(規格「影響層面」) |
| 動到角色包 API 時文件已更新 | 不適用 |
| 新套件都在計畫裡同意過 | 沒有新套件(`package.json` 的差異只有版本、`author`、兩行 script) |
| 沒有金鑰、個人路徑、真實名稱 | 掃描 17 個檔(含紀錄檔與 `CODEMAP.md`),`findings: 0` |
| `review-patterns.md` 同模組的舊錯沒有重犯 | RP-07(子行程失敗或不結束)→ 掛鉤測試涵蓋;RP-18(CI)→ 四個工作都設了逾時(30、30、10、10 分鐘),上傳步驟沒有條件式;RP-21(只在一個平台實測)→ 這次反過來:Windows 的打包由 CI 的 e2e 跑到,macOS 的補簽見下一節 |

### 掛鉤的真實指令測試(不是 `npm run make`)

掛鉤的單元測試用的是假的 `codesign`。為了知道真的指令行不行,我在暫存區複製了兩個真的 app,用 repo 裡的函式與真的 `codesign` 各跑一次。不啟動 app、不打包、不在 worktree 產生檔案,做完複本已刪。

| 複本 | 做了什麼 | 結果 |
|---|---|---|
| `node_modules/electron/dist`(Electron 45.2.1 原廠的 app) | `copyChromiumLicenses` → `signPackagedApps` → `codesign --verify --deep --strict` | 授權檔出現在 `Electron.app/Contents/Resources/`;補簽前檢查不過,補簽後 `valid`;`Signature=adhoc`;掛鉤花 0.3 秒 |
| 主資料夾 2026-11-24 打包的 app(走過真的打包流程:改名、改 Info.plist、Fuses、asar) | `signPackagedApps` → 同樣的檢查 | 補簽前檢查不過,補簽後 `valid`;內層的框架與 4 個 Helper 逐一檢查也過;掛鉤花 0.3 秒 |

審查後改了 `signPackagedApps`(多個架構時逐個資料夾判斷),改完用同一個做法重跑:

| 情況 | 結果 |
|---|---|
| 指定 `arm64`(發行 workflow 與這台 Mac 平常的情況),一個資料夾 | 補簽前不過,補簽後 `valid`,0.3 秒 |
| 指定 `all`,兩個資料夾(名稱結尾 `-darwin-x64`、`-darwin-arm64`) | 只有 arm64 那個被補簽成 `valid`;x64 那個沒被動到 |
| 有設 `osxSign` | 沒被動到 |

這證明掛鉤用的指令與參數在真的 app 上有效。**沒有證明的:** Forge 在真的打包流程裡,補簽之後不會再改 app;做出來的 zip 裡有三個授權檔;補簽後的 app 開得起來。這三件要 `npm run make` 加啟動才看得到。

### 兩個審查子代理

同時派出兩個唯讀的審查(A 正確性、B 接縫與安全),只給規格、計畫與範圍,沒有給我的結論。兩邊都沒有「嚴重」或「高」。每一條我都回到程式碼確認過才決定怎麼處理。

| 編號 | 來源與嚴重度 | 發現 | 處理 |
|---|---|---|---|
| V1 | A、B 都報,中 | `release.yml` 查草稿的指令把「查不到」和「查詢失敗」都當成沒有 Release,查詢失敗時會多建一筆同標籤的草稿,錯誤訊息還被丟掉 | **修。** 改用列出 Release 的 API(`release.yml:159-160`、`:201-202`),查詢失敗就讓那一步失敗並印出原因;同一個標籤有不只一筆時報錯;`add-macos` 不再建立 Release,查不到草稿就報錯(`:205-208`) |
| V2 | B,中 | 標籤推上去就直接打包:CI 只在 `main` 與 PR 跑,標籤所在的 commit 沒檢查過時,安裝檔會帶著過期的授權清單 | **修一部分。** 兩個建置工作在打包前跑 `npm run notices:check`(`release.yml:46`、`:101`)。「標籤不在 `main` 上或 CI 沒綠」這次不擋,記進延後清單 |
| V3 | A 中、B 低 | 一次打包多個架構(`--arch=all`、逗號清單)時 arm64 的 app 不會補簽,也不報錯 | **修。** 改成逐個輸出資料夾判斷(`scripts/package-hooks.mjs:99-103`、`:147-149`):指定 `arm64` 時跟原本一樣;指定多個時看資料夾名稱結尾是不是 `-<平台>-arm64`。通用版(`universal`)仍不處理,記進延後清單 |
| V4 | A,低 | 沒有測試看得出 `postPackage` 有接上:把它清空,測試照過 | **修。** 補一條測試,實際呼叫設定檔的 `postPackage` |
| V5 | A,低 | workflow 的幾個保證(只讀權限、只在標籤上寫入)改壞了不會有測試失敗 | **修。** 補三條:只有兩個放檔案的工作可寫;那兩個工作只在標籤上跑;打包前有檢查授權清單。沒補的:標籤與版本的比對、已公開就報錯(後者用假的 `gh` 手動驗過,見下) |
| V6 | A、B 都報,低 | 清單腳本檔尾「是不是被直接執行」的判斷不成立時,什麼都不做、結束碼 0;對 CI 的關卡來說是「沒檢查卻算通過」。經過符號連結的路徑會這樣 | **改用測試擋。** 查過:repo 另有 7 支腳本同樣寫法,但沒有一支在 Windows 的 CI 跑過,所以這個寫法在 Windows 上沒有被證實過。補一條測試:用 node 啟動這支腳本,確認它真的執行並印出結果。CI 的 `npm test` 在 Windows 上會跑到。寫法本身不改(跟其他腳本一致);符號連結路徑不處理 |
| V7 | A,低 | 清單只收 lock 檔沒標 `dev` 的套件;哪天 `src/` 匯入了列在 `devDependencies` 的套件,它會進 app、清單卻不列。目前沒有這種匯入 | 不修,記進延後清單(做法:加一條 depcruise 規則) |
| V8 | A、B 都報,低 | 補簽失敗後,`out/` 留著簽章無效的 app 與上一次的舊 zip;註解寫成「不會留下」 | **改註解與文件。** `scripts/package-hooks.mjs:106-108` 改成實際行為;`docs/release.md` 加「`npm run make` 要成功結束才拿 zip」。不自動刪資料夾(那是新行為) |
| V9 | A,低 | `docs/release.md`:Windows 的授權檔位置應該是 `app-<版本>\resources\`;沒寫 Windows 建置失敗時不會有草稿 | **修。** 兩處都改,README 草稿同步改。位置是依安裝檔的設定推算,文件註明還沒在實機看過 |
| V10 | B,低 | 權杖設在整個工作上,下載成品那一步也拿得到 | **修。** 只給真正用到的那一步(`release.yml:155`、`:197`) |
| V11 | A,低 | 清單腳本遇到少見輸入:套件的 `package.json` 壞掉時錯誤訊息沒有套件名稱;授權檔的檔名規則有邊界;空的授權檔照列 | 不修。目前 30 筆都不受影響,npm 裝出來的套件一定有 `package.json` |
| V12 | B,低 | 清單腳本信任 lock 檔的路徑、不比對 `node_modules` 裡的版本、不檢查編碼 | 不修。lock 檔跟程式一樣要審;CI 是全新安裝,本機 `node_modules` 過期時 CI 會擋下。`docs/release.md` 加一句「先跑 `npm ci` 再跑 `npm run notices`」 |
| V13 | B,低 | 其他硬化建議:action 釘 SHA、發行建置不用快取、`codesign` 用絕對路徑 | 不採用。前兩項 `ci.yml` 也一樣,要改就整個 repo 一起;第三項打包工具自己也是從 PATH 找 |
| V14 | A,低 | 年份寫死 2026,Squirrel 安裝檔的著作權用建置當年,跨年後兩處不一致 | 不修(改它要動 maker,R4 規定 maker 不動)。純顯示 |
| V15 | A,低 | `collect` 是計畫沒列的匯出 | 不用改,測試靠它 |
| V16 | B 沒查完 | `forge.config.mts` 用了 `import.meta.url`,Forge 用 jiti 載入,在 Windows 上行不行 | 我讀了 jiti 2.7.0 的原始碼(`node_modules/jiti/dist/babel.cjs` 的 `importMetaPathsPlugin`):它把 `import.meta.url` 換成檔案網址,Windows 的反斜線會先轉成斜線,所以是合法的網址。**沒有在 Windows 實跑**,CI 的 e2e 會走到 |

兩邊都確認沒問題的:打包的先後順序(授權檔不會被後面的步驟刪掉或蓋掉;補簽之後沒有東西再改 app)、`release.yml` 沒有注入點、寫入權限只在不執行專案程式的兩個工作、不會自動公開、版本號變小與 `author` 改名對既有資料沒有影響、三個新測試檔的路徑寫法在 Windows 上讀起來沒問題。

兩邊都說沒辦法驗的:真的打包與補簽、Windows 實機、GitHub 上 `gh` 與 artifact 的實際行為。

### 修正的驗證

| 修正 | 怎麼驗 | 結果 |
|---|---|---|
| V1 | 在暫存區放一支假的 `gh`,把兩個工作的腳本原樣(用 GitHub 的 `bash -eo pipefail`)各跑 7 種情況:沒有 Release、只有別的標籤、一筆草稿、已公開、兩筆草稿、草稿加已公開、查詢失敗 | 14 種都照設計:`draft` 只在「沒有」時建立、「一筆草稿」時上傳;`add-macos` 只在「一筆草稿」時上傳;其餘都以 1 結束、沒有任何寫入的呼叫;查詢失敗時看得到錯誤訊息 |
| V3 | 6 個新測試;暫時把修正改壞,3 個測試失敗,還原後通過;真的 `codesign` 重跑(上一節) | 通過 |
| V2、V4、V5、V6 | 5 個新測試;逐項改壞設定與 workflow 共 9 種(清空 `postPackage`、不傳 `osxSign`、最上層改可寫、建置工作加 `write-all`、兩個放檔案的工作各拿掉標籤條件、拿掉一個清單檢查、拿掉 `--draft`、讓腳本被啟動時不執行) | 9 種都有測試失敗;每次都還原 |
| 全部 | `npx vitest run` 四個相關的檔;`npm run typecheck`;`npm run lint` | 112 個測試通過(22、35、14,加既有的 41);兩個結束碼都是 0 |

沒辦法在本機驗的:`gh api … --paginate --jq '… @tsv'` 在 GitHub 上的實際輸出。第一次推標籤時才會跑到;失敗的話那一步會以錯誤結束,不會建立或改動 Release。

### 修正過程中的失敗(照實留著)

- 新寫的測試「may only read the repository…」第一次跑失敗:我用 `\bwrite\b` 比對,把 workflow 註解裡的 write 也算進去。是這條新測試寫錯,不是 workflow 有問題,也不是改既有測試的預期。改成只比對設定值(`: write`)後通過。

### 審查後超出計畫字面的地方

計畫任務 3、5 寫的細節有三處因為審查而不同,需求(R4、R5、R6)沒有變:

1. 補簽的判斷從「看 Forge 給的架構」變成「逐個輸出資料夾判斷」(V3)。
2. 放檔案的兩段腳本不再相同:`add-macos` 不建立 Release(V1)。查草稿改用列表 API。
3. 發行的建置多一步檢查授權清單(V2)。

### 全套檢查(合併 `main` 之前,基準 `1f7e397`)

第一次是審查前跑的,第二次是審查的修正都做完之後。第二次之後只再改了 `docs/release.md` 的說明文字(加「這個檔不要手動改」等),改完重跑 `npm run lint`(結束碼 0)與掃描(0 筆)。

| 指令 | 第一次 | 第二次(修正後) |
|---|---|---|
| `npm run typecheck` | 結束碼 0 | 結束碼 0 |
| `npm run lint` | 結束碼 0(389 個檔) | 結束碼 0(389 個檔) |
| `npm run codemap:check` | `up to date (202 files)` | `up to date (202 files)` |
| `npm run notices:check` | `up to date (30 packages)` | `up to date (30 packages)` |
| `npx vitest run --reporter=dot` | 143 個檔:142 通過、1 略過;6848 通過、2 略過(基準 6788 加 60) | 143 個檔:142 通過、1 略過;6859 通過、2 略過(基準 6788 加 71) |
| `npm run depcruise` | 沒有違規(400 個模組、2254 條相依) | 沒有違規(400 個模組、2255 條相依) |
| 掃描(repo 的規則加本機名稱清單) | 17 個檔,0 筆 | 18 個檔(多 `package-lock.json`),0 筆 |

寫這一段時 `main` 比這個分支多 5 個 commit(`eb61e60`、`761c70e`、`b62060a`、`9304de7`、`fbb1bfa`);之後又多了 `85dc9ca`,見「第一次快轉被擋」。合進來之後要重新產生 `CODEMAP.md` 並全部重跑。

## 合併後的預演(2026-12-30,在暫存區,不是正式結果)

這是第一次預演,對的是 `fbb1bfa`。`main` 後來又動了,這一次已經不算數,數字留著對照;第二次在下一節。

為了不等到合併後才發現問題,我在暫存區組了一份「`main`(`fbb1bfa`)加上這個分支的改動」的複本:只用 `git ls-files`、`git diff`、`git show` 讀,沒有動到 worktree 與 git。然後在複本上做合併後要做的三件事,再跑全套檢查。

| 步驟 | 結果 |
|---|---|
| 組複本 | 564 個追蹤中的檔(51 個取 `main` 的版本)加這個分支的 13 個新檔;`main` 改的檔跟我改的檔沒有重疊 |
| 套用 README 草稿的三處 | 標題依序是「現況」「下載與安裝」「已知限制」「開發方式」…「不在 repo 裡的東西」「授權」;`main` 的 README 沒有任何一行被刪或被改 |
| 延後清單檔尾加 8 項 | 多 24 行,既有的行 0 變動 |
| `npm run codemap` 再 `npm run codemap:check` | `CODEMAP.md is up to date (211 files).` |
| `npm run typecheck` | 結束碼 0 |
| `npm run lint` | 結束碼 0(406 個檔) |
| `npm run notices:check` | `THIRD-PARTY-NOTICES.txt is up to date (30 packages).` |
| `npm run depcruise` | `no dependency violations found (417 modules, 2362 dependencies cruised)` |
| `npx vitest run --reporter=dot` | 150 個檔:149 通過、1 略過;測試 6945 通過、2 略過(其中 71 個是這張單新增的) |
| 掃描 README、延後清單、`CODEMAP.md`、`docs/release.md` | 0 筆 |

過程中的一次失敗:第一次跑 `depcruise` 報 4 個違規(`src/preload/` 的四個檔匯入 `electron`)。原因是複本的 `node_modules` 用了符號連結,`electron` 被解析到複本外面的路徑,規則認不得。這是預演的做法造成的,不是程式的問題:改成真的資料夾後重跑,0 違規。

這只是預演。正式的結果要等真的合併之後,在 worktree 重跑一次才算;`main` 之後如果又有新的 commit,預演也不算數。複本已刪。

## 第一次快轉被擋(2026-12-30)

使用者跑了 `git merge --ff-only main`。git 回報 `package-lock.json`、`package.json` 的本機改動會被蓋掉,中止。分支仍在 `1f7e397`,沒有任何檔案被改。

- **原因:** 我給指令之後,`main` 多了 `85dc9ca`(拆面板,D7)。它在 `package.json` 的 `devDependencies` 加了 `happy-dom`,lock 檔多 6 個套件。我給指令前核對的是 `fbb1bfa`,當時沒有重疊。指令本身沒寫錯;錯在我只讓開了當時重疊的 `CODEMAP.md`,沒有防主線在這段時間再動到我改過的檔。
- **處理:** 四個已追蹤檔案的改動(`forge.config.mts`、`.github/workflows/ci.yml`、`package.json`、`package-lock.json`)都先存起來,worktree 裡還原成分支原本的內容。現在 worktree 沒有任何已追蹤檔案的改動,只剩新檔;`main` 之後再動這些檔也擋不到快轉。存的位置:共用筆記資料夾的 `08-license-release-saved/`(裡面有說明)。
- **怎麼放回去:** 一支腳本。`main` 沒動的兩個檔直接放回;`package.json` 與 lock 檔是在 `main` 的版本上重做同樣的改動(版本、`author`、兩行 script;lock 檔兩處版本)。`main` 如果動了前兩個檔,腳本會停下來,改成手動合併。
- **腳本先測過:** (1) 拿分支原本的四個檔跑,結果跟我原本的版本逐位元組相同;(2) 拿 `main` 的四個檔跑,`package.json` 跟 `main` 只差我的三處,lock 檔只差兩行,跟我原本的版本只差 `main` 加的那一行 `happy-dom`。
- **這段期間:** worktree 裡三個新測試檔會失敗,因為它們檢查的設定暫時不在。快轉後放回去就恢復。

### 第二次預演(`main` 在 `85dc9ca`)

第一次預演對的是 `fbb1bfa`,已經不算數。用同樣的做法對 `85dc9ca` 重做,多兩步:用上面那支腳本把改動放回去;在複本裡跑 `npm ci`(lock 檔變了)。

| 步驟 | 結果 |
|---|---|
| 組複本 | 604 個追蹤中的檔(110 個取 `main` 的版本)加這個分支的 13 個新檔 |
| 放回四個檔的改動 | 四個都成功 |
| `npm ci` | 結束碼 0。這是全新安裝,跟 CI 的狀態一樣(`node_modules/electron/dist` 不存在) |
| 套用 README 草稿、延後清單加 8 項 | README 標題順序正確,`main` 的內容 0 行被動;延後清單多 24 行,既有的行 0 變動 |
| `npm run codemap` 再 `npm run codemap:check` | `CODEMAP.md is up to date (235 files).` |
| `npm run typecheck` | 結束碼 0 |
| `npm run lint` | 結束碼 0(438 個檔) |
| `npm run notices:check` | `THIRD-PARTY-NOTICES.txt is up to date (30 packages).` |
| `npm run depcruise` | `no dependency violations found (449 modules, 2533 dependencies cruised)` |
| `npx vitest run --reporter=dot` | 158 個檔:157 通過、1 略過;測試 7013 通過、2 略過(其中 71 個是這張單新增的) |
| 掃描合併後會變的 8 個檔 | 0 筆 |

預演多確認了兩件事:

1. **`main` 新加的套件不影響授權清單。** 6 個都是開發用的,清單不收;全新安裝下檢查仍然通過。清單讀的是 `node_modules/electron/LICENSE`(套件本身附的),不是下載下來的 Electron 執行檔,所以 CI 上不需要先下載 Electron。
2. **一個跟這張單無關、但第一次做 Windows 安裝檔時要留意的警告:** npm 11.16 安裝時說 `electron-winstaller` 的安裝腳本(挑 7-Zip 執行檔)還沒列進 `allowScripts`。目前照樣執行。已寫進延後清單草稿的 Windows 那一項。

一樣只是預演,複本已刪。正式結果要等真的合併後在 worktree 重跑。

### 第三次預演(2026-12-31,`main` 在 `5858da0`)

第二次的快轉指令給出後沒有被執行。2026-12-31 主對話轉達使用者的指示「開始做」,當時 `main` 在 `5858da0`,比這個分支多 11 個 commit;`85dc9ca` 之後多的都是文件與紀錄(`sprint-status.yaml`、`epics.md`、架構文件、三張單的紀錄檔)。跟我的檔沒有重疊;四個存起來的檔裡,`main` 仍然只動過 `package.json` 與 lock 檔。

用同樣的做法再預演一次,這次連「常見錯誤表檔尾加一行」也一起套:

| 步驟 | 結果 |
|---|---|
| 組複本、放回四個檔的改動、`npm ci` | 605 個追蹤中的檔(112 個取 `main` 的版本)加 13 個新檔;四個檔都放回成功;安裝結束碼 0 |
| README 三處、延後清單 8 項、常見錯誤表 1 行 | 都只有新增,既有的行 0 變動 |
| `npm run codemap` 再 `npm run codemap:check` | `CODEMAP.md is up to date (235 files).` |
| `npm run typecheck`、`npm run lint` | 結束碼都是 0(lint 438 個檔) |
| `npm run notices:check` | `THIRD-PARTY-NOTICES.txt is up to date (30 packages).` |
| `npm run depcruise` | `no dependency violations found (449 modules, 2533 dependencies cruised)` |
| `npx vitest run --reporter=dot` | 158 個檔:157 通過、1 略過;測試 7013 通過、2 略過 |
| 掃描合併後會變的 8 個檔 | 0 筆 |

一樣只是預演,複本已刪。`sprint-status.yaml` 沒有這張單的列(這張單沒有 story),不用改。延後清單裡還沒有別條線記的「app 圖示」,第 4 項照加。

## 目前的狀態與接下來(2026-12-30)

關卡 5 還沒過:R7(README)沒做,全套檢查要在合併 `main` 之後重跑。

`CODEMAP.md` 與四個已追蹤的檔都先還原成分支原本的內容(見上面「第一次快轉被擋」)。所以**現在在這個 worktree 跑 `npm run codemap:check` 或三個新測試檔都會失敗**,快轉後放回去、重新產生就好。

順序:

1. 使用者把 `main` 快轉進這個分支(一條指令,第二次)。worktree 已經沒有已追蹤檔案的改動;`main` 新增的檔跟我的新檔沒有同名的。
2. 我把四個檔的改動放回去,跑 `npm ci`(lock 檔變了),重新產生 `CODEMAP.md`;照草稿加 README 的三處(草稿在共用筆記資料夾的 `08-license-release-readme-draft.md`);在延後清單檔尾加項目(見下)。
3. (E3 的答案是不跑,計畫任務 8 不做。)
4. 全套檢查重跑,填簽收表,寫完成摘要,給 commit、合併、push 的指令。
5. push 之後等 `main` 的 CI(Windows 的 check 與 e2e)。CI 的 log 要確認 `notices:check` 那一步真的印出 `THIRD-PARTY-NOTICES.txt is up to date (30 packages).`。

### 要加進延後清單的項目(合併後寫在 `deferred-work.md` 檔尾)

照檔頭的格式(`source_spec`、`summary`、`evidence` 三行)寫好的草稿在共用筆記資料夾的 `08-license-release-deferred-draft.md`,共 8 項;第 2 項有兩個版本,E3 的答案是不跑,用「沒有跑 `npm run make`」的那一版。

1. 原第 8 項「`package.json` 宣告 MIT 但沒有 LICENSE 檔(B17c)」已由這張單處理。
2. 補驗:`npm run make` 做得出 zip、補簽後簽章有效、zip 裡有三個授權檔(E3 選「跑」的話這一點會先做掉);打包出來的 app 開得起來、面板顯示「版本 0.1.0」;手動試跑 Release workflow;第一次推標籤出現草稿、沒有自動公開(同時確認 `gh api` 那一步的實際輸出);下載後第一次打開的畫面跟 README 的放行步驟對得上。做完把 `docs/release.md` 開頭「還沒有實際跑過」那一段刪掉。
3. Windows 的 `Setup.exe` 沒有在實機安裝過(安裝、發行者字樣、SmartScreen、授權檔的位置、解除安裝)。
4. app 圖示還是 Electron 預設的(D9)。
5. 沒有 Intel Mac、Windows arm64 原生版、Linux 的安裝檔(D3);macOS 通用版(`universal`)不會補簽。
6. 發行 workflow 不檢查標籤所在的 commit 在不在 `main` 上、CI 有沒有綠,只檢查授權清單(審查 V2)。
7. `src/` 若匯入列在 `devDependencies` 的套件,它會進 app、授權清單卻不列;加一條 depcruise 規則擋住(審查 V7)。
8. `upload-artifact`、`download-artifact` 還在 v4,之後跟 `ci.yml` 一起升級。

A9 那條線的筆記說它交付時也會記「app 圖示」這一筆。加之前先搜尋檔尾,已經有就不重複加第 4 項。

## 合併 `main` 之後(2026-12-31)

使用者在主對話跑了 `git merge --ff-only main`:分支從 `1f7e397` 快轉到 `5858da0`,沒有錯誤。我核對過:分支與 `main` 在同一個 commit。

接著做的事,都跟預演一樣:

| 步驟 | 結果 |
|---|---|
| 放回四個已追蹤檔案的改動 | `forge.config.mts`、`ci.yml` 跟我存的版本逐位元組相同;`package.json` 跟我存的版本只差 `main` 加的 `happy-dom` 那一行;lock 檔只差兩處版本 |
| `npm ci` | 結束碼 0;`happy-dom` 已安裝;`npm ls --depth=0` 沒有缺漏 |
| README 三處(R7) | 標題依序:現況、下載與安裝、已知限制、開發方式、不在 repo 裡的東西、授權;`main` 的內容 0 行被動 |
| 延後清單檔尾加 8 項 | 多 24 行,既有的行 0 變動 |
| 常見錯誤表檔尾加 1 行 | RP-06、RP-14、RP-22、RP-25 的再現與出處 |
| `npm run codemap` | 235 個檔,多出兩支新腳本的兩行 |

### 全套檢查(正式結果,基準 `5858da0`)

改完之後跑的,之後只再改這個紀錄資料夾裡的檔。

| 指令 | 結果 |
|---|---|
| `npm run codemap:check` | `CODEMAP.md is up to date (235 files).` |
| `npm run typecheck` | 結束碼 0 |
| `npm run lint` | 結束碼 0(438 個檔) |
| `npm run notices:check` | `THIRD-PARTY-NOTICES.txt is up to date (30 packages).` |
| `npm run depcruise` | `no dependency violations found (449 modules, 2533 dependencies cruised)` |
| `npx vitest run --reporter=dot` | 158 個檔:157 通過、1 略過;測試 7013 通過、2 略過(`main` 的 6942 加這張單的 71) |
| 兩個 workflow 的 YAML | 讀得進來;`release.yml` 的工作是 `windows`、`macos`、`draft`、`add-macos`;`ci.yml` 的 `check` 依序是 `npm ci`、`typecheck`、`lint`、`codemap:check`、`notices:check`、`npm test`、`depcruise` |
| 掃描(repo 的規則加本機名稱清單) | 這次改動與新增的 21 個檔,0 筆 |
| `npm run e2e`、`npm run make`、`npm start`、`npm run preview` | **沒有跑**(使用者決定)。worktree 裡沒有 `out/`、`.vite/` |

規格 → 程式的對照表裡,R7 現在是「有實作」:`README.md:9-39`(下載與安裝)、`:74-75`(開發指令兩列)、`:107-111`(授權)。關卡 5 通過:沒有缺口,審查沒有嚴重或高,全套檢查通過。

## Phase 6:逐條簽收(2026-12-31)

結果只有四種:通過、沒有實際看過、不通過、無法驗證。讀程式不算證據;自動測試不能代替使用者看過。

| 規格 | 需求 | 證據 | 結果 |
|---|---|---|---|
| R1 | 根目錄有 MIT 的 `LICENSE`,著作權人是專案名義;`package.json` 維持 MIT | `diff <(tail -n +5 LICENSE) <(tail -n +5 node_modules/react/LICENSE)` 沒有輸出;`LICENSE:3` 是 `Copyright (c) 2026 AI Watchdog Pet contributors`;測試「is MIT in LICENSE and in package.json…」通過 | 通過。GitHub 頁面認不認得出條款要 push 後才看得到:**沒有實際看過** |
| R2 | `author` 只留名稱,沒有 email;Windows 上顯示的發行者與著作權是這個名稱 | 測試「has an author with a name and nothing else」「gives the Windows exe a copyright line…」通過 | 設定:通過。Windows 上實際顯示的字樣:**沒有實際看過**(沒有 Windows 實機,延後清單已記) |
| R3 | 版本 0.1.0,`package.json` 與 lock 檔一致 | 測試「is the same in package.json and in both places of package-lock.json」通過 | 檔案:通過。面板顯示「版本 0.1.0」:**沒有實際看過** |
| R4 | 做得出 macOS arm64 的 zip 與 Windows x64 的安裝檔;maker 不動;macOS 打包最後補臨時簽章 | maker 沒動:`git diff -- forge.config.mts` 裡動到 maker 或外掛的行數是 0。補簽:35 個單元測試通過;補簽的函式用真的 `codesign` 在兩個真 app 的複本上跑過,簽章從無效變有效 | maker 不動:通過。**`npm run make` 沒有跑,打包與補簽沒有實測**(使用者決定);Windows 安裝檔沒有做過。延後清單已記 |
| R5 | 推標籤後自動建置並建立草稿;沒有金鑰;不自動公開;可以手動試跑;步驟寫在文件 | 測試 5 條通過(只建草稿、沒有 `secrets.`、只有兩個工作可寫、那兩個工作只在標籤上跑、打包前檢查授權清單);放進草稿的腳本用假的 `gh` 跑 14 種情況都照設計;`docs/release.md` 已寫 | 檔案與靜態檢查:通過。**workflow 沒有在 GitHub 上跑過:無法驗證**,要合併後手動試跑一次、推第一個標籤時再看一次(延後清單已記,`docs/release.md` 開頭也寫了) |
| R6 | 安裝檔附三個授權檔;清單由腳本產生,過期時 CI 會失敗 | 清單:30 筆,跟另一支獨立腳本算的完全一致。過期檢查:手動加一行後 `notices:check` 結束碼 1,重新產生後 0,檔案跟測試前逐位元組相同(2026-12-31 重做)。`ci.yml` 有這一步。複製 Chromium 授權檔的掛鉤:測試實際呼叫設定檔的掛鉤,檔案有出現 | 清單與檢查:通過。**解開安裝檔看三個檔:沒有實測**(沒有打包) |
| R7 | README 有「下載與安裝」與「授權」兩段 | `grep -n -E '^## ' README.md`:兩個標題都在,位置正確 | 存在:通過。**內容讀不讀得懂、放行步驟對不對得上實際畫面:沒有實際看過** |
| R8 | 既有檢查全部通過;`main` 的 CI 全綠 | 上面「全套檢查(正式結果)」 | 本機檢查:通過。本機 e2e 沒有跑(使用者決定)。**CI:等 push 之後** |

沒有「不通過」。「沒有實際看過」「沒有實測」「無法驗證」的項目都是使用者 2026-12-30 的決定(不試跑、不看成品、不跑 `npm run make`)或要合併後才做得到的事,已經逐項告訴使用者,並寫進延後清單檔尾。

## Phase 7:完成摘要

**做了什麼:** 加 `LICENSE`(MIT);版本改成 0.1.0;`author` 改成專案名義;新增產生第三方授權清單的腳本與清單檔,CI 與發行建置都檢查它有沒有過期;安裝檔多帶三個授權檔;macOS 打包最後補一次臨時簽章;新增發行用的 workflow(推標籤 → 兩個平台建置 → 草稿 Release)與 `docs/release.md`;README 加「下載與安裝」「授權」;新增測試 71 個。沒有動 `src/`。

**沒有做、沒有驗的:** 沒有打包、沒有啟動 app、沒有跑本機 e2e、workflow 沒有在 GitHub 上跑過、Windows 安裝檔沒有做過也沒有裝過。要補驗的事在延後清單檔尾(8 項裡的第 2、3 項)。

**合併後所有人會遇到的:** (1) 這台 Mac 每次 `npm run preview`、`npm run e2e` 的建置都會多跑補簽,這是補簽第一次在真的打包流程裡執行;出現 `codesign could not sign` 或 `codesign could not verify` 就是這張單的掛鉤。(2) 加了正式相依套件的線要跑 `npm run notices`,不然 CI 的 `notices:check` 會失敗。

**狀態:等 commit、等 CI。** CI(Windows 的 check 與 e2e)全綠之前不算完成。CI 的 log 要確認 `notices:check` 那一步印出 `THIRD-PARTY-NOTICES.txt is up to date (30 packages).`。

## 交付與 CI(2026-12-31)

使用者跑了四條指令,都成功:commit `4aab095`(21 個檔,commit 前的掃描沒有擋)→ `main` 從 `5858da0` 快轉 → push。`main`、`origin/main` 都在 `4aab095`。

`main` 的 CI(這個 commit)兩個工作都是 `success`:

| 工作 | 結果 | 跟這張單有關的步驟 |
|---|---|---|
| `check (windows-latest)` | 通過(約 2 分鐘) | `npm run notices:check` 通過;`npm test` 通過,裡面有「用 node 啟動清單腳本,確認它真的執行並印出結果」那條測試,所以檔尾的判斷在 Windows 上成立(審查 V6);`codemap:check`、`typecheck`、`lint`、`depcruise` 都通過 |
| `e2e (windows-latest)` | 通過(約 4 分鐘) | `npm run e2e` 通過。它的建置會在 Windows 上打包,所以 `forge.config.mts` 用 jiti 載入(審查 V16)、複製 Chromium 授權檔的掛鉤、補簽掛鉤在 Windows 上不動作,都跑到了(T22) |

查法:GitHub 公開的 API(`commits/<SHA>/check-runs` 與 `actions/jobs/<id>`),看得到每一步的結論。**log 的內文沒有讀**(要登入),所以「`notices:check` 印出 `up to date (30 packages)`」這一行是由步驟通過加上那條測試通過推得的,不是親眼看到的。

簽收表的 R8:本機檢查通過,CI 全綠。**這張單完成。** 沒有實測、沒有實際看過的項目不變,在延後清單檔尾。
