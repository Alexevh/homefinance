import { Fragment, useMemo, type ReactNode } from 'react';
import { formatPercent } from '../domain/money';
import { PLACES, symbolId } from './catalog';
import { Art, House, villageHouses, WorkArt } from './KingdomArt';
import type { KingdomState, PlaceId } from './types';

const TREES: [number, number, number, 'tree' | 'pine'][] = [
  [40, 500, 84, 'pine'], [92, 516, 92, 'pine'], [140, 492, 78, 'pine'], [395, 500, 80, 'tree'], [440, 520, 90, 'tree'], [498, 508, 76, 'pine'],
  [540, 540, 84, 'pine'], [1030, 500, 84, 'pine'], [1075, 520, 92, 'tree'], [1310, 470, 88, 'pine'], [1355, 482, 80, 'pine'], [1398, 466, 74, 'tree'],
  [1590, 478, 86, 'pine'], [30, 730, 104, 'tree'], [1130, 640, 84, 'tree'], [910, 640, 78, 'tree'], [1140, 800, 92, 'tree'], [690, 740, 84, 'tree'],
  [30, 880, 124, 'tree'], [930, 800, 82, 'pine'], [560, 890, 104, 'tree'], [655, 896, 86, 'pine'],
];

/** Vista general del reino. No calcula nada: dibuja el estado que recibe. */
export function KingdomScene({ state, selected, onSelect }: { state: KingdomState; selected: PlaceId | null; onSelect: (id: PlaceId) => void }) {
  const { levels, current } = state;
  const paved = levels.village >= 3;

  const items = useMemo(() => {
    // Todo lo que se apoya en el suelo se ordena por profundidad.
    const out: { y: number; node: ReactNode }[] = TREES.map(([x, y, size, name], i) => ({ y, node: <Art key={`t${i}`} name={name} x={x} y={y} size={size} /> }));
    for (const id of ['castle', 'treasury'] as const) {
      const upgrading = current?.work.place === id;
      out.push({
        y: PLACES[id].y,
        node: <Spot key={id} id={id}>{upgrading ? <WorkArt {...current} {...at(id)} /> : <Art name={PLACES[id].art[levels[id] - 1]} {...at(id)} />}</Spot>,
      });
    }
    const houses = villageHouses(levels.village);
    for (const h of houses.built) out.push({ y: h.y, node: <Spot key={`h${h.x}-${h.y}`} id="village" decorative><House house={h} /></Spot> });
    if (current?.work.place === 'village' && current.progress > 0) {
      for (const h of houses.next) out.push({ y: h.y, node: <Spot key={`h${h.x}-${h.y}`} id="village" decorative><House house={h} progress={current.progress} /></Spot> });
    }
    for (const { work, progress } of state.works) {
      if (work.level) continue;
      const id = work.place;
      // El terreno del muelle se marca en la orilla, no sobre el agua.
      const x = id === 'dock' && progress === 0 ? PLACES.dock.x - 165 : PLACES[id].x;
      out.push({ y: PLACES[id].y, node: <Spot key={id} id={id}><WorkArt work={work} progress={progress} {...at(id)} x={x} /></Spot> });
    }
    return out.sort((a, b) => a.y - b.y).map((i) => i.node);

    function Spot({ id, decorative, children }: { id: PlaceId; decorative?: boolean; children: ReactNode }) {
      return <g className="kingdom-spot" data-place={id} aria-hidden={decorative} onClick={() => onSelect(id)}>{children}</g>;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const plaques = (Object.keys(PLACES) as PlaceId[]).map((id) => {
    const working = current?.work.place === id;
    return { id, working, text: working ? `${current.work.name} · ${formatPercent(current.progress)}` : PLACES[id].name };
  });

  return (
    <svg className="kingdom-scene" viewBox="0 0 1600 900" role="group" aria-label={`Vista del reino: ${state.rank}`} data-selected={selected ?? undefined}>
      <use href={`#${symbolId('landscape')}`} width="1600" height="900" />
      <g className="kingdom-clouds">
        {[[180, 110, 1.2], [620, 70, 0.8], [1390, 95, 1]].map(([x, y, s]) => (
          <path key={x} transform={`translate(${x} ${y}) scale(${s})`} d="M-70 20c-26 0-28-32-2-34 2-26 40-32 52-10 16-18 52-8 50 16 28-2 34 28 8 28z" />
        ))}
      </g>

      <g className={`kingdom-road${paved ? ' paved' : ''}`}>
        {[
          'M800 455C800 500 890 520 890 575S800 680 806 740S812 860 812 905',
          'M806 742C700 790 660 700 540 716S330 770 210 716S60 700 -10 720',
          'M808 760C900 740 960 730 1030 720S1150 742 1196 762',
          'M880 545C780 560 720 600 676 622',
        ].map((d) => <Fragment key={d}><path d={d} className="edge" /><path d={d} className="bed" />{paved && <path d={d} className="stones" />}</Fragment>)}
      </g>
      <Art name="field" x={130} y={872} size={210} />
      {levels.village >= 2 && <Art name="field" x={330} y={905} size={190} />}

      {items}

      {plaques.map(({ id, text, working }) => {
        const { x, y } = PLACES[id];
        const width = text.length * 11.5 + 30;
        const py = Math.min(y + 8, 862);
        return (
          <g
            key={id}
            className={`kingdom-plaque${working ? ' always' : ''}${selected === id ? ' selected' : ''}`}
            data-place={id}
            role="button"
            tabIndex={0}
            aria-label={text}
            aria-pressed={selected === id}
            transform={`translate(${Math.min(x, 1590 - width / 2)} ${py})`}
            onClick={() => onSelect(id)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
              onSelect(id);
            }}
          >
            <path d={`M${-width / 2} 0H${width / 2}l-8 16 8 16H${-width / 2}l8-16z`} />
            <text y="23">{text}</text>
          </g>
        );
      })}
    </svg>
  );
}

const at = (id: PlaceId) => ({ x: PLACES[id].x, y: PLACES[id].y, size: PLACES[id].size });
