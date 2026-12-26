/**
 * Generador de mapas de expedición. Función pura: el mismo mes produce siempre el mismo mapa.
 * Cada capa usa su propia secuencia de azar, así que ajustar una no altera las demás.
 */
import type { MonthKey } from '../domain/types';
import type { ArtName } from './catalog';
import { BIOME_IDS, BIOMES, CAMP_NAMES, MONSTER_NAMES, TREASURE_NAMES, type BiomeId } from './biomes';
import { createRng, type Rng } from './random';

/** Cambiarla genera mapas nuevos para todos los meses. */
export const GENERATOR_VERSION = 1;
export const MAP_WIDTH = 1000;
export const MAP_HEIGHT = 640;

export interface Point { x: number; y: number }
export interface Box { x1: number; y1: number; x2: number; y2: number }

export type StopKind = 'start' | 'camp' | 'treasure' | 'landmark' | 'monster' | 'destination';

export interface Stop extends Point {
  id: number;
  kind: StopKind;
  art: ArtName;
  name: string;
  /** Posición en el camino, de 0 (inicio) a 1 (destino). */
  progress: number;
  /** Hay lugar para mostrar el nombre en el mapa. */
  labeled: boolean;
}

export interface Sprite extends Point { art: ArtName; size: number; flip: boolean }

export interface ExpeditionMap {
  month: MonthKey;
  biome: BiomeId;
  title: string;
  /** Contorno irregular del pergamino. */
  paper: Point[];
  washes: (Point & { rx: number; ry: number })[];
  trail: Point[];
  stops: Stop[];
  river: Point[] | null;
  bridges: Point[];
  ponds: (Point & { rx: number; ry: number })[];
  /** Línea de costa, de izquierda a derecha; el mar queda debajo. */
  shore: Point[] | null;
  /** Ordenados de atrás hacia adelante. */
  scenery: Sprite[];
  compass: Point;
}

export const STOP_SIZE = 62;
export const TITLE_BOX: Box = { x1: 270, y1: 20, x2: 730, y2: 100 };
const STOPS = 9;
const SAMPLES = 10;

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const overlaps = (a: Box, b: Box) => a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
const contains = (b: Box, p: Point) => p.x > b.x1 && p.x < b.x2 && p.y > b.y1 && p.y < b.y2;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Curva suave que pasa por todos los puntos (Catmull-Rom), como lista de puntos. */
function smooth(points: Point[]): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const at = (k: 'x' | 'y', t: number) =>
      0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t ** 3);
    for (let s = 0; s < SAMPLES; s++) out.push({ x: at('x', s / SAMPLES), y: at('y', s / SAMPLES) });
  }
  out.push(points[points.length - 1]);
  return out;
}

/** Punto donde se cruzan dos segmentos, si se cruzan. */
function crossing(a: Point, b: Point, c: Point, d: Point): Point | null {
  const den = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
  if (den === 0) return null;
  const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / den;
  const u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / den;
  return t >= 0 && t < 1 && u >= 0 && u < 1 ? { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) } : null;
}

function crossings(p: Point[], q: Point[]): Point[] {
  const out: Point[] = [];
  for (let i = 1; i < p.length; i++) {
    for (let j = 1; j < q.length; j++) {
      const c = crossing(p[i - 1], p[i], q[j - 1], q[j]);
      if (c) out.push(c);
    }
  }
  return out;
}

/** Punto del camino a una fracción de su longitud, y el tramo ya recorrido. */
export function walk(trail: Point[], progress: number): { at: Point; walked: Point[] } {
  const total = trail.slice(1).reduce((s, p, i) => s + dist(p, trail[i]), 0);
  let left = clamp(progress, 0, 1) * total;
  const walked = [trail[0]];
  for (let i = 1; i < trail.length; i++) {
    const d = dist(trail[i - 1], trail[i]);
    if (d >= left) {
      const t = d === 0 ? 0 : left / d;
      const at = { x: trail[i - 1].x + (trail[i].x - trail[i - 1].x) * t, y: trail[i - 1].y + (trail[i].y - trail[i - 1].y) * t };
      return { at, walked: [...walked, at] };
    }
    left -= d;
    walked.push(trail[i]);
  }
  return { at: trail[trail.length - 1], walked };
}

