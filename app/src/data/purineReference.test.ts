import { describe, expect, it } from 'vitest';
import { PURINE_REFERENCE, REFERENCE_BY_ID } from './purineReference';
import { normalizeKey } from '../lib/normalize';

// Rows as printed in Kaneko et al., Biol Pharm Bull 2014;37(5):709–721 (Tables 1–8), mg/100 g.
const SOURCE = `
Cereals | Rice (polished) | 25.9
Cereals | Rice (unpolished) | 37.4
Cereals | Flour (bread flour) | 25.8
Cereals | Barley | 44.3
Vegetables | Corn | 11.7
Snacks | Ramen (Noodle) | 21.6
Beans | Peanut | 49.1
Beans | Almond | 31.4
Beans | Broad bean | 35.5
Beans | Green-peas (canned) | 18.8
Beans | Azuki bean (dried) | 77.6
Soybean products | Soybean (dried) | 172.5
Soybean products | Green soybean | 47.9
Soybean products | Tofu (Momen, chilled) | 31.1
Soybean products | Tofu (Kinu) | 20.0
Soybean products | Soymilk | 22.0
Eggs | Chicken egg | 0.0
Eggs | Quail egg | 0.0
Dairy products | Milk | 0.0
Dairy products | Cheese | 5.7
Dairy products | Grated cheese | 12.9
Dairy products | Yogurt | 5.2
Vegetables | Avocado | 18.4
Vegetables | Asparagus (Upper part) | 55.3
Vegetables | Asparagus (Lower part) | 10.2
Vegetables | Bean sprouts | 35.0
Vegetables | Broccoli | 70.0
Vegetables | Broccoli sprout | 129.6
Vegetables | Cabbage | 3.2
Vegetables | Chinese cabbage | 7.0
Vegetables | Carrot | 2.2
Vegetables | Cauliflower | 57.2
Vegetables | Cherry tomato | 3.1
Vegetables | Cucumber | 9.4
Vegetables | Eggplant | 50.7
Vegetables | Garlic | 17.0
Vegetables | Ginger | 2.3
Vegetables | Green pepper | 69.2
Vegetables | Gumbo (okura) | 39.5
Vegetables | Japanese leek (negi) | 41.4
Vegetables | Japanese pumpkin | 56.6
Vegetables | Onion | 2.3
Vegetables | Parsley | 288.9
Vegetables | Potato | 6.5
Vegetables | Spinach (Leaf) | 51.4
Vegetables | Spinach (Young leaf) | 171.8
Vegetables | Sweet potato | 17.0
Vegetables | Zucchini | 13.1
Mushrooms | Tsukuritake | 49.5
Mushrooms | Hiratake | 142.3
Mushrooms | Shiitake (raw) | 20.8
Mushrooms | Shiitake (dried) | 379.5
Mushrooms | Enokidake | 49.4
Mushrooms | Maitake | 98.5
Mushrooms | Eringi | 13.4
Fruits | Banana | 3.0
Fruits | Strawberry | 2.1
Meat | Beef (Topside (heated)) | 143.5
Meat | Beef (Topside (raw)) | 135.2
Meat | Beef (Brisket) | 79.2
Meat | Beef (Clod) | 104.0
Meat | Beef (Ribloin) | 74.2
Meat | Beef (Tenderloin) | 98.4
Meat | Chicken (Breast) | 141.2
Meat | Chicken (Leg) | 122.9
Meat | Chicken (Wing) | 137.5
Meat | Chicken (Skin) | 119.7
Meat | Pork (Sirloin) | 90.9
Meat | Pork (Tenderloin) | 119.7
Meat | Pork (Shoulder) | 81.4
Meat | Pork (Ribs) | 75.8
Meat | Pork (Rump) | 113.0
Meat | Mutton (Mutton) | 96.2
Meat | Chicken (Liver) | 312.2
Meat | Pork (Liver) | 284.8
Meat | Beef (Liver) | 219.8
Meat | Pork (Kidney) | 195.0
Meat | Beef (Heart) | 185.0
Meat | Beef (Kidney) | 174.2
Meat | Chicken (Gizzard) | 142.9
Meat | Chicken (Heart) | 125.4
Meat | Beef (Tongue) | 90.4
Meat | Beef (Stomach) | 83.9
Processed meat | Prosciutto (Parma ham) | 138.3
Processed meat | Salami | 120.4
Processed meat | Liver paste | 80.0
Processed meat | Boneless ham | 74.2
Processed meat | Pressed ham | 64.4
Processed meat | Bacon | 61.8
Processed meat | Frankfurt sausage | 49.8
Processed meat | Corned beef | 47.0
Processed meat | Vienna sausage | 45.5
Dried fish | Anchovy (dried) | 1108.6
Dried fish | Niboshi (dried baby sardines) | 746.1
Dried fish | Katsuobushi (dried bonito) | 493.3
Fresh fish | Bonito | 211.4
Fresh fish | Sardine | 210.4
Fresh fish | Rainbow trout | 180.9
Fresh fish | Jack mackerel | 165.3
Fresh fish | Tuna | 157.4
Fresh fish | Barracuda | 147.9
Fresh fish | Herring | 139.6
Canned fish | Salmon | 132.9
Fresh fish | Chub mackerel | 122.1
Fresh fish | Salmon | 119.3
Canned fish | Tuna | 116.9
Fish roe, milt | Caviar | 94.7
Fresh fish | Japanese eel | 92.1
Processed fish | Fish product (Kamaboko) | 26.4
Fish roe, milt | Salmon roe (Ikura) | 3.7
Shellfish, mollusks | Kuruma shrimp | 195.3
Shellfish, mollusks | Japanese flying squid | 186.8
Shellfish, mollusks | Oyster | 184.5
Shellfish, mollusks | Clam | 145.5
Shellfish, mollusks | Octopus | 137.3
Shellfish, mollusks | Snow crab | 136.4
Shellfish, mollusks | Spiny lobster | 102.1
Shellfish, mollusks | Japanese scallop | 76.5
Supplements | Beer yeast | 2995.7
Supplements | Spirulina | 1076.8
Dried seaweeds | Nori | 591.7
Seasonings | Powder soup (Consomme) | 179.8
Seasonings | Oyster sauce | 134.4
Seasonings | Nampla | 93.1
Seasonings | Miso (White miso) | 48.8
Seasonings | Soy sauce (Dark color) | 45.2
Seasonings | Barbecue sauce | 14.9
Seasonings | Honey | 0.9
`;

