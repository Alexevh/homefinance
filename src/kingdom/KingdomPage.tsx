import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AmountInput } from '../components/ui';
import { currentMonth } from '../domain/dates';
import { formatMoneyIn } from '../domain/money';
import type { Cents } from '../domain/types';
import { useFinanceStore } from '../store/useFinanceStore';
import { CaveScene } from './CaveScene';
import { PLACE_NAMES, portrait } from './catalog';
import { goalFor, loadConfig, saveConfig } from './config';
import { buildSnapshot, kingdomYears } from './homeLink';
import { KingdomScene } from './KingdomScene';
import { resolveKingdom } from './rules';
import type { KingdomSnapshot, KingdomState, KingdomConfig, PlaceId, PointRule, WorkState } from './types';
import './kingdom.css';

const number = new Intl.NumberFormat('es-UY');
const pts = (n: number) => `${number.format(n)} ${n === 1 ? 'punto' : 'puntos'}`;

function useHome() {
  const operations = useFinanceStore((s) => s.operations);
  const categories = useFinanceStore((s) => s.categories);
  const budgets = useFinanceStore((s) => s.budgets);
  const savingsAccounts = useFinanceStore((s) => s.savingsAccounts);
  const savingsSnapshots = useFinanceStore((s) => s.savingsSnapshots);
  const settings = useFinanceStore((s) => s.settings);
  return useMemo(
    () => ({ operations, categories, budgets, savingsAccounts, savingsSnapshots, settings }),
    [operations, categories, budgets, savingsAccounts, savingsSnapshots, settings],
  );
}

