import type { ArtName } from './catalog';

export type BiomeId = 'forest' | 'mountains' | 'valley' | 'swamp' | 'coast' | 'ruins';

export interface Biome {
  id: BiomeId;
  label: string;
  /** Nombres posibles de la región. */
  regions: string[];
  /** Colores del mapa; los de vegetación y roca tiñen los recursos SVG. */
  colors: { wash: string; water: string; leaf: string; pine: string; rock: string; hill: string };
  water: 'river' | 'ponds' | 'sea' | 'none';
  /** Elementos del paisaje: peso relativo, tamaño aproximado y máximo por grupo. */
  scenery: { art: ArtName; weight: number; size: number; perGroup?: number }[];
  /** Puntos de interés propios del bioma. */
  landmarks: { art: ArtName; name: string }[];
  destination: { art: ArtName; name: string };
}

export const BIOMES: Record<BiomeId, Biome> = {
  forest: {
    id: 'forest',
    label: 'Bosque',
    regions: ['Bosque de las Hojas Calladas', 'Arboleda del Farol Verde', 'Espesura de Mil Raíces', 'Bosque del Ciervo de Niebla'],
    colors: { wash: '#9db46c', water: '#8fb9b5', leaf: '#86a35a', pine: '#5f8560', rock: '#bcae94', hill: '#b0bf7a' },
    water: 'river',
    scenery: [{ art: 'oak', weight: 6, size: 44 }, { art: 'pine', weight: 5, size: 46 }, { art: 'hill', weight: 1, size: 58 }, { art: 'rock', weight: 1, size: 28 }],
    landmarks: [{ art: 'tower', name: 'Torre del Búho' }, { art: 'ruins', name: 'Altar Musgoso' }, { art: 'village', name: 'Aldea Bellotal' }],
    destination: { art: 'portal', name: 'Portal del Roble Viejo' },
  },
  mountains: {
    id: 'mountains',
    label: 'Montañas',
    regions: ['Cumbres del Eco', 'Sierra de los Gigantes Dormidos', 'Picos de la Primera Nieve', 'Cordillera del Yunque'],
    colors: { wash: '#b3a78f', water: '#96bcc4', leaf: '#8a9c63', pine: '#577a66', rock: '#b9b0a2', hill: '#bdb88c' },
    water: 'river',
    scenery: [{ art: 'mountain', weight: 5, size: 88 }, { art: 'peak', weight: 3, size: 80 }, { art: 'pine', weight: 5, size: 38 }, { art: 'rock', weight: 2, size: 30 }],
    landmarks: [{ art: 'tower', name: 'Faro de las Nubes' }, { art: 'village', name: 'Refugio Piedralta' }, { art: 'ruins', name: 'Puerta de los Mineros' }],
    destination: { art: 'castle', name: 'Fortaleza del Alba' },
  },
  valley: {
    id: 'valley',
    label: 'Valle',
    regions: ['Valle del Pan Dorado', 'Praderas de Vientomanso', 'Valle de las Campanas', 'Colinas del Trébol'],
    colors: { wash: '#c9c374', water: '#8dbcc2', leaf: '#9bb25d', pine: '#6e9163', rock: '#c4b698', hill: '#c3c67d' },
    water: 'river',
    scenery: [{ art: 'hill', weight: 5, size: 66 }, { art: 'oak', weight: 4, size: 38 }, { art: 'rock', weight: 1, size: 24 }, { art: 'windmill', weight: 0.6, size: 52, perGroup: 1 }],
    landmarks: [{ art: 'windmill', name: 'Molino de Trigoluna' }, { art: 'village', name: 'Aldea del Puente' }, { art: 'tower', name: 'Torre del Relojero' }],
    destination: { art: 'castle', name: 'Castillo Girasol' },
  },
  swamp: {
    id: 'swamp',
    label: 'Pantano',
    regions: ['Pantano de los Faroles', 'Ciénaga del Sapo Rey', 'Marismas de la Luna Baja', 'Pantano Susurrante'],
    colors: { wash: '#8f9c6b', water: '#8aa890', leaf: '#7f9157', pine: '#5d7657', rock: '#a9a38d', hill: '#a3a873' },
    water: 'ponds',
    scenery: [{ art: 'dead-tree', weight: 5, size: 46 }, { art: 'reeds', weight: 5, size: 30 }, { art: 'oak', weight: 2, size: 40 }, { art: 'rock', weight: 1, size: 26 }],
    landmarks: [{ art: 'tower', name: 'Torre Hundida' }, { art: 'ruins', name: 'Templo del Lodo' }, { art: 'village', name: 'Aldea de los Zancos' }],
    destination: { art: 'portal', name: 'Portal de las Luciérnagas' },
  },
  coast: {
    id: 'coast',
    label: 'Costa',
    regions: ['Costa de la Sal Brillante', 'Bahía del Caracol Azul', 'Litoral de las Mareas Viejas', 'Costa del Timonel Perdido'],
    colors: { wash: '#d6c07c', water: '#86b7bf', leaf: '#8fae62', pine: '#6a9070', rock: '#c2b498', hill: '#c9c086' },
    water: 'sea',
    scenery: [{ art: 'palm', weight: 5, size: 44 }, { art: 'hill', weight: 3, size: 58 }, { art: 'oak', weight: 2, size: 36 }, { art: 'rock', weight: 2, size: 30 }],
    landmarks: [{ art: 'tower', name: 'Faro del Navegante' }, { art: 'village', name: 'Puerto Coral' }, { art: 'ruins', name: 'Muelle Olvidado' }],
    destination: { art: 'castle', name: 'Castillo de las Olas' },
  },
  ruins: {
    id: 'ruins',
    label: 'Ruinas',
    regions: ['Ruinas del Reino Sin Nombre', 'Campos de Piedra Rota', 'Ciudad del Sol Antiguo', 'Ruinas de los Tres Reyes'],
    colors: { wash: '#cba873', water: '#9ab5ae', leaf: '#a3a05c', pine: '#7f8b5e', rock: '#c8b592', hill: '#cdb983' },
    water: 'none',
    scenery: [{ art: 'ruins', weight: 2.5, size: 46 }, { art: 'dead-tree', weight: 3, size: 40 }, { art: 'rock', weight: 4, size: 32 }, { art: 'hill', weight: 3, size: 60 }],
    landmarks: [{ art: 'castle', name: 'Palacio Caído' }, { art: 'tower', name: 'Torre del Astrónomo' }, { art: 'village', name: 'Aldea de los Sabios' }],
    destination: { art: 'portal', name: 'Portal del Sol Antiguo' },
  },
};

export const BIOME_IDS = Object.keys(BIOMES) as BiomeId[];

export const CAMP_NAMES = ['Campamento del Zorro', 'Claro de la Fogata', 'Campamento Tres Estrellas', 'Descanso del Caminante', 'Campamento de la Tetera'];
export const TREASURE_NAMES = ['Cofre del Trueque', 'Tesoro de la Urraca', 'Cofre de las Mil Llaves', 'Alijo del Cartógrafo', 'Cofre de Plata Fría'];
export const MONSTER_NAMES = ['Guarida del Gruñón', 'Paso de la Bestia Peluda', 'Cueva de Doña Colmillo', 'Dominio del Tragamonedas'];
