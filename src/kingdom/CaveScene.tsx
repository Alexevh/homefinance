import { formatMoneyIn } from '../domain/money';
import type { Cents } from '../domain/types';
import { caveArt } from './catalog';

const DRAGON: Record<number, string> = {
  1: 'Entre las primeras monedas apareció un huevo de dragón.',
  2: 'El huevo se abrió: una cría duerme sobre el oro.',
  3: 'El dragón ya es joven y no se aleja de su tesoro.',
  4: 'El dragón adulto custodia las cámaras reales.',
};

/** Interior de la cueva del tesoro: el dragón crece con el nivel de la cueva y el oro, con los ahorros. */
export function CaveScene({ level, saved, goal, currency, onBack }: { level: number; saved: Cents; goal: Cents; currency: string; onBack: () => void }) {
  return (
    <figure className="kingdom-cave">
      <img src={caveArt(level, saved, goal)} width={1600} height={900} alt={DRAGON[level]} />
      <button className="btn" autoFocus onClick={onBack}>← Volver al reino</button>
      <figcaption>
        <strong>{formatMoneyIn(saved, currency)} custodiados</strong>
        <span>{DRAGON[level]}</span>
        <small>
          Dragón adaptado de{' '}
          <a href="https://sketchfab.com/3d-models/8c005da8895a48cabfa3fb182e4762a0" target="_blank" rel="noreferrer">Sleeping Dragon</a>, de cebbi (
          <a href="https://creativecommons.org/licenses/by/4.0/deed.es" target="_blank" rel="noreferrer">CC BY 4.0</a>)
        </small>
      </figcaption>
    </figure>
  );
}
