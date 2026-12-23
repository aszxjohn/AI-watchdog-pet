# 角色包 API v1.0：作者文件

這份文件寫給角色包作者，說明 `.awpet` 怎麼組、`manifest.json` 怎麼寫、包程式怎麼跟舞台溝通，以及包程式裡不能用的東西。

整件事的運作方式：

- 角色包是一個 zip（`.awpet`），裡面有 `manifest.json`、一支入口程式和圖片素材。
- 舞台讀 manifest 決定有哪些角色、各自的參數、碰撞框與名牌位置。
- 入口程式跑在隔離的沙盒裡（iframe → Worker → SES Compartment），能用的只有舞台給的 `stage`。
- 舞台每個 tick（預設每秒 30 次）送一則 `frame` 給包。包回傳這一格每隻角色要畫什麼（繪圖指令），由舞台負責真正畫出來。
- 包看不到檔案、網路、對話內容、別的包，也看不到牆上時間。

契約的權威來源是 `src/shared/pack-api/`（zod schema）。本文件的欄位名、範圍與預設值都照它寫；兩者不一致時以程式為準，並請回報。

範例包：`test/packs/contract-pack/`，是解開的 `.awpet`（裡面是 `contract-pack/` 資料夾），用來驗收 API v1.0。下文的範例都取自它。

## 1. `.awpet` 的結構

`.awpet` 是 zip，根目錄只有一個資料夾，名稱就是包 id（manifest 的 `id`）：

```text
contract-pack.awpet
└── contract-pack/
    ├── manifest.json
    ├── entry.js
    └── img/
        ├── probe-one-plain.png
        ├── probe-one-dots.png
        ├── probe-two-sheet.json
        ├── probe-two-sheet.png
        └── spark.png
```

根目錄除了這個資料夾，不能有別的東西。macOS Finder 的「壓縮」會在 zip 裡多放一個 `__MACOSX/` 資料夾，就違反這條規則。可以改用命令列，在包資料夾的上一層執行：

```sh
zip -r -X contract-pack.awpet contract-pack -x '*.DS_Store'
```

匯入時，以下情況整包會被拒絕，並顯示原因：

- zip 裡任何一個檔案或資料夾的名稱不符合 2.3 的路徑寫法（所以只能用 ASCII 的 `A-Z`、`a-z`、`0-9`、`.`、`_`、`-`，不能有 `..`、空的段、開頭的 `/`、磁碟代號、`\`、空白、非 ASCII 字元或 Windows 裝置名稱），名稱超過 255 字元，或超過 32 段。說明檔、授權檔這類 manifest 沒用到的檔案也一樣。
- 捷徑檔（symlink、`.lnk`）。
- 兩個路徑只差大小寫（例如 `img/A.png` 與 `img/a.png`），或檔案與資料夾同名。macOS 與 Windows 預設不分大小寫，它們會變成同一個檔。
- 根目錄不只一個資料夾，或資料夾名稱與 manifest 的 `id` 不同。
- 超過上限：
  - zip 裡的項目數 1024（資料夾也算，在讀任何項目之前先判斷）；
  - 解壓總大小 64 MiB（舞台邊解邊算，檔案實際比宣告的大也算超過）；
  - 檔案數 512（資料夾不算）；
  - 每張宣告的圖寬、高各 4096 像素；
  - 所有宣告的圖加起來 6400 萬像素（寬 × 高）。
- 宣告的圖（`image` 素材與 spritesheet 的圖）不是 PNG（以檔頭判斷），或檔名不是以 `.png` 結尾（小寫）。v1.0 只收 PNG。
- 缺 `manifest.json`、它不是 JSON，或不符 schema。
- `entry`、`assets` 的路徑或 spritesheet 的 `meta.image` 在包裡找不到（大小寫也要一致）。
- 入口無法解析（見第 6 節）。
- `apiVersion` 與舞台不相容（見第 9 節）。

出處：根目錄只放一個 `<packId>/`、匯入的拒絕條件見 `_bmad-output/implementation-artifacts/epic-3-context.md`「Technical Decisions」的 `.awpet` 與 manifest、「Requirements & Constraints」的匯入；上限的數值與只收 PNG 是 2026-11-16 定案（`_bmad-output/implementation-artifacts/spec-3-2-pack-import-core.md`）。

## 2. manifest.json

所有物件都不接受多出來的欄位。所有數字都必須是有限值。

選填欄位不用時，**整個 key 都不要寫**。寫成 `null`，整份 manifest 會被拒絕：

```jsonc
// 錯（角色的片段）：fallback 是 null，整份 manifest 被拒絕
{ "id": "probe-one", "states": ["waiting"], "fallback": null }
// 對：不需要 fallback 就不寫這個 key
{ "id": "probe-one", "states": ["waiting"] }
```

### 2.1 頂層欄位

| 欄位 | 型別 | 規則 |
|---|---|---|
| `id` | 字串 | 包 id，見 2.2 |
| `name` | 字串 | 顯示名稱。1～64 字元（UTF-16 單位），不能全是空白 |
| `version` | 字串 | `MAJOR.MINOR.PATCH`，只有數字、沒有前導零，不含 prerelease 或 build 段，最多 32 字元。例如 `1.0.0`。它會成為安裝資料夾的名稱 |
| `apiVersion` | 字串 | 包照哪一版 API 寫的：`<major>.<minor>`，各 1～3 位數字。舞台目前實作 `1.1`，`1.0` 與 `1.1` 都接受；1.1 的訊息與欄位只送給宣告 `1.1` 的包（第 9 節） |
| `entry` | 字串 | 入口程式的路徑，照 2.3 的寫法，結尾是 `.js` |
| `assets` | 物件 | 素材 key → `{ "kind": "image" \| "spritesheet", "path": 路徑 }`。key 是 id 格式（2.2），`path` 照 2.3 的寫法 |
| `characters` | 陣列 | 1～64 個角色，角色 id 不能重複，見第 3 節 |
| `projectiles` | 物件（選填） | `stage.fire` 能丟的飛行物件（8.2）：飛行物件 id → `assets` 裡的 key，或 `{ "asset": key, "speed": 數字, "range": 數字 }`。`speed`（選填）是每秒飛幾個基準像素，50～3000，沒寫是 600；`range`（選填）是最遠飛幾個基準像素，50～8000，沒寫是 2000 |

`assets` 的兩種素材：

- `image`：單張圖。
- `spritesheet`：PixiJS 格式的 spritesheet JSON。它的 `meta.image` 是相對於這個 JSON 的路徑，圖檔本身不用列進 `assets`。以下任一情況，匯入時拒絕（spritesheet 不合格）：
  - `path` 不是以 `.json` 結尾（小寫）；
  - 內容不是 JSON 物件，或沒有 `frames` 物件；
  - `meta.image` 不是字串，或它本身不符合 2.3 的寫法（不能以 `/` 開頭，不能有空的段、`.`、`..`：舞台不替你化簡路徑）；
  - `meta` 裡有 `related_multi_packs`（PixiJS 會去載入連結的其他 sheet，v1.0 不支援）。

  `meta.image` 相對於 JSON 算出來的檔案必須在包裡，而且是 PNG。

```json
{
  "frames": {
    "eyes-open": { "frame": { "x": 0, "y": 0, "w": 2, "h": 2 } },
    "eyes-shut": { "frame": { "x": 2, "y": 0, "w": 2, "h": 2 } }
  },
  "meta": {
    "image": "probe-two-sheet.png",
    "size": { "w": 4, "h": 2 },
    "scale": 1
  }
}
```

### 2.2 id 格式

包 id、角色 id、參數 key、素材 key、飛行物件 id（`projectiles` 的 key）、`choice` 選項值都用同一種格式：`^[a-z0-9][a-z0-9-]{1,63}$`（粒子 preset 只能用 8.1 的清單）。

- 只有小寫字母、數字與 `-`，2～64 字元，不能以 `-` 開頭。
- 因此不會以 `_` 開頭（`pack://_stage/` 是舞台保留的主機名）。

包 id 另有三條限制，因為它會成為 `pack://<packId>/` 的主機名，也會成為資料夾名稱：

- 不能全是數字（例如 `2048`）。
- 不能以 `0x` 開頭。
- 不能是 Windows 的裝置名稱：`con`、`prn`、`aux`、`nul`、`com0`～`com9`、`lpt0`～`lpt9`。

角色 id 是跨版本的穩定身分。改了角色 id，舞台會當作舊角色消失、多了一個新角色。

### 2.3 路徑的寫法

`entry` 與 `assets` 的 `path` 都是相對於包資料夾的路徑，而且只有一種寫法，這樣才會和 `pack://` URL 一致：

- 用 `/` 分隔，不能以 `/` 開頭，不能有連續的 `//`。
- 每一段只能用 `A-Z`、`a-z`、`0-9`、`.`、`_`、`-`，不能是空的，也不能以 `.` 結尾（所以沒有 `.`、`..`）。
- 因此不能有 `\`、磁碟代號、`%`、`#`、`?`、空白或控制字元。
- 每一段在第一個 `.` 之前的部分不能是 Windows 的裝置名稱（2.2 的清單，不分大小寫），例如 `con.png`、`img/NUL.js`、`aux/a.png`。
- manifest 裡的路徑（`entry` 與 `assets` 的 `path`）不能只差大小寫，例如同時有 `img/A.png` 與 `img/a.png`。同一個路徑寫兩次（兩個素材 key 用同一張圖）可以。

| 可以 | 不行 |
|---|---|
| `entry.js`、`img/probe-one-plain.png`、`dist/v2/main.js`、`img/com10.png` | `/entry.js`、`./entry.js`、`img//a.png`、`img\a.png`、`../a.png`、`a.`、`my file.png`、`con.png`、`img/Lpt0.json` |

## 3. 角色

| 欄位 | 型別 | 規則 |
|---|---|---|
| `id` | 字串 | id 格式（2.2）。包內不重複，跨版本保持不變 |
| `name` | 字串 | 1～64 字元，不能全是空白 |
| `height` | 數字 | 角色身高，單位是基準像素，1～1000。推薦 110，見 5.2 |
| `params` | 陣列 | 參數宣告，可以是空陣列，見第 4 節 |
| `states` | 陣列 | 包自己會畫的狀態，至少 1 個、不重複 |
| `fallback` | 物件（選填） | 缺少的狀態要改送哪個狀態，見 3.2 |
| `hitbox` | 方框 | 滑鼠命中範圍，也是角色之間的碰撞範圍、被飛行物件打中的範圍，見 3.3 |
| `bounds` | 方框 | 繪圖範圍，超出的部分會被裁掉 |
| `near` | 陣列（選填） | 靠近範圍：1～8 個方框，見 3.3 |
| `anchor` | 點 | 名牌與狀態標記的位置 |
| `defaults` | 物件（選填） | 固定參數的包預設值，只能有 `scale` 與 `wander`，見 5.1 |
| `advancedBitmap` | 布林（選填） | 是否可以用 `bitmap` 指令與 `stage.canvas` |
| `moves` | 物件（選填） | 招式：招式 key → 段落清單，最多 16 個，見 3.4 |
| `stateMoves` | 物件（選填） | 依狀態自動循環的招式：狀態碼 → 招式 key，見 3.4 |

### 3.1 八種狀態

狀態碼都是英文代碼，中文名稱只在畫面上出現：

| 代碼 | 畫面上的名稱 |
|---|---|
| `waiting` | 等你回覆 |
| `thinking` | 思考中 |
| `working` | 工作中 |
| `approval` | 要你批准 |
| `decision` | 要你決定 |
| `done` | 做完了 |
| `idle` | 休息中 |
| `error` | 出錯了 |

### 3.2 `fallback` 與佔位

不必 8 種狀態都畫。舞台送狀態給包之前，會照 manifest 對應：

1. 角色的 `states` 有這個狀態：照原樣送。
2. 沒有，但 `fallback` 有這個狀態：改送 `fallback` 指定的狀態。
3. 兩者都沒有：照原樣送，但舞台畫內建的佔位，並忽略這隻角色的 `draw`，直到狀態變回第 1、2 種情況。

這個對應只用在 `init`（己方 actor）、`spawn` 與 `frame` 的 `actors[]`；`state-broadcast` 事件（1.1，第 7 節）送的是真正的狀態。

`fallback` 的格式是 `{ "缺的狀態": "已實作的狀態" }`：

- 鍵必須**不在** `states` 裡。
- 值必須**在** `states` 裡。

範例包的 `probe-one`：

```json
"states": ["waiting", "thinking", "working"],
"fallback": { "done": "waiting", "idle": "waiting" }
```

- `done`、`idle` 時，包收到的是 `waiting`。
- `approval`、`decision`、`error` 時，舞台畫佔位，包收到的是原本的狀態（例如 `approval`）。

**佔位（定案）：**

