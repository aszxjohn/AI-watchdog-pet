# 拆面板的兩個大檔,補面板渲染測試:實作計畫 v1

依據:`spec-v1.md`(已確認;決定 1 = A、決定 2 = a、決定 3 = a)。行為不變的重構:不新增或修改 IPC 通道、不動存檔格式與角色包 API、不改畫面與文字。

## 做法一句話

先寫渲染測試,在「還沒拆的程式」上跑過,並把每一頁畫出來的內容錄成基準;之後每拆一步都重跑,基準必須一模一樣。函式內容原樣搬家,只有三處是真的改寫:八份送出邏輯改用共用骨架、角色編輯表單重複的控制項合成一份、相依規則加三條。

## 新套件(單獨列出)

| 套件 | 版本 | 放哪 | 為什麼需要 | 影響 |
|---|---|---|---|---|
| `happy-dom` | 21.0.4(固定版本,MIT) | `devDependencies` | vitest 要有 DOM 才能把面板畫出來、按按鈕;現在的測試環境是純 Node | 連相依共新增 6 個套件;只在測試用,不會打包進 app;`package.json`、`package-lock.json` 會變 |

安裝指令(任務 1 才執行):`npm install -D -E happy-dom@21.0.4`。

### 已經實測過的事(2026-12-24)

只裝進這個 worktree 的 `node_modules`(`npm install --no-save --ignore-scripts`),`package.json` 與 lock 沒有變,`git status` 只有這張單的紀錄資料夾。試驗檔放在 repo 外。

| 試了什麼 | 結果 |
|---|---|
| 檔頭註解 `// @vitest-environment happy-dom`,用 `react-dom/client` 的 `createRoot` 加 `act` 把現在的 `App` 畫出來 | 通過:StageView 推進去後頁面出現內容,版本列顯示「版本 9.9.9」 |
| 按按鈕、點單選與勾選、改文字欄位與滑桿 | 通過:`settings.patch` 收到 `{"baseRev":7,"ops":[{"op":"set","field":"canvasDisplayId","value":1}]}`;滑桿改成 150 後來源列變成「來源：我的設定（未儲存）」 |
| 改 `location.hash` 換頁 | happy-dom 不會自己發 `hashchange`;測試工具自己發一次之後換頁正常 |
| `scrollIntoView`、卸載時退訂 | 都有;退訂被呼叫 1 次 |
| 渲染測試檔的型別檢查 | 用 `tsconfig.web.json` 的設定:通過。用 `tsconfig.node.json` 的設定:失敗(沒有 JSX、沒有 DOM),所以這些檔要歸到 web 那一份 |
| 畫出來的 HTML | 勾選狀態在之後的更新不會寫回屬性,所以錄基準時要另外記下每個輸入欄位當下的值 |

## 拆完的檔案

沒有刪任何檔。`src/panels/` 既有的 5 個邏輯檔(`display-options.ts`、`timing-fields.ts`、`pack-import.ts`、`pack-list.ts`、`session-rows.ts`)位置不動。

```
src/panels/
  App.tsx                    外框:導覽、換頁、狀態列;保管角色編輯的草稿與預覽同步      約 150 行
  panel-status.tsx           狀態列的兩行字,以及各頁共用的 StageView 訂閱              約 125 行
  StageSettings.tsx          舞台設定頁:畫布所在螢幕(邏輯在 display-options.ts)       約 95 行
  TimingSettings.tsx         舞台設定頁的計時區(邏輯在 timing-fields.ts)              約 135 行
  Sessions.tsx               管理 session 頁:表格與轉接器(邏輯在 session-rows.ts)     約 245 行
  SessionToolbarField.tsx    管理 session 頁的工具列                                   約 125 行
  Packs.tsx                  角色包頁:已安裝 + 匯入                                    約 40 行
  PackList.tsx               角色包頁的已安裝清單(邏輯在 pack-list.ts)                約 300 行
  PackImport.tsx             角色包頁的匯入區(邏輯在 pack-import.ts)                  約 135 行
  one-at-a-time.ts           「一次只送一個請求」的共用骨架(新)                        約 75 行
  character-edit.ts          只剩轉出口,給既有測試與 e2e 用                            約 130 行
  character/
    CharacterEdit.tsx        角色編輯頁:離開確認、選角色、放預覽列與表單               約 165 行
    CharacterEditForm.tsx    表單:哪個欄位用哪個控制項、改了怎麼進草稿、儲存           約 260 行
    CharacterPreviewBar.tsx  預覽列                                                     約 125 行
    fields.tsx               一個欄位的控制項長什麼樣(滑桿、勾選、單選、九宮格、下拉)  約 260 行
    texts.ts                 頁面上的固定文字                                           約 100 行
    characters.ts            可以編輯哪些角色、網址選到哪一個                           約 80 行
    draft.ts                 草稿,以及輸入怎麼變成草稿裡的值(百分比、格子、對齊刻度)  約 235 行
    values.ts                每個參數存的值、畫面要顯示的值、算不算有改                 約 305 行
    field-views.ts           一個欄位要顯示什麼                                         約 390 行
    view.ts                  整頁要顯示什麼,以及「儲存」要送的 patch                   約 280 行
    navigation.ts            有未儲存修改時離開要不要先問                               約 110 行
    save.ts                  儲存                                                       約 105 行
    preview.ts               預覽列的三個請求,以及把草稿同步給 main                    約 245 行
```

跟規格決定 1 的描述對照:`src/panels/` 新增 8 個畫面檔(狀態列、舞台設定、計時、管理 session、工具列、角色包、已安裝清單、匯入);`character/` 4 個畫面檔、9 個邏輯檔(規格寫「約 8 個」;頁面資料那一段(現在的 726-1304 行)有 579 行,超過 500 行上限,所以分成 `field-views.ts` 與 `view.ts` 兩個)。

