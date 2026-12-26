import { useId, type CSSProperties } from 'react';
import { ART, PLACES, symbolId } from './catalog';
import type { Work } from './types';

/** Declara todas las ilustraciones una sola vez; el resto las reutiliza por referencia. */
export function KingdomSprite() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden>
      {Object.entries(ART).map(([name, a]) => (
        // El contenido son archivos SVG propios incluidos en la compilación.
        <symbol key={name} id={symbolId(name)} viewBox={a.viewBox} overflow="visible" dangerouslySetInnerHTML={{ __html: a.body }} />
      ))}
    </svg>
  );
}

/** Ilustración apoyada en (x, y), dentro de un SVG. */
export function Art({ name, x, y, size, style, opacity }: { name: string; x: number; y: number; size: number; style?: CSSProperties; opacity?: number }) {
  return <use href={`#${symbolId(name)}`} x={x - size / 2} y={y - size * 0.95} width={size} height={size} style={style} opacity={opacity} />;
}

/**
 * Obra según su avance: terreno marcado, construcción que sube entre andamios, o terminada.
 * Lo que falta se insinúa en transparencia; en una ampliación, `over` es lo que ya estaba.
 */
export function Construction({ art, over, top = 20, progress, x, y, size, style }: {
  art: string;
  over?: string;
  top?: number;
  progress: number;
  x: number;
  y: number;
  size: number;
  style?: CSSProperties;
}) {
  const id = useId();
  if (progress >= 1) return <Art name={art} x={x} y={y} size={size} style={style} />;
  if (progress <= 0) return over ? <Art name={over} x={x} y={y} size={size} /> : <Art name="plot" x={x} y={y} size={size * 0.85} />;

  const built = 190 - (190 - top) * (0.12 + 0.8 * progress);
  const decks: number[] = [];
  for (let d = 162; d > built + 14; d -= 34) decks.push(d);
  return (
    <svg x={x - size / 2} y={y - size * 0.95} width={size} height={size} viewBox="0 0 200 200" overflow="visible" style={style}>
      <clipPath id={`${id}new`}><rect x="-20" y={built} width="240" height={230 - built} /></clipPath>
      <clipPath id={`${id}old`}><rect x="-20" y="-60" width="240" height={built + 60} /></clipPath>
      <use href={`#${symbolId(art)}`} width="200" height="200" opacity="0.2" />
      {over && <g clipPath={`url(#${id}old)`}><use href={`#${symbolId(over)}`} width="200" height="200" /></g>}
      <g clipPath={`url(#${id}new)`}><use href={`#${symbolId(art)}`} width="200" height="200" /></g>
      <g className="kingdom-scaffold">
        {[14, 100, 186].map((px) => <path key={px} d={`M${px} 192V${built - 16}`} />)}
        {decks.map((d, i) => <path key={d} d={i % 2 ? `M14 ${d}L100 ${d + 30}` : `M186 ${d}L100 ${d + 30}`} className="brace" />)}
        {[...decks, built].map((d) => <rect key={d} x="6" y={d - 3} width="188" height="6" rx="1.5" />)}
        <path d={`M186 ${built - 16}V${built - 44}H146M186 ${built - 30}L170 ${built - 44}`} />
        <path d={`M148 ${built - 44}v22`} className="rope" />
        <rect x="140" y={built - 22} width="16" height="11" />
      </g>
    </svg>
  );
}

/** Ilustración de una obra: un edificio, la ampliación de un lugar o las casas nuevas de la aldea. */
export function WorkArt({ work, progress, x, y, size }: { work: Work; progress: number; x: number; y: number; size: number }) {
  const { art, top } = PLACES[work.place];
  const level = work.level ?? 1;
  const over = work.level && work.place !== 'village' ? art[level - 2] : undefined;
  return <Construction art={art[level - 1]} over={over} top={work.place === 'village' ? 45 : top} progress={progress} x={x} y={y} size={size} />;
}

const HOUSES: { x: number; y: number; size: number; tall?: boolean; roof: string }[] = [
  { x: 330, y: 668, size: 112, roof: '#c0563f' },
  { x: 205, y: 700, size: 118, roof: '#d08a3e' },
  { x: 455, y: 700, size: 112, roof: '#c0563f' },
  { x: 95, y: 662, size: 104, roof: '#8a6a4a' },
  { x: 300, y: 752, size: 122, tall: true, roof: '#4a78ab' },
  { x: 440, y: 622, size: 92, roof: '#d08a3e' },
  { x: 215, y: 622, size: 96, tall: true, roof: '#c0563f' },
  { x: 110, y: 765, size: 124, roof: '#3f9488' },
  { x: 335, y: 598, size: 84, roof: '#8a6a4a' },
  { x: 540, y: 655, size: 96, tall: true, roof: '#7a5ba6' },
  { x: 85, y: 590, size: 84, tall: true, roof: '#4a78ab' },
  { x: 420, y: 556, size: 80, roof: '#c0563f' },
];
const HOUSES_BY_LEVEL = [2, 5, 9, HOUSES.length];

/** Casas terminadas de la aldea según su nivel, y las que agrega el nivel siguiente. */
export function villageHouses(level: number) {
  const built = HOUSES_BY_LEVEL[level - 1];
  return { built: HOUSES.slice(0, built), next: HOUSES.slice(built, HOUSES_BY_LEVEL[level] ?? built) };
}

export function House({ house, progress = 1 }: { house: (typeof HOUSES)[number]; progress?: number }) {
  const { x, y, size, tall, roof } = house;
  return <Construction art={tall ? 'cottage-tall' : 'cottage'} top={45} progress={progress} x={x} y={y} size={size} style={{ '--roof': roof } as CSSProperties} />;
}
