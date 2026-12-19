import type { GroqLlmCommandOutput } from './groqLlmService';

/**
 * Parte pura da reserva de IA (sem rede, sem Supabase): fácil de testar.
 * A função na nuvem já valida tudo; aqui é a segunda trava, dentro do app.
 */

// Exclusão fica de fora de propósito: o motor local pede confirmação antes de apagar.
const WRITE_ACTIONS = new Set(['criar_lembrete', 'concluir_lembrete', 'registrar_financa', 'criar_evento']);

export function stripAccents(s: unknown): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Converte a resposta da função em comando executável, ou null se não for um comando válido. */
export function normalizeLlmCommand(raw: unknown, lists: string[]): GroqLlmCommandOutput | null {
  const o = raw as { acao?: unknown; dados?: unknown } | null;
  if (!o || typeof o !== 'object' || typeof o.acao !== 'string' || !WRITE_ACTIONS.has(o.acao)) return null;
  const d = (o.dados && typeof o.dados === 'object' ? o.dados : {}) as Record<string, unknown>;
  // Lista só vale se já existir. Nome inventado criaria uma lista nova sem ninguém pedir.
  const lista = lists.find((l) => stripAccents(l) === stripAccents(d.lista)) ?? null;
  return {
    acao: o.acao as GroqLlmCommandOutput['acao'],
    // Sem "resposta": o app escreve a confirmação a partir do que realmente gravou.
    dados: { ...d, lista } as GroqLlmCommandOutput['dados'],
  };
}

const COMMAND_VERB = /\b(lembr|anot|regist|agend|marc[ae]|cri[ae]|adicion|colo[cq]|poe|pon[ha]|conclu)/;
const QUESTION_START = /^(quanto|quantos|quantas|qual|quais|quando|onde|quem|como|por que|porque|que horas|o que)\b/;

/** Pergunta pura não vira comando; não gasta o limite diário nem chama a IA. */
export function isLikelyQuestion(message: string): boolean {
  const n = stripAccents(message);
  if (COMMAND_VERB.test(n)) return false;
  if (QUESTION_START.test(n)) return true;
  return n.endsWith('?');
}