元件名稱都不改(`StageSettings`、`Sessions`、`Packs`、`CharacterEdit`…),檔名就是元件名。這樣 `App` 函式那一段(現在的 `App.tsx:1784-1867`)可以一個字都不動,另一個 session 若在那裡加「第一次使用的提示」的接線,合併時不會撞在同一行。

各模組之間誰可以 import 誰(箭頭是「import」;沒有循環):

```
texts、characters、draft        不 import character/ 裡的其他檔
values       → draft
field-views  → texts、draft、values
view         → texts、characters、draft、values、field-views
navigation   → texts、characters、draft、values
save         → texts、../one-at-a-time
preview      → draft、view、../one-at-a-time
*.tsx        → 上面的 .ts;.ts 不 import .tsx(任務 6 的規則會擋)
```

這些檔另外照舊 import 上一層的 `display-options.ts`、`timing-fields.ts`、`pack-import.ts`、`pack-list.ts` 與 `src/shared`(現在的 `character-edit.ts:71-114` 就是這樣);上一層那 5 個邏輯檔沒有任何一個 import 角色編輯的檔,所以不會繞成圈。

預覽列要顯示什麼(`CharacterPreviewView`、`characterPreviewView`、`PREVIEW_STATE_OPTIONS`)放在 `view.ts`,不放 `preview.ts`:`characterEditView` 要用它,而 `preview.ts` 的 `characterPreviewSync` 要用 `characterEditView`,放一起就循環了。

## 任務

### 任務 1:測試工具、測試資料、基準與接線測試(R3、R5、R7)

這一步完全不碰 `src/`。所有渲染測試都只透過 `App` 與畫出來的 DOM,所以同一份測試在拆之前、拆之後都能跑。

改的檔:

- `package.json`、`package-lock.json`:`npm install -D -E happy-dom@21.0.4`。
- `vitest.config.mts`:`include` 改成 `['test/**/*.test.ts', 'test/**/*.test.tsx']`。全域環境仍是 `node`;要 DOM 的測試檔自己在第一行寫 `// @vitest-environment happy-dom`。既有 140 個測試檔的環境不變。
- `tsconfig.node.json`:加 `"exclude": ["test/panels/render/**/*"]`(`include` 用到的資料夾裡沒有 `node_modules`,已用 `find` 確認,所以加 `exclude` 不會多收東西)。
- `tsconfig.web.json`:`include` 加 `"test/panels/render/**/*"`。

新檔(都在 `test/panels/render/`):

- `harness.tsx`:測試工具。不包 `StrictMode`(那會讓開發版的 React 把 effect 跑兩次,呼叫次數就不好比對;正式版不會跑兩次,真的 app 由 e2e 驗)。

  ```ts
  /** 每個方法都是 vi.fn,預設回「成功」;stageView.subscribe 記下 listener。 */
  export function fakeAwp(): FakeAwp;
  export interface FakeAwp {
    readonly awp: PanelsApi;
    readonly calls: { /* 每個方法的 vi.fn,例如 calls.settings.patch */ };
    /** StageView 推一份新的(包在 act 裡)。 */
    push(snapshot: StageViewSnapshot): Promise<void>;
    /** StageView 回報取不到。 */
    failStageView(error: IpcError): Promise<void>;
    readonly unsubscribe: Mock;
  }
  /** 把網址片段設成 hash、畫出 <App>,再推第一份 StageView(snapshot: null 就不推)。 */
  export function showPanel(hash: string, options?: {
    fake?: FakeAwp | null;            // null:模擬 preload 沒載入
    snapshot?: StageViewSnapshot | null;
  }): Promise<{ container: HTMLElement; fake: FakeAwp }>;
  /** 改網址片段並發一次 hashchange(happy-dom 不會自己發)。 */
  export function showPage(hash: string): Promise<void>;
  export function press(element: Element): Promise<void>;
  /** 用原生的 value setter 設值,再發 input(文字、滑桿)或 change(下拉)。 */
  export function enter(element: HTMLInputElement | HTMLSelectElement, value: string): Promise<void>;
  /**
   * 把畫出來的內容寫成文字:一行一個元素、依縮排表示階層、屬性照原本的順序、
   * 文字節點照原樣;輸入欄位另外加上當下的 :value、:checked、:disabled,
   * 下拉加 :value。這份文字就是基準。
   */
  export function domText(root: Element): string;
  ```

  每個測試結束自動卸載、清掉 `document.body` 與網址片段。要「回覆還沒到」的情況時,用既有的 `test/helpers/manual-patch.ts` 的 `manualCall` 取代假的方法。

- `stage-views.ts`:測試資料。每一份都先過 `stageViewSnapshotSchema.parse`,確保是 main 真的會送的形狀。名稱全部是虛構的(甲包、乙包、單位Ｍ…),不放真實角色或作品名。

  | 名稱 | 內容 |
  |---|---|
  | `SETTINGS_VIEW` | 兩個螢幕(一個是目前的主螢幕)、三個計時值、settings rev 7 |
  | `SESSIONS_VIEW` | 5 個 session:一般、狀態是推測的、已釋放、已鎖定、沒有角色;兩個轉接器(正常、異常) |
  | `SESSIONS_LOCK_ON_VIEW` | 同上,但「鎖定展示」開著 |
  | `EMPTY_VIEW` | 沒有 session、沒有轉接器、沒有角色包、沒有角色 |
  | `PACKS_VIEW` | 三個包:正常且有兩個角色、API 不相容、被標記執行失敗且已停用;匯入正在等「取代 / 取消」(含降版警告);匯出剛完成 |
  | `PACKS_REFUSED_VIEW` | 匯入被拒,附兩行明細;匯出失敗 |
  | `CHARACTER_VIEW` | 單位Ｍ:固定參數,加上五種角色包參數(勾選、整數滑桿、沒有刻度的小數滑桿、下拉、素材單選;素材一個有整張縮圖、一個要裁切、一個沒有縮圖);另有第二個角色 |
  | `CHARACTER_PREVIEWING_VIEW` | 同上,示範模式正在播單位Ｍ |

