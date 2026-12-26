/** Ilustraciones del reino. Se generan con Blender: ver tools/kingdom. */
import type { Cents } from '../domain/types';
import type { KingdomState, PlaceId } from './types';

const files = import.meta.glob<string>('./art/*.webp', { query: '?url', import: 'default', eager: true });
const url = (name: string) => files[`./art/${name}.webp`];

export const PLACE_NAMES: Record<PlaceId, string> = {
  castle: 'Castillo',
  treasury: 'Cámara del tesoro',
  village: 'Aldea',
  library: 'Gran biblioteca',
  arcane: 'Torre arcana',
  beacon: 'Faro',
  granary: 'Granero',
  dock: 'Puerto',
  fields: 'Sembrados',
  market: 'Mercado',
  fountain: 'Plaza',
  forge: 'Herrería',
  gatehouse: 'Puerta de la muralla',
};

/** Zona de cada lugar en la vista general de 1600 × 900: izquierda, arriba, derecha, abajo. */
export const ZONES: Record<PlaceId, [number, number, number, number]> = {
  castle: [530, 60, 1070, 555],
  treasury: [465, 520, 645, 690],
  village: [0, 590, 460, 800],
  library: [210, 425, 395, 590],
  arcane: [1150, 280, 1250, 597],
  beacon: [1375, 380, 1505, 612],
  granary: [990, 560, 1200, 705],
  dock: [1210, 612, 1485, 840],
  fields: [30, 785, 450, 868],
  market: [535, 630, 740, 795],
  fountain: [470, 740, 590, 846],
  forge: [1068, 705, 1205, 830],
  gatehouse: [715, 575, 1050, 838],
};

/** Vista general: hay una por cantidad de obras terminadas, con la siguiente recién empezada (a) o avanzada (b). */
export function sceneArt({ works, current }: Pick<KingdomState, 'works' | 'current'>): string {
  const done = works.filter((w) => w.remaining === 0).length;
  return url(`s${String(done).padStart(2, '0')}${current ? (current.progress < 0.4 ? 'a' : 'b') : ''}`);
}

/** Hasta qué paso del oro llega cada nivel de la cueva: con más ahorros ya se habría abierto el siguiente. */
const HOARD_STEPS = [0, 2, 5, 8, 11];

/** Interior de la cueva: el oro sube un paso cada 10 % de la meta, y uno más al superarla. */
export function caveArt(level: number, saved: Cents, goal: Cents): string {
  const step = saved > goal ? 11 : Math.floor((saved * 10) / goal);
  return url(`d${level}g${Math.min(step, HOARD_STEPS[level])}`);
}

/** Retrato de una obra terminada. */
export const portrait = (id: string) => url(`p-${id}`);
