import { formatPercent } from '../domain/money';
import { PLACE_NAMES, sceneArt, ZONES } from './catalog';
import type { KingdomState, PlaceId } from './types';

/** Vista general del reino. No calcula nada: muestra el estado que recibe. */
export function KingdomScene({ state, selected, onSelect }: { state: KingdomState; selected: PlaceId; onSelect: (id: PlaceId) => void }) {
  const { current } = state;
  // Los lugares de adelante quedan por encima de los del fondo.
  const places = (Object.keys(ZONES) as PlaceId[]).sort((a, b) => ZONES[a][3] - ZONES[b][3]);
  return (
    <div className="kingdom-scene" role="group" aria-label={`Vista del reino: ${state.rank}`}>
      <img src={sceneArt(state)} width={1600} height={900} alt="" />
      {places.map((id) => {
        const [left, top, right, bottom] = ZONES[id];
        // Un terreno todavía vacío ocupa solo la base.
        const empty = state.works.some(({ work, progress }) => work.place === id && !work.level && progress === 0);
        const height = (bottom - top) * (empty ? 0.4 : 1);
        const working = current?.work.place === id;
        return (
          <button
            key={id}
            className={working ? 'working' : undefined}
            aria-pressed={selected === id}
            style={{ left: `${left / 16}%`, top: `${(bottom - height) / 9}%`, width: `${(right - left) / 16}%`, height: `${height / 9}%` }}
            onClick={() => onSelect(id)}
          >
            <span>{working ? `${current.work.name} · ${formatPercent(current.progress)}` : PLACE_NAMES[id]}</span>
          </button>
        );
      })}
    </div>
  );
}
