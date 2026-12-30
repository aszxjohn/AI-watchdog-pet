/**
 * One request at a time: what every group of controls on the panel does
 * when it sends something to main (retro D7; it was written out eight
 * times). While a request is on its way a second one is not sent; the page
 * hears "sending", then the outcome, and the caller's promise does not
 * reject, whatever the request, the page or the error log do. What is sent,
 * what the page is told and how a failure is worded stay with each caller,
 * in the four steps it hands to run. No React and no DOM types, so it is
 * unit-tested under Node.
 */

/** What one request does, in the order run calls them. */
export interface OneAtATimeSteps {
  /** Tells the page a request is on its way. */
  begin(): void;
  /**
   * Sends the request and takes its reply: what the outcome is, and a
   * refusal put in the error log.
   */
  send(): Promise<void>;
  /**
   * `begin` or `send` threw, or the request rejected: makes the outcome a
   * failure, unless `send` had already worked one out. Left out by a
   * caller whose outcome is a failure until `send` says otherwise. It only
   * picks the wording and must not throw: run does not guard it.
   */
  failed?(): void;
  /** Tells the page the outcome. Called whatever happened above. */
  end(): void;
}

export interface OneAtATime {
  /** A request is on its way: run would do nothing. */
  readonly busy: boolean;
  /**
   * Runs `steps`, unless a request is still on its way (then nothing
   * happens). `channel` names the request in the error log
   * (`[panels] <channel> failed`). Does not reject, whatever `begin`,
   * `send`, `end` or the error log do.
   */
  run(channel: string, steps: OneAtATimeSteps): Promise<void>;
}

/** `logError` is the error log (console.error in the app). */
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
        // The request rejected, or the page or the error log threw.
        steps.failed?.();
        try {
          logError(`[panels] ${channel} failed`, thrown);
        } catch {
          // Nowhere left to report it; the outcome still goes to the page.
        }
      } finally {
        // Whatever threw above, the next request must not be ignored.
        busy = false;
        try {
          steps.end();
        } catch {
          // The page could not take the outcome; run still resolves.
        }
      }
    },
  };
}
