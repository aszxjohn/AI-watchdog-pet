/**
 * One request at a time (retro D7), the skeleton every group of controls on
 * the panel sends its requests through: a second request is ignored while
 * one is on its way; begin, send and end are called in that order; and
 * whatever throws (the page, the request or the error log), the outcome is
 * still handed over, run does not reject and the next request still goes.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  createOneAtATime,
  type OneAtATimeSteps,
} from '../../src/panels/one-at-a-time';

type StepName = keyof OneAtATimeSteps;

/**
 * The four steps, each writing its name in `calls` when run calls it. A step
 * named in `throws` then throws that error (`send` rejects with it).
 */
function recordedSteps(throws: Partial<Record<StepName, Error>> = {}) {
  const calls: StepName[] = [];
  const called = (name: StepName): void => {
    calls.push(name);
    const error = throws[name];
    if (error !== undefined) {
      throw error;
    }
  };
  const steps = {
    begin: () => called('begin'),
    send: async () => called('send'),
    failed: () => called('failed'),
    end: () => called('end'),
  };
  return { calls, steps };
}

describe('createOneAtATime', () => {
  it('ignores a second run while a request is on its way, and is busy until that request ends', async () => {
    const gate = createOneAtATime(vi.fn());
    let reply: () => void = () => {};
    const first = gate.run('settings:patch', {
      begin: vi.fn(),
      send: () =>
        new Promise<void>((resolve) => {
          reply = resolve;
        }),
      end: vi.fn(),
    });
    const second = recordedSteps();

    await gate.run('settings:patch', second.steps);

    expect(second.calls).toStrictEqual([]);
    expect(gate.busy).toBe(true);

    reply();
    await first;

    expect(gate.busy).toBe(false);
  });

  it('calls begin, send and end once each, in that order, and neither failed nor the error log', async () => {
    const logError = vi.fn();
    const { calls, steps } = recordedSteps();

    await createOneAtATime(logError).run('settings:patch', steps);

    expect(calls).toStrictEqual(['begin', 'send', 'end']);
    expect(logError).not.toHaveBeenCalled();
  });

  it('a begin that throws sends nothing, is logged as a failure and still ends; the next run still goes', async () => {
    const thrown = new Error('page gone');
    const logError = vi.fn();
    const gate = createOneAtATime(logError);
    const broken = recordedSteps({ begin: thrown });

    await expect(
      gate.run('settings:patch', broken.steps),
    ).resolves.toBeUndefined();

    expect(broken.calls).toStrictEqual(['begin', 'failed', 'end']);
    expect(logError).toHaveBeenCalledExactlyOnceWith(
      '[panels] settings:patch failed',
      thrown,
    );

    const next = recordedSteps();
    await gate.run('settings:patch', next.steps);
    expect(next.calls).toStrictEqual(['begin', 'send', 'end']);
  });

  it('a send that rejects is logged as a failure and still ends; the next run still goes', async () => {
    const thrown = new Error('gone');
    const logError = vi.fn();
    const gate = createOneAtATime(logError);
    const broken = recordedSteps({ send: thrown });

    await expect(
      gate.run('packs:confirm', broken.steps),
    ).resolves.toBeUndefined();

    expect(broken.calls).toStrictEqual(['begin', 'send', 'failed', 'end']);
    expect(logError).toHaveBeenCalledExactlyOnceWith(
      '[panels] packs:confirm failed',
      thrown,
    );

    const next = recordedSteps();
    await gate.run('packs:confirm', next.steps);
    expect(next.calls).toStrictEqual(['begin', 'send', 'end']);
  });

  it('an end that throws does not reject; the next run still goes', async () => {
    const gate = createOneAtATime(vi.fn());
    const broken = recordedSteps({ end: new Error('page gone') });

    await expect(
      gate.run('settings:patch', broken.steps),
    ).resolves.toBeUndefined();

    const next = recordedSteps();
    await gate.run('settings:patch', next.steps);
    expect(next.calls).toStrictEqual(['begin', 'send', 'end']);
  });

  it('an error log that throws after send rejected does not reject, and end is still called once', async () => {
    const gate = createOneAtATime(() => {
      throw new Error('log gone');
    });
    const { calls, steps } = recordedSteps({ send: new Error('gone') });

    await expect(gate.run('settings:patch', steps)).resolves.toBeUndefined();

    expect(calls).toStrictEqual(['begin', 'send', 'failed', 'end']);
  });

  it('without a failed step, a send that rejects does not reject, and end is still called', async () => {
    const gate = createOneAtATime(vi.fn());
    const { calls, steps } = recordedSteps({ send: new Error('gone') });

    await expect(
      gate.run('settings:patch', {
        begin: steps.begin,
        send: steps.send,
        end: steps.end,
      }),
    ).resolves.toBeUndefined();

    expect(calls).toStrictEqual(['begin', 'send', 'end']);
  });
});
