// Published purine values used to ground the AI.
// Source: Kaneko K, Aoyagi Y, Fukuuchi T, Inazawa K, Yamaoka N. "Total purine and purine base content of
// common foodstuffs for facilitating nutritional therapy for gout and hyperuricemia."
// Biol Pharm Bull. 2014;37(5):709–721. doi:10.1248/bpb.b13-00967 (HPLC, mg of total purines per 100 g).
//
// Values are for the food as analysed (mostly raw). The only derived entry is cooked white rice,
// scaled from raw rice by the energy ratio of cooked to raw rice (130/365 kcal per 100 g, USDA),
// because rice absorbs water without losing purines.
// Only purines come from here: calories and macros still come from labels, Open Food Facts or the AI.

export const REFERENCE_CITATION = 'Kaneko et al., Biol Pharm Bull 2014;37(5):709–721';

export type RefGroup =
  | 'Cereales'
  | 'Legumbres y soya'
  | 'Huevos y lácteos'
  | 'Verduras'
  | 'Hongos'
  | 'Frutas'
  | 'Carnes'
  | 'Vísceras'
  | 'Embutidos'
  | 'Pescados'
  | 'Mariscos'
  | 'Salsas y otros';

export interface PurineRef {
  id: string;
  name: string;
  aliases: string[];
  group: RefGroup;
  /** mg of total purines per 100 g */
  mg: number;
  basis: 'crudo' | 'cocido' | 'seco' | 'enlatado' | 'tal cual';
  note?: string;
}

const r = (
  id: string,
  name: string,
  group: RefGroup,
  mg: number,
  basis: PurineRef['basis'],
  aliases: string[] = [],
  note?: string,
): PurineRef => ({ id, name, group, mg, basis, aliases, note });

