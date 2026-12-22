// @vitest-environment jsdom
// The everyday path on the real screens: write, look away, come back, log, review, fix.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnalyzedMeal } from '../../ai/analyze';
import { ConfirmHost, Toasts } from '../../components/ui';
import { clearDraft, useDraft } from '../../data/draft';
import { emptyDay, type Repo } from '../../data/repo';
import { setRepo, useApp } from '../../data/store';
import { addDays, todayKey } from '../../lib/dates';
import { scalePer100 } from '../../lib/recalc';
import type { Day, Ingredient, Meal } from '../../lib/types';
import DiaryPage from './DiaryPage';

const answers: { resolve: (r: AnalyzedMeal) => void; reject: (e: Error) => void }[] = [];
vi.mock('../../ai/analyze', async (original) => ({
  ...(await original<typeof import('../../ai/analyze')>()),
  analyzeMeal: () => new Promise((resolve, reject) => answers.push({ resolve, reject })),
}));
vi.mock('../../ai/provider', async (original) => ({
  ...(await original<typeof import('../../ai/provider')>()),
  aiStatus: () => ({ available: true, via: 'key' }),
}));

const per100 = { calories: 130, purines: 100, protein: 3, carbs: 28, fat: 0, fiber: 0, sodium: 1, sugar: 0 };
const rice: Ingredient = { id: 'i1', name: 'Arroz', key: 'arroz', quantity: 1, unit: 'taza', grams: 158, per100, nutrients: scalePer100(per100, 158), source: 'ai' };
const answer: AnalyzedMeal = { name: 'Arroz con pollo', ingredients: [rice], upserts: [] };

/** Just enough storage for the diary: writes land in the store at once, like Firestore's cache. */
const editDay = (date: string, fn: (d: Day) => Day) =>
  useApp.setState((s) => ({ days: new Map(s.days).set(date, fn(structuredClone(s.days.get(date) ?? emptyDay(date)))) }));
const repo = {
  kind: 'local',
  putMeal: async (date: string, meal: Meal) => editDay(date, (d) => ({ ...d, meals: { ...d.meals, [meal.id]: meal } })),
  deleteMeal: async (date: string, id: string) => editDay(date, (d) => (delete d.meals[id], d)),
  putLibrary: async () => undefined,
  getDays: async () => [],
} as unknown as Repo;

class FakeCloseWatcher {
  static open: FakeCloseWatcher[] = [];
  onclose: (() => void) | null = null;
  constructor() {
    FakeCloseWatcher.open.push(this);
  }
  destroy() {
    FakeCloseWatcher.open = FakeCloseWatcher.open.filter((w) => w !== this);
  }
}
/** Android's back button: closes the newest watcher, or leaves the app when there is none. */
const pressBack = () => {
  const top = FakeCloseWatcher.open.pop();
  act(() => top?.onclose?.());
  return top ? 'handled' : 'left the app';
};

let root: Root;
const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel);
const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text || b.getAttribute('aria-label') === text)!;
const tap = (el: HTMLElement | null) => act(async () => el!.click());
const type = (el: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
const box = () => $<HTMLTextAreaElement>('.composer__input')!;
const titles = () => [...document.querySelectorAll('.sheet__title')].map((t) => t.textContent);
const meals = (date = todayKey()) => Object.values(useApp.getState().days.get(date)?.meals ?? {});

const show = async (diary: boolean) =>
  act(async () =>
    root.render(
      <MemoryRouter>
        {diary ? <DiaryPage /> : <p>Pergamino</p>}
        <Toasts />
        <ConfirmHost />
      </MemoryRouter>,
    ),
  );

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('CloseWatcher', FakeCloseWatcher);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  Element.prototype.scrollIntoView = vi.fn();
  FakeCloseWatcher.open = [];
  answers.length = 0;
  setRepo(repo);
  useApp.setState({ days: new Map(), toasts: [], selectedDate: todayKey(), openMeal: null, compose: 0, liveRange: ['0000', '9999'] });
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await show(true);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
  clearDraft();
  useDraft.setState({ busy: false });
  setRepo(null);
  vi.unstubAllGlobals();
});