- **`init`、`spawn`、`frame` 都送原狀態：** 佔位期間 `frame` 照常送；這三種訊息裡這隻 actor 的 `state` 都是原本的狀態，不是 `fallback` 對應的狀態。所以包會收到不在 `states` 裡的狀態碼，必須能處理它。包知道真實狀態，可以自己收尾（例如重設這隻 actor 的動畫）；它回的 `draw` 反正不會畫。
- **`draw` 照樣檢查：** 佔位期間包回的 `draw` 雖然不畫，仍照 8.1 檢查、計入上限；違規時整則 `draw` 一樣丟棄。建議佔位期間對這隻 actor 回空陣列。
- **外觀：** 半透明灰色的簡單人形剪影（圓頭加圓角身體），填滿角色的 `hitbox`，約 2 秒一次透明度起伏。每種狀態都是同一個樣子，狀態看舞台畫的狀態標記；固定參數 `badges` 關閉時不畫標記，各狀態的佔位就完全一樣。佔位是舞台內建的，不載入任何素材。
- **位置：** 跟包畫的圖一樣，畫在角色當下的位置，乘上「大小」，超出 `bounds` 的部分裁掉，和其他角色一起依 y 排前後（使用者正捏著的角色畫在所有角色之上）。
- **滑鼠：** 佔位看得到就接得到滑鼠，範圍是 `hitbox` 乘上「大小」。
- **不等沙盒：** 角色的 manifest 載入後就畫佔位，不用等包的沙盒準備好或回第一則 `draw`；manifest 載入前什麼都不畫。
- **忽略 `draw` 只看目前狀態：** 對應不到時，這隻 actor 的 `sprite`、`bitmap`、粒子都不畫。之前顯示的 `bitmap` 不再顯示，發射器與粒子立刻移除（同 8.1）。狀態一變回第 1、2 種情況，佔位就消失，改畫包最新的 `draw`；跟一般的狀態切換一樣，可能晚一格。
- **空的 `draw` 不觸發佔位：** 狀態對應得到時，給空陣列代表這格不畫，`draw` 漏掉這隻 actor 或還沒有 `draw` 也是不畫，都**不會**出現佔位，也不接滑鼠（見 8.1）。

### 3.3 座標、`hitbox`、`bounds`、`near`、`anchor`

所有座標都是角色的**本地座標**：

- 原點在角色腳底的中心。
- 單位是基準像素（還沒乘上固定參數「大小」）。
- y 向下，所以腳底以上是負的 y。

舞台在外面依序套上：角色在世界中的位置（遊走與招式，見 5.1、3.4）、「大小」、角色之間的前後（依 y 排序，使用者正捏著的角色畫在所有角色之上）；宣告 1.0 的包的角色面向右時，再以原點為軸左右鏡像（第 9 節）。

方框是 `{ "x", "y", "width", "height" }`，`width`、`height` 必須大於 0；點是 `{ "x", "y" }`。

- `hitbox`：滑鼠命中與穿透只看它（乘上「大小」），畫了什麼不影響；角色之間的碰撞與靠近（第 7 節的 `proximity`）、有沒有被飛行物件打中（第 7 節的 `hit`）也只看它。它必須整個在 `bounds` 裡面，邊可以重疊。
- `bounds`：繪圖範圍，超出的內容會被裁掉。它跟著角色走，是近身的繪圖框，不是活動範圍：不要把身體畫偏來表現移動；衝刺這類位移在 v1.1 用招式交給舞台執行（3.4）。
- `near`（選填）：靠近範圍，角色用它注意到別的角色走近（第 7 節的 `proximity` 事件，`kind` 是 `near`），`stage.interact` 的擊掌這類動作也用它判斷對方夠不夠近（8.2）。
  - **多個框算一個範圍：** 1～8 個方框，別的角色的 `hitbox` 跟其中任一個框重疊（邊碰到邊不算），就算在範圍裡；從一個框移到相鄰的另一個框、中間沒離開，不算進出。用多個框是為了貼近不規則的形狀（像遊戲的命中框），舞台不支援不規則的輪廓。
  - **座標：** 跟其他欄位一樣是本地座標，乘上「大小」、跟著角色走。不限在 `bounds` 裡面，可以伸到身體外面；它不影響繪圖，也不接滑鼠。
  - **面向：** 請照角色**面向左**來寫。角色面向右時，舞台以原點為軸把 `near` 左右翻轉（x 變成 −x），不論包宣告 1.0 或 1.1。
  - **沒寫：** 別的角色永遠不會「靠近」這個角色（沒有以它為 `actorId` 的 `near` 事件），碰撞（`touch`）照常。
  - **不自動包含身體：** 範圍只有你寫的框，不會自動加上自己的 `hitbox`。別的角色從框沒蓋到的地方（例如背後）碰到時，會有 `touch` 卻沒有 `near`；要涵蓋身體，就自己加一個蓋住 `hitbox` 的框。
  - 宣告 1.0 的包也可以寫：它收不到 `proximity`，但它的範圍照樣算，別包會收到「誰進了它的範圍」。
  - **較早版本的舞台：** 還不認得 `near` 的舞台會把帶 `near` 的 manifest 當成格式錯誤，拒絕匯入，不論宣告 1.0 或 1.1（只支援 1.0 的舞台遇到宣告 1.1 的包，會先因版本不符而拒絕）。
- `anchor`：舞台在這裡畫名牌與狀態標記。包不畫名牌。
  - **位置：** 名牌的底部中央對齊 `anchor`（乘上「大小」，跟著角色當下的位置走）。名牌不受 `bounds` 裁切，畫在所有角色之上，不接滑鼠。`anchor` 通常放在頭頂上方一點，名牌就不會蓋住臉。
  - **大小：** 名牌高 34 DIP、最寬 152 DIP，不隨「大小」縮放。
  - **離開 `anchor` 正上方的兩種情況：** 名牌會超出畫布時，整張移回畫布內（左右夾在畫布內，上緣不高於畫布頂端）；跟先擺好的名牌相交時，往上錯開一層（名牌高度加一點間距），直到不相交。錯開到畫布頂端時就停在頂端，名牌整張留在畫布內，即使因此跟別的名牌重疊。
  - **外觀：** 深色半透明的圓角名牌，兩行：第一行是狀態圓點與狀態名稱（3.1 的名稱，用狀態色），第二行是 session 的名稱（沒有名稱時用 session 的原生 id，太長時截斷加「…」）。推測出來的狀態圓點是空心的，狀態名稱後面加「？」。
  - **不隨包的 `draw`：** 名牌與標記由舞台照 session 目前的名稱與狀態畫，名稱或狀態一變，下一個畫面就換。佔位時、`draw` 給這隻 actor 空陣列時照樣畫；`draw` 漏掉這隻 actor 或還沒有 `draw` 時，角色不畫，名牌也不畫。
  - 固定參數 `badges` 關閉時不畫（5.1）。

範例：

```json
"hitbox": { "x": -30, "y": -110, "width": 60, "height": 110 },
"bounds": { "x": -40, "y": -130, "width": 80, "height": 130 },
"anchor": { "x": 0, "y": -124 }
```

`near` 的範例：往前（角色面向左，所以是左邊）伸出去的互動範圍，第二個框高過 `bounds` 的上緣：

```json
"near": [
  { "x": -140, "y": -100, "width": 100, "height": 100 },
  { "x": -40, "y": -130, "width": 80, "height": 30 }
]
```

### 3.4 招式 `moves`（1.1）

角色要衝刺、變速、停頓時，不要把身體畫偏，改在角色宣告招式，再用 `stage.move`（8.2）叫舞台照段落移動角色：包決定節奏，位置歸舞台。角色在世界中的位置真的移動，所以 `hitbox`、名牌、`bounds`、`stage.fire` 的 `from` 都跟著走。

```json
"moves": {
  "dash": [
    { "type": "hold", "duration": 0.3 },
    { "type": "line", "dx": 160, "duration": 0.6, "easing": "in-out" },
    { "type": "hold", "duration": 0.3 }
  ]
}
```

- **招式：** key 是 id 格式（2.2），一個角色最多 16 個；每個招式 1～32 段，照順序跑一次。
- **段落兩種：**
  - `{ "type": "hold", "duration" }`：在原地停 `duration` 秒。
  - `{ "type": "line", "dx", "dy", "duration", "easing" }`：在 `duration` 秒內直線移動。`dx` 朝角色面向為正（負的是倒退，面向不變）；`dy` 往下為正，選填，沒寫是 0；單位是基準像素，乘上「大小」。`easing` 選填：`linear`（等速，預設）、`in`（加速）、`out`（減速）、`in-out`（先加速再減速），後三種是二次曲線，終點都一樣。
- **上限：** 每段 `duration` 0.1～30 秒；一段 `line` 的距離（`dx`、`dy` 合起來的直線距離）最多 1500，平均速度（距離 ÷ `duration`）最多每秒 2000，都以基準像素計。超出上限或欄位不對時拒絕匯入，匯入頁會指出是哪個招式的哪一段（招式太多時指出那個角色的 `moves`）。
- **方向：** 招式開始時，以角色當下的面向為「前」。`stage.move` 之後、招式在下一個 tick 開始之前呼叫的 `stage.face` 照常轉向，轉過去的方向就是這個招式的「前」；招式開始跑之後 `stage.face` 才沒有效果。每段 `line` 開始時，舞台只看這一段的終點：會水平超出遊走範圍（5.1）時，這一段與之後各段左右翻轉，角色也改面向另一邊（下一則 `frame` 的 `motion.facing` 就是新方向）；翻了也超出，就往空間大的那邊跑。不會預先檢查整個招式，之後某段又出界，就在那段再翻。
- **撞到邊：** 方向決定後終點仍超出範圍（包括垂直超出），角色照原速度跑到邊上停住，直到這段的時間結束；`step`、`progress` 照時間走（第 7 節）。停在邊上的這段時間，這段 `line` 的 `motion.moving` 仍是 `true`。
- 宣告 1.0 的包也可以寫 `moves`、呼叫 `stage.move`，只是收不到 `motion`，看不到招式跑到哪。
- **較早版本的舞台：** 還不認得 `moves` 的舞台會把帶 `moves` 的 manifest 當成格式錯誤，拒絕匯入；認得 `moves` 但還不認得 `stateMoves` 的舞台，遇到帶 `stateMoves` 的 manifest 也一樣拒絕匯入。

**依狀態自動循環 `stateMoves`（1.1）：** 角色在某個狀態期間要一直重複同一個招式（例如工作中來回衝刺）時，不用每圈自己呼叫 `stage.move`，改在角色宣告 `stateMoves`，舞台會在那個狀態期間自動一圈接一圈地跑。

```json
"stateMoves": { "working": "dash" }
```

- **寫法：** 鍵是 `states` 裡的狀態碼（3.1），值是這個角色 `moves` 裡的招式 key。鍵不在 `states`、或值不是 `moves` 的 key，都拒絕匯入：鍵是八個狀態碼之一但不在 `states`，或值不是 `moves` 的 key 時，匯入頁會指出是 `stateMoves` 的哪一個鍵；鍵根本不是八個狀態碼之一時，只指出 `stateMoves` 這個欄位。沒寫的狀態不跑。
- **看哪個狀態：** 看送給包的狀態，也就是經過 `fallback`（3.2）、跟 `frame` 的 `actors[].state` 一樣的那個。例如 `"fallback": { "done": "waiting" }` 加上 `"stateMoves": { "waiting": "dash" }`，角色做完時也會跑 `dash`。實際狀態變了、但對應後送出的狀態沒變，招式不中斷。
- **循環：** 角色進入那個狀態（進場時就在那個狀態也算）後，舞台從當下的位置開始跑一圈，跑完再從跑到的地方接著跑下一圈，直到狀態改變；期間不遊走。停住的角色（5.1）每跑完一圈先走回停留點，再跑下一圈。
- **狀態改變：** 送出的狀態變了，正在跑的招式（`stateMoves` 的，或包用 `stage.move` 叫的）立刻中斷，照 5.1 的「跑完」處理；新狀態有 `stateMoves` 就接著跑新的。
- **跟 `stage.move` 一起用：** 包叫的招式優先：循環中呼叫 `stage.move`，馬上改跑那個招式一次，跑完後狀態的招式從頭跑。`stage.move(actorId, null)` 在包叫的招式跑著時停掉它（之後狀態的招式從頭跑）；在狀態的招式跑著時停掉它，而且這個狀態期間不再跑，等狀態改變才照新狀態跑，或包的沙盒重建（換版本、執行失敗後重來）才從頭跑（8.2）。停住的角色在兩圈之間（走回停留點，或被放下後先停的那段時間）沒有招式在跑，這時呼叫 `null` 沒有效果；要停掉循環，請在 `motion.move` 不是 `null` 時呼叫。走回停留點的期間 `stage.face` 沒有效果，所以這時呼叫的 `stage.move` 以走回去的方向為「前」。
- 被捏起來、範圍改變、暫停時，跟包叫的招式一樣（5.1）；被捏起來放開後，先停一段時間（`activity`）再從頭循環。包執行失敗時暫停循環（8.4）。
- 宣告 1.0 的包也可以寫 `stateMoves`，只是收不到 `motion`，看不到招式跑到哪。

## 4. 參數宣告

參數是使用者可以調整的值。每個宣告都有：

- `key`：id 格式，同一角色內不重複。
- `label`：顯示名稱，1～64 字元，不能全是空白。
- `type`：下表五種之一。
- `default`：預設值，必須是這個宣告的合法值。

| `type` | 其他欄位 | 合法值 |
|---|---|---|
| `bool` | — | `true` 或 `false` |
| `int` | `min`、`max`（整數）；`step`（選填，正整數，預設 1） | `min`～`max` 之間、落在 `min + n × step` 上的整數。`min ≤ max`，而且 `max` 本身也要落在格點上 |
| `number` | `min`、`max`；`step`（選填，大於 0） | `min`～`max` 之間的數；有 `step` 時要落在 `min + n × step` 上。`min ≤ max`，但 `max` 不必落在格點上。比較時容許依數值大小縮放的 `1e-9` 誤差 |
| `choice` | `options`：至少 2 個 `{ "value": id 格式, "label": 名稱 }`，`value` 不重複 | 其中一個 `value` |
| `asset` | `options`：至少 1 個素材 key，不重複，每個都要在 `assets` 裡 | 其中一個 key |

