import { useState } from 'react';
import { IconPlus, IconTrash } from '../../components/Icons';
import { Modal } from '../../components/ui';
import { CATEGORY_COLORS } from '../../domain/defaults';
import { useFinanceStore } from '../../store/useFinanceStore';
import { useDailyStore } from '../store';
import { attempt } from './attempt';

/** Categorías del seguimiento y su asociación con las de Home Finance (de donde sale el presupuesto). */
export function CategoriesDialog({ onClose }: { onClose: () => void }) {
  const categories = useDailyStore((s) => s.categories);
  const saveCategory = useDailyStore((s) => s.saveCategory);
  const removeCategory = useDailyStore((s) => s.removeCategory);
  const homeCategories = useFinanceStore((s) => s.categories);
  const home = homeCategories.filter((c) => c.type === 'expense' && !c.archived).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const active = categories.filter((c) => !c.archived).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const [name, setName] = useState('');
  const [link, setLink] = useState('');

  const linkOptions = (
    <>
      <option value="">Sin asociar (sin presupuesto)</option>
      {home.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
    </>
  );

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const color = CATEGORY_COLORS.find((c) => !categories.some((x) => x.color === c)) ?? CATEGORY_COLORS[categories.length % CATEGORY_COLORS.length];
    if (await attempt(() => saveCategory({ name, color, homeCategoryId: link || null }), 'Categoría agregada')) {
      setName('');
      setLink('');
    }
  }

  return (
    <Modal title="Categorías del seguimiento" onClose={onClose} width={620}>
      <div className="stack">
        <p className="small muted">
          Cada categoría usa el presupuesto de la categoría de Home Finance a la que está asociada. Si varias comparten la misma,
          ese presupuesto se cuenta una sola vez. Las categorías con presupuesto en Home Finance se agregan solas; si quitás
          alguna, no vuelve a aparecer salvo que la agregues de nuevo. Los cambios se aplican al mes en curso; los meses cerrados no cambian.
        </p>
        <ul className="daily-cats">
          {active.map((c) => (
            <li key={c.id}>
              <span className="op-dot" style={{ background: c.color }} />
              <input
                className="input"
                aria-label={`Nombre de ${c.name}`}
                defaultValue={c.name}
                maxLength={60}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                onBlur={async (e) => {
                  const input = e.currentTarget;
                  if (input.value.trim() === c.name) return;
                  if (!(await attempt(() => saveCategory({ ...c, name: input.value }), 'Categoría actualizada'))) input.value = c.name;
                }}
              />
              <select
                className="select"
                aria-label={`Categoría de Home Finance para ${c.name}`}
                value={home.some((h) => h.id === c.homeCategoryId) ? c.homeCategoryId! : ''}
                onChange={(e) => void attempt(() => saveCategory({ ...c, homeCategoryId: e.target.value || null }), 'Asociación actualizada')}
              >
                {linkOptions}
              </select>
              <button className="icon-btn" aria-label={`Quitar ${c.name}`} title="Quitar (los gastos ya registrados se conservan)" onClick={() => void attempt(() => removeCategory(c.id), 'Categoría quitada')}>
                <IconTrash />
              </button>
            </li>
          ))}
        </ul>
        <form className="row" onSubmit={add} style={{ alignItems: 'flex-end' }}>
          <div className="field" style={{ flex: 1, minWidth: 150 }}>
            <label htmlFor="daily-new-cat">Nueva categoría</label>
            <input id="daily-new-cat" className="input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field" style={{ flex: 1, minWidth: 150 }}>
            <label htmlFor="daily-new-link">Asociada a</label>
            <select id="daily-new-link" className="select" value={link} onChange={(e) => setLink(e.target.value)}>{linkOptions}</select>
          </div>
          <button className="btn btn-primary" disabled={!name.trim()}><IconPlus /> Agregar</button>
        </form>
      </div>
    </Modal>
  );
}
