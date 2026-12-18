import type { GreetingMode } from '../database/types';

const MALE_EXCEPTIONS_ENDING_A = new Set([
  'luca', 'joshua', 'nikita', 'costa', 'mika', 'ezra', 'noa', 'elisha', 'borja', 'ibra', 'mustafa',
]);

const FEMALE_EXCEPTIONS_NOT_A = new Set([
  'beatriz', 'raquel', 'ester', 'esther', 'alice', 'yasmin', 'yasmim', 'thais', 'ingrid',
  'isabel', 'isabelle', 'evelyn', 'evelin', 'carol', 'caroline', 'karen', 'ellen', 'helen',
  'nicole', 'michelle', 'danielle', 'gabrielle', 'camille', 'clarice', 'denise', 'simone',
  'irene', 'elaine', 'eliane', 'viviane', 'juliane', 'mariane', 'ariane', 'lilian', 'miriam',
  'nair', 'ruth', 'rute', 'ines', 'iris', 'lourdes', 'mercedes', 'dolores', 'carmen',
  'suelen', 'suellen', 'ketlen', 'kethlen', 'jeniffer', 'jennifer', 'stephanie', 'stefany',
  'emily', 'emilly', 'kelly', 'kimberly', 'ashley', 'joyce', 'jaqueline', 'jacqueline',
  'monique', 'dominique', 'angelique', 'veronique', 'chloe', 'zoe', 'jade', 'maite',
  'laise', 'lais', 'thays', 'liz', 'lis', 'ines', 'noemi', 'naomi', 'sarah', 'hannah',
  'deborah', 'rebeccah', 'mirian', 'cibele', 'gisele', 'giselle', 'rosane', 'solange',
  'ivanete', 'elisabete', 'marinete', 'salete', 'gorete', 'ivete', 'janete', 'anete',
  'bernadete', 'odete', 'lucinete', 'claudete', 'valdete', 'elizabete', 'marlene', 'darlene',
  'charlene', 'arlene', 'selene', 'helene', 'irene', 'diane', 'daiane', 'dayane', 'rayane',
  'raiane', 'tayane', 'tatiele', 'daniele', 'gabriele', 'michele', 'rafaele', 'isabele',
  'emanuele', 'emanuelle', 'manu', 'gabi', 'duda', 'ju', 'bia', 'bel', 'lari', 'lary',
]);

const AMBIGUOUS_NAMES = new Set([
  'alex', 'ariel', 'cris', 'chris', 'dani', 'duda', 'eden', 'fran', 'kim', 'morgan', 'noah',
  'robin', 'sam', 'sasha', 'taylor', 'val', 'yuri',
]);

function normalizeFirstName(raw?: string): string {
  const first = String(raw || '').trim().split(/\s+/)[0] || '';
  return first
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
}

export function resolveGreetingPrefix(userName?: string, mode: GreetingMode = 'auto'): string {
  if (mode === 'male') return 'Bem-vindo';
  if (mode === 'female') return 'Bem-vinda';

  const first = normalizeFirstName(userName);
  if (!first || AMBIGUOUS_NAMES.has(first)) return 'Bem-vindo(a)';
  if (MALE_EXCEPTIONS_ENDING_A.has(first)) return 'Bem-vindo';
  if (FEMALE_EXCEPTIONS_NOT_A.has(first)) return 'Bem-vinda';
  if (first.endsWith('a')) return 'Bem-vinda';
  return 'Bem-vindo';
}

export function formatUserGreeting(userName?: string, mode: GreetingMode = 'auto'): string {
  const clean = String(userName || '').trim();
  const prefix = resolveGreetingPrefix(clean, mode);
  return clean ? `${prefix}, ${clean}` : prefix;
}