const MAP: Record<string, string> = {
  arroz_blanco_crudo: 'Cereals | Rice (polished)',
  arroz_integral_crudo: 'Cereals | Rice (unpolished)',
  harina_trigo: 'Cereals | Flour (bread flour)',
  cebada: 'Cereals | Barley',
  maiz_dulce: 'Vegetables | Corn',
  fideo_ramen: 'Snacks | Ramen (Noodle)',
  mani: 'Beans | Peanut',
  almendra: 'Beans | Almond',
  haba: 'Beans | Broad bean',
  guisante_lata: 'Beans | Green-peas (canned)',
  frijol_azuki: 'Beans | Azuki bean (dried)',
  soya_grano: 'Soybean products | Soybean (dried)',
  edamame: 'Soybean products | Green soybean',
  tofu_firme: 'Soybean products | Tofu (Momen, chilled)',
  tofu_sedoso: 'Soybean products | Tofu (Kinu)',
  leche_soya: 'Soybean products | Soymilk',
  huevo: 'Eggs | Chicken egg',
  huevo_codorniz: 'Eggs | Quail egg',
  leche: 'Dairy products | Milk',
  queso: 'Dairy products | Cheese',
  queso_rallado: 'Dairy products | Grated cheese',
  yogur: 'Dairy products | Yogurt',
  aguacate: 'Vegetables | Avocado',
  esparrago_punta: 'Vegetables | Asparagus (Upper part)',
  esparrago_tallo: 'Vegetables | Asparagus (Lower part)',
  brote_soya: 'Vegetables | Bean sprouts',
  brocoli: 'Vegetables | Broccoli',
  germinado_brocoli: 'Vegetables | Broccoli sprout',
  repollo: 'Vegetables | Cabbage',
  repollo_chino: 'Vegetables | Chinese cabbage',
  zanahoria: 'Vegetables | Carrot',
  coliflor: 'Vegetables | Cauliflower',
  tomate: 'Vegetables | Cherry tomato',
  pepino: 'Vegetables | Cucumber',
  berenjena: 'Vegetables | Eggplant',
  ajo: 'Vegetables | Garlic',
  jengibre: 'Vegetables | Ginger',
  pimiento_verde: 'Vegetables | Green pepper',
  okra: 'Vegetables | Gumbo (okura)',
  cebollina: 'Vegetables | Japanese leek (negi)',
  zapallo: 'Vegetables | Japanese pumpkin',
  cebolla: 'Vegetables | Onion',
  perejil: 'Vegetables | Parsley',
  papa: 'Vegetables | Potato',
  espinaca: 'Vegetables | Spinach (Leaf)',
  espinaca_baby: 'Vegetables | Spinach (Young leaf)',
  camote: 'Vegetables | Sweet potato',
  zucchini: 'Vegetables | Zucchini',
  champinon: 'Mushrooms | Tsukuritake',
  hongo_ostra: 'Mushrooms | Hiratake',
  shiitake: 'Mushrooms | Shiitake (raw)',
  shiitake_seco: 'Mushrooms | Shiitake (dried)',
  enoki: 'Mushrooms | Enokidake',
  maitake: 'Mushrooms | Maitake',
  eringi: 'Mushrooms | Eringi',
  guineo: 'Fruits | Banana',
  fresa: 'Fruits | Strawberry',
  res_magra_cocida: 'Meat | Beef (Topside (heated))',
  res_magra_cruda: 'Meat | Beef (Topside (raw))',
  res_pecho: 'Meat | Beef (Brisket)',
  res_paleta: 'Meat | Beef (Clod)',
  res_lomo: 'Meat | Beef (Ribloin)',
  res_filete: 'Meat | Beef (Tenderloin)',
  pollo_pechuga: 'Meat | Chicken (Breast)',
  pollo_muslo: 'Meat | Chicken (Leg)',
  pollo_ala: 'Meat | Chicken (Wing)',
  pollo_piel: 'Meat | Chicken (Skin)',
  cerdo_lomo: 'Meat | Pork (Sirloin)',
  cerdo_lomito: 'Meat | Pork (Tenderloin)',
  cerdo_paleta: 'Meat | Pork (Shoulder)',
  cerdo_costilla: 'Meat | Pork (Ribs)',
  cerdo_pierna: 'Meat | Pork (Rump)',
  cordero: 'Meat | Mutton (Mutton)',
  higado_pollo: 'Meat | Chicken (Liver)',
  higado_cerdo: 'Meat | Pork (Liver)',
  higado_res: 'Meat | Beef (Liver)',
  rinon_cerdo: 'Meat | Pork (Kidney)',
  corazon_res: 'Meat | Beef (Heart)',
  rinon_res: 'Meat | Beef (Kidney)',
  molleja_pollo: 'Meat | Chicken (Gizzard)',
  corazon_pollo: 'Meat | Chicken (Heart)',
  lengua_res: 'Meat | Beef (Tongue)',
  mondongo: 'Meat | Beef (Stomach)',
  jamon_serrano: 'Processed meat | Prosciutto (Parma ham)',
  salami: 'Processed meat | Salami',
  pate_higado: 'Processed meat | Liver paste',
  jamon: 'Processed meat | Boneless ham',
  jamon_prensado: 'Processed meat | Pressed ham',
  tocino: 'Processed meat | Bacon',
  salchicha: 'Processed meat | Frankfurt sausage',
  carne_conserva: 'Processed meat | Corned beef',
  salchicha_viena: 'Processed meat | Vienna sausage',
  anchoa_seca: 'Dried fish | Anchovy (dried)',
  sardina_seca: 'Dried fish | Niboshi (dried baby sardines)',
  bonito_seco: 'Dried fish | Katsuobushi (dried bonito)',
  bonito: 'Fresh fish | Bonito',
  sardina: 'Fresh fish | Sardine',
  trucha: 'Fresh fish | Rainbow trout',
  jurel: 'Fresh fish | Jack mackerel',
  atun: 'Fresh fish | Tuna',
  barracuda: 'Fresh fish | Barracuda',
  arenque: 'Fresh fish | Herring',
  salmon_lata: 'Canned fish | Salmon',
  macarela: 'Fresh fish | Chub mackerel',
  salmon: 'Fresh fish | Salmon',
  atun_lata: 'Canned fish | Tuna',
  caviar: 'Fish roe, milt | Caviar',
  anguila: 'Fresh fish | Japanese eel',
  surimi: 'Processed fish | Fish product (Kamaboko)',
  hueva_salmon: 'Fish roe, milt | Salmon roe (Ikura)',
  camaron: 'Shellfish, mollusks | Kuruma shrimp',
  calamar: 'Shellfish, mollusks | Japanese flying squid',
  ostion: 'Shellfish, mollusks | Oyster',
  almeja: 'Shellfish, mollusks | Clam',
  pulpo: 'Shellfish, mollusks | Octopus',
  cangrejo: 'Shellfish, mollusks | Snow crab',
  langosta: 'Shellfish, mollusks | Spiny lobster',
  vieira: 'Shellfish, mollusks | Japanese scallop',
  levadura_cerveza: 'Supplements | Beer yeast',
  espirulina: 'Supplements | Spirulina',
  alga_nori: 'Dried seaweeds | Nori',
  consome_polvo: 'Seasonings | Powder soup (Consomme)',
  salsa_ostion: 'Seasonings | Oyster sauce',
  salsa_pescado: 'Seasonings | Nampla',
  miso: 'Seasonings | Miso (White miso)',
  salsa_soya: 'Seasonings | Soy sauce (Dark color)',
  salsa_bbq: 'Seasonings | Barbecue sauce',
  miel: 'Seasonings | Honey',
};

