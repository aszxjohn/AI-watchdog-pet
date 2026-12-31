/**
 * The panel's status bar lines (the app version and the StageView line),
 * and the StageView subscription the status bar and every page share
 * (AD-20): the pages are given its latest snapshot and nothing else.
 */
import { useEffect, useState } from 'react';
import { PRELOAD_API_KEY } from '../shared/constants';
import type { PanelsApi } from '../shared/preload-api';
import type { StageViewSnapshot } from '../shared/stage-view';
import { stageViewStatusText } from './display-options';

interface StatusLine {
  readonly text: string;
  readonly error: boolean;
}

const MISSING_PRELOAD = `window.${PRELOAD_API_KEY} 不存在，preload 沒有載入`;

function pending(text: string): StatusLine {
  return { text, error: false };
}

function failure(text: string, ...details: unknown[]): StatusLine {
  console.error(`[panels] ${text}`, ...details);
  return { text: `錯誤：${text}`, error: true };
}

export function useVersionLine(awp: PanelsApi | undefined): StatusLine {
  const [line, setLine] = useState(() => pending('讀取版本中…'));
  useEffect(() => {
    if (awp === undefined) {
      setLine(failure(MISSING_PRELOAD));
      return undefined;
    }
    let active = true;
    awp.app.getVersion().then(
      (result) => {
        if (!active) {
          return;
        }
        setLine(
          result.ok
            ? pending(`版本 ${result.data}`)
            : failure(
                `無法取得版本（${result.error.code}：${result.error.message}）`,
              ),
        );
      },
      (error: unknown) => {
        if (active) {
          setLine(failure('無法取得版本', error));
        }
      },
    );
    return () => {
      active = false;
    };
  }, [awp]);
  return line;
}

interface StageViewState {
  /** The latest StageView, or null until the first snapshot arrives. */
  readonly snapshot: StageViewSnapshot | null;
  readonly line: StatusLine;
}

/** The StageView subscription, shared by the status bar and the pages. */
export function useStageView(awp: PanelsApi | undefined): StageViewState {
  const [state, setState] = useState<StageViewState>(() => ({
    snapshot: null,
    line: pending('讀取 StageView 中…'),
  }));
  useEffect(() => {
    if (awp === undefined) {
      setState({ snapshot: null, line: failure(MISSING_PRELOAD) });
      return undefined;
    }
    try {
      return awp.stageView.subscribe(
        (snapshot) => {
          setState({ snapshot, line: pending(stageViewStatusText(snapshot)) });
        },
        (error) => {
          const line = failure(
            `無法取得 StageView（${error.code}：${error.message}）`,
          );
          setState((previous) => ({ snapshot: previous.snapshot, line }));
        },
      );
    } catch (error) {
      setState({ snapshot: null, line: failure('無法訂閱 StageView', error) });
      return undefined;
    }
  }, [awp]);
  return state;
}

export function Status({ id, line }: { id: string; line: StatusLine }) {
  return (
    <p id={id} className={line.error ? 'status-line is-error' : 'status-line'}>
      {line.text}
    </p>
  );
}
