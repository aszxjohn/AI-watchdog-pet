/**
 * main/detection/adapters/jsonl/source-calls: the adapter's run log lines,
 * and calling the callbacks the source handed in, which may throw (see
 * ./source for what the adapter does then; Story 2.6). The log gets codes
 * and counts only, never a path or a record's content.
 */
import { errorCode, logEvent, type ConsoleLevel } from '../../../log/run-log';

/** Writes one line about the adapter to the run log (default `info`). */
export type AdapterLog = (message: string, level?: ConsoleLevel) => void;

/** The log of the adapter whose lines start with `<logPrefix>: `. */
export function createAdapterLog(logPrefix: string): AdapterLog {
  return (message, level = 'info') => {
    logEvent('detection', `${logPrefix}: ${message}`, level);
  };
}

/**
 * What `run`, which calls the source's `callback`, returns; `otherwise`
 * when it throws, which is logged by error code, once per callback and
 * code, with what the adapter does `instead`.
 */
export type CallSource = <Result>(
  callback: string,
  run: () => Result,
  otherwise: Result,
  instead: string,
) => Result;

export function createCallSource(log: AdapterLog): CallSource {
  /** The callbacks that threw, as `<callback> <code>`. */
  const failures = new Set<string>();
  return (callback, run, otherwise, instead) => {
    try {
      return run();
    } catch (error) {
      const code = errorCode(error);
      const key = `${callback} ${code}`;
      if (!failures.has(key)) {
        failures.add(key);
        log(`the source's ${callback} threw (${code}); ${instead}`, 'error');
      }
      return otherwise;
    }
  };
}