```json
{ "key": "bob", "label": "上下擺動", "type": "number",
  "min": 0, "max": 8, "step": 0.5, "default": 2 }
```

包收到的參數值：

- 是**完整**的值：`{ [key]: boolean | number | string }`，每個宣告的參數都有。
- 使用者的調整值，只有在符合目前宣告時才採用，否則用 manifest 的 `default`。所以包更新後改了範圍，舊的調整值不會害包收到不合法的值。

**使用者怎麼調整：** 面板角色編輯頁的下半部「角色包參數」依宣告自動產生欄位，包不用自己寫設定畫面。順序照 `params` 陣列：`bool` 是勾選框；`int`、`number` 是依 `min`、`max`、`step` 的滑桿，旁邊顯示目前值（`number` 沒宣告 `step` 時可以連續拖動）；`choice` 是下拉選單，顯示各選項的 `label`；`asset` 只列 `options` 裡的素材 key，每個附縮圖（`image` 顯示整張，`spritesheet` 顯示第一個 frame，第一個 frame 是旋轉存放的就顯示整張圖；讀不到就只顯示 key）。`asset` 的選項在畫面上直接顯示素材 key，所以請取使用者看得懂的名字。每項顯示值的來源（我的設定／角色包建議），也可以各自還原成 `default`。角色沒有宣告參數時，那一區只顯示「這個角色沒有可調整的參數」。編輯頁的「在畫面上預覽」用示範模式在畫布上演這個角色，還沒儲存的修改會即時套用在預覽角色上，包也會馬上收到新的 `params`；這些值只在記憶體，按「儲存」才寫入，放棄修改、換角色、離開編輯頁或關閉面板就回到已存的值。所以預覽中包收到的 `params` 會隨使用者拖動滑桿連續變化（仍然每 tick 至多一則），沒儲存也可能變回原值；包不要把收到的參數當成已確定的設定。

- 調整值以角色為單位存在舞台的設定裡，不寫進角色包，匯出也不附帶。
- 舞台在儲存當下依目前的宣告檢查，不合法的值整批不存。
- 包更新後宣告改了（key 不見了，或型別、範圍、`step`、選項變了），不符合的調整值仍留在設定裡但不採用，包收到新宣告的 `default`，角色編輯頁也顯示「角色包建議」；之後的版本又符合時會再採用。

## 5. 固定參數與推薦身高

### 5.1 固定參數

每個角色都有以下固定參數。它們由舞台套用，**不會**傳給包：

| 參數 | 意思 | 範圍與預設 |
|---|---|---|
| `scale`（大小） | 整隻角色的縮放，`hitbox` 跟著縮放 | 0.5～2.0，每格 0.1，預設 1.0 |
| `inPool`（加入池子） | 是否參加 session 分配 | 預設開 |
| `badges`（名牌與標記顯示） | 是否畫名牌與狀態標記 | 預設開 |
| `wander.enabled` | 是否遊走 | 預設開 |
| `wander.areas` | 偏好的區域：畫面切成 3 × 3，從左上角逐列編號 0～8 | 1～9 個不重複的整數，預設 `[6, 7, 8]`（最下面一列） |
| `wander.activity` | 停留多久才換地方 | `low`、`medium`、`high`，預設 `medium` |
| `wander.speed` | 移動速度 | `slow`、`medium`、`fast`，預設 `medium` |

取值順序：使用者的調整值 → manifest 角色的 `defaults` → 上表的舞台預設。

`defaults` 只能給 `scale` 與 `wander`，`wander` 可以只給部分欄位：

```json
"defaults": { "scale": 0.9, "wander": { "speed": "slow" } }
```

**遊走怎麼運作：** 角色的位置只歸舞台。包拿不到座標，也不能指定位置。

- **範圍：** 所選螢幕的工作區，也就是扣掉選單列、Dock、工作列之後的部分（平台沒回報工作區時用整個畫面）。`hitbox`（乘上「大小」，連同它的左右鏡像）整個留在範圍內。範圍變了（換螢幕、Dock 移位），超出的角色下一個 tick 起收回範圍內：正在走的重選目的地，停著的（包括 `enabled` 關閉的）收回後繼續停著。範圍放不下角色時，角色站在範圍中央不動。
- **走走停停：** 先停一段時間（`activity`：`low` 12～24 秒、`medium` 5～10 秒、`high` 1.5～4 秒），再朝新的點走（`speed`：`slow`、`medium`、`fast` 每秒 50、100、200 DIP，再乘上「大小」），走到再停。一次走的距離通常是角色高度（`hitbox` 高乘上「大小」）的 1.5～4 倍；靠近範圍邊緣、那麼遠的點都會出界時會走得更短。
- **`areas` 是軟偏好：** 九宮格切在上面說的範圍上。大部分的走法會往偏好的格子去，其餘隨機，所以角色大多待在偏好格，偶爾經過別格。角色之間會盡量保持約兩個身高的距離，但不會互相擋住：可以互相穿過，穿過時只產生 `proximity` 事件（第 7 節），重疊時 y 較大（較低）的畫在上面。
- **出場：** 新角色出現在偏好格內、盡量離別的角色遠的地方，先停一段時間再開始走。
- **`enabled` 關閉：** 角色停在出場的位置不動；走到一半才關，就停在當下的位置。招式例外（見下面的「招式」）。
- **暫停：** 系統睡眠、螢幕鎖定，或使用者從角色的右鍵選單或選單列／系統匣選「暫停」時，舞台時間停止，角色停在原處（使用者暫停時角色也會隱藏），恢復後從原處繼續。
- **被捏起來：** 使用者在角色的 `hitbox` 上按下左鍵就把它捏起來（沒拖動也算），角色停止遊走、跟著游標移動（捏在哪裡就拎著哪裡），範圍跟遊走一樣，拖到邊上就停在邊上；被捏的角色畫在所有角色之上。放開左鍵時角色留在放下的位置，照平常先停一段時間，再從那裡繼續走（`enabled` 關閉的，或被包用 `stage.hold` 停住的，就停在那裡）。被捏住期間 `motion.moving` 是 `false`、面向不變（第 7 節）。
- **包請角色停下：** 包可以用 `stage.hold` 讓己方角色停在原地、之後再恢復遊走（8.2），例如坐下來工作時。使用者的設定與滑鼠優先：被捏著的角色跟著游標，`enabled` 關閉的角色本來就停著，`stage.hold(actorId, false)` 不會讓它走起來。
- **面向：** 往右走面向右、往左走面向左；幾乎垂直地走或停下時保持原本的面向；一開始面向左。包也可以用 `stage.face` 讓己方角色轉向（8.2）。宣告 API 1.1 的包從 `frame` 的 `motion` 知道角色是否在走、面向哪邊、是否被捏起來，自己換圖（第 7 節）；宣告 1.0 的包看不到面向，由舞台替它左右鏡像（第 9 節）。招式中的面向由招式決定（3.4），`stage.face` 沒有效果。
- **招式：** 包可以用 `stage.move` 讓己方角色跑一次招式，角色也可以用 `stateMoves` 在某個狀態期間自動循環一個招式（3.4、8.2）。優先順序：被使用者捏著 > 包叫的招式 > 狀態的招式 > 走回停留點 > 停住（`enabled` 關閉或被 `stage.hold` 停住）> 遊走。招式不受「是否遊走」與 `stage.hold` 限制，停著的角色也照跑；招式中 `hold` 或「是否遊走」改了，招式照跑，跑完時再照當下的設定處理。
  - **停留點：** 停住的角色（`enabled` 關閉或被 `stage.hold` 停住）記得自己停在哪裡：開始停住那個 tick 的位置（招式中才停住的，就是那個 tick 招式跑到的位置）；停住期間被使用者拖走，放下的地方就是新的停留點。不再停住（`hold(false)` 或重新打開遊走）就沒有停留點。
  - **跑完：** 跑完最後一段，或被中斷（`stage.move(actorId, null)`、狀態改變、包執行失敗）時：
    - 遊走中的角色留在招式結束的位置，照平常先停一段時間（`activity`），再從那裡繼續走；有狀態的招式時，改成從那裡直接跑下一圈，不遊走。
    - 停住的角色走回停留點：轉身面向停留點，以每秒 300 DIP（乘上「大小」）直線走回去，到了再轉回招式開始前的面向，然後做下一件事（有狀態的招式就再跑一圈，否則站著）。走回去的期間 `motion.returning` 是 `true`、`moving` 是 `true`、`move` 是 `null`（第 7 節）。幾乎垂直地走回時面向不變。招式有來有回、結束時已經在停留點的，不走回，也不改面向。
  - **走回停留點的期間：** `stage.face` 沒有效果，事後也不補轉。包呼叫 `stage.move` 就從當下的位置開始跑，停留點不變，跑完照樣走回去。狀態改變時先走完，再從停留點開始新狀態的招式。不再停住時就地停下，照平常先停一段時間再遊走（有狀態的招式就直接跑）。範圍改變時，停留點收回新範圍，改走向新的停留點。被捏起來就不走了，放下的地方是新的停留點。
  - **範圍：** 招式中的位置一樣留在範圍內。範圍變了（換螢幕、改大小、Dock 移位），位置收回新範圍，招式繼續；範圍放不下角色時，招式中止，角色站在範圍中央。
  - **捏起來：** 招式中被捏起來，招式立刻中止，角色跟著游標；放開後照上面「被捏起來」的規則。捏著時叫的招式不會跑，放開後也不補跑。有狀態的招式時，放開後先停一段時間（`activity`），再從放下的地方從頭循環；捏著時狀態變了，放開後照新的狀態跑。
  - **暫停：** 招式跟著舞台時間停，恢復後從同一個進度繼續。
  - 角色之間不會互相擋路，招式中也一樣可以穿過別的角色。

使用者可以在面板的角色編輯頁逐角色調整 `scale`、`inPool`、`badges`（例如關掉名牌與標記）與 `wander` 的四個欄位（是否遊走、偏好區域、活動量、速度），每個欄位各自顯示值的來源，也可以各自還原成 manifest 的 `defaults` 或舞台預設；調整值只存在舞台的設定裡，不寫進角色包，也不會傳給包。使用者存過的 `scale` 一律算使用者的設定，即使當時剛好等於 `defaults.scale`；`wander` 各欄只有改成跟目前值不同時才會存，存了之後算使用者的設定。之後包的新版本改了 `defaults`，這些存過的欄位仍照使用者存的值，直到使用者按該欄的「還原預設」。`wander` 逐欄合併：使用者只改了速度時，其他欄位仍照 manifest 的 `defaults` 與舞台預設。這些欄位一樣可以用編輯頁的「在畫面上預覽」（示範模式）先看效果，草稿會即時套用在預覽角色上。

### 5.2 推薦身高

角色的推薦身高是 **110 基準像素**。宣告的 `height` 在 82.5～137.5 之間（含兩端，即 110 ± 25%）時不提示；超出時，角色包頁面只會提示，不會擋匯入，也不會自動換算。

## 6. 入口程式

`entry` 指向一支**已自行打包好的 classic script**：

- 不能有 `import` 或 `require`。需要第三方程式時，請先用打包工具合成單一檔案。
- 匯入時舞台只編譯、不執行入口（以 strict mode 編譯成 classic script）。以下寫法整包會被拒絕，連出現在註解與字串裡的也算（SES 對整份程式文字做同樣的比對，求值時一樣會拒絕）：
  - 語法錯誤，包括 ESM 的 `import`／`export`。
  - HTML 註解記號 `<!--` 或 `-->`，例如 `a-->b` 也算。
  - import 運算式：`import(…)`、`import /* … */ (…)`。`obj.import(…)` 不算。
  - 直接 `eval(…)`。`obj.eval(…)` 不算。
  - `require(…)`、`require /* … */ (…)`，前面有 `.` 也算。
- 程式在 strict mode 下求值。
- SES 的 `lockdown()` 已凍結所有內建物件，不能修改 `Array.prototype` 這類物件。會改內建物件的 polyfill 不能用。
- 整支程式**求值的結果**（最後一個運算式的值）必須是工廠函式 `(stage) => handlers`。

舞台求值後呼叫工廠一次，傳入 `stage`（第 8 節）。工廠回傳的 `handlers` 是一個物件：

- 鍵是訊息名稱（第 7 節），值是處理函式，參數是那則訊息。
- `frame` 的回傳值就是這一格的繪圖：`{ [actorId]: 指令[] }`（第 8 節的指令）。
- `type: 'draw'` 與 `seq` 由舞台包上，包不用回填。
- 其他處理函式的回傳值不會被使用。

範例包的骨架：

```js
(function createContractPack(stage) {
  'use strict';
  const actors = new Map(); // actorId → 角色、參數、狀態

  return {
    init(message) { /* 重建 actors：只留 own 為 true 的 */ },
    spawn(message) { /* actors.set(message.actorId, …) */ },
    despawn(message) { /* actors.delete(message.actorId) */ },
    params(message) { /* 更新這個 characterId 的所有 actor */ },
    meta(message) { /* 更新顯示名稱 */ },
    frame(message) {
      const draw = {};
      for (const { actorId, state } of message.actors) {
        const actor = actors.get(actorId);
        if (actor === undefined) continue;
        actor.state = state;
        // 依 actor.characterId 挑畫法，回傳這隻的指令陣列，例如
        // [{ type: 'sprite', asset: actor.params.skin, x: -30, y: -110,
        //    scaleX: 30, scaleY: 55 }]
        // （x、y 是圖的左上角；2×2 的圖放大 30×55 倍成 60×110 基準像素，見 8.1）
        draw[actorId] = drawActor(actorId, actor, message.t);
      }
      return draw;
    },
  };
});
```

