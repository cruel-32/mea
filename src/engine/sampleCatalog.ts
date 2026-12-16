import officeUrl from '../../sample/office.glb?url';
import dolphinUrl from '../../sample/dolphin.glb?url';
import leggingsUrl from '../../sample/leggings.glb?url';
import goblinUrl from '../../sample/goblin.glb?url';
import heroMotionsUrl from '../../sample/motions/hero_motions.json?url';

export interface SampleModelEntry {
  id: 'office' | 'dolphin' | 'leggings' | 'goblin' | 'mannequin';
  labelKo: string;
  labelEn: string;
  type: 'glb' | 'builtin';
  url?: string;
  fileName?: string;
  hasHeroMotions?: boolean;
}

export const HERO_MOTIONS_URL = heroMotionsUrl;

export const SAMPLE_MODELS: SampleModelEntry[] = [
  {
    id: 'office',
    labelKo: '오피스 (Hero · 12모션)',
    labelEn: 'Office (Hero · 12 clips)',
    type: 'glb',
    url: officeUrl,
    fileName: 'office.glb',
    hasHeroMotions: true,
  },
  {
    id: 'dolphin',
    labelKo: '돌핀 (Hero · 12모션)',
    labelEn: 'Dolphin (Hero · 12 clips)',
    type: 'glb',
    url: dolphinUrl,
    fileName: 'dolphin.glb',
    hasHeroMotions: true,
  },
  {
    id: 'leggings',
    labelKo: '레깅스 (Hero · 12모션)',
    labelEn: 'Leggings (Hero · 12 clips)',
    type: 'glb',
    url: leggingsUrl,
    fileName: 'leggings.glb',
    hasHeroMotions: true,
  },
  {
    id: 'goblin',
    labelKo: '고블린 (내장 8모션)',
    labelEn: 'Goblin (8 embedded clips)',
    type: 'glb',
    url: goblinUrl,
    fileName: 'goblin.glb',
    hasHeroMotions: false,
  },
  {
    id: 'mannequin',
    labelKo: '기본 마네킹 (점프 데모)',
    labelEn: 'Mannequin (Jump Demo)',
    type: 'builtin',
  },
];