export const PURINE_REFERENCE: PurineRef[] = [
  // Cereales
  r('arroz_blanco_cocido', 'Arroz blanco cocido', 'Cereales', 9.2, 'cocido', ['arroz', 'arroz blanco', 'arroz hervido', 'arroz cocido'], 'Calculado desde arroz crudo (25,9 mg) × 130/365 kcal.'),
  r('arroz_blanco_crudo', 'Arroz blanco (crudo)', 'Cereales', 25.9, 'crudo', ['arroz pulido', 'arroz seco']),
  r('arroz_integral_crudo', 'Arroz integral (crudo)', 'Cereales', 37.4, 'crudo', ['arroz integral']),
  r('harina_trigo', 'Harina de trigo', 'Cereales', 25.8, 'seco', ['harina', 'harina de pan']),
  r('cebada', 'Cebada', 'Cereales', 44.3, 'crudo'),
  r('maiz_dulce', 'Maíz dulce (elote)', 'Cereales', 11.7, 'crudo', ['elote', 'mazorca', 'maíz tierno', 'choclo', 'maíz']),
  r('fideo_ramen', 'Fideos tipo ramen', 'Cereales', 21.6, 'tal cual', ['ramen', 'fideos chinos']),
  // Legumbres y soya
  r('mani', 'Maní', 'Legumbres y soya', 49.1, 'tal cual', ['cacahuate', 'maní tostado', 'mantequilla de maní']),
  r('almendra', 'Almendras', 'Legumbres y soya', 31.4, 'tal cual'),
  r('haba', 'Habas', 'Legumbres y soya', 35.5, 'crudo'),
  r('guisante_lata', 'Guisantes enlatados', 'Legumbres y soya', 18.8, 'enlatado', ['arvejas', 'petit pois', 'guisantes']),
  r('frijol_azuki', 'Frijol azuki (seco)', 'Legumbres y soya', 77.6, 'seco', ['azuki']),
  r('soya_grano', 'Soya en grano (seca)', 'Legumbres y soya', 172.5, 'seco', ['frijol de soya']),
  r('edamame', 'Edamame (soya verde)', 'Legumbres y soya', 47.9, 'crudo'),
  r('tofu_firme', 'Tofu firme', 'Legumbres y soya', 31.1, 'tal cual', ['tofu']),
  r('tofu_sedoso', 'Tofu sedoso', 'Legumbres y soya', 20.0, 'tal cual'),
  r('leche_soya', 'Leche de soya', 'Legumbres y soya', 22.0, 'tal cual', ['bebida de soya']),
  // Huevos y lácteos
  r('huevo', 'Huevo de gallina', 'Huevos y lácteos', 0, 'crudo', ['huevo', 'huevo frito', 'huevo revuelto', 'huevo duro', 'clara', 'yema']),
  r('huevo_codorniz', 'Huevo de codorniz', 'Huevos y lácteos', 0, 'crudo'),
  r('leche', 'Leche de vaca', 'Huevos y lácteos', 0, 'tal cual', ['leche', 'leche entera', 'leche descremada', 'leche semidescremada']),
  r('queso', 'Queso', 'Huevos y lácteos', 5.7, 'tal cual', ['queso blanco', 'queso amarillo', 'queso fresco', 'queso mozzarella']),
  r('queso_rallado', 'Queso rallado (tipo parmesano)', 'Huevos y lácteos', 12.9, 'tal cual', ['parmesano']),
  r('yogur', 'Yogur', 'Huevos y lácteos', 5.2, 'tal cual', ['yogurt', 'yogur griego']),
  // Verduras
  r('aguacate', 'Aguacate', 'Verduras', 18.4, 'crudo', ['palta']),
  r('esparrago_punta', 'Espárragos (puntas)', 'Verduras', 55.3, 'crudo', ['espárragos']),
  r('esparrago_tallo', 'Espárragos (tallo)', 'Verduras', 10.2, 'crudo'),
  r('brote_soya', 'Brotes de soya', 'Verduras', 35.0, 'crudo', ['germinado de soya', 'frijolito chino']),
  r('brocoli', 'Brócoli', 'Verduras', 70.0, 'crudo'),
  r('germinado_brocoli', 'Germinado de brócoli', 'Verduras', 129.6, 'crudo'),
  r('repollo', 'Repollo', 'Verduras', 3.2, 'crudo', ['col', 'repollo morado']),
  r('repollo_chino', 'Repollo chino', 'Verduras', 7.0, 'crudo', ['col china']),
  r('zanahoria', 'Zanahoria', 'Verduras', 2.2, 'crudo'),
  r('coliflor', 'Coliflor', 'Verduras', 57.2, 'crudo'),
  r('tomate', 'Tomate', 'Verduras', 3.1, 'crudo', ['tomate cherry', 'tomate perita', 'tomates'], 'Valor medido en tomate cherry.'),
  r('pepino', 'Pepino', 'Verduras', 9.4, 'crudo'),
  r('berenjena', 'Berenjena', 'Verduras', 50.7, 'crudo'),
  r('ajo', 'Ajo', 'Verduras', 17.0, 'crudo'),
  r('jengibre', 'Jengibre', 'Verduras', 2.3, 'crudo'),
  r('pimiento_verde', 'Pimiento verde', 'Verduras', 69.2, 'crudo', ['pimentón verde', 'pimiento morrón verde']),
  r('okra', 'Ñajú (okra)', 'Verduras', 39.5, 'crudo', ['okra', 'quimbombó', 'gumbo']),
  r('cebollina', 'Cebollina', 'Verduras', 41.4, 'crudo', ['cebollín', 'cebolla de verdeo', 'negi'], 'Medido en puerro japonés (negi).'),
  r('zapallo', 'Zapallo', 'Verduras', 56.6, 'crudo', ['calabaza', 'ahuyama'], 'Medido en calabaza japonesa.'),
  r('cebolla', 'Cebolla', 'Verduras', 2.3, 'crudo', ['cebolla blanca', 'cebolla morada']),
  r('perejil', 'Perejil', 'Verduras', 288.9, 'crudo', [], 'Se usa en pocas cantidades: 5 g aportan unos 14 mg.'),
  r('papa', 'Papa', 'Verduras', 6.5, 'crudo', ['patata', 'papas', 'puré de papa']),
  r('espinaca', 'Espinaca', 'Verduras', 51.4, 'crudo'),
  r('espinaca_baby', 'Espinaca baby', 'Verduras', 171.8, 'crudo', ['espinaca tierna']),
  r('camote', 'Camote', 'Verduras', 17.0, 'crudo', ['batata', 'boniato']),
  r('zucchini', 'Zucchini', 'Verduras', 13.1, 'crudo', ['calabacín']),
  // Hongos
  r('champinon', 'Champiñones', 'Hongos', 49.5, 'crudo', ['hongos', 'champiñón blanco', 'portobello']),
  r('hongo_ostra', 'Hongo ostra', 'Hongos', 142.3, 'crudo', ['gírgola', 'seta ostra']),
  r('shiitake', 'Shiitake fresco', 'Hongos', 20.8, 'crudo', ['shiitake']),
  r('shiitake_seco', 'Shiitake seco', 'Hongos', 379.5, 'seco'),
  r('enoki', 'Hongo enoki', 'Hongos', 49.4, 'crudo'),
  r('maitake', 'Maitake', 'Hongos', 98.5, 'crudo'),
  r('eringi', 'Hongo king oyster', 'Hongos', 13.4, 'crudo', ['eringi']),
  // Frutas
  r('guineo', 'Guineo', 'Frutas', 3.0, 'crudo', ['banano', 'banana', 'cambur']),
  r('fresa', 'Fresas', 'Frutas', 2.1, 'crudo', ['frutilla']),
  // Carnes
  r('res_magra_cocida', 'Carne de res magra cocinada', 'Carnes', 143.5, 'cocido', ['bistec', 'carne asada', 'res a la plancha'], 'Medido en pierna (topside) cocinada.'),
  r('res_magra_cruda', 'Carne de res magra (cruda)', 'Carnes', 135.2, 'crudo', ['carne de res', 'pulpa de res'], 'Medido en pierna (topside) cruda.'),
  r('res_pecho', 'Pecho de res', 'Carnes', 79.2, 'crudo', ['brisket']),
  r('res_paleta', 'Paleta de res', 'Carnes', 104.0, 'crudo'),
  r('res_lomo', 'Lomo de res', 'Carnes', 74.2, 'crudo', ['ribeye', 'lomo ancho']),
  r('res_filete', 'Filete de res', 'Carnes', 98.4, 'crudo', ['lomito de res', 'solomillo', 'filet mignon']),
  r('pollo_pechuga', 'Pechuga de pollo', 'Carnes', 141.2, 'crudo', ['pechuga', 'pollo deshuesado', 'filete de pollo']),
  r('pollo_muslo', 'Muslo de pollo', 'Carnes', 122.9, 'crudo', ['pierna de pollo', 'contramuslo']),
  r('pollo_ala', 'Alas de pollo', 'Carnes', 137.5, 'crudo', ['alitas']),
  r('pollo_piel', 'Piel de pollo', 'Carnes', 119.7, 'crudo', ['pellejo de pollo']),
  r('cerdo_lomo', 'Lomo de cerdo', 'Carnes', 90.9, 'crudo', ['chuleta de cerdo', 'chuleta']),
  r('cerdo_lomito', 'Lomito de cerdo', 'Carnes', 119.7, 'crudo', ['solomillo de cerdo']),
  r('cerdo_paleta', 'Paleta de cerdo', 'Carnes', 81.4, 'crudo'),
  r('cerdo_costilla', 'Costillas de cerdo', 'Carnes', 75.8, 'crudo', ['costilla']),
  r('cerdo_pierna', 'Pierna de cerdo', 'Carnes', 113.0, 'crudo', ['pernil']),
  r('cordero', 'Cordero', 'Carnes', 96.2, 'crudo', ['carnero']),
  // Vísceras
  r('higado_pollo', 'Hígado de pollo', 'Vísceras', 312.2, 'crudo', ['higaditos']),
  r('higado_cerdo', 'Hígado de cerdo', 'Vísceras', 284.8, 'crudo'),
  r('higado_res', 'Hígado de res', 'Vísceras', 219.8, 'crudo', ['hígado']),
  r('rinon_cerdo', 'Riñón de cerdo', 'Vísceras', 195.0, 'crudo'),
  r('corazon_res', 'Corazón de res', 'Vísceras', 185.0, 'crudo'),
  r('rinon_res', 'Riñón de res', 'Vísceras', 174.2, 'crudo'),
  r('molleja_pollo', 'Molleja de pollo', 'Vísceras', 142.9, 'crudo', ['mollejas']),
  r('corazon_pollo', 'Corazón de pollo', 'Vísceras', 125.4, 'crudo'),
  r('lengua_res', 'Lengua de res', 'Vísceras', 90.4, 'crudo'),
  r('mondongo', 'Mondongo', 'Vísceras', 83.9, 'crudo', ['panza', 'tripa', 'callos'], 'Medido en estómago de res.'),
  // Embutidos
  r('jamon_serrano', 'Jamón serrano', 'Embutidos', 138.3, 'tal cual', ['prosciutto', 'jamón crudo']),
  r('salami', 'Salami', 'Embutidos', 120.4, 'tal cual'),
  r('pate_higado', 'Paté de hígado', 'Embutidos', 80.0, 'tal cual', ['paté']),
  r('jamon', 'Jamón', 'Embutidos', 74.2, 'tal cual', ['jamón cocido', 'jamón de pierna']),
  r('jamon_prensado', 'Jamón prensado', 'Embutidos', 64.4, 'tal cual', ['jamón de sándwich', 'jamón de pavo']),
  r('tocino', 'Tocino', 'Embutidos', 61.8, 'tal cual', ['bacon', 'tocineta']),
  r('salchicha', 'Salchicha', 'Embutidos', 49.8, 'tal cual', ['hot dog', 'salchicha frankfurt']),
  r('carne_conserva', 'Carne en conserva', 'Embutidos', 47.0, 'enlatado', ['corned beef', 'carne enlatada']),
  r('salchicha_viena', 'Salchichas tipo Viena', 'Embutidos', 45.5, 'tal cual', ['salchichitas']),
  // Pescados
  r('anchoa_seca', 'Anchoas secas', 'Pescados', 1108.6, 'seco'),
  r('sardina_seca', 'Sardinitas secas', 'Pescados', 746.1, 'seco', ['niboshi']),
  r('bonito_seco', 'Bonito seco (katsuobushi)', 'Pescados', 493.3, 'seco', ['katsuobushi']),
  r('bonito', 'Bonito', 'Pescados', 211.4, 'crudo'),
  r('sardina', 'Sardina', 'Pescados', 210.4, 'crudo', ['sardinas']),
  r('trucha', 'Trucha', 'Pescados', 180.9, 'crudo'),
  r('jurel', 'Jurel', 'Pescados', 165.3, 'crudo'),
  r('atun', 'Atún fresco', 'Pescados', 157.4, 'crudo', ['atún', 'tuna']),
  r('barracuda', 'Barracuda (picuda)', 'Pescados', 147.9, 'crudo', ['picuda']),
  r('arenque', 'Arenque', 'Pescados', 139.6, 'crudo'),
  r('salmon_lata', 'Salmón enlatado', 'Pescados', 132.9, 'enlatado'),
  r('macarela', 'Macarela', 'Pescados', 122.1, 'crudo', ['caballa']),
  r('salmon', 'Salmón', 'Pescados', 119.3, 'crudo'),
  r('atun_lata', 'Atún enlatado', 'Pescados', 116.9, 'enlatado', ['atún en lata']),
  r('caviar', 'Caviar', 'Pescados', 94.7, 'tal cual'),
  r('anguila', 'Anguila', 'Pescados', 92.1, 'crudo'),
  r('surimi', 'Surimi', 'Pescados', 26.4, 'tal cual', ['palitos de cangrejo', 'kanikama'], 'Medido en kamaboko.'),
  r('hueva_salmon', 'Hueva de salmón', 'Pescados', 3.7, 'tal cual', ['ikura']),
  // Mariscos
  r('camaron', 'Camarón', 'Mariscos', 195.3, 'crudo', ['camarones', 'langostino'], 'Medido en camarón kuruma; según la especie va de 53 a 273 mg.'),
  r('calamar', 'Calamar', 'Mariscos', 186.8, 'crudo', ['anillos de calamar']),
  r('ostion', 'Ostiones', 'Mariscos', 184.5, 'crudo', ['ostras', 'ostra']),
  r('almeja', 'Almejas', 'Mariscos', 145.5, 'crudo', ['almeja']),
  r('pulpo', 'Pulpo', 'Mariscos', 137.3, 'crudo'),
  r('cangrejo', 'Cangrejo', 'Mariscos', 136.4, 'crudo', ['jaiba', 'centolla'], 'Medido en cangrejo de las nieves.'),
  r('langosta', 'Langosta', 'Mariscos', 102.1, 'crudo', ['langosta espinosa']),
  r('vieira', 'Vieiras', 'Mariscos', 76.5, 'crudo', ['callos de hacha', 'scallops']),
  // Salsas y otros
  r('levadura_cerveza', 'Levadura de cerveza', 'Salsas y otros', 2995.7, 'seco', ['levadura nutricional']),
  r('espirulina', 'Espirulina', 'Salsas y otros', 1076.8, 'seco'),
  r('alga_nori', 'Alga nori (seca)', 'Salsas y otros', 591.7, 'seco', ['nori']),
  r('consome_polvo', 'Caldo en polvo', 'Salsas y otros', 179.8, 'seco', ['cubito', 'consomé', 'caldo de pollo en polvo', 'sazonador de caldo']),
  r('salsa_ostion', 'Salsa de ostión', 'Salsas y otros', 134.4, 'tal cual'),
  r('salsa_pescado', 'Salsa de pescado', 'Salsas y otros', 93.1, 'tal cual', ['nam pla']),
  r('miso', 'Miso', 'Salsas y otros', 48.8, 'tal cual'),
  r('salsa_soya', 'Salsa de soya', 'Salsas y otros', 45.2, 'tal cual', ['soya', 'sillao']),
  r('salsa_bbq', 'Salsa barbacoa', 'Salsas y otros', 14.9, 'tal cual', ['bbq']),
  r('miel', 'Miel', 'Salsas y otros', 0.9, 'tal cual', ['miel de abeja']),
];