- `pages.test.tsx`:基準。每一條都是 `expect(domText(container)).toMatchSnapshot()`,基準寫在 `__snapshots__/pages.test.tsx.snap`(repo 已經有三個 `.snap`,在 `test/main/__snapshots__/`;`.gitattributes` 規定所有文字檔一律 LF,Windows 的 CI 比對不受換行影響)。清單見測試計畫 T1。
- `frame.test.tsx`、`stage-settings.test.tsx`、`sessions.test.tsx`、`packs.test.tsx`、`character-edit.test.tsx`:接線測試,清單見測試計畫 T2 ~ T6。

錄基準的規矩:基準檔第一次產生時 `src/` 必須沒有任何 diff(`git status --short src` 是空的)。產生後記下 `.snap` 的 sha256,寫進 `report-v1.md`;之後不准用 `-u` 更新。任務 2 ~ 5 結束時各比一次 sha256,必須相同。

驗證:`npx vitest run test/panels/render` 全過(在還沒拆的程式上);`npm run typecheck` 通過;`git status --short src` 沒有輸出。

### 任務 2:拆 `character-edit.ts`(R2、R3)

把 `src/panels/character-edit.ts` 的內容搬到 `src/panels/character/` 的 9 個邏輯檔。函式本體一個字都不改,只做三件事:搬家、補 import、幫跨檔要用的私有函式加 `export`。

| 新檔 | 搬過去的內容(現在的行號) | 新加 `export` 的(原本是私有) |
|---|---|---|
| `texts.ts` | 116-166 的文字與 `sourceText`;209-233 的 `WANDER_ACTIVITY_TEXTS`、`WANDER_SPEED_TEXTS`、`WANDER_AREA_NAMES` | 無 |
| `characters.ts` | 266-318:`CharacterOption`、`characterOptions`、`selectedKey` | `selectedKey` |
| `draft.ts` | 171-203(大小的百分比換算)、235-261(`sortedAreas`、`sameAreas`、`toggledAreas`)、323-453(草稿的型別、`editDraft`、`decimalsOf`、`gridOf`、`snappedNumber`、`editParamDraft`) | `sortedAreas`、`sameAreas`、`gridOf` |
| `values.ts` | 455-724:`savedOf`、`sameValue`、`shownOf`、`setFixedOp`、`savedParamOf`、`paramDraftOf`、`shownParamOf`、`paramDeclsOf`、`draftChanges` 與它們的型別 | `savedOf`、`shownOf`、`setFixedOp`、`savedParamOf`、`paramDraftOf`、`shownParamOf`、`paramDeclsOf`、`draftChanges`,以及出現在這些函式簽名裡的型別 `EditableValue`、`Saved`、`Shown`、`SavedParam`、`ShownParam` |
| `field-views.ts` | 729-921(固定欄位與角色包參數欄位的型別、縮圖)、998-1148(`FIELD_LABELS`、`choiceAriaLabel`、`areaCells`、`choiceOptions`、`paramValueText`、`thumbnailView`、`thumbnailOf`、`paramFieldOf`) | `FIELD_LABELS`、`areaCells`、`choiceOptions`、`paramFieldOf` |
| `view.ts` | 922-996(`CharacterPicker`、預覽列的型別與 `PREVIEW_STATE_OPTIONS`、`CharacterEditView`)、1150-1304(`characterPreviewView`、`characterEditView`) | 無 |
| `navigation.ts` | 1309-1392:`PanelNavigation`、`panelNavigation`、`LeaveButton`、`LeaveConfirm`、`leaveConfirm` | 無 |
| `save.ts` | 1397-1493:`saveErrorText`、儲存的狀態型別、`createCharacterEditActions` | 無 |
| `preview.ts` | 1498-1729:`characterPreviewSync`、`createPreviewDraftSender`、`createCharacterPreviewActions` 與它們的型別、文字 | 無 |

`character-edit.ts` 改成只有轉出口,把原本的 91 個名稱逐一列出(值用 `export { … } from './character/<檔>'`,型別用 `export type { … } from`),不用 `export *`:這樣上表新加 `export` 的那些內部函式不會從這裡漏出去,這個檔對外的名稱跟拆之前完全相同。檔頭寫明:它只給 `test/panels/character-edit.test.ts` 與 `test/e2e/character-edit.spec.ts` 用,`src/` 裡的程式直接 import `character/` 的檔。

原檔檔頭 70 行的說明逐段搬到對應的新檔檔頭(角色清單 → `characters.ts`、欄位 → `field-views.ts`、草稿 → `draft.ts`、離開確認 → `navigation.ts`、預覽 → `preview.ts`…),不刪內容。

同一步一起改:

- `src/panels/App.tsx:60-95` 的 import 改成指向 `./character/<檔>`(本體不動)。
- `src/panels/hash-page.ts:12` 的註解:`panelNavigation's (character-edit.ts)` 改成 `(character/navigation.ts)`。

驗證:

1. `npx vitest run test/panels/character-edit.test.ts` 全過,而且 `git diff --stat test/panels/character-edit.test.ts` 沒有輸出(檔案沒改)。
2. 用 repo 外的小腳本比對拆之前(`git show HEAD:src/panels/character-edit.ts`)與拆之後 `character-edit.ts` 匯出的名稱:兩邊都是 91 個,集合相同。
3. `npx vitest run test/panels/render` 全過,`.snap` 的 sha256 與任務 1 相同。
4. `npm run typecheck`、`npm run depcruise`(沒有循環)通過。

### 任務 3:拆 `App.tsx`(R1、R3)

把頁面元件搬到自己的檔。元件本體照搬,只補 import 與 `export`。