/** Bioma del mes: cada bloque de seis meses recorre los seis, sin repetir dos meses seguidos. */
export function biomeFor(month: MonthKey): BiomeId {
  const [y, m] = month.split('-').map(Number);
  const index = y * 12 + m - 1;
  const order = (block: number) => createRng(`${GENERATOR_VERSION}:biomes:${block}`).shuffle(BIOME_IDS);
  const block = Math.floor(index / BIOME_IDS.length);
  const current = order(block);
  if (current[0] === order(block - 1)[BIOME_IDS.length - 1]) [current[0], current[1]] = [current[1], current[0]];
  return current[index % BIOME_IDS.length];
}

function makeTrail(rng: Rng, maxY: number): { trail: Point[]; stops: Point[] } {
  const minY = 195;
  const mid = (minY + maxY) / 2;
  const amp = (maxY - minY) / 2;
  const phase = rng.range(0, Math.PI * 2);
  const freq = rng.range(1.1, 1.75);
  const reverse = rng.next() < 0.5;
  const stops = Array.from({ length: STOPS }, (_, i): Point => {
    const edge = i === 0 || i === STOPS - 1;
    const x = 105 + (i * 790) / (STOPS - 1) + (edge ? 0 : rng.range(-12, 12));
    const y = clamp(mid + amp * Math.sin(phase + i * freq) + rng.range(-28, 28), minY, maxY);
    return { x: reverse ? MAP_WIDTH - x : x, y };
  });
  // Un desvío a mitad de cada tramo para que el sendero serpentee.
  const points = stops.flatMap((p, i) => {
    if (i === 0) return [p];
    const q = stops[i - 1];
    const d = dist(p, q);
    const bend = rng.range(8, 20) * (rng.next() < 0.5 ? -1 : 1);
    return [{ x: (p.x + q.x) / 2 - ((p.y - q.y) / d) * bend, y: (p.y + q.y) / 2 + ((p.x - q.x) / d) * bend }, p];
  });
  return { trail: smooth(points), stops };
}

function makeStops(rng: Rng, biome: BiomeId, points: Point[], trail: Point[]): Stop[] {
  const b = BIOMES[biome];
  const camps = [rng.int(2, 3), rng.int(5, 6)];
  const free = [1, 2, 3, 4, 5, 6, 7].filter((i) => !camps.includes(i));
  // El monstruo aparece en la segunda mitad.
  const monster = rng.pick(free.filter((i) => i >= 4));
  const treasures = rng.shuffle(free.filter((i) => i !== monster)).slice(0, 2);
  const names = { camp: rng.shuffle(CAMP_NAMES), treasure: rng.shuffle(TREASURE_NAMES), landmark: rng.shuffle(b.landmarks) };

  const lengths = [0];
  for (let i = 1; i < trail.length; i++) lengths.push(lengths[i - 1] + dist(trail[i - 1], trail[i]));
  const total = lengths[lengths.length - 1];

  const describe = (i: number): Pick<Stop, 'kind' | 'art' | 'name'> => {
    if (i === 0) return { kind: 'start', art: 'village', name: 'Aldea Hogar' };
    if (i === STOPS - 1) return { kind: 'destination', ...b.destination };
    if (camps.includes(i)) return { kind: 'camp', art: 'camp', name: names.camp.pop()! };
    if (i === monster) return { kind: 'monster', art: 'monster', name: rng.pick(MONSTER_NAMES) };
    if (treasures.includes(i)) return { kind: 'treasure', art: 'chest', name: names.treasure.pop()! };
    return { kind: 'landmark', ...names.landmark.pop()! };
  };
  const stops = points.map((p, i): Stop => ({ id: i, ...p, ...describe(i), progress: lengths[i * 2 * SAMPLES] / total, labeled: false }));
  // Se rotulan los lugares (no campamentos ni cofres), si el nombre no tapa otra parada.
  const placed: Box[] = [];
  for (const s of stops) {
    if (!['start', 'destination', 'landmark'].includes(s.kind)) continue;
    const box = labelBox(s);
    if (stops.some((o) => o !== s && overlaps(box, iconBox(o))) || placed.some((o) => overlaps(box, o))) continue;
    s.labeled = true;
    placed.push(box);
  }
  return stops;
}

