/**
 * The 角色包 page: it lists the installed packs (上場, and 加入池子 and
 * 編輯… per character; 匯出… and 移除… per pack, with how the export went
 * and the removal asked on the pack's row; PackList.tsx) above the import
 * (匯入角色包…, how it went, the replace confirmation; PackImport.tsx).
 */
import type { PanelsApi } from '../shared/preload-api';
import type { StageViewSnapshot } from '../shared/stage-view';
import { PackImport } from './PackImport';
import { PackList } from './PackList';

/** 角色包: the installed list (PackList), then the import (PackImport). */
export function Packs({
  awp,
  snapshot,
}: {
  awp: PanelsApi | undefined;
  snapshot: StageViewSnapshot | null;
}) {
  if (snapshot === null) {
    return <p className="coming-soon">讀取中…</p>;
  }
  return (
    <>
      <PackList awp={awp} snapshot={snapshot} />
      <PackImport awp={awp} snapshot={snapshot} />
    </>
  );
}
