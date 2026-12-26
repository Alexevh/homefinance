import { useEffect, useMemo, useRef, useState } from 'react';
import { AmountInput, Segmented } from '../components/ui';
import { formatMoneyIn } from '../domain/money';
import { PLACES } from './catalog';
import { loadConfig, saveConfig } from './config';
import { Art, KingdomSprite, WorkArt } from './KingdomArt';
import { KingdomScene } from './KingdomScene';
import { resolveKingdom } from './rules';
import { sampleSnapshot, SCENARIO_OPTIONS, type ScenarioId } from './sample';
import type { KingdomState, PlaceId, PointRule, PointsConfig, WorkState } from './types';
import './kingdom.css';

const number = new Intl.NumberFormat('es-UY');
const pts = (n: number) => `${number.format(n)} ${n === 1 ? 'punto' : 'puntos'}`;

/** Prototipo visual con datos de ejemplo: todavía no lee Home Finance. */
export function KingdomPage() {
  const [scenario, setScenario] = useState<ScenarioId>('growing');
  const [config, setConfig] = useState(loadConfig);
  const [picked, setPicked] = useState<PlaceId | null>(null);
  const snapshot = useMemo(() => sampleSnapshot(scenario), [scenario]);
  const state = useMemo(() => resolveKingdom(snapshot, config), [snapshot, config]);
  // Mientras no se elija un lugar, se muestra la obra en curso.
  const selected = picked ?? state.current?.work.place ?? 'castle';
  const scroller = useRef<HTMLDivElement>(null);

  // En pantallas angostas la escena se desplaza: arranca centrada en el castillo.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, []);

  function updateConfig(next: PointsConfig) {
    setConfig(next);
    saveConfig(next);
  }

  return (
    <>
      <KingdomSprite />
      <div className="page-header">
        <div>
          <h1>{state.rank}</h1>
          <p className="subtitle">{pts(state.points.total)} · prototipo con datos de ejemplo, no usa tus finanzas</p>
        </div>
        <div className="kingdom-scenarios">
          <Segmented options={SCENARIO_OPTIONS} value={scenario} onChange={(s) => { setScenario(s); setPicked(null); }} />
        </div>
      </div>
      <div className="stack">
        <div className="kingdom-frame" ref={scroller}>
          <KingdomScene state={state} selected={selected} onSelect={setPicked} />
        </div>
        <PlaceDetail id={selected} state={state} />
        <PointsCard state={state} config={config} currency={snapshot.currency} onChange={updateConfig} />
        <div className="card">
          <div className="card-header"><h2>Obras del reino</h2><span className="hint">Se construyen en este orden</span></div>
          <ol className="kingdom-works">
            {state.works.map((w) => {
              const status = w.remaining === 0 ? 'done' : w === state.current ? 'working' : 'pending';
              return (
                <li key={w.work.id}>
                  <button className={`${status}${selected === w.work.place ? ' selected' : ''}`} onClick={() => setPicked(w.work.place)}>
                    <svg viewBox="0 0 200 200" aria-hidden><WorkArt work={w.work} progress={status === 'working' ? Math.max(w.progress, 0.01) : 1} x={100} y={190} size={200} /></svg>
                    <strong>{w.work.name}</strong>
                    <span className="small muted">{status === 'done' ? 'Construido' : status === 'working' ? `Faltan ${pts(w.remaining)}` : pts(w.work.cost)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </>
  );
}

function PlaceDetail({ id, state }: { id: PlaceId; state: KingdomState }) {
  const works = state.works.filter((w) => w.work.place === id);
  // Próxima obra de este lugar, o la última si ya está completo.
  const next = works.find((w) => w.remaining > 0);
  const shown = next ?? works[works.length - 1];
  const isLandmark = shown.work.level !== undefined;
  return (
    <div className="card kingdom-detail" aria-live="polite">
      <svg className="kingdom-portrait" viewBox="0 0 200 200" aria-hidden>
        {isLandmark && next && next !== state.current
          ? <Art name={PLACES[id].art[shown.work.level! - 2]} x={100} y={190} size={200} />
          : <WorkArt work={shown.work} progress={shown.progress} x={100} y={190} size={200} />}
      </svg>
      <div>
        {isLandmark && <p className="small muted">Nivel {next ? shown.work.level! - 1 : shown.work.level} de {works.length + 1}</p>}
        <h2>{PLACES[id].name}</h2>
        <p>{next ? <NextWork next={next} state={state} /> : isLandmark ? 'Llegó a su máximo esplendor.' : 'Construido. Ya es parte de tu reino.'}</p>
      </div>
    </div>
  );
}

function NextWork({ next, state }: { next: WorkState; state: KingdomState }) {
  const label = next.work.level ? <>llegar a <strong>{next.work.name.toLowerCase()}</strong></> : 'terminarlo';
  if (next === state.current) return <>En obra. Faltan <strong>{pts(next.remaining)}</strong> de {number.format(next.work.cost)} para {label}.</>;
  // Primero hay que completar las obras anteriores.
  const before = state.works.slice(0, state.works.indexOf(next)).reduce((s, w) => s + w.remaining, 0);
  return <>{next.work.level ? 'Próxima ampliación' : 'Terreno reservado'}: faltan <strong>{pts(before + next.remaining)}</strong> para {label}, contando las obras anteriores.</>;
}

function PointsCard({ state, config, currency, onChange }: { state: KingdomState; config: PointsConfig; currency: string; onChange: (c: PointsConfig) => void }) {
  const { savings, underBudget } = state.points;
  return (
    <div className="card">
      <div className="card-header"><h2>De dónde salen los puntos</h2><strong>{pts(state.points.total)}</strong></div>
      <div className="grid grid-2">
        <div>
          <h3>Ahorro</h3>
          <Rule id="savings" rule={config.savings} currency={currency} onChange={(r) => onChange({ ...config, savings: r })} />
          <p className="small muted">Máximo ahorrado: {formatMoneyIn(savings.amount, currency)} → {pts(savings.points)}. Retirar ahorros no quita puntos.</p>
        </div>
        <div>
          <h3>Gastar menos que el presupuesto</h3>
          <Rule id="budget" rule={config.underBudget} currency={currency} onChange={(r) => onChange({ ...config, underBudget: r })} />
          <p className="small muted">
            Por debajo en meses cerrados: {formatMoneyIn(underBudget.amount, currency)} → {pts(underBudget.points)}. Solo categorías con
            presupuesto; pasarse no resta.
          </p>
        </div>
      </div>
    </div>
  );
}

function Rule({ id, rule, currency, onChange }: { id: string; rule: PointRule; currency: string; onChange: (r: PointRule) => void }) {
  const [points, setPoints] = useState(String(rule.points));
  const valid = /^\d{1,6}$/.test(points);
  return (
    <div className="kingdom-rule">
      <span>Cada {currency}</span>
      <AmountInput value={rule.every} ariaLabel={`Importe por tanda (${id === 'savings' ? 'ahorro' : 'presupuesto'})`} onChange={(v) => v && onChange({ ...rule, every: v })} />
      <span>son</span>
      <input
        className={`input${valid ? '' : ' invalid'}`}
        inputMode="numeric"
        aria-label={`Puntos por tanda (${id === 'savings' ? 'ahorro' : 'presupuesto'})`}
        value={points}
        onChange={(e) => {
          setPoints(e.target.value);
          if (/^\d{1,6}$/.test(e.target.value)) onChange({ ...rule, points: Number(e.target.value) });
        }}
      />
      <span>puntos</span>
    </div>
  );
}
