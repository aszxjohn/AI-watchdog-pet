# Phase 7:交付

**目標:** 交給使用者 commit,確認 CI 通過,並把這次學到的留下來。

## 步驟

### 1. 交付前確認

- 全套檢查之後,程式沒有再改過。改過就重跑。
- `CODEMAP.md` 是最新的:`npm run codemap:check`。

### 2. 留下這次學到的

只有真的發生過的才寫,沒有就跳過:

| 發生什麼 | 寫到哪 |
|---|---|
| 會重複犯的程式錯誤 | `_bmad-output/implementation-artifacts/review-patterns.md` |
| 這次不修、以後要做的事 | `_bmad-output/implementation-artifacts/deferred-work.md` |
| 索引找不到或指錯位置 | `references/where-to-look.md` |
| 流程本身漏掉的檢查 | 先跟使用者說,他同意才改流程 |

延後項目寫明留給哪個功能,下次 Phase 0 才搜尋得到。

### 3. 寫完成摘要

加在 `report-vN.md` 最後:做了什麼、改了哪些檔案、測試結果、沒看過或沒驗證的、剩下的風險。

### 4. 請使用者 commit

git 寫入由使用者執行。給他:

- 要 commit 的檔案清單,不含其他工作的改動
- 建議的 commit 訊息
- 依序執行的指令:加入指定檔案、commit、push

不用 `git add .` 或 `git add -A`。

commit 前會自動掃描敏感內容。被擋下來就改掉內容,不要建議用 `--no-verify` 跳過。

### 5. 確認 CI

1. 確認最新的 commit 真的包含這次改動。
2. push 後看 `main` 的 CI,check 和 e2e 都要通過。CI 只跑 Windows,macOS 靠 Phase 5 在本機跑的檢查。
3. 較新的 push 會取消舊的那次;較新一次有包含這個 commit 而且全綠,也算通過。
4. 失敗時先分清楚是程式問題,還是排不到機器。排不到機器就請使用者按「Re-run failed jobs」。程式問題照 `phases/fix-loop.md` 處理。

<HARD-GATE>
CI 全綠之前,狀態是「等 CI」,不能說「完成」。
</HARD-GATE>

## 完成

- [ ] 使用者已 commit 並 push
- [ ] CI 全綠
- [ ] 規格的「目前階段」改成 `完成`
- [ ] 告訴使用者:做了什麼、哪些沒實際看過、有沒有留下後續

後續工作只列出來,等使用者決定,不要自己接著做。