export const iconBox = (s: Point): Box => ({ x1: s.x - 34, y1: s.y - STOP_SIZE + 4, x2: s.x + 34, y2: s.y + 10 });
/** Espacio del rótulo, estimado por la cantidad de letras. Cerca del borde se corre hacia adentro. */
export function labelBox(s: Point & { name: string }): Box {
  const half = s.name.length * 3.7 + 4;
  const x = clamp(s.x, half + 28, MAP_WIDTH - half - 28);
  return { x1: x - half, y1: s.y + 8, x2: x + half, y2: s.y + 28 };
}

function makeRiver(rng: Rng, trail: Point[], stops: Stop[]): { river: Point[]; bridges: Point[] } | null {
  // Se prueban varios cauces y se elige el que cruza menos veces el camino y pasa más lejos de las paradas.
  let best: { river: Point[]; bridges: Point[]; score: number } | null = null;
  for (let i = 0; i < 24; i++) {
    const seg = rng.int(1, STOPS - 3);
    const through = trail[Math.round((seg + rng.range(0.35, 0.65)) * 2 * SAMPLES)];
    const lean = rng.range(-90, 90);
    const river = smooth([
      { x: through.x - lean, y: -10 },
      { x: through.x - lean * 0.6 + rng.range(-35, 35), y: through.y * 0.45 },
      through,
      { x: through.x + lean * 0.5 + rng.range(-35, 35), y: (through.y + MAP_HEIGHT) / 2 },
      { x: through.x + lean, y: MAP_HEIGHT + 10 },
    ]);
    const bridges = crossings(river, trail);
    const clearance = Math.min(...stops.flatMap((s) => river.map((r) => dist(r, { x: s.x, y: s.y - 20 }))));
    const score = clearance - bridges.length * 60;
    if (bridges.length > 0 && clearance > 38 && (!best || score > best.score)) best = { river, bridges, score };
  }
  return best && { river: best.river, bridges: best.bridges };
}

function makeScenery(rng: Rng, biome: BiomeId, blocked: Box[], avoid: Point[], shore: Point[] | null): Sprite[] {
  const kinds = BIOMES[biome].scenery;
  const total = kinds.reduce((s, k) => s + k.weight, 0);
  const pickKind = () => {
    let r = rng.next() * total;
    return kinds.find((k) => (r -= k.weight) < 0) ?? kinds[0];
  };
  // Grupos de un mismo elemento (un bosquecillo, una sierra). Los grandes primero, para que tengan lugar.
  const groups = Array.from({ length: 34 }, () => ({ kind: pickKind(), x: rng.range(50, 950), y: rng.range(110, 600) })).sort((a, b) => b.kind.size - a.kind.size);
  const out: Sprite[] = [];
  for (const g of groups) {
    const amount = g.kind.size > 60 ? 9 : 26;
    const spread = g.kind.size * 2.1;
    let placed = 0;
    for (let i = 0; i < amount && placed < (g.kind.perGroup ?? Infinity); i++) {
      const size = g.kind.size * rng.range(0.85, 1.15);
      const p = { x: g.x + (rng.next() + rng.next() - 1) * spread, y: g.y + (rng.next() + rng.next() - 1) * spread * 0.8 };
      const flip = rng.next() < 0.5;
      const box: Box = { x1: p.x - size / 2, y1: p.y - size, x2: p.x + size / 2, y2: p.y + 4 };
      if (box.x1 < 28 || box.x2 > MAP_WIDTH - 28 || box.y1 < 28 || box.y2 > MAP_HEIGHT - 28) continue;
      if (blocked.some((b) => overlaps(box, b))) continue;
      const near = { x1: box.x1 - 6, y1: box.y1 - 2, x2: box.x2 + 6, y2: box.y2 + 8 };
      if (avoid.some((a) => contains(near, a))) continue;
      if (shore?.some((s) => Math.abs(s.x - p.x) < 40 && p.y > s.y - 14)) continue;
      if (out.some((o) => Math.hypot(o.x - p.x, (o.y - p.y) * 1.5) < (o.size + size) * 0.33)) continue;
      out.push({ ...p, art: g.kind.art, size, flip });
      placed++;
    }
  }
  return out;
}

