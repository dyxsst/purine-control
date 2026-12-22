// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clearDraft, useDraft } from './draft';
import { useApp } from './store';
import { watchToday } from './today';

const setVisible = (v: boolean) => {
  Object.defineProperty(document, 'visibilityState', { value: v ? 'visible' : 'hidden', configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
};
let stop: () => void;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 21, 22, 0) });
  clearDraft();
  useApp.setState({ selectedDate: '2026-12-21', resumedAt: 0 });
  useDraft.setState({ type: 'dinner', busy: false });
  stop = watchToday();
});
afterEach(() => {
  stop();
  vi.useRealTimers();
});

it('an app left open overnight comes back on the new day, at breakfast', () => {
  setVisible(false);
  vi.setSystemTime(new Date(2026, 11, 22, 7, 30));
  setVisible(true);
  expect(useApp.getState().selectedDate).toBe('2026-12-22');
  expect(useDraft.getState().type).toBe('breakfast');
  expect(useApp.getState().resumedAt).toBeGreaterThan(0);
});

it('a quick look at another app (or the camera) changes nothing', () => {
  useDraft.setState({ type: 'snack' });
  setVisible(false);
  vi.advanceTimersByTime(60_000);
  setVisible(true);
  expect(useApp.getState()).toMatchObject({ selectedDate: '2026-12-21', resumedAt: 0 });
  expect(useDraft.getState().type).toBe('snack');
});

it('midnight waits for a half-written meal, then moves on', () => {
  useDraft.setState({ text: 'sancocho' });
  vi.advanceTimersByTime(3 * 60 * 60_000);
  expect(useApp.getState().selectedDate).toBe('2026-12-21');
  clearDraft();
  vi.advanceTimersByTime(30_000);
  expect(useApp.getState().selectedDate).toBe('2026-12-22');
});
