import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { IconEdit, IconPlus, IconRestore, IconTrash } from '../components/Icons';
import { ConfirmDialog, Empty, Modal, Segmented } from '../components/ui';
import { CATEGORY_COLORS } from '../domain/defaults';
import type { Category, OperationType } from '../domain/types';
import { useFinanceStore } from '../store/useFinanceStore';

export function CategoriesPage() {
  const categories = useFinanceStore((s) => s.categories);
  const operations = useFinanceStore((s) => s.operations);
  const restoreCategory = useFinanceStore((s) => s.restoreCategory);
  const toast = useFinanceStore((s) => s.toast);
  const [type, setType] = useState<OperationType>('expense');
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const [toDelete, setToDelete] = useState<Category | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const o of operations) m.set(o.categoryId, (m.get(o.categoryId) ?? 0) + 1);
    return m;
  }, [operations]);

  const list = categories.filter((c) => c.type === type).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const active = list.filter((c) => !c.archived);
  const archived = list.filter((c) => c.archived);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Categorías</h1>
          <p className="subtitle">Organizá tus ingresos y gastos con nombres y colores propios</p>
        </div>
        <button className="btn btn-primary" onClick={() => setEditing('new')}>
          <IconPlus /> Nueva categoría
        </button>
      </div>

      <div className="card" style={{ maxWidth: 760 }}>
        <div className="card-header">
          <Segmented
            value={type}
            onChange={setType}
            options={[
              { value: 'expense', label: `Gastos (${categories.filter((c) => c.type === 'expense' && !c.archived).length})` },
              { value: 'income', label: `Ingresos (${categories.filter((c) => c.type === 'income' && !c.archived).length})` },
            ]}
          />
        </div>
        {active.length === 0 ? (
          <Empty>No hay categorías de {type === 'expense' ? 'gasto' : 'ingreso'}.</Empty>
        ) : (
          <ul className="cat-list">
            {active.map((c) => (
              <li key={c.id} className="cat-item">
                <span className="cat-swatch" style={{ background: c.color }} />
                <span className="name">{c.name}</span>
                <Link className="count" to={`/movimientos?mes=todos&tipo=${c.type}&categoria=${encodeURIComponent(c.id)}`}>
                  {counts.get(c.id) ?? 0} mov.
                </Link>
                <button className="icon-btn" aria-label={`Editar ${c.name}`} onClick={() => setEditing(c)}><IconEdit /></button>
                <button className="icon-btn" aria-label={`Eliminar ${c.name}`} onClick={() => setToDelete(c)}><IconTrash /></button>
              </li>
            ))}
          </ul>
        )}

        {archived.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <button className="btn btn-ghost btn-sm" onClick={() => setShowArchived((v) => !v)}>
              {showArchived ? 'Ocultar' : 'Mostrar'} categorías eliminadas ({archived.length})
            </button>
            {showArchived && (
              <>
                <p className="small muted" style={{ margin: '8px 0' }}>
                  Se conservan porque tienen movimientos históricos. No aparecen al registrar nuevas operaciones.
                </p>
                <ul className="cat-list">
                  {archived.map((c) => (
                    <li key={c.id} className="cat-item archived">
                      <span className="cat-swatch" style={{ background: c.color, opacity: 0.5 }} />
                      <span className="name">{c.name}</span>
                      <span className="count">{counts.get(c.id) ?? 0} mov.</span>
                      <button
                        className="btn btn-sm"
                        onClick={async () => {
                          await restoreCategory(c.id);
                          toast(`Categoría "${c.name}" restaurada`);
                        }}
                      >
                        <IconRestore /> Restaurar
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </div>

      {editing && (
        <CategoryDialog category={editing === 'new' ? null : editing} defaultType={type} usage={editing === 'new' ? 0 : counts.get(editing.id) ?? 0} onClose={() => setEditing(null)} />
      )}
      {toDelete && <DeleteCategoryDialog category={toDelete} usage={counts.get(toDelete.id) ?? 0} onClose={() => setToDelete(null)} />}
    </>
  );
}

function CategoryDialog({ category, defaultType, usage, onClose }: { category: Category | null; defaultType: OperationType; usage: number; onClose: () => void }) {
  const categories = useFinanceStore((s) => s.categories);
  const saveCategory = useFinanceStore((s) => s.saveCategory);
  const toast = useFinanceStore((s) => s.toast);
  const [name, setName] = useState(category?.name ?? '');
  const [type, setType] = useState<OperationType>(category?.type ?? defaultType);
  const usedColors = new Set(categories.filter((c) => !c.archived && c.type === type).map((c) => c.color.toLowerCase()));
  const [color, setColor] = useState(category?.color ?? CATEGORY_COLORS.find((c) => !usedColors.has(c)) ?? CATEGORY_COLORS[0]);
  const [error, setError] = useState('');

  async function submit() {
    const n = name.trim();
    if (!n) return setError('Ingresá un nombre.');
    if (n.length > 60) return setError('Máximo 60 caracteres.');
    const dup = categories.find((c) => c.id !== category?.id && !c.archived && c.type === type && c.name.trim().toLowerCase() === n.toLowerCase());
    if (dup) return setError('Ya existe una categoría con ese nombre.');
    await saveCategory({ id: category?.id, name: n, color, type });
    toast(category ? 'Categoría actualizada' : 'Categoría creada');
    onClose();
  }

  return (
    <Modal
      title={category ? 'Editar categoría' : 'Nueva categoría'}
      onClose={onClose}
      width={440}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" onClick={submit}>Guardar</button>
        </>
      }
    >
      <form className="stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <div className="field">
          <span className="field-label">Tipo</span>
          {usage > 0 ? (
            <span className="small muted">{type === 'expense' ? 'Gasto' : 'Ingreso'} · no se puede cambiar porque tiene {usage} movimientos</span>
          ) : (
            <Segmented full value={type} onChange={setType} options={[{ value: 'expense', label: 'Gasto' }, { value: 'income', label: 'Ingreso' }]} />
          )}
        </div>
        <div className="field">
          <label htmlFor="cat-name">Nombre</label>
          <input id="cat-name" className={`input${error ? ' invalid' : ''}`} value={name} maxLength={60} autoFocus onChange={(e) => { setName(e.target.value); setError(''); }} />
          {error && <span className="field-error">{error}</span>}
        </div>
        <div className="field">
          <span className="field-label">Color</span>
          <div className="color-grid">
            {CATEGORY_COLORS.map((c) => (
              <button key={c} type="button" className={`color-choice${color.toLowerCase() === c ? ' selected' : ''}`} style={{ background: c }} onClick={() => setColor(c)} aria-label={`Color ${c}`} aria-pressed={color.toLowerCase() === c} />
            ))}
            <input type="color" className="color-custom" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Color personalizado" title="Color personalizado" />
          </div>
        </div>
        {category && usage > 0 && (
          <p className="small muted">Los cambios de nombre y color se reflejan en los {usage} movimientos existentes.</p>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function DeleteCategoryDialog({ category, usage, onClose }: { category: Category; usage: number; onClose: () => void }) {
  const deleteCategory = useFinanceStore((s) => s.deleteCategory);
  const toast = useFinanceStore((s) => s.toast);
  return (
    <ConfirmDialog
      title="Eliminar categoría"
      message={
        usage > 0 ? (
          <>
            <strong>{category.name}</strong> tiene {usage} movimientos. Se ocultará para nuevas operaciones, pero los movimientos
            históricos conservarán su categoría, nombre y color. Podés restaurarla en cualquier momento.
          </>
        ) : (
          <>¿Eliminar la categoría <strong>{category.name}</strong>? No tiene movimientos asociados.</>
        )
      }
      confirmLabel="Eliminar"
      danger
      onCancel={onClose}
      onConfirm={async () => {
        const res = await deleteCategory(category.id);
        toast(res === 'archived' ? `"${category.name}" eliminada (historial conservado)` : `"${category.name}" eliminada`);
        onClose();
      }}
    />
  );
}
