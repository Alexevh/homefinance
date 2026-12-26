import { memo, useId, useMemo, type CSSProperties } from 'react';
import { formatMonth } from '../domain/dates';
import { Art } from './Art';
import { BIOMES } from './biomes';
import { labelBox, MAP_HEIGHT, MAP_WIDTH, STOP_SIZE, TITLE_BOX, walk, type ExpeditionMap as MapData, type Point } from './generate';

const line = (points: Point[]) => points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');

/** Dibuja un mapa generado. `progress` (0 a 1) ubica al aventurero en el camino. */
export function ExpeditionMap({
  map,
  progress,
  selected,
  onSelect,
}: {
  map: MapData;
  progress: number;
  selected: number | null;
  onSelect: (id: number) => void;
}) {
  const { colors } = BIOMES[map.biome];
  const { at, walked } = useMemo(() => walk(map.trail, progress), [map, progress]);
  const tint = { '--leaf': colors.leaf, '--pine': colors.pine, '--rock': colors.rock, '--hill': colors.hill } as CSSProperties;

  return (
    <svg className="exp-map" viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} style={tint} role="group" aria-label={`Mapa: ${map.title}`}>
      <Landscape map={map} />
      <path d={line(map.trail)} className="exp-trail-bed" />
      <path d={line(map.trail)} className="exp-trail" />
      <path d={line(walked)} className="exp-trail-walked" />

      {[...map.stops].sort((a, b) => a.y - b.y).map((s) => {
        const label = labelBox(s);
        const reached = progress >= s.progress - 1e-6;
        return (
          <g
            key={s.id}
            className={`exp-stop${selected === s.id ? ' selected' : ''}`}
            role="button"
            tabIndex={0}
            aria-label={s.name}
            aria-pressed={selected === s.id}
            onClick={() => onSelect(s.id)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
              onSelect(s.id);
            }}
          >
            <title>{s.name}</title>
            <ellipse className="exp-stop-base" cx={s.x} cy={s.y} rx="35" ry="11" />
            <Art name={s.kind === 'treasure' && reached ? 'chest-open' : s.art} x={s.x} y={s.y} size={s.kind === 'treasure' ? 46 : s.kind === 'destination' ? STOP_SIZE + 10 : STOP_SIZE} />
            {reached && s.kind !== 'start' && s.kind !== 'treasure' && <Art name="flag" x={s.x + 27} y={s.y + 5} size={28} />}
            {s.labeled && <text className="exp-label" x={(label.x1 + label.x2) / 2} y={s.y + 23}>{s.name}</text>}
          </g>
        );
      })}

      <g className="exp-hero" transform={`translate(${at.x.toFixed(1)} ${(at.y + 6).toFixed(1)})`}>
        <ellipse cx="0" cy="0" rx="15" ry="5" fill="#2b1a0c" fillOpacity=".3" />
        <g className="exp-hero-body"><Art name="adventurer" x={0} y={0} size={54} /></g>
      </g>
    </svg>
  );
}

/** Pergamino, agua, vegetación y rótulo: no dependen del avance, así que no se vuelven a dibujar con él. */
const Landscape = memo(function Landscape({ map }: { map: MapData }) {
  const id = useId();
  const { colors } = BIOMES[map.biome];
  const ref = (name: string) => `url(#${id}${name})`;
  const paper = `${line(map.paper)}Z`;
  const sea = map.shore && `${line(map.shore)}L${MAP_WIDTH + 20} ${MAP_HEIGHT}L-20 ${MAP_HEIGHT}Z`;
  const { x1, y1, x2, y2 } = TITLE_BOX;

  return (
    <>
      <defs>
        <clipPath id={`${id}clip`}><path d={paper} /></clipPath>
        <filter id={`${id}blur`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="24" /></filter>
        <filter id={`${id}grain`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.02 0.03" numOctaves="4" seed="7" />
          <feColorMatrix values="0 0 0 0 0.42  0 0 0 0 0.27  0 0 0 0 0.12  0 0 0 1.5 -0.62" />
        </filter>
        <radialGradient id={`${id}age`} cx="50%" cy="50%" r="72%">
          <stop offset="62%" stopColor="#8a5a28" stopOpacity="0" />
          <stop offset="100%" stopColor="#7a4a1e" stopOpacity="0.5" />
        </radialGradient>
      </defs>

      <path d={paper} fill="#f0dfb6" stroke="#8a6235" strokeWidth="2.5" />
      <g clipPath={ref('clip')}>
        <g filter={ref('blur')} opacity="0.5">
          {map.washes.map((w, i) => <ellipse key={i} cx={w.x} cy={w.y} rx={w.rx} ry={w.ry} fill={colors.wash} />)}
        </g>
        {sea && (
          <g className="exp-water">
            <path d={sea} fill={colors.water} fillOpacity="0.75" />
            <path d={line(map.shore!)} stroke="#4b3621" strokeWidth="2.5" />
            {[10, 21, 34].map((dy, i) => (
              <path key={dy} d={line(map.shore!)} transform={`translate(0 ${dy})`} stroke="#f8f0da" strokeWidth={2 - i * 0.4} opacity={0.8 - i * 0.2} strokeDasharray={i ? '46 22' : undefined} />
            ))}
          </g>
        )}
        {map.river && (
          <g className="exp-water">
            <path d={line(map.river)} stroke="#4b3621" strokeWidth="20" />
            <path d={line(map.river)} stroke={colors.water} strokeWidth="16" />
            <path d={line(map.river)} stroke="#f8f0da" strokeWidth="1.8" strokeDasharray="18 26" opacity="0.8" />
          </g>
        )}
        {map.ponds.map((p, i) => (
          <g key={i} className="exp-water">
            <ellipse cx={p.x} cy={p.y} rx={p.rx} ry={p.ry} fill={colors.water} stroke="#4b3621" strokeWidth="2" />
            <path d={`M${p.x - p.rx * 0.5} ${p.y - 3}h${p.rx * 0.5}M${p.x} ${p.y + 6}h${p.rx * 0.45}`} stroke="#f8f0da" strokeWidth="1.8" />
          </g>
        ))}
        <rect width={MAP_WIDTH} height={MAP_HEIGHT} filter={ref('grain')} opacity="0.55" />
        <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill={ref('age')} />
      </g>
      <rect x="22" y="22" width={MAP_WIDTH - 44} height={MAP_HEIGHT - 44} rx="6" className="exp-frame" />

      {map.scenery.map((s, i) => <Art key={i} name={s.art} x={s.x} y={s.y} size={s.size} flip={s.flip} />)}
      {map.bridges.map((b, i) => <Art key={i} name="bridge" x={b.x} y={b.y + 19} size={50} />)}
      <Art name="compass" x={map.compass.x} y={map.compass.y + 38} size={80} />

      <path className="exp-ribbon-tail" d={`M${x1 + 26} ${y1 + 22}H${x1 - 22}l16 24-16 24H${x1 + 26}zM${x2 - 26} ${y1 + 22}H${x2 + 22}l-16 24 16 24H${x2 - 26}z`} />
      <path className="exp-ribbon" d={`M${x1} ${y1 + 8}Q500 ${y1 - 8} ${x2} ${y1 + 8}V${y2 - 12}Q500 ${y2 - 28} ${x1} ${y2 - 12}z`} />
      <text className="exp-title" x="500" y={y1 + 34}>{map.title}</text>
      <text className="exp-subtitle" x="500" y={y1 + 53}>{formatMonth(map.month)}</text>
    </>
  );
});
