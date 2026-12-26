import { useMemo, useState } from 'react';
import { MonthPicker } from '../components/ui';
import { currentMonth } from '../domain/dates';
import { ART_GROUPS } from './catalog';
import { ArtIcon, ArtSprite } from './Art';
import { BIOME_IDS, BIOMES, type BiomeId } from './biomes';
import { ExpeditionMap } from './ExpeditionMap';
import { biomeFor, generateExpedition, type StopKind } from './generate';
import './expedition.css';

const KIND_TEXT: Record<StopKind, string> = {
  start: 'Punto de partida',
  camp: 'Campamento',
  treasure: 'Tesoro',
  landmark: 'Punto de interés',
  monster: 'Encuentro',
  destination: 'Destino final',
};

/** Vista previa del estilo visual. Todavía no usa los gastos: el avance se mueve a mano. */
export function ExpeditionPage() {
  const [month, setMonth] = useState(currentMonth);
  const [biome, setBiome] = useState<BiomeId | ''>('');
  const [progress, setProgress] = useState(45);
  const [selected, setSelected] = useState<number | null>(null);
  const map = useMemo(() => generateExpedition(month, biome || undefined), [month, biome]);
  const stop = map.stops.find((s) => s.id === selected);
  const reached = !!stop && progress / 100 >= stop.progress - 1e-6;

  return (
    <div className="stack">
      <ArtSprite />
      <div className="card exp-controls">
        <MonthPicker value={month} onChange={(m) => { setMonth(m); setSelected(null); }} />
        <label className="row small">
          Bioma
          <select className="select" value={biome} onChange={(e) => { setBiome(e.target.value as BiomeId | ''); setSelected(null); }}>
            <option value="">El del mes ({BIOMES[biomeFor(month)].label})</option>
            {BIOME_IDS.map((b) => <option key={b} value={b}>{BIOMES[b].label}</option>)}
          </select>
        </label>
        <label className="row small exp-progress">
          Avance de prueba
          <input type="range" min={0} max={100} value={progress} onChange={(e) => setProgress(Number(e.target.value))} />
          <span>{progress}%</span>
        </label>
      </div>

      <div className="exp-scroll">
        <ExpeditionMap map={map} progress={progress / 100} selected={selected} onSelect={(id) => setSelected(id === selected ? null : id)} />
      </div>
      <div className="card exp-detail" aria-live="polite">
        {stop ? (
          <>
            <ArtIcon name={stop.kind === 'treasure' && reached ? 'chest-open' : stop.art} size={52} />
            <div>
              <h2>{stop.name}</h2>
              <p className="small muted">{KIND_TEXT[stop.kind]} · {reached ? 'alcanzado' : `al ${Math.round(stop.progress * 100)}% del camino`}</p>
            </div>
          </>
        ) : (
          <p className="small muted">Tocá un lugar del mapa para ver qué es. Es una vista previa: el avance todavía no depende de tus gastos.</p>
        )}
      </div>

      <div className="card">
        <div className="card-header"><h2>Recursos gráficos</h2></div>
        <div className="stack">
          {ART_GROUPS.map((g) => (
            <div key={g.title}>
              <h3 className="small muted">{g.title}</h3>
              <ul className="exp-gallery">
                {g.items.map((i) => <li key={i.name}><ArtIcon name={i.name} size={64} />{i.label}</li>)}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
