/**
 * main/settings as main/detection sees it: the default settings, which a
 * test patches with set(), telling the listeners.
 */
import {
  SETTINGS_DEFAULTS,
  type SettingsState,
  type SettingsValues,
} from '../../src/shared/settings';

export function fakeSettings() {
  let state: SettingsState = { rev: 0, values: { ...SETTINGS_DEFAULTS } };
  const listeners = new Set<(next: SettingsState) => void>();
  return {
    get: () => state,
    onChange(listener: (next: SettingsState) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set(changes: Partial<SettingsValues>) {
      state = { rev: state.rev + 1, values: { ...state.values, ...changes } };
      for (const listener of listeners) {
        listener(state);
      }
    },
  };
}
