/** Catálogo de recursos gráficos. Cada archivo de `art/` se puede usar suelto; acá se cargan como símbolos SVG. */
const files = import.meta.glob<string>('./art/*.svg', { query: '?raw', import: 'default', eager: true });

export type ArtName =
  | 'oak' | 'pine' | 'dead-tree' | 'mountain' | 'peak' | 'hill' | 'rock' | 'reeds' | 'palm' | 'boat' | 'serpent'
  | 'village' | 'castle' | 'ruins' | 'tower' | 'windmill' | 'camp' | 'portal' | 'bridge'
  | 'adventurer' | 'monster'
  | 'chest' | 'chest-open' | 'flag' | 'compass' | 'coin' | 'coins' | 'gem' | 'potion' | 'medal' | 'scroll';

export const ART_GROUPS: { title: string; items: { name: ArtName; label: string }[] }[] = [
  {
    title: 'Personajes y criaturas',
    items: [
      { name: 'adventurer', label: 'Aventurero' },
      { name: 'monster', label: 'Monstruo' },
      { name: 'serpent', label: 'Serpiente marina' },
    ],
  },
  {
    title: 'Lugares',
    items: [
      { name: 'camp', label: 'Campamento' },
      { name: 'portal', label: 'Portal' },
      { name: 'village', label: 'Aldea' },
      { name: 'castle', label: 'Castillo' },
      { name: 'tower', label: 'Torre' },
      { name: 'ruins', label: 'Ruinas' },
      { name: 'windmill', label: 'Molino' },
      { name: 'bridge', label: 'Puente' },
    ],
  },
  {
    title: 'Objetos y recompensas',
    items: [
      { name: 'chest', label: 'Cofre' },
      { name: 'chest-open', label: 'Cofre abierto' },
      { name: 'coin', label: 'Moneda' },
      { name: 'coins', label: 'Monedas' },
      { name: 'gem', label: 'Gema' },
      { name: 'potion', label: 'Poción' },
      { name: 'medal', label: 'Medalla' },
      { name: 'scroll', label: 'Pergamino' },
      { name: 'flag', label: 'Bandera' },
      { name: 'compass', label: 'Brújula' },
    ],
  },
  {
    title: 'Terreno',
    items: [
      { name: 'oak', label: 'Roble' },
      { name: 'pine', label: 'Pino' },
      { name: 'dead-tree', label: 'Árbol seco' },
      { name: 'palm', label: 'Palmera' },
      { name: 'reeds', label: 'Juncos' },
      { name: 'mountain', label: 'Montañas' },
      { name: 'peak', label: 'Pico' },
      { name: 'hill', label: 'Colina' },
      { name: 'rock', label: 'Roca' },
      { name: 'boat', label: 'Barco' },
    ],
  },
];

export const symbolId = (name: string) => `expedition-${name}`;

/** Contenido de cada archivo sin la etiqueta <svg>, para declararlo como <symbol>. */
export const SYMBOLS = Object.entries(files).map(([path, svg]) => ({
  name: path.replace(/^.*\/(.+)\.svg$/, '$1'),
  body: svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, ''),
}));