| 新檔 | 搬過去的內容(現在的 `App.tsx` 行號) | 對外匯出 |
|---|---|---|
| `panel-status.tsx` | 166-180(`StatusLine`、`MISSING_PRELOAD`、`pending`、`failure`)、192-269(`useVersionLine`、`useStageView`、`Status`) | `useVersionLine`、`useStageView`、`Status` |
| `TimingSettings.tsx` | 271-375 | `TimingSettings` |
| `StageSettings.tsx` | 377-440 | `StageSettings` |
| `SessionToolbarField.tsx` | 442-539(三個 id 常數與工具列) | `SessionToolbarField`、`LOCKING_NOTE_ID`(表格的釋放按鈕也用它) |
| `Sessions.tsx` | 541-727 | `Sessions` |
| `PackList.tsx` | 729-982(`PackListCheckboxField`、`PackRowButtonField`、`PackList`) | `PackList` |
| `PackImport.tsx` | 984-1086 | `PackImport` |
| `Packs.tsx` | 1088-1105 | `Packs` |
| `character/CharacterEditForm.tsx` | 1107-1110(`DraftUpdate`)、1112-1141(`AssetThumbnail`)、1143-1557 | `CharacterEditForm`、型別 `DraftUpdate` |
| `character/CharacterPreviewBar.tsx` | 1559-1653 | `CharacterPreviewBar` |
| `character/CharacterEdit.tsx` | 1655-1782 | `CharacterEdit` |

`App.tsx` 留下:檔頭(只留外框、網址片段、AD-20 那三段;各頁的說明搬到各頁的檔頭,不刪內容)、`useHashTarget`(182-190)、`App`(1784-1867,原樣)。

同一步一起改:`test/e2e/crash.spec.ts:110,113,116`、`test/e2e/character-edit.spec.ts:8,108` 這 5 處註解裡的 `App.tsx` 改成實際的新檔名(`PackList.tsx`、`PackImport.tsx`、`App.tsx` 的 `data-page` 仍在 `App.tsx` 就不改)。只改註解,程式一行不動。

驗證:

1. `npx vitest run test/panels/render` 全過,`.snap` 的 sha256 與任務 1 相同。
2. `wc -l src/panels/App.tsx` 在 250 以內;`wc -l src/panels/*.tsx src/panels/character/*.tsx` 每個都在 500 以內。
3. `npm run typecheck` 通過;`git diff --stat src/panels/index.css src/panels/main.tsx src/shared src/main src/preload src/overlay src/sandbox` 沒有輸出。

### 任務 4:角色編輯表單重複的控制項合成一份(R1、R3;回顧 A1 的「滑桿、勾選、單選各寫兩份」)

新檔 `src/panels/character/fields.tsx`,全部是不帶狀態的元件,而且都宣告在模組最外層(宣告在表單函式裡面的話,每次重畫都是新的元件,React 會把輸入欄位拆掉重建,拖滑桿會斷掉):

```tsx
/** 勾選:加入池子、名牌與標記、是否遊走,或 bool 型的角色包參數。 */
export function ToggleControl(props: {
  id: string; label: string; ariaLabel: string; checked: boolean;
  sourceId: string; onChange: (checked: boolean) => void;
}): ReactElement;

/** 滑桿與旁邊的數值:大小,或 int / number 型的角色包參數。 */
export function RangeControl(props: {
  id: string; label: string; ariaLabel: string;
  min: number; max: number; step: number | 'any';
  value: number; valueText: string;
  sourceId: string; onChange: (value: number) => void;
}): ReactElement;

/** 單選:活動量、速度,或 asset 型的角色包參數(每個選項可以有縮圖)。 */
export function RadioControl<V extends string>(props: {
  id: string; label: string; ariaLabel: string; sourceId: string;
  groupClass: 'character-choices' | 'character-assets';
  optionClass: 'character-choice' | 'character-asset';
  options: readonly {
    value: V; text: string; ariaLabel: string; checked: boolean;
    thumbnail?: AssetThumbnailView | null;
  }[];
  onChange: (value: V) => void;
}): ReactElement;

/** 偏好區域的九宮格(只有固定參數用)。 */
export function AreasControl(props: {
  entry: AreasFieldView; sourceId: string; onChange: (areas: number[]) => void;
}): ReactElement;

/** 下拉(只有 choice 型的角色包參數用)。 */
export function SelectControl(props: {
  entry: ParamSelectView; sourceId: string; onChange: (value: string) => void;
}): ReactElement;

/** 一個欄位的一整列:控制項、來源說明、還原預設。 */
export function FieldLine(props: {
  entry: Pick<FixedFieldView, 'id' | 'unsaved' | 'sourceText' | 'canReset' | 'resetAriaLabel'>;
  onReset: () => void;
  children: (sourceId: string) => ReactElement;
}): ReactElement;
```

`AssetThumbnail` 也搬進來(只有 `RadioControl` 用)。

`CharacterEditForm.tsx` 的 `control()` 與 `paramControl()` 留著,各自只剩「這個欄位用哪個控制項、改了呼叫 `edit` 還是 `editParam`」的 `switch`(含原本的 `never` 檢查)。`fieldLine()` 換成 `<FieldLine>`。

畫出來的 HTML 必須跟拆之前一模一樣,所以每個控制項裡 JSX 屬性的順序照抄現在的寫法(滑桿:`id, type, min, max, step, value, aria-label, aria-valuetext, aria-describedby`;勾選:`id, type, checked, aria-label, aria-describedby`;單選:`type, name, value, checked, aria-label`)。兩份原本的寫法屬性順序相同(`App.tsx:1229-1241` 對 `1374-1386`、`1255-1263` 對 `1356-1364`、`1323-1331` 對 `1431-1439`),合併不需要取捨。

驗證:

1. `npx vitest run test/panels/render` 全過,`.snap` 的 sha256 與任務 1 相同(基準含單位Ｍ的 7 個固定欄位與 5 種角色包參數欄位)。
2. `grep -c 'type="range"' src/panels/character/*.tsx` 合計 1、`grep -c 'type="radio"' src/panels/character/*.tsx` 合計 1(原本各 2)。
3. `npm run typecheck` 通過。

### 任務 5:八份送出邏輯改用共用骨架(R4;回顧 A4)

