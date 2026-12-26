/** Ilustraciones del reino. Se generan con Blender: ver tools/kingdom. */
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
  dock: 'Muelle',
  market: 'Mercado',
  fountain: 'Fuente de la plaza',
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

/** Retrato de una obra terminada, o del estado inicial de un lugar (`castle-1`). */
export const portrait = (id: string) => url(`p-${id}`);