最外層的括號讓整支程式成為一個運算式，它的值就是工廠函式。lint 工具若回報這行「沒有用到的運算式」，那是誤報。

範例包用 2×2 像素的圖放大成角色大小：圖的左上角放在 `x`、`y`，`scaleX`、`scaleY` 把 1 個圖像素放大成 30×55 個基準像素。sprite 的座標與像素換算見 8.1。

### actor

畫面上的每一隻是一個 **actor**，代表「一個 session 配上一個角色」：

- `actorId` 是不透明字串（1～64 字元），本次執行期間不重複使用，也一定不是 `__proto__`。舞台重新啟動後，同一個 session 可能沿用原本的 `actorId`，這時 `stage.random(actorId)` 也可能沿用同一個種子。
- 同一個角色可以同時有好幾個 actor，所以包的內部狀態要以 `actorId` 為 key；`characterId` 只用來挑外觀與參數。
- 換角色時，舊 actor 結束、新 actor 產生。

## 7. 舞台送給包的訊息

每則訊息都有 `type`。共同的欄位：

- `state`：3.1 的狀態碼，已依 3.2 對應過；對應不到的狀態照原樣送（見 3.2）。例外：`init` 裡別包的 actor 與 `state-broadcast` 事件送的是原狀態，沒有對應過。
- `params`：角色的完整參數值。
- `displayName`：session 的顯示名稱，字串或 `null`。

| `type` | 內容 | 時機 |
|---|---|---|
| `init` | `actors[]`：現場所有 actor，每個只出現一次。己方的是 `{ own: true, actorId, characterId, params, state, displayName }`；別包的是 `{ own: false, actorId, state }` | 沙盒建立或重啟後的第一則，不補發歷史 |
| `spawn` | `actorId`、`characterId`、`params`、`state`、`displayName` | 己方 actor 加入 |
| `despawn` | `actorId` | 己方 actor 移出 |
| `params` | `characterId`、`params` | 某個角色的參數變了；同一角色每 tick 最多一則 |
| `meta` | `actorId`、`displayName` | 己方 actor 的顯示名稱變了 |
| `frame` | `seq`、`t`、`dt`、`actors[]`、`events[]`，見下 | 每個 tick |

`frame` 的欄位：

- `seq`：≥ 0 的整數。
- `t`：舞台時間，毫秒，≥ 0。這是包**唯一**的時鐘。
- `dt`：與上一個 `frame` 相隔的毫秒數，≥ 0。
- `actors[]`：己方每個 actor 一筆 `{ actorId, state }`；包宣告 API 1.1 以上時再加 `motion`。
  - `motion`（1.1）：`{ moving, facing, held, move, step, progress, returning }`，跟舞台這個 tick 畫角色的位置一致（5.1 的遊走與招式）。`moving` 是角色是否正在走（`true` 或 `false`）；`facing` 是 `left` 或 `right`，往右走時是 `right`、往左走時是 `left`，幾乎垂直地走或停下時保持原值，一開始是 `left`，包用 `stage.face`（8.2）轉向後，通常下一則 `frame` 就是新的方向。兩個例外：在 `init` 或 `spawn` 裡呼叫時，同一個 tick 的 `frame` 已經一起送出，所以再晚一則（`stage.hold` 與 `moving` 也是）；沒被 `stage.hold` 停住的角色剛好在那個 tick 開始走時，以走的方向為準；`held` 是角色是否正被使用者用滑鼠捏著（`true` 或 `false`），只代表被使用者的滑鼠捏著，跟 `stage.hold`（8.2，包讓自己的角色停住）無關（被 `stage.hold` 停住時只是 `moving` 為 `false`）；捏著時 `moving` 一定是 `false`、`facing` 不變。招式中 `moving` 在 `line` 段是 `true`、在 `hold` 段是 `false`，`facing` 照招式的方向（3.4），`stage.face` 沒有效果。舞台還沒替角色找到位置時送 `{ moving: false, facing: 'left', held: false, move: null, step: 0, progress: 0, returning: false }`。包依 `motion` 選動畫格與面向，不要自己計時位移，也拿不到座標。
  - `motion` 的 `move`、`step`、`progress`（1.1，招式）：`move` 是正在跑的招式 key（3.4），沒有招式時是 `null`；`step` 是正在跑第幾段（從 0 算起）；`progress` 是這一段跑了多少，0～1。沒有招式時 `step`、`progress` 是 `0`、`0`；三個欄位一直都在。它們跟角色的位置用同一個舞台時間算，暫停時一起停。`stage.move` 從下一個 tick 生效，通常下一則 `frame` 就是 `move` 為招式 key、`step: 0`、`progress: 0`（在 `init`、`spawn` 裡呼叫時再晚一則）。一段在到期後的第一個 tick 換成下一段，所以 `progress` 不一定剛好送到 `1`；最後一段到期的那個 tick 起，`move` 變回 `null`。包依這三個欄位換動畫格，不要自己計時招式。`stateMoves`（3.4）自動跑的招式也一樣：每一圈 `move` 都是招式 key、`step` 從 0 開始。遊走中的角色一圈接一圈，中間 `move` 不會變回 `null`，只有 `step` 從最後一段變回 0；停住的角色每圈之間走回停留點，那段期間 `move` 是 `null`、`returning` 是 `true`。
  - `motion` 的 `returning`（1.1）：停住的角色跑完招式或被中斷後走回停留點的期間（5.1）是 `true`，這時 `moving` 是 `true`、`move` 是 `null`、`facing` 是走回去的方向；其他時候是 `false`。一直都在。走回去由舞台負責，包只要依它選走路的動畫格。
  - 只有 `frame` 帶 `motion`；`init`、`spawn` 不帶。宣告 1.0 的包收不到 `motion`，面向由舞台鏡像（第 9 節）。
- `events[]`：上一則 `frame` 之後的事件，包括這包被跳過的 tick 裡發生的（見 8.3）。一則 `frame` 最多帶 256 則事件，超過時只留最新的、從最舊的開始丟（例如這包很久沒回 `frame`，或很多角色同時互相靠近），所以 `leave`、`grab` 的 `end`、`proximity` 的 `end`、`hit`、`interact`、`state-broadcast` 都可能收不到。v1.0 只有 `{ type: 'enter', actorId }` 與 `{ type: 'leave', actorId }`，代表任何一包的 actor 進場或離場。session 換角色時舞台會給它新的 `actorId`，所以換角色就是同一個 tick 裡有新 actor 的 `enter` 與舊 actor 的 `leave`。但每個 tick 都是先送全部的 `enter`、再送全部的 `leave`，其中可能有不相關的進場與離場，所以不能用來配對「誰換成了誰」。
  - `grab`（1.1）：`{ type: 'grab', actorId, phase }`，`phase` 是 `begin`（使用者在角色上按下左鍵把它捏起來，沒拖動也算）或 `end`（放開）。任何一包的 actor 被捏都會送，送給所有有 actor 而且宣告 API 1.1 以上的包，在下一則 `frame` 送達，排在同一個 tick 的 `enter`、`leave` 之後。舞台對每個 `begin` 都會送一個 `end`（因為上面的 256 則上限被丟掉的除外）：角色在被捏住時離場，也會送 `end`（排在它的 `leave` 之後）。但包在捏住的中途才開始（`init` 不補發歷史，沙盒重建後也是），可能只收到 `end` 而沒有 `begin`，第一則 `frame` 的 `motion.held` 也可能已經是 `true`；包沒有己方 actor 的期間收不到事件，可能漏掉別包角色的 `end`。所以己方角色是否被捏著，以 `motion.held` 為準。同一個 tick 內按下又放開時，`begin` 與 `end` 會在同一則 `frame` 送達，那時 `held` 已經是 `false`；要對每一次捏起來都有反應，請看 `grab` 事件，不要只看 `held`。宣告 1.0 的包收不到 `grab`，它的角色一樣可以被捏起來。包永遠收不到原始的滑鼠事件，也不知道角色被拖到哪裡；自己的角色被捏住時，`motion.held` 也是 `true`。
  - `proximity`（1.1）：`{ type: 'proximity', actorId, otherActorId, phase, kind }`，代表兩隻角色開始（`phase` 是 `begin`）或停止（`end`）靠近或碰到。`kind` 是：
    - `near`：`otherActorId` 的 `hitbox` 進入或離開 `actorId` 的靠近範圍（3.3 的 `near`）。只看 `actorId` 那隻的 `near`；反過來 `actorId` 在不在 `otherActorId` 的範圍裡，是另一則事件，看 `otherActorId` 的 `near`。所以包只要看 `actorId` 是不是己方的，就知道「己方角色注意到 `otherActorId` 了」。沒寫 `near` 的角色不會是 `near` 事件的 `actorId`。
    - `touch`：兩隻的 `hitbox` 開始或停止重疊（邊碰到邊不算）。兩個方向各送一則，而且相鄰：`{ actorId: A, otherActorId: B }` 後面緊接著 `{ actorId: B, otherActorId: A }`。
    - 都是邊緣觸發：只在開始與結束時送，一直在範圍裡或一直重疊時不重送。判斷用角色在這個 tick 的位置，被使用者捏著拖過去的也算；`hitbox` 跟滑鼠範圍同一組（乘上「大小」，宣告 1.0 的包的角色面向右時鏡像），`near` 乘上「大小」、面向右時鏡像（3.3）。相同的只有框，跟角色當下接不接滑鼠無關：還沒有 `draw`、`draw` 是空的、或正在畫佔位的角色也會算進去。
    - 任何兩隻角色都算，同包的也算；送給所有有 actor 而且宣告 API 1.1 以上的包，關於自己角色的也會收到。在下一則 `frame` 送達，排在同一個 tick 的 `enter`、`leave`、`grab` 之後。
    - 舞台對每個 `begin` 都會送一個 `end`（因為上面的 256 則上限被丟掉的除外）：任一方離場時，它還沒結束的都會送 `end`（排在它的 `leave` 之後）。
    - 包在中途才開始時（沙盒重建後也是），`init` 送出時已經靠近或碰到的配對不會補 `begin`，`init` 也不會列出來，包無從得知。這些配對之後可能只收到 `end`，要等分開再靠近才有新的 `begin`。包沒有己方 actor 的期間收不到事件，也會這樣漏掉。
    - 狀態請依（`actorId`、`otherActorId`、`kind`）各自記。一隻角色可以同時靠近好幾隻，而且同一則 `frame` 裡，對 B 的 `begin` 可能排在對 C 的 `end` 前面；只記一個「目前對象」的話，收到 C 的 `end` 會把 B 清掉。沒記過的 `end` 直接忽略。
    - 事件只帶兩個 `actorId`，不帶座標、距離，也不帶對方是哪一包、哪個角色。宣告 1.0 的包收不到 `proximity`，它的角色一樣會被算進去。
    - 想讓同包的角色互相反應，就檢查 `actorId`、`otherActorId` 是不是都是己方的 actor。範例包的 `entry.js` 有寫法（兩隻靠近時各跳一下）；範例包宣告的是 1.0，要改成 1.1 並替角色加上 `near` 才會觸發。
  - `hit`（1.1）：`{ type: 'hit', actorId, byActorId, projectile }`，代表 `byActorId` 用 `stage.fire`（8.2）丟出的東西打中了 `actorId`。`projectile` 是打中當下畫的樣子：`custom` 是發射那包自己的圖，`generic` 是舞台的通用物件。
    - 一次打中一則；沒打中就沒有事件。什麼情況算打中見 8.2。
    - 任何兩隻角色都算，同包的也算；送給所有有 actor 而且宣告 API 1.1 以上的包，被打中的與發射的那包也都會收到。在下一則 `frame` 送達，排在同一個 tick 的 `enter`、`leave`、`grab`、`proximity` 之後；同一個 tick 打中好幾次時，照發射的先後排。
    - 舞台不替被打中的角色畫任何反應，也不移動它。要演什麼由包自己決定：看 `actorId` 是不是己方的。不處理也沒關係。
    - `byActorId` 可能已經離場：東西還在飛的時候，發射的角色可以先走。
    - 還沒有 `draw`、`draw` 是空的、或正在畫佔位的角色也會被打中（判斷的框跟 `proximity` 一樣）。
    - 事件不帶座標，不帶 `projectiles` 的 key，也不帶任何一方是哪一包、哪個角色。宣告 1.0 的包收不到 `hit`，它的角色一樣會被打中。
  - `interact`（1.1）：`{ type: 'interact', actorId, targetId, kind, side }`，代表 `actorId` 用 `stage.interact`（8.2）對 `targetId` 做了一個動作。`kind` 是 `greet`、`high-five`、`cheer`、`tease`、`gift` 之一。
    - 一個對象一則，照包列出的順序：一次對三隻做，三隻都沒被跳過（8.2），就是三則。
    - `side` 是 `left` 或 `right`：從 `actorId` 看，`targetId` 在畫面的左邊還是右邊，看呼叫當下兩隻 `hitbox` 的中心；左右位置剛好一樣時，是 `actorId` 面向的那邊。被指到的那隻要看向對方，就往相反的一邊。
    - 任何兩隻角色都算，同包的也算；送給所有有 actor 而且宣告 API 1.1 以上的包，發起的、被指到的、旁觀的都會收到。在下一則 `frame` 送達，排在同一個 tick 的 `enter`、`leave`、`grab`、`proximity`、`hit` 之後。
    - 舞台不替任何一隻畫動作，也不移動它們或讓它們轉向。要演什麼由包自己決定：看 `actorId`、`targetId` 是不是己方的。不處理也沒關係。
    - 收到時，`actorId` 或 `targetId` 可能剛好已經離場。
    - 事件不帶距離、座標，也不帶任何一方是哪一包、哪個角色。宣告 1.0 的包收不到 `interact`，它的角色一樣會被指到。
  - `state-broadcast`（1.1）：`{ type: 'state-broadcast', actorId, state }`，代表 `actorId` 那隻角色的狀態變成了 `state`（3.1 的八種狀態碼之一）。
    - 任何一隻角色都算，同包的也算；送給所有有 actor 而且宣告 API 1.1 以上的包，關於自己角色的也會收到。在下一則 `frame` 送達，排在同一個 tick 的 `enter`、`leave`、`grab`、`proximity`、`hit`、`interact` 之後；好幾隻同時變時，一隻一則。
    - `state` 是真正的狀態，**不經過 `fallback`**。己方角色要畫什麼，以 `frame` 的 `actors[].state` 為準：它經過 `fallback`，可能跟廣播不同。例如角色寫了 `"fallback": { "done": "waiting" }`，它做完時廣播是 `done`，`actors[].state` 是 `waiting`。
    - 只在改變時送，進場當下的狀態不送（換角色也是進場）。己方新角色的狀態在 `spawn` 裡，但已經過 `fallback`，不一定是真正的狀態，真正的要等它第一次改變才會收到；別包的新角色進場時只有 `enter`，它的狀態無從得知，要等它第一次改變。
    - 舞台比的是前後兩個 tick。在同一個 tick 內、或舞台沒有 tick 的期間（系統睡眠、螢幕鎖定、使用者選「暫停」、畫布的 WebGL context 遺失）變了好幾次，只送最後的狀態；最後跟原本一樣就不送。變了之後、下一個 tick 之前就離場的角色，只有 `leave`。
    - 這包被跳過的 tick 裡的改變會累積到下一則 `frame`，所以一則 `frame` 可能有同一隻角色的好幾則，以最後一則為準。
    - 包沒有己方 actor 的期間收不到事件。沙盒還留著時（8.4），己方角色回來不會有新的 `init`，所以之前記下的別包狀態可能已經過時。收到 `actors` 為空的 `frame`（8.3）時，處理完它的事件就把記下的別包角色全部忘掉，再從之後的事件重新記。
    - 不要假設廣播的 `actorId` 一定查得到。別包的、沒記過的（例如它的 `enter` 在上一點的期間漏掉了），當成新角色記下來。己方的、已經 `despawn` 的，忽略它：它在被跳過的 tick 裡變了狀態、接著離場，`despawn` 就會比帶著這則廣播的 `frame` 先到（它的 `leave` 也在那則 `frame` 裡，排在廣播後面）。
    - 因為 256 則上限被丟掉的廣播不會補送，包記下的狀態會一直是錯的，直到那隻角色再次改變。
    - 事件只帶 `actorId` 與狀態碼，不帶對方是哪一包、哪個角色。宣告 1.0 的包收不到 `state-broadcast`，它的角色狀態改變時，別包一樣會收到。