新檔 `src/panels/one-at-a-time.ts`(沒有 React、沒有 DOM 型別):

```ts
export interface OneAtATimeSteps {
  /** 告訴頁面「送出中」。 */
  begin(): void;
  /** 送出請求,處理回覆(包含記錄被拒的回覆)。 */
  send(): Promise<void>;
  /** begin 或 send 丟例外或被拒絕時:把結果改成一般的失敗。 */
  failed?(): void;
  /** 告訴頁面結果。上面不管發生什麼都會執行。 */
  end(): void;
}

export interface OneAtATime {
  /** 有請求還沒回來。 */
  readonly busy: boolean;
  /** 沒有請求在路上才執行 steps;否則什麼都不做。永遠不會 reject。 */
  run(channel: string, steps: OneAtATimeSteps): Promise<void>;
}

export function createOneAtATime(
  logError: (message: string, ...details: unknown[]) => void,
): OneAtATime {
  let busy = false;
  return {
    get busy() {
      return busy;
    },
    async run(channel, steps) {
      if (busy) {
        return;
      }
      busy = true;
      try {
        steps.begin();
        await steps.send();
      } catch (thrown) {
        steps.failed?.();
        try {
          logError(`[panels] ${channel} failed`, thrown);
        } catch {
          // 沒有地方可以回報了;結果照樣交給頁面。
        }
      } finally {
        busy = false;
        try {
          steps.end();
        } catch {
          // 頁面收不了結果;這次操作照樣結束。
        }
      }
    },
  };
}
```

八份的改法都一樣:原本 `try` 裡的那幾行原封不動搬進 `begin` 與 `send`,`catch` 裡的 `error ??= …` 搬進 `failed`,`finally` 裡的回報搬進 `end`;錯誤文字、狀態的形狀、記錄的字串、對外的函式簽名都不變。各自保留的差異:

| 位置 | 對外函式 | 保留的差異 |
|---|---|---|
| `display-options.ts:165` `createDisplayChooser` | `choose(option, current)` | 進來先擋 `gate.busy \|\| option.key === current.selected`。**唯一行為有變的一份**,見下 |
| `timing-fields.ts:262` `createTimingSaver` | `save(settings, drafts)` 回傳有沒有套用 | 先看 `gate.busy`,再算 `timingForm(...).patch`,是 `null` 就回 `false`(順序照舊);結果一開始就設成一般的失敗,所以不給 `failed` |
| `pack-import.ts:455` `createPackImportActions` | `choose()`、`confirm(replace)` | 無 |
| `pack-list.ts:352` `createPackListActions` | `toggle(op, settingsRev)` | 多一個 `notice` |
| `pack-list.ts:634` `createPackRowActions` | `press(press)` | 狀態存在變數裡(`report()`);`begin` 裡先設 `state` 再呼叫 `onState`;`call()` 回傳錯誤文字;`end` 依 `stopAsking` 決定要不要收起確認。「移除…」「取消」不送請求,照舊看 `state.sending` |
| `session-rows.ts:507` `createSessionActions` | `toggle`、`releaseAll`、`showAll`、`toggleLock`、`setLockOn` | 狀態存在變數裡;`end` 一律把 `confirming` 設回 `false` |
| `character/save.ts` `createCharacterEditActions` | `save(patch)` 回傳有沒有套用 | 同計時 |
| `character/preview.ts` `createCharacterPreviewActions` | `preview`、`pickState`、`stop` | 無 |

`createPreviewDraftSender`(只送最新一份的那個)不屬於這八份,不動。

`display-options` 的改變(只有在 `onState` 或記錄錯誤的函式自己丟例外時才看得出來;平常的操作完全一樣):

| 情況 | 現在 | 改完 |
|---|---|---|
| 回報「送出中」時頁面丟例外 | `choose` 被拒絕;`saving` 永遠是 `true`,之後所有選擇都被忽略 | `choose` 正常結束;回報一般的失敗;下一次選擇照常送出 |
| 回報結果時頁面丟例外 | `choose` 被拒絕 | `choose` 正常結束 |
| 記錄被拒的回覆時丟例外 | `choose` 被拒絕,`saving` 卡住 | 錯誤文字照樣交給頁面(順便把「先設錯誤文字、再記錄」的順序改得跟其他六份一樣) |

依據:`test/panels/display-options.test.ts:172-313` 沒有任何一條測這三種情況,所以既有測試不用改。

驗證:

1. `npx vitest run test/panels` 全過;`git diff --stat test/panels/display-options.test.ts` 只有新增的行(檔尾新的 `describe`),其餘 6 個既有測試檔沒有 diff。
2. `grep -rn "} finally {" src/panels`:剩 2 處,`one-at-a-time.ts` 的 1 處與 `character/preview.ts` 裡 `createPreviewDraftSender` 的 1 處(現在是 8 處)。
3. `npx vitest run test/panels/render` 全過,sha256 相同。

### 任務 6:相依規則(R6)

`.dependency-cruiser.cjs` 加三條(放在 `react-only-in-panels` 後面):

```js
{
  name: 'panels-logic-no-react',
  comment: '面板的邏輯檔(.ts)不 import React:這樣才能在 Node 底下單元測試(AD-20、AD-25)。hook 與元件寫在 .tsx。',
  severity: 'error',
  from: { path: '^src/panels/.+\\.ts$' },
  to: { path: '^(node_modules/)?(react|react-dom)(/|$)' },
},
{
  name: 'panels-logic-not-to-views',
  comment: '面板的邏輯檔(.ts)不 import 畫面檔(.tsx):.tsx 一定帶著 React,而且方向只能是畫面用邏輯。',
  severity: 'error',
  from: { path: '^src/panels/.+\\.ts$' },
  to: { path: '^src/panels/.+\\.tsx$' },
},
{
  name: 'src-not-to-character-edit-barrel',
  comment: 'src/panels/character-edit.ts 只是給既有測試與 e2e 用的轉出口(回顧 D7);src/ 裡的程式直接 import src/panels/character/ 的檔。',
  severity: 'error',
  from: { path: '^src/' },
  to: { path: '^src/panels/character-edit\\.ts$' },
},
```

