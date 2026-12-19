import { supabase } from '../supabaseClient';
import { FINANCE_CATEGORIES } from '../../modules/finance/financeEngine';
import type { GroqLlmCommandOutput } from './groqLlmService';
import { normalizeLlmCommand } from './llmCommand';

/**
 * Reserva de IA: só traduz a frase em comando estruturado.
 * O que vai para a função: a frase, a data de hoje, nomes das listas e categorias.
 * Nunca vão finanças, lembretes, PDFs nem o prompt com o contexto do app.
 */

const CLIENT_TIMEOUT_MS = 25000;

export class LlmNotUnderstoodError extends Error {
  constructor() {
    super('A IA não entendeu o pedido.');
    this.name = 'LlmNotUnderstoodError';
  }
}

export type LlmUnavailableReason = 'limite' | 'indisponivel' | 'sem_login' | 'rede';

export class LlmUnavailableError extends Error {
  reason: LlmUnavailableReason;
  constructor(reason: LlmUnavailableReason) {
    super(`IA indisponível: ${reason}`);
    this.name = 'LlmUnavailableError';
    this.reason = reason;
  }
}

export interface LlmContext {
  today: string;
  lists: string[];
}

export async function requestLlmCommand(message: string, ctx: LlmContext): Promise<GroqLlmCommandOutput> {
  if (!supabase) throw new LlmUnavailableError('sem_login');
  const { data: session } = await supabase.auth.getSession();
  if (!session.session) throw new LlmUnavailableError('sem_login');

  const call = supabase.functions.invoke('meridian-llm', {
    body: { message, ctx: { today: ctx.today, lists: ctx.lists, categories: [...FINANCE_CATEGORIES] } },
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new LlmUnavailableError('rede')), CLIENT_TIMEOUT_MS);
  });
  let result: Awaited<typeof call>;
  try {
    result = await Promise.race([call, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }

  const { data, error } = result;
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    if (status === 429) throw new LlmUnavailableError('limite');
    if (status === 401) throw new LlmUnavailableError('sem_login');
    if (status && status >= 500) throw new LlmUnavailableError('indisponivel');
    throw new LlmUnavailableError('rede');
  }
  if (!data?.ok) throw new LlmUnavailableError('indisponivel');
  const command = normalizeLlmCommand(data.command, ctx.lists);
  if (!command) throw new LlmNotUnderstoodError();
  return command;
}

export function unavailableMessage(reason: LlmUnavailableReason): string {
  switch (reason) {
    case 'limite':
      return 'Você usou todos os pedidos de IA de hoje. O que o motor local entende continua funcionando.';
    case 'sem_login':
      return 'Não entendi o comando. Entre na sua conta na nuvem em Configurações para ativar a ajuda extra da IA.';
    default:
      return 'Não entendi o comando e a ajuda extra da IA está fora do ar agora. Tente reformular.';
  }
}
