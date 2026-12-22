// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import { useApp } from './data/store';
import { todayKey } from './lib/dates';

const update = vi.fn(async () => undefined);
vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: (o: { onRegisteredSW?: (url: string, r: unknown) => void }) => {
    o.onRegisteredSW?.('sw.js', { update });
    return { needRefresh: [false], updateServiceWorker: vi.fn() };
  },
}));

const tap = (text: string) => act(async () => [...document.querySelectorAll<HTMLElement>('.nav a, .nav button')].find((e) => e.textContent === text)!.click());

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  Element.prototype.scrollIntoView = vi.fn();
  window.history.replaceState(null, '', import.meta.env.BASE_URL);
  useApp.setState({ session: { status: 'ready', backend: 'local' }, liveRange: ['0000', '9999'], selectedDate: todayKey() });
  await act(async () => createRoot(document.body.appendChild(document.createElement('div'))).render(<App />));
});
afterEach(() => vi.unstubAllGlobals());

it('"Anotar" opens the diary from any tab with the cursor in the text box', async () => {
  await tap('Guarida');
  await vi.waitFor(() => expect(document.querySelector('.lair-hero')).not.toBeNull(), 5000);
  expect(document.querySelector('.composer')).toBeNull();
  await tap('Anotar');
  expect(document.activeElement).toBe(document.querySelector('.composer__input'));
});

it('looks for a new version when the app comes back', async () => {
  update.mockClear();
  await act(async () => useApp.setState({ resumedAt: Date.now() }));
  expect(update).toHaveBeenCalled();
});

it('a "Revisar" for a meal already deleted leads to the diary and lets go', async () => {
  await tap('Guarida');
  await act(async () => useApp.setState({ openMeal: 'gone' }));
  expect(document.querySelector('.composer')).not.toBeNull();
  expect(useApp.getState().openMeal).toBeNull();
  await tap('Guarida');
  await vi.waitFor(() => expect(document.querySelector('.lair-hero')).not.toBeNull(), 5000);
});