注意：

- `init` 裡別包 actor 的狀態是 `init` 當下的。宣告 1.0 的包之後不會再收到更新；宣告 1.1 以上的包靠 `state-broadcast` 更新。
- 包看不到 session 的識別、來源、判斷的可信度，也看不到別包的包 id 與角色 id。
- 沙盒重建或重啟後，包之前記住的東西都沒了，一切以新的 `init` 為準（見 8.4）。

## 8. 繪圖指令與 `stage`

### 8.1 繪圖指令

`frame` 回傳 `{ [actorId]: 指令[] }`，指令有三種：

**`sprite`**：畫一張圖，或 spritesheet 的一格。

| 欄位 | 規則 | 省略時 |
|---|---|---|
| `asset` | `assets` 裡的 key | 必填 |
| `frame` | spritesheet 的格名稱：spritesheet 一定要填，而且是它有的格；單張圖不填 | — |
| `x`、`y` | 圖的左上角，本地座標 | 必填 |
| `rotation` | 弧度 | 0 |
| `scaleX`、`scaleY` | 縮放，負數代表翻轉 | 1 |
| `alpha` | 0～1 | 1 |
| `z` | 整數，只排同一個 actor 內的前後，越大越上層；一樣大時照陣列順序 | 0 |

**座標與像素（定案）：**

- `x`、`y` 是圖的左上角（第 0 列第 0 行像素的外角）在 actor 本地座標的位置，單位是基準像素。
- 1 個圖像素 ＝ 1 基準像素 × `scaleX`（橫）、× `scaleY`（直）。舞台再乘上固定參數「大小」。
- `scaleX`、`scaleY`、`rotation` 都以 (`x`, `y`) 這一點為原點：負的 `scaleX` 讓圖以這一點為軸左右翻轉，圖會往左延伸；`rotation` 繞這一點轉。
- spritesheet 的格：裁切過的格（`trimmed`、`spriteSourceSize`、`sourceSize`）以未裁切的大小對齊 (`x`, `y`)；旋轉存放的格（`rotated`）照 PixiJS 轉回來。
- 圖放大縮小時以線性內插取樣（不是最近點），所以邊緣會稍微柔化。spritesheet 的相鄰格之間至少要留 1 像素的透明間隔，否則會滲到隔壁格的顏色。

**`particles`**：粒子發射器。

| 欄位 | 規則 |
|---|---|
| `emitterId` | 1～64 字元。範圍是單一 actor：同一個 actor 的指令裡不能重複，別的 actor 可以用同一個名字 |
| `preset` | 下表四個名稱之一 |
| `x`、`y` | 發射點，本地座標 |
| `params` | 選填，`{ 名稱(1～64 字元): boolean \| number \| string }`；舞台只讀 `rate` 與 `tint`（見下） |

**preset（定案）：** 只有下面四個。名稱不在清單裡，整則 `draw` 不合法、整則被丟棄（記錄包 id）。之後新增 preset 會升 minor 版本。

| `preset` | 外觀 | 基準速率（每秒顆數） | 壽命 | 大致的用途 |
|---|---|---|---|---|
| `sparkle` | 淡黃、白色的小亮點，在發射點周圍約 15 基準像素內散開、閃爍淡出，不會飄遠 | 14 | 0.5～0.9 秒 | 思考中 |
| `smoke` | 灰色柔和的圓點，往上飄、慢慢變大變淡 | 6 | 1.4～2.2 秒 | 出錯 |
| `confetti` | 多色的小方片往上往外噴，受重力落下並旋轉 | 16 | 1.1～1.7 秒 | 完成 |
| `bubbles` | 淡藍色的小泡泡，慢慢往上飄、左右輕擺 | 4 | 1.8～2.6 秒 | 休息 |

「大致的用途」只是建議，包可以在任何狀態用任何一個。每顆粒子的壽命在範圍內隨機。

**`params`：**

- `rate`：數字，乘在 preset 的基準速率上。超出 0～2 時夾到範圍內（例如 9 當成 2），0 就是不發射。省略時是 1。
- `tint`：`#rrggbb`（六位十六進位，大小寫都可以），這個發射器之後發出的粒子都是這個顏色（`confetti` 也變成單色）。省略時用 preset 自己的顏色。
- 其他名稱，或型別、格式不對的值（例如 `rate: 'x'`、`tint: 'red'`），舞台都忽略並用預設值；這則 `draw` 照樣有效。
- 粒子的顏色與出生位置在發出時就固定。同一個發射器中途改了 `tint`、`rate`、`x`、`y`，只影響之後發出的粒子；已經發出的照原本的樣子跑完壽命。

**發射器的生命週期：**

- 每一格都寫出同一個 `emitterId`，發射器就持續存在，依速率發射；新的粒子從最新的 `x`、`y` 發出。
- 下一則 `draw` 沒有它（例如狀態改變了），就停止發射；已經發出的粒子跑完壽命才消失，之後發射器也移除。
- 同一個 `emitterId` 換了 `preset`，視同舊的停止、新的開始。停止後又出現同一個 `emitterId`，也是新的發射器。
- 停止中、還在淡出的發射器也算數：一個 actor 同時最多 16 個發射器，超過時最舊的停止中發射器連同它的粒子立刻移除（每格換新 `emitterId` 的包，舊粒子會提早消失）。
- actor 離場、這一則沒畫它（漏回、狀態對應不到），或包的沙盒被銷毀、失敗時，它的發射器與粒子立刻移除。
- 粒子畫在 actor 的所有 `sprite` 之上，跟著 actor 的位置與固定參數「大小」縮放，超出 `bounds` 的部分一樣被裁掉。粒子不影響滑鼠命中範圍（只看有沒有畫出 `sprite` 或 `bitmap`，範圍是 manifest `hitbox`）；佔位也接住滑鼠，見 3.2。
- 粒子的時間跟著舞台的畫面更新走：系統睡眠或鎖定、畫面暫停時，粒子停在原地，恢復後接著跑，不會一次噴出一大把。使用者選「暫停」時角色不畫，它的發射器與粒子跟 actor 沒畫出時一樣立刻移除，恢復顯示後重新開始。

**上限（定案）：** 一則 `draw` 最多 16 個 `particles` 指令（所有 actor 合計），超過時整則丟棄並記錄包 id。每個發射器同時最多 64 顆粒子，滿了就暫停發射，等有粒子消失再繼續；這種情況 `draw` 不會被丟棄。

**`bitmap`**：包自己畫的點陣圖，只限 manifest 宣告 `advancedBitmap: true` 的角色。圖用 `stage.canvas` 畫、用 `stage.snapshot` 取得（見 8.2）。

| 欄位 | 規則 |
|---|---|
| `image` | `stage.snapshot(actorId)` 回傳的 `ImageBitmap` |
| `x`、`y` | 圖的左上角，本地座標 |
| `width`、`height` | 畫出來的寬高，單位是基準像素，大於 0。跟圖本身的像素數無關，舞台會縮放 |

**bitmap 的規則（定案）：**

- **上限：** 圖的寬、高最多 512 像素。一則 `draw` 裡每個 actor 最多 1 張，同一張 `ImageBitmap` 也只能出現在一條指令。每個 actor 每秒最多 36 張（1 秒的滑動視窗，以舞台收到 `draw` 的時間計）。節拍是每秒 30 格，多出的 6 張留給時間抖動：舞台卡頓時回覆會擠在一起，所以每格送一張碰不到這個上限。任一條不符合，或角色沒有 `advancedBitmap`、`image` 不是 `ImageBitmap`，整則 `draw` 丟棄並記錄包 id，這則裡的圖全部作廢。另外，一則 `draw` 裡不重複的圖比這包的 actor 多時，那一格根本不會送出（見 8.2）。
- **每格都要整張重畫：** `stage.snapshot` 取走畫布的內容後，畫布就清空了。下一格要從頭畫完整張，再 snapshot 一次。
- **一張圖只能送一次：** 送出後圖就交給舞台，包手上的那個 `ImageBitmap` 變成 0×0。把同一張再放進之後的 `draw`，那則 `draw` 送不出去，視為這格沒有 `draw`（記錄包 id 與 `draw-not-cloneable`），下一格照常。
- **圖也照抄本的規則：** 圖要放在抄得了的地方才會送出（見下面的「送出的是抄本」）。圖藏在 `Map`、`Set` 等抄不了的地方，整則 `draw` 不送出（`draw-not-cloneable`）。Worker 不送的那則 `draw`（抄不了、超過上限、圖比 actor 多等），裡面的圖沒有被送走，仍在包手上：下一格可以再放進 `draw` 送出，不用的話自己呼叫它的 `close()`。
- **顯示多久：** 舞台一直顯示最後一則有效 `draw` 裡的那張圖，直到下一則有效的 `draw` 換上新圖。下一則 `draw` 裡這個 actor 沒有 `bitmap`、actor 離場、這一則沒畫它（漏回、狀態對應不到），或包的沙盒被銷毀、失敗時，圖就不再顯示。要持續顯示，每一則 `draw` 都要帶一張新的。
- **層次與縮放：** 畫在這個 actor 的所有 `sprite` 之上、粒子之下，跟著 actor 的位置與固定參數「大小」縮放，超出 `bounds` 的部分裁掉。放大縮小時以線性內插取樣。
- **解析度：** `width`、`height` 是基準像素，舞台還會再乘上「大小」與螢幕的縮放比例，以線性內插放大，所以圖的像素比最後畫出來的少時會模糊。包拿不到「大小」與螢幕的縮放比例，沒辦法照實際倍率決定畫布大小。想在高解析度螢幕上也清楚，就把畫布開成 `width`、`height` 的 2 倍：例如 `width` 100、`height` 60 的圖，用 200×120 像素的畫布畫。畫布每邊最多 512 像素，所以兩邊用同一個倍率 `min(2, 512 / width, 512 / height)`，乘出來的邊長取整數、至少 1（例如 `Math.max(1, Math.round(width * 倍率))`），圖才不會變形：`width` 300、`height` 100 的圖，倍率是 512 / 300，畫布開 512×171。`stage.canvas` 只收整數。
- **滑鼠：** 圖顯示出來之後，這個 actor 跟畫了 `sprite` 時一樣接住滑鼠，範圍仍是 manifest `hitbox` 乘上「大小」。剛送出、還沒顯示的那一格還不算。

