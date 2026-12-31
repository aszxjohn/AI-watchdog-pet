# 發行流程

這份文件寫給維護者，說明怎麼發一版、流程自動做了什麼、哪些要自己動手。

整件事的運作方式：

- 推一個 `v` 開頭的標籤（例如 `v0.1.0`），GitHub Actions 的 Release workflow（`.github/workflows/release.yml`）就會建置 macOS 與 Windows 的安裝檔。
- 做好的檔案放進一筆**草稿** Release。草稿只有維護者看得到，在 GitHub 上按 Publish 才會公開。
- 流程沒有用到自己設定的金鑰，也沒有買憑證做簽章或公證。
- app 不連網，所以沒有自動更新，使用者要自己回來下載新版。

**這個 workflow 寫好之後還沒有在 GitHub 上實際跑過。** 第一次發版前，先照下面「先試跑，不發行」做一次，兩個平台都建置成功再推標籤。試跑不會走到「放進草稿」那一步，所以第一次推標籤也要看著它跑完。那一步失敗時，安裝檔仍在那次執行的 Artifacts：到 Releases 頁看有沒有留下不完整的草稿，有就刪掉，再按 Re-run failed jobs，或手動建一筆草稿把檔案傳上去。兩種都跑過之後把這一段刪掉。

## 發一版

1. **改版本號。** 版本號寫在 `package.json` 與 `package-lock.json`，這個指令一次改兩個檔，不會動 git：

   ```bash
   npm version 0.2.0 --no-git-tag-version
   ```

2. **相依套件有變就更新授權清單。** `npm run notices:check` 會說需不需要；需要就跑：

   ```bash
   npm run notices
   ```

3. **commit、push 到 `main`，等 CI 全綠。**

4. **打標籤並推上去。** 標籤必須是 `v` 加上 `package.json` 的版本號，對不上的話建置會在打包前失敗。授權清單過期時也一樣（建置會先跑 `npm run notices:check`）。

   ```bash
   git tag v0.2.0
   ```

   ```bash
   git push origin v0.2.0
   ```

5. **等 Release workflow 跑完。** 在 repo 的 Actions 頁看進度。Windows 的安裝檔一做好就會出現草稿，macOS 的 zip 做好後再補進同一筆草稿。

6. **檢查草稿。** 到 Releases 頁打開那筆 Draft，確認有下面兩個檔，再補上這一版改了什麼。

   | 平台 | 檔名 |
   |---|---|
   | macOS（Apple Silicon） | `AI-Watchdog-Pet-<版本>-macos-arm64.zip` |
   | Windows（x64） | `AI-Watchdog-Pet-<版本>-windows-x64-Setup.exe` |

7. **按 Publish release。** 按下去才公開；不按就一直是草稿。

## 先試跑，不發行

Actions 頁 → Release → Run workflow，分支選 `main`。這樣只建置，不建立 Release。做好的檔在那次執行頁面下方的 Artifacts，保留 7 天。改了打包設定之後先這樣試一次。

「Use workflow from」如果選的是標籤而不是分支，就會照正式流程建立草稿。

## 常見狀況

### macOS 的工作沒排到執行機，或失敗了

草稿照樣會出現，裡面只有 Windows 的安裝檔。兩個做法擇一：

- 在那次執行的頁面按 Re-run failed jobs。
- 在自己的 Mac（Apple Silicon）跑 `npm run make`，把 `out/make/zip/darwin/arm64/` 裡的 zip 改名成 `AI-Watchdog-Pet-<版本>-macos-arm64.zip`，到草稿頁面手動上傳。`npm run make` 要成功結束才拿 zip：它失敗時不會做新的 zip，資料夾裡留著的是上一次的舊檔。

### Windows 的工作失敗了

不會有草稿：草稿是 Windows 的安裝檔做好之後才建立的，所以 macOS 的 zip 就算做好了也不會放上去（它還在那次執行的 Artifacts）。修好原因後按 Re-run failed jobs。

### 做錯了要重來

草稿還沒公開時：在 Releases 頁刪掉草稿，刪掉遠端與本機的標籤，修好之後從「發一版」的第 3 步再來。

```bash
git push origin :refs/tags/v0.2.0
```

```bash
git tag -d v0.2.0
```

已經公開的 Release，workflow 不會去改它：同名的 Release 已公開時，放檔案的工作會直接失敗。要修正就發下一個版本號。同一個標籤有不只一筆 Release（例如手動多建了一筆草稿）時也會失敗，刪掉多的那一筆再按 Re-run failed jobs。

### CI 說 `THIRD-PARTY-NOTICES.txt is out of date`

相依套件或 Electron 的版本變了。先跑 `npm ci`（清單的內容是從 `node_modules` 讀的，要跟 `package-lock.json` 一致），再跑 `npm run notices`，把更新後的檔一起 commit。發行的建置也會做這個檢查，過期就不打包。

這個檔不要手動改。裡面有幾行行尾空白是授權檔的原文，編輯器存檔時自動去掉也算改過，檢查一樣會失敗；重跑 `npm run notices` 就會還原。

## 安裝檔的內容

本機也做得出來：`npm run make` 會做目前這台機器的平台，成品在 `out/make/`。macOS 是把 `.app` 壓成 zip，Windows 是 Squirrel 的 `Setup.exe`。

### 授權檔

每個安裝檔都帶三個檔，放在 app 的資源資料夾：macOS 是 `.app` 裡的 `Contents/Resources/`，Windows 是安裝資料夾裡 `app-<版本>\resources\`（依安裝檔的設定推算，還沒有在實機上看過）。

| 檔案 | 內容 | 來源 |
|---|---|---|
| `LICENSE` | 本專案的 MIT 授權 | repo 根目錄 |
| `THIRD-PARTY-NOTICES.txt` | Electron 與打包進 app 的 npm 套件的授權 | `npm run notices` 產生，放在 repo 根目錄 |
| `LICENSES.chromium.html` | Chromium 與 Electron 其他內含元件的授權 | Electron 內附，打包時複製 |

設定在 `forge.config.mts` 的 `extraResource` 與 `hooks`，複製與簽章的程式在 `scripts/package-hooks.mjs`。

### 簽章

- 沒有 Apple 的開發者憑證，沒有公證，也沒有 Windows 的程式碼簽章憑證。
- macOS 的成品在打包最後會補一次**臨時簽章**（ad-hoc，不需要憑證或帳號），並檢查簽章有效。原因：打包過程會把 app 改名、改寫 Info.plist，較早做的簽章因此對不上；簽章無效的 app 下載之後會被 macOS 當成「已損毀」。
- 使用者第一次打開仍然會被系統擋下，放行的方式寫在 README 的「下載與安裝」。
- Windows 的安裝檔還沒有在實機上安裝過。
