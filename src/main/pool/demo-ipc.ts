/**
 * The demo channels (Story 5.3): the character editing page's 在畫面上預覽
 * goes through main/pool's demo mode, the only caller of detection's and
 * the assigner's setDemo. registerIpcHandler has already checked the
 * arguments against the shared schema, so a bad key, state or draft never
 * reaches demo mode (`invalid-input`). Each answers null whether anything
 * changed or not; the panel sees the outcome in StageView's `demo` section.
 */
import {
  demoPickCharacter,
  demoPickState,
  demoSetDraft,
  demoStop,
} from '../../shared/ipc';
import type { ChannelRenderers } from '../ipc/origin';
import { registerIpcHandler } from '../ipc/register';
import type { DemoMode } from './demo-mode';

/** Only the panels switch demo mode; the overlay gets `sender-rejected`. */
export const DEMO_RENDERERS: ChannelRenderers = ['panels'];

/**
 * `demo:pick-character`, `demo:pick-state`, `demo:stop` and
 * `demo:set-draft`. A state picked while demo mode is off changes nothing
 * (the page shows its state list only while previewing; the tray's
 * 示範模式 would turn demo mode on and may ask which character).
 */
export function registerDemoHandlers(
  demoMode: Pick<
    DemoMode,
    'view' | 'pickCharacter' | 'pickState' | 'stop' | 'setDraft'
  >,
): void {
  registerIpcHandler(demoPickCharacter, DEMO_RENDERERS, (_event, key) => {
    demoMode.pickCharacter(key);
    return null;
  });
  registerIpcHandler(demoPickState, DEMO_RENDERERS, (_event, state) => {
    if (demoMode.view().on) {
      demoMode.pickState(state);
    }
    return null;
  });
  registerIpcHandler(demoStop, DEMO_RENDERERS, () => {
    demoMode.stop();
    return null;
  });
  registerIpcHandler(demoSetDraft, DEMO_RENDERERS, (_event, draft) => {
    demoMode.setDraft(draft);
    return null;
  });
}