**送出的是抄本（定案）：** `frame` 回傳之後，Worker 把回傳值從頭讀一次（每個位置只讀一次，送出的就是抄到的內容；同一個物件被引用兩次會各讀一次），抄成一份新的純資料，檢查與送給舞台的都是這份抄本。抄得了的只有以下幾種：

- `null`、布林、有限的數字、字串。
- 陣列：抄索引 0 到 `length - 1` 的元素。陣列有索引以外的自有屬性（含不可列舉的、symbol key 的）或有空位時，不是忽略那些屬性，而是整則不送。
- 原型是 `Object.prototype` 或 `null` 的物件：只抄它自己的、可列舉的字串 key（symbol key 不抄）。
- `stage.snapshot` 回傳的 `ImageBitmap`：圖本身放進抄本，以 transfer 送出。Worker 認的是圖本身，改掉它的原型也一樣認得。

其他的值都抄不了，例如 `undefined`、`NaN`、`Infinity`、函式、`Map`、`Set`、typed array、`Date`、`Promise` 等其他物件，以及有索引以外屬性（或有空位）的陣列；讀取時丟例外的 getter 也算；陣列、物件一層包一層超過 64 層（回傳值本身算第 1 層）也算抄不了。`draw` 裡只要有一個抄不了的值，或 `frame` 沒有回傳值，Worker 就不送這則 `draw`，記錄包 id 與 `draw-not-cloneable`，這格視為沒有 `draw`，下一格照常。抄的途中超過位元組上限（64 KiB）就停下，不送出，記錄 `draw-too-large`，就算也超過深度上限也是記這個；有循環參照的回傳值會一直抄到超過位元組上限，也是這樣。

選填欄位不用時，**整個 key 都不要寫**。值是 `null` 時，這則 `draw` 不合法，舞台會整則丟棄；值是 `undefined` 時，抄不了，Worker 根本不送這則 `draw`（`draw-not-cloneable`）。兩種都視為這格沒有 `draw`：

```js
// 錯：busy 為 false 時 rotation 是 undefined，這則 draw 不會送出（draw-not-cloneable）
const bad = {
  type: 'sprite', asset: 'probe-two-sheet', frame: 'eyes-open', x: -25, y: -96,
  rotation: busy ? 0.08 : undefined,
};
// 對：需要時才加上這個 key
const sprite = { type: 'sprite', asset: 'probe-two-sheet', frame: 'eyes-open', x: -25, y: -96 };
if (busy) {
  sprite.rotation = 0.08;
}
```

其他規則：

- 一個 actor 給空陣列，代表這格什麼都不畫，**不會**觸發佔位。
- **漏回（定案）：** `draw` 裡沒有某個己方 actor，那個 actor 這一則什麼都不畫（不觸發佔位），直到下一則有它的 `draw`。建議每一格都完整回傳本格 `frame.actors` 裡的 actor。
- 只能畫這則 `frame` 的己方 actor。出現別的 `actorId`，整則 `draw` 會被丟棄。
- `sprite` 的 `asset` 不在 `assets`、spritesheet 沒給 `frame` 或格名稱不存在、單張圖給了 `frame`，整則 `draw` 會被丟棄。
- 指令或 `draw` 有多出來的欄位，就不合法。
- 每則 `draw` 的指令數、位元組數、發射器數，以及 `bitmap` 的尺寸與每秒張數都有上限（舞台常數）。目前一則 `draw` 最多 256 個指令（所有 actor 合計）、64 KiB（JSON 大小；`bitmap` 的 `image` 算成 `{}`，也就是 2 bytes）、16 個發射器（`particles` 指令，所有 actor 合計）；`bitmap` 的上限見上面的「bitmap 的規則」。超過時整則丟棄，並記錄包 id。偶爾超過只丟那一則；超限的 `draw` 視同這格沒有有效的 `draw`，所以一直超限，連續 `drawTimeoutMs` 都沒有有效的 `draw` 時，才判為執行失敗（見 8.4）。
- 素材由舞台從 `pack://<packId>/<version>/<path>` 載入並快取（每個版本各自快取，換版本就重新載入）。除了 `bitmap`，包不傳任何圖檔資料。

**spritesheet 的 JSON（定案）：** PixiJS／TexturePacker 的「JSON Hash」格式，舞台載入時檢查，只讀以下欄位，其他的都忽略：

- `frames`：格名稱 → `{ frame: { x, y, w, h } }`，可選 `rotated`、`trimmed`、`spriteSourceSize`、`sourceSize`（照 PixiJS 的處理）。這些矩形與大小都必須是整數像素。格的 `pivot`、`anchor` 等欄位忽略：sprite 只依自己的 `x`、`y` 擺放。
- `meta.image`：圖檔，相對於 JSON 檔所在的資料夾；`meta.size`：圖的大小；`meta.scale`：只接受 `1`（或字串 `"1"`），也可以省略。
- `animations` 忽略：包自己用 `sprite` 的 `frame` 選每一格要畫哪張。
- 有一格超出圖的範圍，或 JSON 不合上面的規則，這個 spritesheet 就不能用，用到它的 sprite 不畫（記錄包 id）。
- `pack://` 只提供入口、`assets` 的路徑，以及已宣告 spritesheet 的 `meta.image`。包裡的其他檔案（包括 `manifest.json`、說明檔）會照樣安裝，但從 `pack://` 讀不到。

### 8.2 `stage`

`stage` 是包唯一能用的 API：

| 方法 | 說明 |
|---|---|
| `stage.random(actorId)` | 亂數，每個 actor 各自一個種子。回傳值的範圍還沒定案（第 11 節） |
| `stage.log(…)` | 寫入運行紀錄，自動帶上包 id。有限速，超過的會被丟掉 |
| `stage.canvas(actorId, width, height)` | 只限 `advancedBitmap` 的角色：取得這個 actor 的畫布的 2d context（見下） |
| `stage.snapshot(actorId)` | 把這個 actor 的畫布內容變成 `ImageBitmap`，放進 `bitmap` 指令送出（見下） |
| `stage.fire(fromActorId, { from, object, angle, target })` | 讓己方角色丟出一個直線飛的東西，打中別的角色時送 `hit` 事件；只有 `from` 必填（見下） |
| `stage.hold(actorId, on)` | 讓己方角色停在原地（`true`）或恢復遊走（`false`），見下 |
| `stage.face(actorId, 'left' \| 'right')` | 讓己方角色轉向，走到一半時會先停下，見下 |
| `stage.move(actorId, key \| null)` | 讓己方角色跑一次招式（3.4），`null` 停止，見下 |
| `stage.interact(actorId, { kind, targets })` | 讓己方角色對指定的幾隻角色做一個動作（例如打招呼），每個對象送一則 `interact` 事件，見下 |

**`stage.fire`、`stage.hold`、`stage.face`、`stage.move`、`stage.interact` 的參數（定案）：** 參數也照 8.1「送出的是抄本」的規則，在呼叫的當下抄成純資料再送出（`stage.fire` 只取第二個參數的 `from`、`object`、`angle`、`target`，`stage.interact` 只取 `kind`、`targets`，其他欄位忽略）。以下情況當場丟 `TypeError`，什麼都不送出：

- 參數含 `ImageBitmap`。圖只能放在 `bitmap` 指令裡送。
- 參數含抄不了的值，例如 `undefined`（包括沒給的參數；`stage.fire`、`stage.interact` 例外，見下）、函式、`Map`，或巢狀超過 8.1 的深度上限（送出的訊息本身算第 1 層，參數從第 2 層算起）。
- 參數有循環參照。
- 抄出來超過一則訊息的大小上限（64 KiB，以 JSON 的 UTF-8 位元組計，非 ASCII 字元一個算 2～4 bytes）。

`stage.log` 的參數會先轉成文字，不受這條影響。

`stage.fire` 的 `undefined`、`NaN`、`Infinity` 不丟 `TypeError`，免得少一個座標就讓整個 `frame` 失敗：第二個參數的 `object`、`angle`、`target` 是 `undefined` 時等於沒寫；其他地方（`fromActorId`、`from` 或它的 `x`、`y`）是 `undefined`，或任何一處是 `NaN`、`Infinity`，就是格式錯，這次呼叫由舞台丟棄（見下面的「不會發射的情況」）。`stage.interact` 也不丟：任何一處是 `undefined`、`NaN`、`Infinity` 都是格式錯，由舞台丟棄。

**`stage.fire`（定案）：** 包決定從哪裡、朝哪裡、丟什麼；飛行、判斷打中、畫圖都歸舞台。

```js
// manifest.json："projectiles": { "zap": { "asset": "spark", "speed": 900, "range": 1500 } }
// 宣告 1.1 的包，在 frame 處理函式裡：me 是己方的 actorId，other 是想打的那隻；
// nextFireAt、hurtUntil 是包自己的變數，一開始都是 0
const self = message.actors.find((actor) => actor.actorId === me);
// me 已經離場時找不到：不檢查的話會丟例外，整個 frame 都失敗
if (self !== undefined && message.t >= nextFireAt) {
  nextFireAt = message.t + 3000;
  // 槍口在身體前面：面向左時在左邊，面向右時換到右邊
  const x = self.motion.facing === 'right' ? 28 : -28;
  stage.fire(me, { from: { x, y: -70 }, object: 'zap', target: other });
}
for (const event of message.events) {
  if (event.type === 'hit' && event.actorId === me) {
    hurtUntil = message.t + 500; // 自己演被打中的樣子
  }
}
```

| 欄位 | 規則 | 省略時 |
|---|---|---|
| `from` | 出發點 `{ x, y }`，本地座標，例如槍口。可以在 `bounds` 外面 | 必填：沒有就不發射 |
| `object` | 字串，`projectiles` 的 key | 丟通用物件 |
| `angle` | 角度，單位是度（8.1 `sprite` 的 `rotation` 是弧度，兩個不一樣）：0 往右、90 往下、180 往左、-90（或 270）往上 | 看面向 |
| `target` | 要朝它丟的 `actorId`，哪一包的角色都可以 | 看 `angle` |

- **方向：** 有 `target` 就朝它 `hitbox` 的中心，沒有就照 `angle`，再沒有就水平往角色面向的那邊。`target` 已經離場、舞台還沒辦法放上它，或就是發射的角色自己時，當作沒寫。方向在發射的當下決定，之後直線飛、不轉彎，所以會走動的目標可能打不中。
- **速度與射程：** 用 `projectiles` 裡寫的 `speed`、`range`，沒寫的用預設（600、2000）；丟的是沒給或不認得的 `object` 時也用預設。先乘上發射當下的「大小」，再夾在 2.1 的上下限裡：`speed` 2000 的東西，「大小」是 2 的角色丟出來是每秒 3000，不是 4000；`speed` 50 的，「大小」是 0.5 時仍是 50。較早版本的舞台不認得 `projectiles` 的物件寫法，會拒絕匯入這個包。
- **圖：** 請畫成**朝右**。舞台把圖的中心對齊 `from`，1 個圖像素是 1 基準像素，再乘上「大小」，然後轉到飛行的方向；往左半邊飛時再上下翻一次，圖才不會倒過來。`object` 是 spritesheet 時只用第一格，不播動畫。圖的大小沒有另外的上限，只有第 1 節匯入的上限。飛行物件畫在所有角色之上、名牌之下，不受 `bounds` 裁切，也不接滑鼠。
- **通用物件：** 沒給 `object`、它不是 `projectiles` 的 key，或圖還沒載好、載入失敗時，舞台改畫自己的東西：彩球、星星、石頭、葉子、紙團隨機一種，約 24 基準像素，再乘上「大小」。不會什麼都不丟，也不會報錯。`object` 是對的、只是圖還沒有時，只有樣子是通用的，速度與射程仍照 manifest。飛到一半圖沒了（包被移除或換版本），就改成通用的樣子飛完。
- **打中：** 看的是飛行物件的**中心點**，不是圖的外框。中心點這個 tick 走過的整段路碰到別的角色的 `hitbox`，就算打中，**碰到邊也算**（跟 `proximity` 的 `touch` 不同）；飛得再快也不會穿過去。角色在這個 tick 內的移動也算（遊走、招式、被使用者拖著走）：衝過飛行物件的角色一樣會被打中。原地轉身、改「大小」，或換螢幕時被舞台挪位置不算移動。`hitbox` 跟滑鼠範圍、`proximity` 是同一組。打中的是路上最先碰到的那隻，不一定是 `target`：別的角色擋在中間就打中它。出發點已經在別的角色的 `hitbox` 裡時，下一個 tick 就打中那隻，通常還沒看到東西飛就結束了，就算它不是 `target` 也一樣。一個東西只打中一隻，打中就消失；永遠不會打中發射的角色自己，同一包的其他角色照樣會。
- **沒打中：** 飛滿射程，或中心點離開畫布邊緣超過 100 DIP，就消失，沒有事件，包不會知道。乘上「大小」後長度超過約 200 DIP 的圖，消失時可能還有一截看得到。`from` 本身就在畫布外超過 100 DIP 的，就算朝畫面裡飛也會馬上消失（除非下一個 tick 就飛回 100 DIP 以內）。
- **飛行中：** 發射的角色離場、包被移除，東西都繼續飛，也照樣能打中。系統睡眠、螢幕鎖定或使用者選「暫停」時停在原處（「暫停」時跟角色一起不畫），恢復後接著飛。畫面上沒有任何角色時全部消失。
- **上限：** 同一個 actor 任何 1 秒內最多發射 5 次，多的丟棄，並記錄包 id 與 `fire-rate-limited`。同一個 actor 同時最多有 20 個在飛，再多就不發射，這種不記錄，但一樣算進那 5 次。
- **不會發射的情況：** 沒帶 `from`（或根本沒有第二個參數）、`from` 的 `x`、`y` 不是有限的數字或有多的欄位、`object` 不是字串、`target` 不是 `actorId` 的格式（1～64 字元的字串）、`angle` 不是有限的數字。`target: null`、`object: null` 也是格式錯，不等於沒寫。這些都是整次呼叫丟棄，並記錄包 id 與 `invalid`；`fromActorId` 不是己方的 actor 時記 `not-own-actor`。`stage.fire` 沒有回傳值，包不會知道有沒有發射出去。舞台還沒替角色找到位置時也不發射，這種不記錄。
- **宣告 1.0 的包：** 也可以發射，`from`、`angle` 與 `projectiles` 的兩種寫法都能用；`from` 一樣必填，只寫 `{ target, object }` 的舊寫法會被丟棄。它的角色一樣會被打中，但它收不到 `hit`。請照角色**面向左**來寫 `from` 與 `angle`（往前是 180）：角色面向右時，舞台把這兩個跟著畫面左右翻（第 9 節）。宣告 1.1 的包舞台不翻，由包依 `motion.facing` 自己給，如上面的範例。

