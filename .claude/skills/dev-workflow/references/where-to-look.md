# 查找索引:哪種需求先看哪裡

挑最接近的 1~2 列就好,不要全部讀。程式和這份索引不一致時,以程式為準,並回報使用者。

- **AD** 是架構決定,在 `_bmad-output/planning-artifacts/architecture/architecture-gundam-pet-2026-11-02/ARCHITECTURE-SPINE.md`。用 `### AD-20 ` 這種標題搜尋行號,只讀那一段。
- 這個資料夾被 `.ignore` 排除,搜尋時要明確寫出路徑。

| 需求類型 | 先看的 AD | 程式入口 |
|---|---|---|
| 設定面板的畫面或欄位 | AD-20、AD-23 | `src/panels/`、`src/shared/settings.ts`、`src/main/settings/store.ts` |
| 角色編輯、參數、預覽 | AD-11、AD-15、AD-23 | `src/panels/character-edit.ts`、`src/main/settings/characters.ts`、`src/main/pool/demo-mode.ts` |
| 新增或修改 IPC 通道 | AD-20、AD-24 | `src/shared/ipc.ts`、`src/main/ipc/register.ts`、`src/preload/invoke.ts` |
| main 推資料給畫面 | AD-3、AD-20 | `src/shared/stage-view.ts`、`src/main/stage-view/stage-view.ts`、`src/main/ipc/push.ts` |
| 存檔格式、舊檔相容 | AD-3、AD-23 | `src/main/persist/migrate.ts`、`src/main/settings/migrations.ts` |
| 角色移動、招式、碰撞、拖曳 | AD-10、AD-18、AD-27 | `src/overlay/world/` |
| 角色怎麼畫、名牌、粒子 | AD-9、AD-17 | `src/overlay/renderer/scene.ts`、`src/overlay/renderer/pixi-stage.ts` |
| 角色包 API、訊息、繪圖指令 | AD-8、AD-16、AD-17 | `src/shared/pack-api/`、`src/overlay/pack-host/`、`docs/pack-api-v1.md` |
| 角色包匯入、移除、換版 | AD-13、AD-19 | `src/main/packs/importer.ts`、`src/main/packs/store.ts` |
| 沙盒、包當掉 | AD-7、AD-19 | `src/overlay/pack-host/host.ts`、`src/main/packs/runtime-failures.ts` |
| session 偵測、狀態判斷 | AD-4、AD-5、AD-21 | `src/main/detection/` |
| 哪個 session 配哪個角色 | AD-12、AD-22 | `src/main/pool/assign.ts`、`src/main/pool/store.ts` |
| 視窗、選單列、多螢幕 | AD-14、AD-24 | `src/main/windows/` |

## 其他資料(只搜尋,不要整份讀)

| 想知道 | 位置 |
|---|---|
| 以前在哪裡出過錯 | `_bmad-output/implementation-artifacts/review-patterns.md` |
| 之前延後沒做、留給這次的事 | `_bmad-output/implementation-artifacts/deferred-work.md` |
| 角色包作者看到的規則 | `docs/pack-api-v1.md` |
