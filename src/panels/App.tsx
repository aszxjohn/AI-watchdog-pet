/**
 * The panel window: page navigation on the left, the selected page on the
 * right, and a status bar with the app version and the StageView line
 * (panel-status.tsx).
 *
 * The page comes from the URL fragment (`#/<page id>`, src/shared/panels.ts):
 * main opens the window on a page by loading that fragment, and the links on
 * the left change it. Each page is a file of its own, which says what the
 * page shows: 舞台設定 (StageSettings.tsx), 管理 session (Sessions.tsx),
 * 角色包 (Packs.tsx) and 角色編輯 (character/CharacterEdit.tsx).
 *
 * The 角色編輯 page's fragment may also name the character
 * (`#/character/<packId>/<characterId>`), and 管理 session's a session
 * (`#/sessions/<encoded key>`, Story 4.3: a character's 管理 session menu
 * item), whose row is then marked and scrolled into view; a session not
 * listed marks nothing. While the 角色編輯 page has unsaved
 * changes, a fragment for another page or character is not shown at once:
 * the page asks 放棄 or 留下 first (panelNavigation,
 * character/navigation.ts). Closing the panel drops them without asking.
 *
 * Renderer state only ever comes from StageView (AD-20): a setting changes
 * through `settings.patch` (上場 and 加入池子 too), a release through
 * `pool.setReleased` / `pool.setReleasedMany`, a lock through
 * `pool.setLocked` / `pool.setLockOn`, an import through `packs.choose` /
 * `packs.confirm`, an export through `packs.export` and a removal through
 * `packs.remove`, and the page shows the outcome once StageView brings it
 * back, never earlier. A character's fixed and pack parameters change
 * through `settings.patch` too. The preview goes through `demo.*`: the
 * bar's `pickCharacter` / `pickState` / `stop`, and the draft, sent by
 * App itself on every page (`setDraft`, null off the editing page), so
 * leaving the page takes the preview back to the saved values.
 */
import { useEffect, useMemo, useState } from 'react';
import { PRODUCT_NAME } from '../shared/constants';
import { PANEL_PAGES, panelPageHash, type PanelTarget } from '../shared/panels';
import type { PanelsApi } from '../shared/preload-api';
import { CharacterEdit } from './character/CharacterEdit';
import type { CharacterDraft } from './character/draft';
import { panelNavigation } from './character/navigation';
import {
  characterPreviewSync,
  createPreviewDraftSender,
} from './character/preview';
import { currentHashTarget, followHashTarget } from './hash-page';
import { Packs } from './Packs';
import { Status, useStageView, useVersionLine } from './panel-status';
import { Sessions } from './Sessions';
import { StageSettings } from './StageSettings';

/**
 * What the URL fragment selects (a page, and on 角色編輯 a character),
 * following later fragment changes.
 */
function useHashTarget(): PanelTarget {
  const [target, setTarget] = useState(() => currentHashTarget(window));
  useEffect(() => followHashTarget(window, setTarget), []);
  return target;
}

export function App({ awp }: { awp: PanelsApi | undefined }) {
  const urlTarget = useHashTarget();
  const version = useVersionLine(awp);
  const stageView = useStageView(awp);
  // The 角色編輯 page's unsaved changes live here, so a URL change can be
  // held back (and asked about) before that page goes away.
  const [draft, setDraft] = useState<CharacterDraft | null>(null);
  const navigation = panelNavigation(
    stageView.snapshot?.view ?? null,
    draft,
    urlTarget,
  );
  const { dropDraft } = navigation;
  useEffect(() => {
    if (dropDraft) {
      setDraft(null);
    }
  }, [dropDraft]);
  // The preview's draft (Story 5.3) is sent from here, whatever the page:
  // leaving the editing page sends null.
  const previewSender = useMemo(
    () => (awp === undefined ? undefined : createPreviewDraftSender(awp.demo)),
    [awp],
  );
  const previewSync = characterPreviewSync(
    stageView.snapshot?.view ?? null,
    navigation.shown,
    draft,
  );
  // After every render: follow sends only what changed.
  useEffect(() => {
    previewSender?.follow(previewSync);
  });
  const page = navigation.shown.page;
  const current = PANEL_PAGES.find((entry) => entry.id === page);

  return (
    <div className="panel">
      <nav className="panel-nav" aria-label="面板頁面">
        <p className="panel-brand">{PRODUCT_NAME}</p>
        <ul>
          {PANEL_PAGES.map((entry) => (
            <li key={entry.id}>
              <a
                href={panelPageHash(entry.id)}
                aria-current={entry.id === page ? 'page' : undefined}
              >
                {entry.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <main className="panel-page" data-page={page}>
        <h1>{current?.label}</h1>
        {page === 'settings' ? (
          <StageSettings awp={awp} snapshot={stageView.snapshot} />
        ) : page === 'sessions' ? (
          <Sessions
            awp={awp}
            snapshot={stageView.snapshot}
            selected={navigation.shown.session}
          />
        ) : page === 'character' ? (
          <CharacterEdit
            awp={awp}
            snapshot={stageView.snapshot}
            requested={navigation.shown.character}
            draft={draft}
            onDraft={setDraft}
            asking={navigation.leaving !== null}
            stayHash={navigation.stayHash}
          />
        ) : (
          <Packs awp={awp} snapshot={stageView.snapshot} />
        )}
      </main>
      <footer className="panel-status">
        <Status id="app-version" line={version} />
        <Status id="stage-view" line={stageView.line} />
      </footer>
    </div>
  );
}