(`comment` 實際寫英文,跟檔裡其他規則一致。`\.ts$` 不會比對到 `.tsx`。)

`test/tooling/guard-rules.test.ts`:

- `RULES` 清單加這三個名稱(每個都要在報告裡被點名)。
- 假專案加 5 個檔:`src/panels/logic-to-react.ts`(import `react`、`react-dom/client`)、`src/panels/logic-to-view.ts`(import `./view-target`)、`src/panels/view-target.tsx`、`src/panels/character-edit.ts`、`src/panels/to-barrel.tsx`(import `./character-edit`)。
- 「違反哪條、從哪到哪」的表加 4 列:`panels-logic-no-react` 兩列(到 `node_modules/react/index.js`、`node_modules/react-dom/client.js`)、另兩條各一列。
- **既有測試唯一要改的地方**:假專案裡「面板可以用 React」的例子現在是 `src/panels/uses-react.ts`(370 行),在新規則下它自己就違規了。把這個假檔改名成 `src/panels/uses-react.tsx`,`lets src/panels import react and react-dom` 那一條(586 行)的檔名跟著改。測的事情沒變(面板的畫面檔可以用 React)。

驗證:`npx vitest run test/tooling/guard-rules.test.ts` 全過;`npm run depcruise` 0 違反。

### 任務 7:文件、產生的檔、接線測試的反向檢查、全部檢查(R5、R6、R7)

- `.claude/skills/dev-workflow/references/where-to-look.md:11`:`src/panels/character-edit.ts` 改成 `src/panels/character/`。
- `npm run codemap` 重新產生 `CODEMAP.md`(會多一段 `src/panels/character`)。
- `_bmad-output/implementation-artifacts/deferred-work.md` 檔尾追加(不改既有內容):已處理的 53、161、206、209、251、254、341、347 行與 386 行裡「面板三個送出中狀態機」那一項;新延後一筆:`test/panels/character-edit.test.ts`(2,183 行)還沒跟著拆,拆完之後 `character-edit.ts` 轉出口與 `src-not-to-character-edit-barrel` 規則可以一起拿掉。
- 反向檢查(證明接線測試真的抓得到):用 repo 外的腳本,把 `src/panels/**/*.tsx` 裡每一個事件處理(現在 31 個 `onClick` / `onChange` / `onSubmit`,加上轉手的 `onToggle`、`onPress`、`onDraft`)逐一換成空的,各跑一次 `npx vitest run test/panels/render`,每一個都要有至少一個測試變紅;腳本跑完把檔案還原,最後 `git status --short src` 與檢查前相同。結果(哪一行、被哪個測試抓到)寫進 `report-v1.md`。沒被抓到的:補測試,或寫明為什麼不需要。
- 全部檢查:`npm run typecheck`、`npm run lint`、`npm run depcruise`、`npm run codemap:check`、`npx vitest run`。
- 寫 `report-v1.md`。

`sprint-status.yaml` 的 `epic-5-retro-d7-split-panels`(270-275 行)這一步不動:等使用者 commit、push、`main` 的 CI 全綠後才改成 done,由主對話安排。

驗證:上面五個指令全部通過;`npx vitest run` 的通過數是 6,788 加上新增的測試數、略過 2 個、失敗 0 個。

## 對照表

| 規格編號 | 對應任務 |
|---|---|
| R1 `App.tsx` 只留外框 | 3、4 |
| R2 `character-edit.ts` 依工作拆開 | 2 |
| R3 畫面與行為不變 | 1(基準)、2、3、4、5(每步都比基準);e2e 與看成品在交付前 |
| R4 八份送出邏輯共用骨架 | 5 |
| R5 面板渲染測試 | 1、7(反向檢查) |
| R6 相依規則、`CODEMAP.md`、`where-to-look.md` | 6、7 |
| R7 全部檢查通過 | 7 |

| 任務 | 對應規格 |
|---|---|
| 1 | R3、R5、R7 |
| 2 | R2、R3 |
| 3 | R1、R3 |
| 4 | R1、R3 |
| 5 | R4 |
| 6 | R6 |
| 7 | R5、R6、R7 |

| 規格「影響檔案清單」標「改」的檔 | 任務 |
|---|---|
| `src/panels/App.tsx` | 2(import)、3、4 |
| `src/panels/character-edit.ts` | 2 |
| `src/panels/display-options.ts`、`timing-fields.ts`、`pack-import.ts`、`pack-list.ts`、`session-rows.ts` | 5 |
| `src/panels/hash-page.ts:12` | 2 |
| `.dependency-cruiser.cjs`、`test/tooling/guard-rules.test.ts` | 6 |
| `vitest.config.mts`、`tsconfig.node.json`、`tsconfig.web.json`、`package.json`、`package-lock.json` | 1 |
| `.claude/skills/dev-workflow/references/where-to-look.md:11` | 7 |
| `test/e2e/crash.spec.ts`、`test/e2e/character-edit.spec.ts` 的註解 | 3 |
| `CODEMAP.md`、`deferred-work.md` | 7 |
| `sprint-status.yaml:270-275` | 交付後(CI 全綠) |

規格沒列、這份計畫多出來的檔:`test/panels/display-options.test.ts`(任務 5 在檔尾加新的測試,既有的不改)、`test/panels/one-at-a-time.test.ts`(新)、`test/panels/render/` 整個資料夾(新)。

