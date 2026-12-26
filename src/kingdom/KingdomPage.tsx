import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AmountInput } from '../components/ui';
import { currentMonth } from '../domain/dates';
import { formatMoneyIn } from '../domain/money';
import { useFinanceStore } from '../store/useFinanceStore';
import { PLACE_NAMES, portrait } from './catalog';
import { loadConfig, saveConfig } from './config';
import { buildSnapshot } from './homeLink';
import { KingdomScene } from './KingdomScene';
import { resolveKingdom } from './rules';
import type { KingdomSnapshot, KingdomState, PlaceId, PointRule, PointsConfig, WorkState } from './types';
import './kingdom.css';

const number = new Intl.NumberFormat('es-UY');
const pts = (n: number) => `${number.format(n)} ${n === 1 ? 'punto' : 'puntos'}`;

function useSnapshot(): KingdomSnapshot {
  const operations = useFinanceStore((s) => s.operations);
  const categories = useFinanceStore((s) => s.categories);
  const budgets = useFinanceStore((s) => s.budgets);
  const savingsAccounts = useFinanceStore((s) => s.savingsAccounts);
  const savingsSnapshots = useFinanceStore((s) => s.savingsSnapshots);
  const settings = useFinanceStore((s) => s.settings);
  const month = currentMonth();
  return useMemo(
    () => buildSnapshot({ operations, categories, budgets, savingsAccounts, savingsSnapshots, settings }, month),
    [operations, categories, budgets, savingsAccounts, savingsSnapshots, settings, month],
  );
}

export function KingdomPage() {
  const snapshot = useSnapshot();
  const [config, setConfig] = useState(loadConfig);
  const [picked, setPicked] = useState<string | null>(null);
  const state = useMemo(() => resolveKingdom(snapshot, config), [snapshot, config]);
  // Mientras no se elija una obra, se muestra la que está en curso.
  const selected = state.works.find((w) => w.work.id === picked) ?? state.current ?? state.works[state.works.length - 1];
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

  /** Próxima obra del lugar, o la última si ya está completo. */
  function pickPlace(id: PlaceId) {
    const works = state.works.filter((w) => w.work.place === id);
    setPicked((works.find((w) => w.remaining > 0) ?? works[works.length - 1]).work.id);
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1>{state.rank}</h1>
          <p className="subtitle">{pts(state.points.total)}</p>
        </div>
      </div>
      <div className="stack">
        {!snapshot.savings.length && !snapshot.budgets.length && (
          <div className="alert info">
            <div>
              Tu reino crece con los saldos de ahorro que cargues en <Link to="/">Inicio</Link> y con lo que gastes por debajo de tus{' '}
              <Link to="/presupuestos">presupuestos</Link> en los meses cerrados.
            </div>
          </div>
        )}
        <div className="kingdom-frame" ref={scroller}>
          <KingdomScene state={state} selected={selected.work.place} onSelect={pickPlace} />
        </div>
        <WorkDetail shown={selected} state={state} />
        <PointsCard state={state} snapshot={snapshot} config={config} onChange={updateConfig} />
        <div className="card">
          <div className="card-header"><h2>Obras del reino</h2><span className="hint">Se construyen en este orden</span></div>
          <ol className="kingdom-works">
            {state.works.map((w) => {
              const status = w.remaining === 0 ? 'done' : w === state.current ? 'working' : 'pending';
              return (
                <li key={w.work.id}>
                  <button className={status} aria-pressed={selected === w} onClick={() => setPicked(w.work.id)}>
                    <img src={portrait(w.work.id)} width={320} height={320} loading="lazy" alt="" />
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

function WorkDetail({ shown, state }: { shown: WorkState; state: KingdomState }) {
  const { work, remaining } = shown;
  const status = remaining === 0 ? 'done' : shown === state.current ? 'working' : 'pending';
  // Primero hay que completar las obras anteriores.
  const missing = state.works.slice(0, state.works.indexOf(shown) + 1).reduce((s, w) => s + w.remaining, 0);
  return (
    <div className="card kingdom-detail" aria-live="polite">
      <img className={status} src={portrait(work.id)} width={320} height={320} alt="" />
      <div>
        {work.level && <p className="small muted">{PLACE_NAMES[work.place]} · nivel {work.level} de 4</p>}
        <h2>{work.name}</h2>
        <p>
          {status === 'done' && 'Construido. Ya es parte de tu reino.'}
          {status === 'working' && <>En obra. Faltan <strong>{pts(remaining)}</strong> de {number.format(work.cost)} para terminar.</>}
          {status === 'pending' && <>Faltan <strong>{pts(missing)}</strong> para terminar esta obra, contando las anteriores.</>}
        </p>
      </div>
    </div>
  );
}

function PointsCard({ state, snapshot, config, onChange }: { state: KingdomState; snapshot: KingdomSnapshot; config: PointsConfig; onChange: (c: PointsConfig) => void }) {
  const { currency, excludedCurrencies } = snapshot;
  const { savings, underBudget } = state.points;
  return (
    <div className="card">
      <div className="card-header"><h2>De dónde salen los puntos</h2><strong>{pts(state.points.total)}</strong></div>
      <div className="grid grid-2">
        <div>
          <h3>Ahorro</h3>
          <Rule id="savings" rule={config.savings} currency={currency} onChange={(r) => onChange({ ...config, savings: r })} />
          <p className="small muted">Máximo ahorrado: {formatMoneyIn(savings.amount, currency)} → {pts(savings.points)}. Retirar ahorros no quita puntos.</p>
          {excludedCurrencies.length > 0 && <p className="small muted">Sin contar las cuentas en {excludedCurrencies.join(', ')}: falta el tipo de cambio.</p>}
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