describe('writing a meal', () => {
  it('keeps the draft while looking at another tab, and across a reload', async () => {
    await type(box(), 'arroz con pollo');
    await show(false);
    await show(true);
    expect(box().value).toBe('arroz con pollo');
    expect(localStorage.getItem('pc.draft')).toBe('arroz con pollo');
  });

  it('logs once when the answer arrives with the diary closed', async () => {
    await type(box(), 'arroz con pollo');
    await tap(button('¡Anótalo!'));
    await show(false);
    await show(true);
    expect(button('¡Anótalo!')).toBeUndefined(); // still analyzing, so it can't be sent twice
    expect(document.body.textContent).toContain('Analizando con IA');
    await act(async () => answers[0].resolve(answer));
    expect(answers).toHaveLength(1);
    expect(meals()).toHaveLength(1);
    expect(box().value).toBe('');
    expect(localStorage.getItem('pc.draft')).toBeNull();
  });

  it('keeps the text and shows the reason when the AI fails while away', async () => {
    await type(box(), 'algo raro');
    await tap(button('¡Anótalo!'));
    await show(false);
    await act(async () => answers[0].reject(Object.assign(new Error('No reconocí comida ahí.'), { kind: 'empty' })));
    await show(true);
    expect(box().value).toBe('algo raro');
    expect($('[role=alert]')?.textContent).toContain('No reconocí comida ahí.');
    expect(meals()).toHaveLength(0);
  });

  it('"Guardar para después" keeps one meal, completed by the late answer', async () => {
    await type(box(), 'arroz con pollo');
    await tap(button('¡Anótalo!'));
    await tap(button('Guardar para después'));
    expect(meals().map((m) => m.status)).toEqual(['pending']);
    await type(box(), 'otra cosa');
    await act(async () => answers[0].resolve(answer));
    expect(meals().map((m) => m.status)).toEqual(['ok']);
    expect(box().value).toBe('otra cosa');
  });

  it('says which day it writes to when it is not today', async () => {
    expect($('.composer__day')).toBeNull();
    const yesterday = addDays(todayKey(), -1);
    await act(async () => useApp.setState({ selectedDate: yesterday }));
    expect($('.composer__day')?.textContent).toContain('Se anota el');
    await tap(button('Pasar a hoy'));
    expect(useApp.getState().selectedDate).toBe(todayKey());
  });

  it('"Anotar" puts the cursor in the text box', async () => {
    await act(async () => useApp.setState({ compose: 1 }));
    expect(document.activeElement).toBe(box());
    expect(useApp.getState().compose).toBe(0);
  });
});

describe('fixing a meal', () => {
  const logOne = async () => {
    await type(box(), 'arroz con pollo');
    await tap(button('¡Anótalo!'));
    await act(async () => answers[0].resolve(answer));
  };

  it('"Revisar" opens the meal just logged', async () => {
    await logOne();
    expect($('.meal__head')?.getAttribute('aria-expanded')).toBe('false');
    await tap(button('Revisar'));
    expect($('.meal__head')?.getAttribute('aria-expanded')).toBe('true');
    await tap($('.meal__head')); // and it closes normally afterwards
    expect($('.meal__head')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('back closes the sheet instead of the app, and asks first when there are edits', async () => {
    await logOne();
    await tap(button('Revisar'));
    expect(pressBack()).toBe('left the app');

    await tap(button('Editar'));
    expect(pressBack()).toBe('handled');
    expect(titles()).toEqual([]);
    expect(document.body.style.overflow).toBe('');

    await tap(button('Editar'));
    await type($<HTMLInputElement>('.edit-ings input')!, '2');
    pressBack();
    await act(async () => undefined);
    expect(titles()).toEqual(['Editar comida', '¿Salir sin guardar?']);
    pressBack(); // back on the question returns to the edits
    await act(async () => undefined);
    expect(titles()).toEqual(['Editar comida']);
    expect(document.body.style.overflow).toBe('hidden');
    expect($<HTMLInputElement>('.edit-ings input')!.value).toBe('2');

    await tap(button('Guardar cambios'));
    expect(meals()[0].totals.purines).toBe(316);
    expect(FakeCloseWatcher.open).toHaveLength(0);
  });

  it('back inside the ingredient picker goes one step back, then closes only the picker', async () => {
    useApp.setState({ library: new Map([['arroz', { key: 'arroz', name: 'Arroz', aliases: [], per100, source: 'ai', uses: 1, lastUsed: 1, updatedAt: 1 }]]) });
    await logOne();
    await tap(button('Revisar'));
    await tap(button('Editar'));
    await tap(button('Añadir ingrediente'));
    await tap($('.sheet .row'));
    expect($('.amount-card')).not.toBeNull();
    pressBack();
    expect($('.amount-card')).toBeNull();
    expect(titles()).toEqual(['Editar comida', 'Añadir ingrediente']);
    pressBack();
    expect(titles()).toEqual(['Editar comida']);
  });
});