| 同時發生的情況(規格) | 怎麼維持 | 哪個測試看得到 |
|---|---|---|
| 同一組控制項一次只送一個請求,送出中整組停用;回覆不直接改畫面 | 任務 5 的骨架保留 `busy` 的判斷;頁面照舊用 `state.saving` / `state.sending` 停用控制項;勾選框與選項仍只跟 StageView | 既有 7 個邏輯測試檔;T3 ~ T6 每組的「回覆前停用」;T5 的「回覆後沒有新的 StageView 就不變」 |
| 角色編輯有未儲存修改時,換頁或換角色先問 | 草稿仍放在 `App`,`panelNavigation` 本體不動 | T6 的 C5 |
| 預覽中草稿在每次重畫後送給 main,離開編輯頁送 `null` | `App` 那個沒有相依陣列的 effect 原樣留在 `App.tsx` | T6 的 C7 |
| 表單與預覽列用角色當 `key` | `CharacterEdit.tsx` 的兩個 `key` 照搬 | T6 的 C8 |

## 風險

| 風險 | 怎麼發現 | 怎麼處理 |
|---|---|---|
| 搬家時漏了一行或接錯一個按鈕 | 基準不同、接線測試變紅、既有 6,788 個測試、e2e | 修到相同為止;基準不准更新 |
| 共用控制項把輸入欄位拆掉重建(拖滑桿會斷) | 元件一律宣告在模組最外層;e2e 的 `character-edit.spec.ts` 會真的拖滑桿;看成品 | — |
| happy-dom 跟真的瀏覽器不一樣 | 它驗不到版面、樣式、焦點;這些仍由 e2e 與看成品負責 | — |
| 另一個 session 也改了 `App.tsx` 或 `package.json` | 交付前把 `main` 合進來時出現衝突 | `App` 函式那段我沒有改字,衝突只會在 import 區;`package.json` 我只加一行 |

## 已知限制

- 基準錄的是「拆之前的程式畫出來的樣子」,所以拆之前就有的畫面問題會原樣留下。這次本來就不改畫面。
- 各頁元件裡「沒有 preload 就停用控制項」的分支,從 `App` 走不到(沒有 preload 就沒有 StageView,頁面只會顯示「讀取中…」),渲染測試不涵蓋;這些分支原樣搬家。
- 渲染測試不包 `StrictMode`,開發模式下 effect 跑兩次的情況沒有涵蓋。
- `character-edit.ts` 轉出口會留到 `test/panels/character-edit.test.ts` 另外拆掉為止(記進延後清單)。
- 每頁重複的「`useState` + `useMemo` 建立操作」那幾行這次不整理:回顧沒有要求,而且每頁給的 API 不同。

## 測試計畫

既有測試先找過:`test/panels/` 的 7 個檔只測不含 React 的邏輯,沒有任何測試 import `App.tsx`;渲染測試沒有可以擴充的既有檔,所以新開 `test/panels/render/`。`review-patterns.md` 裡跟面板有關的是 RP-14(只有 `App.tsx` 的接線做的事沒有測試會漏),T2 ~ T6 就是在補這個。

測試資料的名稱(`SETTINGS_VIEW` 等)見任務 1。

