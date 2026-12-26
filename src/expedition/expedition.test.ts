import { describe, expect, it } from 'vitest';
import { monthRange } from '../domain/dates';
import { ART_GROUPS, SYMBOLS } from './catalog';
import { BIOME_IDS } from './biomes';
import { biomeFor, generateExpedition, iconBox, walk } from './generate';

const months = monthRange('2026-01', '2030-12');
const maps = months.map((m) => generateExpedition(m));

describe('mapas de expedición', () => {
  it('el mismo mes da siempre el mismo mapa y meses distintos dan mapas distintos', () => {
    expect(generateExpedition('2026-12')).toEqual(generateExpedition('2026-12'));
    expect(new Set(maps.map((m) => JSON.stringify(m.trail))).size).toBe(months.length);
  });

  it('usa todos los biomas sin repetir dos meses seguidos', () => {
    const biomes = months.map(biomeFor);
    expect(new Set(biomes).size).toBe(BIOME_IDS.length);
    expect(biomes.some((b, i) => i > 0 && b === biomes[i - 1])).toBe(false);
  });

  it('cada mapa tiene inicio, campamentos, tesoros, puntos de interés, monstruo y destino', () => {
    for (const m of maps) {
      const count = (k: string) => m.stops.filter((s) => s.kind === k).length;
      expect([count('start'), count('camp'), count('treasure'), count('landmark'), count('monster'), count('destination')]).toEqual([1, 2, 2, 2, 1, 1]);
      expect(m.stops[0].progress).toBe(0);
      expect(m.stops[8].progress).toBe(1);
      expect(m.stops.every((s, i) => i === 0 || s.progress > m.stops[i - 1].progress)).toBe(true);
      expect(m.scenery.length).toBeGreaterThan(25);
    }
  });

  it('nada del paisaje tapa las paradas, y los ríos se cruzan por un puente', () => {
    for (const m of maps) {
      for (const s of m.stops) {
        const b = iconBox(s);
        expect(b.x1 > 0 && b.x2 < 1000 && b.y1 > 100 && b.y2 < 640).toBe(true);
        expect(m.scenery.some((o) => o.x - o.size / 2 < b.x2 && o.x + o.size / 2 > b.x1 && o.y - o.size < b.y2 && o.y > b.y1)).toBe(false);
      }
      expect(m.river === null).toBe(m.bridges.length === 0);
    }
  });

  it('el avance recorre el camino de punta a punta y pasa por cada parada', () => {
    const { trail, stops } = maps[0];
    expect(walk(trail, 0).at).toEqual(trail[0]);
    expect(walk(trail, 1).at.x).toBeCloseTo(trail[trail.length - 1].x);
    for (const s of stops) expect(walk(trail, s.progress).at.x).toBeCloseTo(s.x);
  });

  it('todos los recursos del catálogo tienen su archivo, y viceversa', () => {
    expect(ART_GROUPS.flatMap((g) => g.items.map((i) => i.name as string)).sort()).toEqual(SYMBOLS.map((s) => s.name).sort());
  });
});