**`stage.hold` 與 `stage.face`（定案）：** 宣告 1.0 的包也能用。只對己方角色有效，`actorId` 是別包的角色時整則丟棄並記錄包 id。兩個都不給座標，也不能指定位置。

- **優先順序：** 被使用者捏著 > 包的招式（見下面的 `stage.move`）> 狀態的招式（3.4 的 `stateMoves`）> 走回停留點（5.1）> 使用者關掉「是否遊走」（`wander.enabled` 的有效值是 `false`，包自己在 `defaults` 關掉的也算） > 包的 `stage.hold` > 遊走。想讓角色站著不走、又能轉向，請讓遊走維持開啟，改用 `stage.hold(actorId, true)`。
- **`stage.hold(actorId, true)`：** 角色從下一個 tick 起停在當下的位置，直到 `stage.hold(actorId, false)`。停住的角色被使用者拖走，就停在放下的地方。停住的角色跑完招式會走回停的地方（5.1）。
- **`stage.hold(actorId, false)`：** 被 `hold` 停住的角色照平常先停一段時間（5.1 的 `activity`），再從原地走，不會馬上動。沒被停住的角色照原樣繼續，不會因此停下。
- **舞台記得最後一次的 `hold`：** 角色被捏著、或使用者關掉遊走時呼叫也會記住，只是當下看不出效果；等使用者放開角色或重新打開遊走，就照最後一次的走。重複呼叫同一個值跟呼叫一次一樣。
- **`stage.face`：** 站著的角色馬上轉向，位置不變。走路中的角色（幾乎垂直地走也算）被轉到目前沒面向的那一邊時，會就地停下、轉過去，照平常先停一段時間再走（角色不會倒退走）；本來就面向那邊的，沒有變化。角色被捏著、使用者關掉遊走、正在跑招式、正在走回停留點（5.1），或舞台還沒替角色找到位置時沒有效果，事後也不補轉（`hold` 在這些時候都會記住）。`stage.move` 之後、招式在下一個 tick 開始之前呼叫的照常轉向，轉過去的方向就是招式的「前」（3.4）。要固定面向的 1.1 包，等使用者放下角色、`motion.held` 變回 `false` 後再呼叫一次 `stage.face`；宣告 1.0 的包收不到 `motion`，做不到這點。
- **面向不會鎖住：** 角色之後自己走起來，面向就照走的方向（5.1）。要固定面向，先 `stage.hold(actorId, true)` 再 `stage.face`。
- **只在狀態改變時呼叫：** 例如進入某個狀態時 `hold(true)`、離開時 `hold(false)`。不要每一格都呼叫 `stage.face`：角色每次往另一邊走都會被叫停，而且這些呼叫跟 `draw` 共用每包的訊息頻率（8.4）。
- **沙盒重建後要重新呼叫：** 包的沙盒沒了（執行失敗、換版本、移除）時，它停住的角色全部恢復遊走，因為新的沙盒不知道舊的說過什麼。收到 `init` 後，該停住的角色請再 `hold` 一次。角色離場時，它的 `hold` 也跟著消失。

**`stage.move`（定案）：** 宣告 1.0 的包也能用。`key` 是這個 actor 的角色在 manifest `moves` 裡宣告的招式 key（3.4）。

- **跑一次：** 角色從下一個 tick 起，從當下的位置開始跑這個招式，跑完照 5.1 的「招式」處理。遊走中走到一半的會就地停下再開始；正在跑 `stateMoves` 的招式（3.4）或正在走回停留點的，也從當下的位置改跑這個。走回停留點的期間 `stage.face` 沒有效果，所以這時叫的招式以走回去的方向為「前」。
- **重複呼叫：** 招式跑到一半再呼叫（同一個或別的 key），從當下的位置從頭跑新的。同一個 tick 前呼叫好幾次，以最後一次為準。
- **`stage.move(actorId, null)`：** 停止正在跑的招式，照「跑完」處理；沒有招式時沒有效果，也不報錯。停的是包叫的招式時，之後 `stateMoves` 的招式（3.4）從頭跑；停的是 `stateMoves` 的招式時，這個狀態期間不再跑，狀態改變後才照新狀態跑；沙盒重建（換版本、執行失敗後重來）後，就算狀態沒變也從頭跑，因為新的沙盒不知道舊的停過它。停住的角色在兩圈之間（走回停留點，或被放下後先停的那段時間）沒有招式在跑，這時呼叫 `null` 沒有效果；要停掉循環，請在 `motion.move` 不是 `null` 時呼叫。要明確傳 `null`：沒給第二個參數（`undefined`）會照上面的參數規則丟 `TypeError`。
- **丟棄的情況：** `actorId` 是別包的角色時整則丟棄並記錄包 id 與 `not-own-actor`；`key` 不是這隻角色的招式時整則丟棄並記錄包 id 與 `unknown-move`，正在跑的招式不會中斷。`key` 不是 id 格式（2.2）時記 `invalid`。
- **沒有效果的情況：** 角色被使用者捏著（放開後也不補跑），或舞台還沒替角色找到位置。這些不記錄。
- **沙盒沒了：** 包的沙盒沒了（執行失敗、換版本、移除）時，它的角色正在跑的招式全部中止，照「跑完」處理；跟 `hold` 一樣，新的沙盒要重新呼叫。角色離場時招式也跟著消失。
- **不要每一格都呼叫：** 每次呼叫都會從頭跑，而且這些呼叫跟 `draw` 共用每包的訊息頻率（8.4）。要知道招式跑完沒，看 `motion.move`（第 7 節）。

**`stage.interact`（定案）：** 讓己方角色主動對某幾隻角色做一個動作，例如打招呼。舞台只判斷對象在不在場、夠不夠近，然後通知大家（第 7 節的 `interact`）；動作長什麼樣，由各包自己演。

```js
// 宣告 1.1 的包，在 frame 處理函式裡：me 是己方的 actorId，other 是想打招呼的那隻；
// nextGreetAt、wave 是包自己的變數，一開始是 0 與 null
if (message.t >= nextGreetAt) {
  nextGreetAt = message.t + 10000;
  stage.interact(me, { kind: 'greet', targets: [other] });
}
for (const event of message.events) {
  if (event.type !== 'interact') continue;
  if (event.actorId === me) {
    // 舞台真的送出去了才演：朝對方那邊揮手
    wave = { side: event.side, until: message.t + 1000 };
  } else if (event.targetId === me) {
    // 有人對我做動作：對方在相反的一邊
    const side = event.side === 'left' ? 'right' : 'left';
    wave = { side, until: message.t + 1000 };
  }
}
```

| 欄位 | 規則 |
|---|---|
| `kind` | 必填，下表的五種之一。包不能自訂 |
| `targets` | 必填，1～8 個 `actorId` 的陣列，由包自己挑：`init`、`enter` 與其他事件裡看過的都可以用，哪一包的角色都可以 |

| `kind` | 意思 | 距離 |
|---|---|---|
| `greet` | 打招呼 | 不限 |
| `cheer` | 加油 | 不限 |
| `high-five` | 擊掌 | 要靠近 |
| `tease` | 逗對方 | 要靠近 |
| `gift` | 送東西 | 要靠近 |

- **靠近：** 兩隻的 `hitbox` 重疊，或對方的 `hitbox` 進到發起角色的 `near` 範圍（3.3）。只看發起的那隻的 `near`；它沒寫 `near` 時，要重疊才算。判斷用呼叫當下的位置，跟 `proximity` 是同一組框。
- **會跳過的對象：** 不在場、舞台還沒替它找到位置、就是發起的角色自己、同一個寫了兩次（只送一次），以及要靠近的動作離得太遠。只跳過那一個，其他對象照送，也不記錄。
- **沒有回報：** `stage.interact` 沒有回傳值。要知道送到了誰，看自己收到的 `interact` 事件，`actorId` 是己方那隻的就是。
- **不移動也不轉向：** 要面向對方，自己依 `side` 呼叫 `stage.face`。
- **上限：** 同一個 actor 任何 2 秒內最多 1 次，沒有任何對象送到的也算一次；多的整則丟棄，並記錄包 id 與 `interact-rate-limited`。要對好幾隻做同一個動作，請寫在同一次的 `targets` 裡。
- **丟棄的情況：** `actorId` 是別包的角色時整則丟棄並記錄包 id 與 `not-own-actor`；`kind` 不在清單裡、`targets` 是空的、超過 8 個或不是 `actorId` 的陣列、少了其中一個欄位時，整則丟棄並記錄包 id 與 `invalid`。舞台還沒替發起的角色找到位置時也不送，這種不記錄。
- **宣告 1.0 的包：** 也可以呼叫，但收不到 `interact` 事件，所以不會知道送到了誰，也不會知道有人對它的角色做了什麼。

**`stage.canvas` 與 `stage.snapshot`（定案）：**

- `stage.canvas(actorId, width, height)` 回傳這個 actor 專用畫布的 2d context。第一次呼叫時建立畫布；之後尺寸一樣就回傳同一個 context，尺寸不同就改成新尺寸。改尺寸會清空畫布，也會把 2d 的狀態（transform、`fillStyle`、`font` 等）重設成預設值，改完要重新設定。`width`、`height` 是 1～512 的整數，單位是像素。
- `stage.snapshot(actorId)` 把畫布目前的內容變成 `ImageBitmap` 回傳，畫布隨即清空。每一格的用法是：`stage.canvas` → 整張畫完 → `stage.snapshot` → 放進這格的 `bitmap` 指令（規則見 8.1）。
- **每格每個 actor 一次：** 同一個 actor 在收到下一則 `frame` 之前只能呼叫一次 `stage.snapshot`，第二次丟 `TypeError`；收到下一則 `frame` 後可以再呼叫。
- **一則最多幾張：** 送出前，Worker 會數抄本（8.1「送出的是抄本」）裡不重複的 `ImageBitmap`，連藏在指令以外其他欄位的也算；藏在 `Map` 等抄不了的地方時，整則根本不送（`draw-not-cloneable`）。比這包目前的 actor 多時，這則 `draw` 不送出，跟指令數超過上限一樣整則丟棄並記錄包 id；下一格照常收到 `frame`。
- **只有 2d：** 拿到的 context 的 `canvas` 屬性是 `undefined`，從 context 拿不到畫布本身，也拿不到 `OffscreenCanvas`，所以開不了 webgl、webgl2。Compartment 裡也沒有 `OffscreenCanvas`（第 10 節的原則）。
- **context 是宿主物件：** `stage.canvas` 回傳的 context，以及它的方法回傳的物件（`getTransform()` 的 `DOMMatrix`、`getImageData()` 的 `ImageData`、漸層、圖樣等），都是瀏覽器提供的宿主物件，是第 10 節原則的例外。它們可能帶出 Compartment 裡沒有的東西（例如 `DOMMatrix` 的 `toFloat32Array()` 回傳 `Float32Array`）；只拿它們來畫圖，不要依賴這些額外的東西。
- **丟 `TypeError` 的情況：** `actorId` 不是這包的 actor（別包的、不存在的）；角色沒有 `advancedBitmap`；`width`、`height` 不是 1～512 的整數；還沒呼叫過 `stage.canvas` 就 `stage.snapshot`；同一格對同一個 actor 第二次 `stage.snapshot`；舞台無法建立或讀取畫布。
- **畫布跟著 actor：** actor 離場（`despawn`）時它的畫布一起釋放。收到 `init`（沙盒重建後），或同一個 `actorId` 又收到 `spawn` 時，舊的畫布也會釋放。之後要重新呼叫 `stage.canvas`：用舊的 context 畫的東西不會出現，直接 `stage.snapshot` 會丟 `TypeError`。

### 8.3 節拍