const source = new Map<string, number>(
  SOURCE.trim()
    .split('\n')
    .map((line) => {
      const parts = line.split(' | ');
      return [`${parts[0]} | ${parts[1]}`, Number(parts[2])] as const;
    }),
);

describe('purine reference table', () => {
  it('every entry traces back to a printed row with the same value', () => {
    for (const ref of PURINE_REFERENCE) {
      if (ref.id === 'arroz_blanco_cocido') continue;
      const row = MAP[ref.id];
      expect(row, `${ref.id} has no source row`).toBeDefined();
      expect(source.get(row), `${ref.id} -> ${row}`).toBe(ref.mg);
    }
  });

  it('cooked rice is derived from raw rice by the cooked/raw energy ratio', () => {
    const raw = REFERENCE_BY_ID.get('arroz_blanco_crudo')!.mg;
    expect(REFERENCE_BY_ID.get('arroz_blanco_cocido')!.mg).toBeCloseTo((raw * 130) / 365, 1);
  });

  it('ids are unique and names/aliases do not collide across entries', () => {
    expect(new Set(PURINE_REFERENCE.map((r) => r.id)).size).toBe(PURINE_REFERENCE.length);
    const owner = new Map<string, string>();
    const clashes: string[] = [];
    for (const r of PURINE_REFERENCE) {
      for (const n of [r.name, ...r.aliases]) {
        const k = normalizeKey(n);
        if (owner.has(k) && owner.get(k) !== r.id) clashes.push(`${n} (${r.id} vs ${owner.get(k)})`);
        owner.set(k, r.id);
      }
    }
    expect(clashes).toEqual([]);
  });
});
