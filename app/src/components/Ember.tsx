import { drinkLimits } from '../data/impact';
import type { Limits, Nutrients } from '../lib/types';
import './ember.css';

export type EmberMood = 'curioso' | 'feliz' | 'satisfecho' | 'lleno' | 'enfermo' | 'celebrando' | 'acaparando';

export const EMBER_LINES: Record<EmberMood, string> = {
  curioso: '¿Qué comemos hoy?',
  feliz: '¡Rico! Vamos bien.',
  satisfecho: 'Casi en el límite. Suave.',
  lleno: 'Uff, me pasé de calorías.',
  enfermo: 'Me pasé de purinas… agua, porfa.',
  celebrando: '¡Trofeo nuevo!',
  acaparando: '¡Directo al tesoro!',
};

/** Alcohol (standard drinks) and sugary drinks (cans) of the day, rounded as shown. */
export interface DrinkCounts {
  drinks: number;
  sugary: number;
}

type Why = 'purines' | 'calories' | 'drinks' | 'sugary' | null;

function worst(totals: Nutrients, limits: Limits, counts?: DrinkCounts): { mood: EmberMood; why: Why } {
  const d = drinkLimits(limits);
  const drinks = counts?.drinks ?? 0;
  const sugary = counts?.sugary ?? 0;
  if (totals.purines > limits.purines.max) return { mood: 'enfermo', why: 'purines' };
  if (drinks > d.drinks.max) return { mood: 'enfermo', why: 'drinks' };
  if (sugary > d.sugaryDrinks.max) return { mood: 'enfermo', why: 'sugary' };
  if (totals.calories > limits.calories.max) return { mood: 'lleno', why: 'calories' };
  if (totals.purines > limits.purines.warn || totals.calories > limits.calories.warn) return { mood: 'satisfecho', why: 'purines' };
  if (drinks > d.drinks.warn) return { mood: 'satisfecho', why: 'drinks' };
  if (sugary > d.sugaryDrinks.warn) return { mood: 'satisfecho', why: 'sugary' };
  return { mood: 'feliz', why: null };
}

export function moodFor(totals: Nutrients, limits: Limits, hasMeals: boolean, counts?: DrinkCounts): EmberMood {
  return hasMeals ? worst(totals, limits, counts).mood : 'curioso';
}

/** What Ember says, naming the reason when it isn't purines. */
export function emberLine(totals: Nutrients, limits: Limits, hasMeals: boolean, counts?: DrinkCounts): string {
  if (!hasMeals) return EMBER_LINES.curioso;
  const { mood, why } = worst(totals, limits, counts);
  if (why === 'drinks') return mood === 'enfermo' ? 'Mucho alcohol hoy… agua, porfa.' : 'Una bebida ya cuenta. Suave.';
  if (why === 'sugary') return mood === 'enfermo' ? 'Mucha azúcar líquida hoy. Agua, porfa.' : 'Ojo con lo dulce. Suave.';
  return EMBER_LINES[mood];
}

const L = 'var(--ember-line)';

function Eyes({ mood }: { mood: EmberMood }) {
  if (mood === 'satisfecho') {
    return (
      <g fill="none" stroke={L} strokeWidth="3.6" strokeLinecap="round">
        <path d="M72 72 Q80 79 88 72" />
        <path d="M112 72 Q120 79 128 72" />
      </g>
    );
  }
  if (mood === 'acaparando' || mood === 'celebrando') {
    return (
      <g fill="none" stroke={L} strokeWidth="3.8" strokeLinecap="round">
        <path d="M71 75 Q80 64 89 75" />
        <path d="M111 75 Q120 64 129 75" />
      </g>
    );
  }
  if (mood === 'lleno') {
    return (
      <g fill={L}>
        <ellipse cx="80" cy="72" rx="8.5" ry="4.2" />
        <ellipse cx="120" cy="72" rx="8.5" ry="4.2" />
      </g>
    );
  }
  if (mood === 'enfermo') {
    return (
      <g fill="none" stroke={L} strokeWidth="3" strokeLinecap="round">
        <path d="M80 70 m-7 0 a7 7 0 1 0 14 0 a5 5 0 1 0 -10 0 a3 3 0 1 0 6 0" />
        <path d="M120 70 m-7 0 a7 7 0 1 0 14 0 a5 5 0 1 0 -10 0 a3 3 0 1 0 6 0" />
      </g>
    );
  }
  const up = mood === 'curioso' ? -3 : 0;
  return (
    <g>
      <ellipse cx="80" cy={70 + up} rx="8" ry="10" fill={L} />
      <ellipse cx="120" cy={70 + up} rx="8" ry="10" fill={L} />
      <circle cx="83" cy={66 + up} r="2.9" fill="#fff" />
      <circle cx="123" cy={66 + up} r="2.9" fill="#fff" />
      <circle cx="78" cy={74 + up} r="1.3" fill="#fff" />
      <circle cx="118" cy={74 + up} r="1.3" fill="#fff" />
    </g>
  );
}