| 編號 | 規格編號 | 種類 | 情況 | 步驟或指令 | 預期結果 |
|---|---|---|---|---|---|
| T1 | R3、R5 | 自動 | 基準,共 13 份:舞台設定(`SETTINGS_VIEW`);管理 session 三份(`SESSIONS_VIEW` 並由網址指名一列、`SESSIONS_LOCK_ON_VIEW`、`EMPTY_VIEW`);角色包三份(`PACKS_VIEW`、`PACKS_REFUSED_VIEW`、`EMPTY_VIEW`);角色編輯四份(`CHARACTER_VIEW`、`CHARACTER_PREVIEWING_VIEW`、網址指名不存在的角色、`EMPTY_VIEW`);StageView 還沒到(四頁都是「讀取中…」);沒有 preload | `npx vitest run test/panels/render/pages.test.tsx` | 拆之前產生基準;任務 2 ~ 5 之後不更新基準也全過,`.snap` 的 sha256 前後相同 |
| T2 | R5 | 自動 | 外框:(F1)目前頁的導覽連結有 `aria-current="page"`,改網址片段後 `main` 的 `data-page` 與 `h1` 跟著換;(F2)版本取得成功顯示「版本 x」,被拒顯示「錯誤：無法取得版本（代碼：訊息）」並有 `is-error`;(F3)掛上時訂閱 StageView 1 次、卸載時退訂 1 次,StageView 回報取不到時狀態列顯示錯誤、頁面保留上一份;(F4)沒有 preload 時狀態列兩行都是錯誤(`is-error`),文字是「錯誤：window.awp 不存在，preload 沒有載入」,頁面停在「讀取中…」 | `npx vitest run test/panels/render/frame.test.tsx` | 4 條全過 |
| T3 | R5 | 自動 | 舞台設定:(S1)選另一個螢幕 → `settings.patch` 收到 `{ baseRev: 7, ops: [{ op: 'set', field: 'canvasDisplayId', value: 2 }] }`,回覆前整組停用,選中的仍是原本那個;(S2)被拒 → `.setting-error`(`role="alert"`)顯示錯誤文字;套用但沒存到 → `.setting-status.is-warning`(`role="status"`);(S3)計時改一欄 → 「儲存」可按 → 送出一個 patch,回覆前欄位與「儲存」停用,成功後顯示「已儲存」且欄位回到 StageView 的值;(S4)計時被拒 → `role="alert"`,輸入的值還在;輸入不合法 → 欄位有 `aria-invalid="true"` 與錯誤文字,「儲存」停用 | `npx vitest run test/panels/render/stage-settings.test.tsx` | 4 條全過 |
| T4 | R5 | 自動 | 管理 session:(M1)一列的「釋放」→ `pool.setReleased(該列的 key, true)`,回覆前按鈕停用,被拒 → 錯誤區;(M2)一列的鎖定勾選 → `pool.setLocked(key, true)`;(M3)「全部釋放」→ 出現確認 → 確認裡的「全部釋放」→ `pool.setReleasedMany(顯示中的 key, true)`;「取消」→ 確認消失,沒有送出;(M4)「全部顯示」→ `setReleasedMany(已釋放的 key, false)`;「鎖定展示」開關 → `pool.setLockOn(true)`;(M5)網址指名的那一列有 `is-selected` 與 `aria-current="true"`,`scrollIntoView` 被呼叫 1 次,StageView 再推一份不會再捲 | `npx vitest run test/panels/render/sessions.test.tsx` | 5 條全過 |
| T5 | R5 | 自動 | 角色包:(P1)「上場」→ `settings.patch` 的 `baseRev` 是 StageView 的 settings rev,回覆前所有勾選框停用,回覆後沒有新的 StageView 時勾選框不變;(P2)角色的「加入池子」→ 送出對應的 op;(P3)「匯出…」→ `packs.export(包的 id)`;「移除…」→ 那一列出現確認 →「移除」→ `packs.remove(包的 id)`;「取消」→ 沒有送出;(P4)「匯入角色包…」→ `packs.choose()`;確認區的「取代」→ `packs.confirm(true)`、「取消」→ `packs.confirm(false)`;被拒 → 錯誤區 | `npx vitest run test/panels/render/packs.test.tsx` | 4 條全過 |
| T6 | R5 | 自動 | 角色編輯:(C1)選角色下拉 → 網址片段變成那個角色的;(C2)拉「大小」→ 來源列出現「（未儲存）」、「儲存」可按 →「儲存」→ `settings.patch` 送出一個 `setFixed`;套用且 StageView 帶回新值後顯示「已儲存」、來源列的「（未儲存）」消失;(C3)勾選、九宮格、單選各改一個 → 送出的 ops 逐一相符;「還原預設」→ 該欄送 `value: null`;「放棄修改」→ 欄位回到原值、「儲存」停用;(C4)角色包參數的勾選、滑桿、下拉、素材單選各改一個 → 同一個 patch 裡有 4 個對應的 `setParam`;(C5)有未儲存修改時換頁 → 仍在編輯頁、出現「放棄 / 留下」、其餘控制項停用;「留下」→ 網址片段改回這個角色;「放棄」→ 換到要去的頁;(C6)「在畫面上預覽」→ `demo.pickCharacter(key)`;預覽中改狀態 → `demo.pickState(狀態代碼)`;「結束預覽」→ `demo.stop()`;被拒 → 錯誤區;(C7)預覽中改欄位 → `demo.setDraft` 收到含那個 op 的草稿;按「放棄修改」→ `demo.setDraft(null)`;(C8)換角色後,上一個角色的儲存結果與預覽錯誤不在畫面上 | `npx vitest run test/panels/render/character-edit.test.tsx` | 8 條全過 |
| T7 | R5 | 自動(一次性) | 反向檢查:每個事件處理逐一換成空的(任務 7) | repo 外的腳本,每個改動跑一次 `npx vitest run test/panels/render` | 每個改動都有至少一個測試變紅;對照結果寫進報告 |
| T8 | R4 | 自動 | 共用骨架:請求還沒回來時第二次 `run` 什麼都不做;`begin`、`send`、`end` 各自丟例外時都不 reject,下一次 `run` 照常執行;丟例外時 `failed` 被呼叫 1 次,記錄的字串是 `[panels] <通道> failed` | `npx vitest run test/panels/one-at-a-time.test.ts` | 全過 |
| T9 | R4 | 自動 | `display-options` 新的三種情況:回報「送出中」時頁面丟例外;回報結果時頁面丟例外;記錄被拒的回覆時丟例外 | `npx vitest run test/panels/display-options.test.ts` | `choose` 都不 reject;下一次選擇照常送出;第三種情況頁面收到的是那次被拒的錯誤文字 |
| T10 | R3、R4 | 自動 | 既有測試不改:只有 `display-options.test.ts` 檔尾新增、`guard-rules.test.ts` 任務 6 寫明的改動、兩個 e2e 檔的 5 處註解 | `npx vitest run`;`git diff --stat test` | 6,788 個原有測試全過;`test/` 底下有 diff 的既有檔只有這四個,其中兩個 e2e 檔的 diff 全是註解 |
| T11 | R2 | 自動(一次性) | `character-edit.ts` 對外的名稱 | repo 外的腳本比對拆之前與拆之後 | 都是 91 個,集合相同 |
| T12 | R6 | 自動 | 三條新規則各自擋得住;面板的 `.tsx` 仍可用 React | `npx vitest run test/tooling/guard-rules.test.ts`;`npm run depcruise` | 全過;0 違反 |
| T13 | R1、R2 | 自動 | 檔案大小 | `wc -l src/panels/*.ts src/panels/*.tsx src/panels/character/*` | `App.tsx` 250 行以內;新檔每個 500 行以內 |
| T14 | R7 | 自動 | 全部檢查 | `npm run typecheck`、`npm run lint`、`npm run depcruise`、`npm run codemap:check`、`npx vitest run` | 全部通過 |
| T15 | R3 | 自動(使用者跑) | 真的 app:角色編輯、角色包清單與移除、匯入與取代、失敗提示 | `npm run e2e`(會跳出桌寵與面板,跑完前不要碰;`npm start` 開著時不能跑) | 終端機最後出現 `57 passed` |
| T16 | R3 | 看成品 | 四個頁面的樣子與反應跟平常一樣 | 1. 關掉平常的桌寵,在這個 worktree 跑 `npm start`,從系統匣開面板 2. 四頁各做一件事:舞台設定選另一個螢幕再選回來;管理 session 對一列按「釋放」再按「改回顯示」;角色包把一個「上場」取消再勾回來;角色編輯拉「大小」後按「儲存」 3. 在角色編輯再拉一次「大小」不要存,直接點左邊的「角色包」 | 每頁的版面與文字跟平常一樣;第 2 步每個動作都有反應(選項會換、列會變淡再恢復、勾選會變、出現「已儲存」);第 3 步出現「有未儲存的修改，要放棄嗎？」,按「留下」留在原頁,按「放棄」才換頁 |

T15、T16 需要使用者;其餘我自己跑。開發中只跑相關的測試檔與 `npm run typecheck`,全套測試等看過成品後跑一次。
