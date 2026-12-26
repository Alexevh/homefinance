import { symbolId, SYMBOLS, type ArtName } from './catalog';

/** Declara todos los recursos una sola vez; `Art` los reutiliza por referencia. */
export function ArtSprite() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden>
      {SYMBOLS.map((s) => (
        // El contenido son archivos SVG propios incluidos en la compilación.
        <symbol key={s.name} id={symbolId(s.name)} viewBox="0 0 64 64" overflow="visible" dangerouslySetInnerHTML={{ __html: s.body }} />
      ))}
    </svg>
  );
}

/** Recurso dentro de un SVG, apoyado en (x, y). */
export function Art({ name, x, y, size, flip }: { name: ArtName; x: number; y: number; size: number; flip?: boolean }) {
  return (
    <use
      href={`#${symbolId(name)}`}
      width={size}
      height={size}
      transform={`translate(${(x + (flip ? size / 2 : -size / 2)).toFixed(1)} ${(y - size * 0.94).toFixed(1)})${flip ? ' scale(-1 1)' : ''}`}
    />
  );
}

/** Recurso suelto, para usar fuera del mapa. */
export function ArtIcon({ name, size = 48, label }: { name: ArtName; size?: number; label?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role={label ? 'img' : undefined} aria-label={label} aria-hidden={!label}>
      <use href={`#${symbolId(name)}`} width="64" height="64" />
    </svg>
  );
}
