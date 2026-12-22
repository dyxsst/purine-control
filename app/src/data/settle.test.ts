// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { settle, useApp } from './store';

const online = (v: boolean) => Object.defineProperty(navigator, 'onLine', { value: v, configurable: true });

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  useApp.setState({ toasts: [] });
});
afterEach(() => {
  online(true);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('waiting for a write', () => {
  it("doesn't wait for the server without a connection", async () => {
    online(false);
    await expect(settle(new Promise(() => undefined))).resolves.toBeUndefined();
  });

  it('stops waiting when the server never answers', async () => {
    const p = settle(new Promise(() => undefined), 8000);
    await vi.advanceTimersByTimeAsync(8000);
    await expect(p).resolves.toBeUndefined();
  });

  it('passes on a failure that arrives in time', async () => {
    await expect(settle(Promise.reject(new Error('no')))).rejects.toThrow('no');
    expect(useApp.getState().toasts).toHaveLength(0);
  });

  it('tells the keeper about a failure that arrives late', async () => {
    let fail: (e: Error) => void = () => undefined;
    const p = settle(new Promise((_, reject) => (fail = reject)), 8000);
    await vi.advanceTimersByTimeAsync(8000);
    await p;
    fail(new Error('late'));
    await vi.advanceTimersByTimeAsync(0);
    expect(useApp.getState().toasts[0]?.tone).toBe('danger');
  });
});