export function KingdomPage() {
  const home = useHome();
  const today = currentMonth();
  const years = useMemo(() => kingdomYears(home, today), [home, today]);
  const [pickedYear, setPickedYear] = useState<number | null>(null);
  const year = pickedYear ?? years[0];
  const past = year < years[0];
  const snapshot = useMemo(() => buildSnapshot(home, year, today), [home, year, today]);
  const [config, setConfig] = useState(loadConfig);
  const [picked, setPicked] = useState<string | null>(null);
  const [inside, setInside] = useState(false);
  const goal = goalFor(config, year);
  const state = useMemo(() => resolveKingdom(snapshot, goal, config.underBudget), [snapshot, goal, config.underBudget]);
  // Mientras no se elija una obra, se muestra la que está en curso.
  const selected = state.works.find((w) => w.work.id === picked) ?? state.current ?? state.works[state.works.length - 1];
  const caveLevel = state.works.filter((w) => w.work.place === 'treasury' && w.remaining === 0).length;
  const inCave = inside && caveLevel > 0;
  const scroller = useRef<HTMLDivElement>(null);

  // En pantallas angostas la escena se desplaza: arranca centrada en el castillo.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, [inCave]);

  function updateConfig(next: KingdomConfig) {
    setConfig(next);
    saveConfig(next);
  }

  /** Muestra la próxima obra del lugar, o la última si ya está completo. A la cueva, además, se entra. */
  function pickPlace(id: PlaceId) {
    const works = state.works.filter((w) => w.work.place === id);
    setPicked((works.find((w) => w.remaining > 0) ?? works[works.length - 1]).work.id);
    if (id === 'treasury') setInside(true);
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1>{state.rank}</h1>
          <p className="subtitle">Reino de {year} · {pts(state.points.total)}</p>
        </div>
        {years.length > 1 && (
          <select
            className="select"
            style={{ width: 'auto' }}
            aria-label="Año del reino"
            value={year}
            onChange={(e) => {
              setPickedYear(Number(e.target.value));
              setPicked(null);
              setInside(false);
            }}
          >
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        )}
      </div>
      <div className="stack">
        {state.points.total === 0 && !past && (
          <div className="alert info">
            <div>
              Cada año el reino empieza de cero. Crece con lo que ahorres durante {year}, según los saldos que cargues en{' '}
              <Link to="/">Inicio</Link>, y con lo que gastes por debajo de tus{' '}
              <Link to="/presupuestos">presupuestos</Link>. Los puntos de cada mes se suman cuando el mes cierra.
            </div>
          </div>
        )}
        <div className="kingdom-frame" ref={scroller}>
          {inCave ? (
            <CaveScene level={caveLevel} saved={state.points.savings.amount} goal={goal} currency={snapshot.currency} onBack={() => setInside(false)} />
          ) : (
            <KingdomScene state={state} selected={selected.work.place} onSelect={pickPlace} />
          )}
        </div>
        <WorkDetail shown={selected} state={state} past={past} onEnter={selected.work.place === 'treasury' && caveLevel > 0 && !inCave ? () => setInside(true) : undefined} />
        <PointsCard key={year} year={year} goal={goal} state={state} snapshot={snapshot} config={config} onChange={updateConfig} />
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
                    <span className="small muted">{status === 'done' ? 'Construido' : status === 'working' ? `${past ? 'Faltaron' : 'Faltan'} ${pts(w.remaining)}` : pts(w.work.cost)}</span>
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

function WorkDetail({ shown, state, past, onEnter }: { shown: WorkState; state: KingdomState; past: boolean; onEnter?: () => void }) {
  const { work, remaining } = shown;
  const status = remaining === 0 ? 'done' : shown === state.current ? 'working' : 'pending';
  // Primero hay que completar las obras anteriores.
  const levels = state.works.filter((w) => w.work.place === work.place).length;
  const missing = state.works.slice(0, state.works.indexOf(shown) + 1).reduce((s, w) => s + w.remaining, 0);
  return (
    <div className="card kingdom-detail" aria-live="polite">
      <img className={status} src={portrait(work.id)} width={320} height={320} alt="" />
      <div>
        {work.level && <p className="small muted">{PLACE_NAMES[work.place]} · nivel {work.level} de {levels}</p>}
        <h2>{work.name}</h2>
        <p>
          {status === 'done' && 'Construido. Ya es parte de tu reino.'}
          {status === 'working' && <>{past ? 'Quedó en obra: faltaron' : 'En obra. Faltan'} <strong>{pts(remaining)}</strong> de {number.format(work.cost)} para terminar.</>}
          {status === 'pending' && <>{past ? 'Faltaron' : 'Faltan'} <strong>{pts(missing)}</strong> para terminar esta obra, contando las anteriores.</>}
        </p>
        {onEnter && <button className="btn" onClick={onEnter}>Entrar a la cueva</button>}
      </div>
    </div>
  );
}

function PointsCard({ year, goal, state, snapshot, config, onChange }: {
  year: number;
  goal: Cents;
  state: KingdomState;
  snapshot: KingdomSnapshot;
  config: KingdomConfig;
  onChange: (c: KingdomConfig) => void;
}) {
  const { currency, excludedCurrencies } = snapshot;
  const { savings, underBudget } = state.points;
  return (
    <div className="card">
      <div className="card-header"><h2>De dónde salen los puntos</h2><strong>{pts(state.points.total)}</strong></div>
      <div className="grid grid-2">
        <div>
          <h3>Ahorro</h3>
          <div className="kingdom-rule">
            <span>Meta de {year}: {currency}</span>
            <AmountInput value={goal} ariaLabel="Meta de ahorro anual" onChange={(v) => v && onChange({ ...config, goals: { ...config.goals, [year]: v } })} />
          </div>
          <p className="small muted">
            Cada {currency} 1 ahorrado es 1 punto, y al llegar a la meta completás el reino: los precios de las obras se calculan solos.
          </p>
          <p className="small muted">Ahorrado en los meses cerrados del año, sobre lo que ya tenías: {formatMoneyIn(savings.amount, currency)} → {pts(savings.points)}. El mes en curso suma recién al cerrar. Retirar ahorros no quita puntos.</p>
          {excludedCurrencies.length > 0 && <p className="small muted">Sin contar las cuentas en {excludedCurrencies.join(', ')}: falta el tipo de cambio.</p>}
        </div>
        <div>
          <h3>Gastar menos que el presupuesto</h3>
          <BudgetRule rule={config.underBudget} currency={currency} onChange={(r) => onChange({ ...config, underBudget: r })} />
          <p className="small muted">
            Por debajo en los meses cerrados del año: {formatMoneyIn(underBudget.amount, currency)} → {pts(underBudget.points)}. Solo categorías
            con presupuesto; pasarse no resta.
          </p>
        </div>
      </div>
    </div>
  );
}

function BudgetRule({ rule, currency, onChange }: { rule: PointRule; currency: string; onChange: (r: PointRule) => void }) {
  const [points, setPoints] = useState(String(rule.points));
  const valid = /^\d{1,6}$/.test(points);
  return (
    <div className="kingdom-rule">
      <span>Cada {currency}</span>
      <AmountInput value={rule.every} ariaLabel="Importe por debajo del presupuesto" onChange={(v) => v && onChange({ ...rule, every: v })} />
      <span>son</span>
      <input
        className={`input${valid ? '' : ' invalid'}`}
        inputMode="numeric"
        aria-label="Puntos por gastar menos"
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
