# Phase 1:程式調查

**目標:** 提出修改前,先理解既有實作。絕不猜測。只讀,不改程式。

## 桌寵的分層(調查時照這條路走)

一個功能通常從畫面一路走到 main 的資料層:

| 層 | 位置 | 做什麼 |
|---|---|---|
| 畫面 | `src/panels/`(設定面板,React)、`src/overlay/`(桌面上的角色) | 使用者看到、操作的地方;透過 `window.awp.*` 呼叫 main |
| preload | `src/preload/*.ts` | 把 IPC 通道包成 `window.awp` 的 API;`invoke.ts` 驗證 main 的回應 |
| 通道合約 | `src/shared/ipc.ts`、`src/shared/preload-api.ts`、`src/shared/<領域>.ts` | 每條通道的名稱、輸入/輸出 zod schema、`window.awp` 的型別 |
| main 入口 | `src/main/ipc/register.ts`(畫面呼叫 main)、`src/main/ipc/push.ts`(main 推給畫面) | 註冊 handler,檢查來源、輸入、輸出 |
| main 業務與資料 | `src/main/settings/`、`persist/`、`packs/`、`pool/`、`detection/` 等 | 實際邏輯與寫檔(如 settings.json) |

## 步驟

1. **定位**:照 `SKILL.md` 的查找順序,從索引和 `CODEMAP.md` 找到入口。Phase 0 查過的直接沿用。
2. **找出參考模式**:找最接近的既有功能,對應它在每一層的實作(畫面 → preload → 通道合約 → main 入口 → main 業務與資料)。
3. **追蹤完整流程**:從畫面入口一路往資料層找;反方向(main 推給畫面)也要看。只讀相關片段。
4. **全文影響搜尋(強制)**

   <HARD-GATE>
   用參考模式的精確名稱(例如設定的 `packEnabled`、通道名稱 `settings:patch`)搜尋整個 `src/` 和 `test/`,找出所有使用處。
   只沿著「畫面 → preload → 通道合約 → main」這一條線追不夠:同一個欄位也可能出現在其他 zod schema、StageView 快照、預設值與遷移、其他畫面、測試和 fixture。
   先列出檔名和命中次數,再看命中的行。每個命中的檔案都要出現在影響檔案清單裡。
   </HARD-GATE>

   搜尋名稱找不到的關聯要另外想:整個物件一起傳遞或展開時,欄位名稱不會出現。沿著型別或 schema 的名稱再搜一次。

5. **列出同時發生的情況**:這個功能會跟哪些既有功能同時作用(拖曳、遊走、招式、狀態改變、換版本、預覽模式)?逐一寫下程式現在怎麼排先後。
6. **IPC 回應包裝(新增或修改 IPC 通道時強制)**

   <HARD-GATE>
   每次 `window.awp.*` 呼叫都會拿到 `IpcResult`:成功是 `{ ok: true, data }`,失敗是 `{ ok: false, error: { code, message } }`。main 回傳的 `data` 也要通過通道的輸出 schema。只要畫面、合約、handler 三邊有一邊對不上,執行時就會收到 `invalid-input` / `invalid-output` / `invalid-response`,而不是正常資料。

   - 在 `src/shared/ipc.ts` 和 `src/shared/<領域>.ts` 找出這條通道的輸入與輸出 schema,以及 handler 實際回傳什麼
   - 找出參考功能的畫面怎麼讀這個結果(怎麼判斷 `result.ok`、失敗時怎麼顯示 `error`)
   - 把以上兩點寫進調查結果
   </HARD-GATE>

7. **記錄影響檔案清單**,寫進 spec 的 `## 調查結果`

   | 檔案:行號 | 層 | 改 / 不改,原因 | 驗證指令 | 輸出重點 |
   |---|---|---|---|---|
   | `src/shared/settings.ts:<行號>` | 通道合約 | … | 實際執行的搜尋或讀取 | 實際輸出 |

   原因相同的「不改」檔案可以合成一列,但要寫出每個檔名和總數。「要改」的一個檔案一列。

8. **提出 2~3 個實作方案**,附上取捨與建議
   - 先講建議的方案,並說明原因
   - 內容包含:複雜度、風險、修改範圍、向下相容性(例如舊版的 settings.json、已匯入的角色包還能不能用)
   - 只有一種合理做法時,直接說明為什麼,不要硬湊
   - **停下來等使用者選擇**

## 關卡 1

任何一項成立就停止:

- 既有模式不清楚,或找不到類似功能 → 請使用者指示
- 有命中的檔案沒列進清單 → 補完影響分析
- 任何一列缺少驗證指令或輸出 → 補驗證。路徑要實際找到,引用的函式要讀過,數字要數過
- 用到新的外部套件,卻沒在 `node_modules` 確認套件與匯出名稱存在 → 先確認;需要安裝就列進方案讓使用者決定
- 動到 IPC 通道,卻沒記錄回應包裝 → 補第 6 步
- 調查結果推翻了規格 → 回 Phase 0 開新版規格
- 使用者還沒選方案 → 等他選

都沒有,就把選定的方案寫進 spec 的「已決定」,進入 Phase 2。
