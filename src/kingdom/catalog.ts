/** Ilustraciones y ubicación de cada lugar del reino. */
import type { PlaceId } from './types';

const files = import.meta.glob<string>('./art/*.svg', { query: '?raw', import: 'default', eager: true });

/** Contenido de cada SVG sin su etiqueta raíz, para declararlo como <symbol>. */
export const ART: Record<string, { viewBox: string; body: string }> = Object.fromEntries(
  Object.entries(files).map(([path, svg]) => [
    path.replace(/^.*\/(.+)\.svg$/, '$1'),
    { viewBox: /viewBox="([^"]+)"/.exec(svg)![1], body: svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '') },
  ]),
);

export const symbolId = (art: string) => `kingdom-${art}`;

export interface Place {
  name: string;
  /** Una ilustración por nivel; las construcciones tienen una sola, que se va revelando. */
  art: string[];
  /** Punto de apoyo en la escena (1600 × 900) y tamaño. */
  x: number;
  y: number;
  size: number;
  /** Altura a la que empieza el dibujo dentro de su grilla de 200, para calcular la obra. */
  top?: number;
}

export const PLACES: Record<PlaceId, Place> = {
  castle: { name: 'Castillo', art: ['castle-1', 'castle-2', 'castle-3', 'castle-4'], x: 800, y: 462, size: 410, top: 20 },
  treasury: { name: 'Cámara del tesoro', art: ['treasury-1', 'treasury-2', 'treasury-3', 'treasury-4'], x: 672, y: 618, size: 160, top: 40 },
  village: { name: 'Aldea', art: ['cottage', 'cottage', 'cottage-tall', 'cottage-tall'], x: 300, y: 690, size: 420 },
  library: { name: 'Gran biblioteca', art: ['library'], x: 250, y: 512, size: 190, top: 5 },
  arcane: { name: 'Torre arcana', art: ['arcane'], x: 1190, y: 505, size: 225, top: 5 },
  beacon: { name: 'Faro', art: ['beacon'], x: 1490, y: 484, size: 200, top: 5 },
  granary: { name: 'Granero', art: ['granary'], x: 1010, y: 690, size: 175, top: 42 },
  dock: { name: 'Muelle', art: ['dock'], x: 1296, y: 770, size: 230, top: 30 },
  market: { name: 'Mercado', art: ['market'], x: 590, y: 800, size: 185, top: 45 },
  fountain: { name: 'Fuente de la plaza', art: ['fountain'], x: 395, y: 815, size: 130, top: 55 },
  forge: { name: 'Herrería', art: ['forge'], x: 1050, y: 836, size: 170, top: 35 },
  gatehouse: { name: 'Puerta de la muralla', art: ['gatehouse'], x: 810, y: 838, size: 185, top: 16 },
};