export const REFERENCE_BY_ID = new Map(PURINE_REFERENCE.map((x) => [x.id, x]));

/** Bands used by the UI badge. ">200 mg/100 g" is the purine-rich threshold used in gout nutrition therapy. */
export function purineBand(mgPer100: number): { id: 'muy-bajo' | 'bajo' | 'moderado' | 'alto' | 'muy-alto'; label: string } {
  if (mgPer100 > 300) return { id: 'muy-alto', label: 'Muy alto' };
  if (mgPer100 > 200) return { id: 'alto', label: 'Alto' };
  if (mgPer100 > 100) return { id: 'moderado', label: 'Moderado' };
  if (mgPer100 > 50) return { id: 'bajo', label: 'Bajo' };
  return { id: 'muy-bajo', label: 'Muy bajo' };
}

/** `purineSource` of a food whose purines are unknown (counted as 0, never shown as "Muy bajo"). */
export const NO_PURINE_DATA = 'Sin dato de purinas';

export function purineTag(mgPer100: number, unknown = false): { label: string; tone: 'ok' | 'warn' | 'danger' } {
  if (unknown) return { label: 'Sin dato', tone: 'warn' };
  const b = purineBand(mgPer100);
  return { label: b.label, tone: b.id === 'alto' || b.id === 'muy-alto' ? 'danger' : b.id === 'moderado' ? 'warn' : 'ok' };
}