function Mouth({ mood }: { mood: EmberMood }) {
  switch (mood) {
    case 'curioso':
      return <ellipse cx="100" cy="101" rx="3.6" ry="4.2" fill={L} />;
    case 'feliz':
    case 'celebrando':
      return (
        <g>
          <path d="M87 98 Q100 115 113 98 Z" fill={L} stroke={L} strokeWidth="2.5" strokeLinejoin="round" />
          <ellipse cx="100" cy="106" rx="5" ry="2.6" fill="#ff8fa3" />
        </g>
      );
    case 'lleno':
      return <path d="M88 102 Q94 97 100 102 Q106 107 112 102" fill="none" stroke={L} strokeWidth="3.4" strokeLinecap="round" />;
    case 'enfermo':
      return <path d="M88 105 Q94 99 100 105 Q106 111 112 105" fill="none" stroke={L} strokeWidth="3.4" strokeLinecap="round" />;
    default:
      return <path d="M90 100 Q100 108 110 100" fill="none" stroke={L} strokeWidth="3.6" strokeLinecap="round" />;
  }
}

export default function Ember({ mood = 'feliz', size = 140, title }: { mood?: EmberMood; size?: number; title?: string }) {
  const stuffed = mood === 'lleno';
  const armsUp = mood === 'celebrando';
  const label = title ?? `Ember: ${EMBER_LINES[mood]}`;
  return (
    <svg className={`ember ember--${mood}`} viewBox="0 0 200 200" width={size} height={size} role="img" aria-label={label}>
      <ellipse cx="100" cy="191" rx="54" ry="6" fill="var(--ink)" opacity="0.1" />
      <g className="ember-whole">
        {/* tail */}
        <path d="M128 170 C158 178 178 166 181 146 C183 136 181 128 177 122" fill="none" stroke={L} strokeWidth="23" strokeLinecap="round" />
        <path d="M128 170 C158 178 178 166 181 146 C183 136 181 128 177 122" fill="none" stroke="var(--ember-body)" strokeWidth="15" strokeLinecap="round" />
        <path d="M176 126 L168 103 L193 112 Z" fill="var(--ember-shade)" stroke={L} strokeWidth="4" strokeLinejoin="round" />
        {/* wings */}
        <g className="ember-wing ember-wing--l">
          <path d="M70 118 C54 98 34 96 22 108 C30 110 34 116 34 122 C40 118 46 120 48 126 C54 122 60 124 62 130 Z" fill="var(--ember-shade)" stroke={L} strokeWidth="4" strokeLinejoin="round" />
        </g>
        <g className="ember-wing ember-wing--r">
          <path d="M130 118 C146 98 166 96 178 108 C170 110 166 116 166 122 C160 118 154 120 152 126 C146 122 140 124 138 130 Z" fill="var(--ember-shade)" stroke={L} strokeWidth="4" strokeLinejoin="round" />
        </g>
        {/* body */}
        <g className="ember-body">
          <ellipse cx="100" cy="143" rx={stuffed ? 48 : 44} ry={stuffed ? 44 : 41} fill="var(--ember-body)" stroke={L} strokeWidth="4" />
          <ellipse cx="100" cy="151" rx={stuffed ? 33 : 28} ry={stuffed ? 32 : 28} fill="var(--ember-belly)" />
          <g fill="none" stroke={L} strokeWidth="2.6" strokeLinecap="round" opacity="0.28">
            <path d="M78 138 Q100 145 122 138" />
            <path d="M76 153 Q100 161 124 153" />
            <path d="M80 168 Q100 175 120 168" />
          </g>
          {/* feet */}
          <ellipse cx="79" cy="182" rx="15" ry="8.5" fill="var(--ember-body)" stroke={L} strokeWidth="4" />
          <ellipse cx="121" cy="182" rx="15" ry="8.5" fill="var(--ember-body)" stroke={L} strokeWidth="4" />
          <g fill="var(--ember-belly)">
            <circle cx="71" cy="184" r="2" />
            <circle cx="79" cy="186" r="2" />
            <circle cx="87" cy="184" r="2" />
            <circle cx="113" cy="184" r="2" />
            <circle cx="121" cy="186" r="2" />
            <circle cx="129" cy="184" r="2" />
          </g>
          {/* arms */}
          {armsUp ? (
            <g fill="var(--ember-body)" stroke={L} strokeWidth="4">
              <ellipse cx="57" cy="116" rx="8" ry="14" transform="rotate(38 57 116)" />
              <ellipse cx="143" cy="116" rx="8" ry="14" transform="rotate(-38 143 116)" />
            </g>
          ) : (
            <g fill="var(--ember-body)" stroke={L} strokeWidth="4">
              <ellipse cx={stuffed ? 80 : 64} cy="146" rx="8" ry="13" transform={`rotate(${stuffed ? -55 : 22} ${stuffed ? 80 : 64} 146)`} />
              <ellipse cx={stuffed ? 120 : 136} cy="146" rx="8" ry="13" transform={`rotate(${stuffed ? 55 : -22} ${stuffed ? 120 : 136} 146)`} />
            </g>
          )}
        </g>
        {/* head */}
        <g className="ember-head">
          <path d="M74 50 C66 38 64 26 70 15 C78 25 84 35 89 44 Z" fill="var(--gold)" stroke={L} strokeWidth="4" strokeLinejoin="round" />
          <path d="M126 50 C134 38 136 26 130 15 C122 25 116 35 111 44 Z" fill="var(--gold)" stroke={L} strokeWidth="4" strokeLinejoin="round" />
          <path d="M91 38 Q100 20 109 38 Z" fill="var(--ember-shade)" stroke={L} strokeWidth="4" strokeLinejoin="round" />
          <ellipse cx="100" cy="76" rx="47" ry="41" fill="var(--ember-body)" stroke={L} strokeWidth="4" />
          {mood === 'enfermo' && <ellipse cx="100" cy="80" rx="41" ry="33" fill="#9bd14a" opacity="0.38" />}
          <ellipse cx="100" cy="94" rx="27" ry="16" fill="var(--ember-belly)" opacity="0.62" />
          <ellipse cx="91" cy="88" rx="2.6" ry="2" fill={L} />
          <ellipse cx="109" cy="88" rx="2.6" ry="2" fill={L} />
          {mood !== 'enfermo' && (
            <g fill="#ff8fa3" opacity="0.55">
              <ellipse cx="63" cy="89" rx="8" ry="5" />
              <ellipse cx="137" cy="89" rx="8" ry="5" />
            </g>
          )}
          <Eyes mood={mood} />
          <Mouth mood={mood} />
        </g>
        {/* coins for the hoard */}
        {mood === 'acaparando' && (
          <g stroke={L} strokeWidth="3" fill="var(--gold)">
            <ellipse cx="62" cy="186" rx="13" ry="6" />
            <ellipse cx="86" cy="190" rx="13" ry="6" />
            <ellipse cx="112" cy="190" rx="13" ry="6" />
            <ellipse cx="138" cy="186" rx="13" ry="6" />
            <ellipse cx="74" cy="180" rx="13" ry="6" />
            <ellipse cx="126" cy="180" rx="13" ry="6" />
            <ellipse cx="100" cy="183" rx="13" ry="6" />
          </g>
        )}
      </g>
      {/* effects */}
      {(mood === 'feliz' || mood === 'celebrando') && (
        <g className="ember-flame">
          <path d="M119 102 C133 92 142 99 152 92 C148 100 156 104 163 101 C152 113 133 113 119 105 Z" fill="var(--accent)" stroke={L} strokeWidth="3" strokeLinejoin="round" />
          <path d="M126 103 C136 98 142 102 148 99 C145 104 149 106 153 105 C146 110 135 110 126 105 Z" fill="var(--gold)" />
        </g>
      )}
      {mood === 'curioso' && (
        <text className="ember-fx" x="158" y="46" fontFamily="var(--font-display)" fontSize="36" fill="var(--primary-ink)">
          ?
        </text>
      )}
      {mood === 'satisfecho' && (
        <g className="ember-fx" fontFamily="var(--font-display)" fill="var(--ink-3)">
          <text x="150" y="46" fontSize="20">z</text>
          <text x="164" y="30" fontSize="14">z</text>
        </g>
      )}
      {mood === 'lleno' && (
        <path className="ember-fx" d="M146 38 C141 47 141 52 146 55 C151 52 151 47 146 38 Z" fill="#8fd0ff" stroke={L} strokeWidth="2.5" strokeLinejoin="round" />
      )}
      {mood === 'enfermo' && (
        <g className="ember-fx" fill="#9bd14a" stroke={L} strokeWidth="2.5">
          <circle cx="152" cy="44" r="6" />
          <circle cx="166" cy="30" r="4" />
        </g>
      )}
      {mood === 'celebrando' && (
        <g className="ember-fx" fill="var(--gold)" stroke={L} strokeWidth="2.5" strokeLinejoin="round">
          <path d="M34 46 l4 9 9 4 -9 4 -4 9 -4 -9 -9 -4 9 -4 z" />
          <path d="M166 54 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3 z" />
          <path d="M150 18 l2.5 5.5 5.5 2.5 -5.5 2.5 -2.5 5.5 -2.5 -5.5 -5.5 -2.5 5.5 -2.5 z" />
        </g>
      )}
    </svg>
  );
}