- 節拍由舞台掌管，每個 tick 對有 actor 的包送一則 `frame`。最後一個己方 actor 離場後，還會再收到一則 `actors` 為空的 `frame`，帶著它的 `leave`；之後到下一個己方 actor 出現前不再收到 `frame`。
- 每一包同時最多只有一則 `frame` 在途。上一則還沒回，這一格就跳過這包，不排隊。`frame` 處理函式丟出例外、不存在、或回傳值無法傳送（例如含函式或 Promise）時，這則 `frame` 視為沒有 `draw`（記錄包 id），下一格照常送。
- 舞台每次畫面更新，都用這包最後一則有效的 `draw`，不會等包。
- 所以 `frame` 處理函式太慢，角色就會掉格：畫面停在上一則 `draw`，中間的 tick 包收不到。動畫請依 `frame.t` 計算，不要假設每格相隔固定時間。

出處：`_bmad-output/implementation-artifacts/epic-3-context.md`「Technical Decisions」的節拍與繪圖。

### 8.4 沙盒的生命週期與執行失敗

**生命週期：**

- 一包的第一隻 actor 出現時，舞台建立這包的沙盒，並送出 `init`。
- 最後一隻 actor 離場後，經過一段時間（`sandboxIdleMs`）就銷毀沙盒，包記住的狀態全部消失。之後再有 actor 出現，是新的沙盒、新的 `init`。

**執行失敗：** 以下任一情況，舞台都視同這包執行失敗：

- 心跳逾時：舞台每 30 個 tick（約 1 秒）送一次心跳給包所在的 Worker，由 Worker 的 bootstrap 在 Compartment 外回應，包的程式看不到。連續 150 個 tick（約 5 秒）沒有回應就是逾時。Worker 在執行包的任何處理函式（不只 `frame`）時都回應不了心跳；逾時從上一次回應起算，心跳又每 30 個 tick 才送一次，所以任何處理函式卡住約 4 秒以上（例如進了無窮迴圈），就可能逾時。
- 連續 `drawTimeoutMs`（10 秒，即 300 個 tick）沒有有效的 `draw`：只在這包有己方 actor 時累計，收到有效的 `draw`（空的也算）就重新計算。被丟棄的 `draw`（包括超過 8.1 的上限）、沒有 `draw` 的 `frame`（8.3），以及一直沒回的 `frame`，都不是有效的 `draw`。
- 開機失敗：例如入口求值丟錯、工廠沒有回傳 `handlers`，或沙盒建立後 10 秒內沒有開機完成。
- 未捕捉的例外，或沒有處理的 Promise rejection。

心跳與 `drawTimeoutMs` 只用 tick 計，不看牆上時間，而且只計舞台實際處理到這包的 tick：系統睡眠、螢幕鎖定、使用者選「暫停」、畫布的 WebGL context 遺失，以及這包的外觀（manifest 與素材資料）還沒載入的期間，都不計。開機逾時例外：它從建立沙盒起算 10 秒，看的是實際經過的時間，不是 tick。

`stage.*` 呼叫超過頻率（8.2 的 `stage.log` 限速、`stage.fire` 與 `stage.interact` 每個 actor 的上限，以及每包的訊息頻率）時，只丟掉多出來的，本身不算執行失敗。但 `stage.*` 呼叫和 `draw` 共用每包的訊息頻率：一直把它用滿，`draw` 也會被丟掉，連續 `drawTimeoutMs` 沒有有效的 `draw` 時，這包就判為執行失敗。

失敗時，舞台會這樣處理：

1. 移除這包的沙盒，它的角色不論狀態都改演佔位（3.2 的外觀），被 `stage.hold` 停住的恢復遊走、正在跑的招式中止（8.2；仍停住的，例如使用者關掉遊走，走回停留點），並回報執行失敗。演佔位的期間不跑 `stateMoves` 的招式（3.4）。
2. 前 3 次失敗：自動重建沙盒，保留原本的 `actorId`，重新送 `init`（現場所有 actor）。重建的沙盒開機期間，角色仍演佔位，直到它回第一則有效的 `draw`；那之後 `stateMoves` 的招式從頭跑。
3. 次數以同一包的同一個版本、在本次執行中計算（開機失敗也算一次）。第 4 次失敗起不再重建，並把這個版本標為失敗：
   - 它等同沒有上場：離開池子，畫面上它的角色立刻換成池子裡的其他角色（新的 `actorId`）；池子沒有別的角色時，角色收回，session 仍留在清單。「上場」的勾選與設定都不變。
   - 角色包頁面顯示「執行失敗，這次執行已停用」與第 4 次失敗的原因；前幾次的原因只寫在運行紀錄裡。
   - 示範模式照常示範它，示範中的角色留在台上演佔位。示範的角色全部離場超過 `sandboxIdleMs` 後再示範它，沙盒會重新開機一次。
   - 重新匯入這包（任何版本，同一個版本也算）或移除它，就清掉標記與次數，次數從 0 算起。重新匯入同一個版本時，角色還在台上的話（例如示範中），舞台會重建沙盒，角色先演佔位，直到它回第一則有效的 `draw`；匯入新版本時，舞台改用新版本開新的沙盒。
   - 使用者改了這包任何一個角色的值，也會清掉標記與次數，讓包用新的值再試一次：編輯頁的固定參數與包參數都算，不論是存檔、還原，還是「在畫面上預覽」時的修改，以及放棄修改或結束預覽。原本標為失敗、角色還在台上的話，舞台會重建沙盒。值沒有變就維持失敗，別的包的標記與次數不動。
   - 標記與次數只存在本次執行，不會寫進角色包；重新啟動 app 後就沒有了。

一包失敗只影響它自己，其他角色不受影響。

出處：`_bmad-output/implementation-artifacts/epic-3-context.md`「Technical Decisions」的沙盒載入鏈、「Requirements & Constraints」的失敗與換角色。

## 9. 版本規則

- 包的 `apiVersion` 與舞台相容的條件：**主版號相同，而且包的 minor ≤ 舞台的 minor**。安裝與載入時都會檢查。
  - 包的 minor 比較新：拒絕，並顯示「需要舞台 API ≥ x.y」。
  - 主版號不同（不論較新或較舊）：拒絕。
- 舞台檢查 `apiVersion` 時只讀這個欄位。所以較新 minor 的 manifest 就算多了欄位，看到的也是版本訊息，而不是籠統的格式錯誤。
- API 演進的方式：
  - 新增訊息、指令或欄位：升 minor。
  - 移除，或改變原本的意思：升 major。
  - 1.1 在 app 第一次發行時凍結：發行前加的都算 1.1，發行後再加就升 1.2。
- 舞台只送包宣告的 minor 以內的訊息與欄位。即使如此，包仍必須**忽略不認得的訊息與欄位**。
- 舞台目前實作 **1.1**，宣告 1.0 或 1.1 的包都能安裝與執行。
- 1.1 包括 `frame` 裡每個 actor 的 `motion`（`moving`、`facing`、`held`、`move`、`step`、`progress`、`returning`），`grab`、`proximity`、`hit`、`interact`、`state-broadcast` 事件（第 7 節），`stage.fire` 的 `from` 與 `angle`、`stage.move`、`stage.interact`（8.2），manifest 角色的 `moves` 與 `stateMoves`（3.4），以及 `projectiles` 的物件寫法（2.1）。`proximity` 用到的 manifest 角色 `near`（3.3）、`moves`、`stateMoves`、`stage.move`、`stage.interact`、`stage.fire` 的這兩個欄位與 `projectiles` 的物件寫法，宣告 1.0 的包也可以用。停住的角色跑完招式後走回停留點（5.1）不分包宣告的版本。

**宣告 1.0 的包往右走時由舞台鏡像：** 1.0 的包收不到 `motion`，看不到面向，所以舞台假設 1.0 的包都把角色畫成**面向左**。角色面向右時，舞台以本地原點（腳底中心）為軸把整隻角色左右翻轉：sprite、`bitmap`、粒子、佔位、`bounds` 裁切、`hitbox`（滑鼠、碰撞與被打中的範圍）、`near`、`stage.fire` 的 `from` 與 `angle` 都跟著翻（x 變成 −x，`angle` 0 與 180 對調），名牌的位置用翻過的 `anchor`，但名牌上的字不翻。面向左時照原樣畫。宣告 1.1 的包舞台不翻，由包依 `motion.facing` 自己換圖。所以 1.0 的包若有左右不對稱的文字或圖案，往右走時會是反的；要避免就宣告 1.1 自己處理面向。

**宣告 1.1 的包：** 舞台不會替它翻 `bounds`、`hitbox`、`anchor`，兩個面向都用 manifest 寫的同一組。所以請讓這三個以 x = 0 左右對稱，或寬到兩個面向的畫面都放得下；否則角色面向右時，畫面可能被 `bounds` 裁掉、滑鼠範圍、碰撞範圍、被打中的範圍或名牌位置對不上身體。`stage.fire` 的 `from` 與 `angle` 也不翻，由包依面向給。`near` 例外：不論 1.0、1.1，角色面向右時舞台都會把它翻轉（3.3）。

**更新已安裝的包：**

- 匯入的包 id 已經安裝過時，舞台會顯示新舊名稱與版本，使用者確認後才替換。版本比已安裝的舊（降版）時另外警告。
- 安裝先解到暫存，成功才替換，失敗就回復舊版。
- 角色 id 是跨版本的穩定身分。改了角色 id，等於舊角色消失：畫面上的它會換成池子裡的其他角色，使用者對它的設定也不再套用。
- 使用者的參數調整以參數 key 記錄。參數 key 改名後，舊的調整就不再套用，改用新宣告的 `default`。

出處：`_bmad-output/implementation-artifacts/epic-3-context.md`「Requirements & Constraints」的匯入與失敗與換角色、「Technical Decisions」的 `.awpet` 與 manifest、參數有效值。

## 10. 包程式裡不能用的東西

原則：入口程式在 SES Compartment 裡執行。裡面只有 ECMAScript 的內建物件（其中幾個也被拿掉，見下）、SES 自己放的少數幾個全域（例如 `harden`、`TextEncoder`、`TextDecoder`），以及工廠拿到的 `stage`。瀏覽器或 Worker 提供的宿主 API 一律沒有。

常見的影響：

- `performance.now()`：沒有。時間請用 `frame.t`。
- `crypto.getRandomValues`：沒有。亂數請用 `stage.random(actorId)`。
- `Intl`：沒有，`toLocaleString` 這類依語系的格式化不能依賴。
- `self`、`postMessage`、`navigator`、`location`：都沒有。包只能透過 `frame` 的回傳值與 `stage` 跟舞台溝通。
- ECMAScript 內建物件中，SES 也拿掉了 `SharedArrayBuffer`、`Atomics`、`WeakRef`、`FinalizationRegistry`。

**Compartment 裡沒有：**

- `Date.now()`、`new Date()`（不帶參數）、`Date()`：呼叫會丟錯。時間請用 `frame.t`。
- `Math.random()`：呼叫會丟錯。亂數請用 `stage.random(actorId)`。
- `console`：請用 `stage.log`。
- 計時器：`setTimeout`、`setInterval`、`requestAnimationFrame`、`queueMicrotask` 等。動畫請依 `frame.t` 計算。
- `Float16Array`、`Float32Array`、`Float64Array`。

**沒有 `crypto.subtle`**：包所在的 Worker 不是 secure context。

**已移除：**

- `Iterator.prototype.join`、`Iterator.prototype.includes`：目前的 SES 不認得這兩個方法，所以先移除。
- 網路、儲存與 Worker 相關的 API：`fetch`、`XMLHttpRequest`、`WebSocket`、`EventSource`、`WebTransport`、`importScripts`、`Worker`、`SharedWorker`、`indexedDB`、`caches`。

## 11. 尚未定案的部分

以下細節在後續版本實作時確定，屆時會更新本文件。在那之前，請不要依賴這些行為的任何一種結果：

- **`stage`：** 各方法的確切呼叫方式（沙盒實作時確定；`stage.fire`、`stage.hold`、`stage.face`、`stage.move`、`stage.interact`、`stage.canvas`、`stage.snapshot` 已定案，見 8.2），以及 `stage.random` 回傳值的範圍。
- **訊息：** 訊息到達的順序，例如同一個 tick 的 `spawn`、`params`、`meta` 與 `frame` 誰先誰後。
- **handlers：** 哪些處理函式必須提供，以及 `handlers` 有不認得的鍵時怎麼處理。範例包六種都有寫，鍵也只用訊息名稱。
- **沙盒：** `sandboxIdleMs` 的時間數值。

已定案、移到正文的：佔位時 `frame` 送的狀態（原狀態）、佔位的範圍與滑鼠（都在 3.2）；`drawTimeoutMs` 與心跳逾時的數值、超過上限何時算執行失敗（8.1、8.4）；`draw` 漏掉己方 actor 的處理、sprite 的座標與像素換算、spritesheet JSON 的欄位、粒子 preset 的清單與 `params`、發射器與粒子數的上限、`bitmap` 的上限與規則（都在 8.1）；`stage.canvas` 與 `stage.snapshot` 的呼叫方式、`stage.fire` 的欄位與行為、`stage.hold`、`stage.face`、`stage.move` 與 `stage.interact` 的行為（都在 8.2）；招式 `moves` 的段落與上限、`stateMoves` 的循環（3.4），以及停住的角色走回停留點（5.1）。圖片格式也已定案：v1.0 只收 PNG（第 1 節）。