export function generateExpedition(month: MonthKey, biomeOverride?: BiomeId): ExpeditionMap {
  const biome = biomeOverride ?? biomeFor(month);
  const b = BIOMES[biome];
  const rng = (layer: string) => createRng(`${GENERATOR_VERSION}:${month}:${biome}:${layer}`);

  const { trail, stops: points } = makeTrail(rng('trail'), b.water === 'sea' ? 425 : 530);
  const stops = makeStops(rng('stops'), biome, points, trail);

  const corners: Point[] = [{ x: 88, y: 552 }, { x: 912, y: 552 }, { x: 88, y: 92 }, { x: 912, y: 92 }];
  const room = (c: Point) => Math.min(...trail.map((t) => dist(t, c)));
  const compass = corners.reduce((a, c) => (room(c) > room(a) ? c : a));

  const blocked: Box[] = [
    TITLE_BOX,
    { x1: compass.x - 50, y1: compass.y - 50, x2: compass.x + 50, y2: compass.y + 50 },
    ...stops.map(iconBox),
    ...stops.filter((s) => s.labeled).map(labelBox),
  ];

  const water = rng('water');
  const riverData = b.water === 'river' ? makeRiver(water, trail, stops) : null;
  const shore = b.water === 'sea' ? smooth(Array.from({ length: 9 }, (_, i) => ({ x: -20 + i * 130, y: 500 + water.range(-22, 22) }))) : null;
  const ponds: ExpeditionMap['ponds'] = [];
  for (let i = 0; b.water === 'ponds' && i < 400 && ponds.length < 8; i++) {
    const rx = water.range(34, 72);
    const pond = { x: water.range(80, 920), y: water.range(130, 590), rx, ry: rx * water.range(0.35, 0.5) };
    const box: Box = { x1: pond.x - rx - 8, y1: pond.y - pond.ry - 8, x2: pond.x + rx + 8, y2: pond.y + pond.ry + 8 };
    if (box.x1 < 30 || box.x2 > MAP_WIDTH - 30 || box.y2 > MAP_HEIGHT - 30) continue;
    if (blocked.some((o) => overlaps(o, box)) || trail.some((t) => contains(box, t))) continue;
    ponds.push(pond);
    blocked.push(box);
  }
  const bridges = riverData?.bridges ?? [];
  blocked.push(...bridges.map((p) => ({ x1: p.x - 30, y1: p.y - 28, x2: p.x + 30, y2: p.y + 22 })));

  const scenery = makeScenery(rng('scenery'), biome, blocked, [...trail, ...(riverData?.river ?? [])], shore);
  if (shore) {
    const sea = rng('sea');
    const [a, z] = sea.shuffle([sea.range(230, 440), sea.range(560, 770)]);
    scenery.push({ x: a, y: 596, art: 'boat', size: 54, flip: sea.next() < 0.5 }, { x: z, y: 594, art: 'serpent', size: 52, flip: sea.next() < 0.5 });
  }

  const paint = rng('paper');
  const edge = (n: number, at: (t: number) => Point) => Array.from({ length: n }, (_, i) => at(i / n)).map((p) => ({ x: p.x + paint.range(-4, 4), y: p.y + paint.range(-4, 4) }));
  const m = 9;
  const w = MAP_WIDTH - m * 2;
  const h = MAP_HEIGHT - m * 2;
  const paper = [
    ...edge(38, (t) => ({ x: m + w * t, y: m })),
    ...edge(24, (t) => ({ x: m + w, y: m + h * t })),
    ...edge(38, (t) => ({ x: m + w * (1 - t), y: m + h })),
    ...edge(24, (t) => ({ x: m, y: m + h * (1 - t) })),
  ];
  const washes = Array.from({ length: 9 }, () => ({ x: paint.range(80, 920), y: paint.range(120, 560), rx: paint.range(90, 190), ry: paint.range(55, 110) }));

  return {
    month,
    biome,
    title: rng('title').pick(b.regions),
    paper,
    washes,
    trail,
    stops,
    river: riverData?.river ?? null,
    bridges,
    ponds,
    shore,
    scenery: scenery.sort((p, q) => p.y - q.y),
    compass,
  };
}
