import { processVoiceCommand, type VoiceEngineResult } from './engine/voiceEngine';
import { processNaturalCommand } from './engine/naturalEngine';
import { defaultEngineAdapter, runMeridianGroqEngine } from './engine/intentRouter';
import { isLikelyQuestion } from './engine/llmCommand';
import {
  LlmUnavailableError,
  requestLlmCommand,
  unavailableMessage,
} from './engine/llmGateway';
import * as repo from '../database/repositories';
import { formatLocalDate } from '../utils/dates';

export function sanitizeGeminiApiKey(raw: string): string {
  return String(raw || '').replace(/[\s\r\n"']/g, '').trim();
}

export function sanitizeGroqApiKey(raw: string): string {
  return String(raw || '').replace(/[\s\r\n"']/g, '').trim();
}

export function getStoredGroqApiKey(_prefKey?: string): string {
  return '';
}

export function saveStoredGroqApiKey(_raw: string): void {
  // motor 100% local
}

export type MeridianAiResult = VoiceEngineResult;

export async function testGeminiApiKey(
  _rawApiKey: string
): Promise<{ ok: boolean; message: string }> {
  return { ok: true, message: 'Motor de voz 100% local ativo (sem API externa).' };
}

export async function testGroqApiKey(
  _rawApiKey: string
): Promise<{ ok: boolean; message: string }> {
  return { ok: true, message: 'Motor de voz 100% local ativo (sem API externa).' };
}

/** Só pede ajuda à IA quando o motor local não entendeu e não está no meio de uma conversa. */
export function shouldAskLlm(local: MeridianAiResult, message: string): boolean {
  return (
    local.intent === 'UNKNOWN' &&
    !!local.isError &&
    !local.expectFollowUp &&
    !local.needsConfirmation &&
    /não entendi o comando/i.test(local.reply) &&
    !isLikelyQuestion(message)
  );
}

async function askLlmFallback(userMessage: string, local: MeridianAiResult): Promise<MeridianAiResult> {
  try {
    const snapshot = await repo.loadAllData();
    const lists = snapshot.reminderLists.map((l) => l.name);
    const res = await runMeridianGroqEngine(userMessage, {
      // Adaptador com os dados já carregados (evita ler tudo duas vezes e o processamento de PDFs).
      adapter: { ...defaultEngineAdapter, loadAllData: async () => snapshot },
      // O prompt montado pelo motor (com os dados do usuário) é ignorado de propósito.
      llmRunner: async () => requestLlmCommand(userMessage, { today: formatLocalDate(new Date()), lists }),
    });
    return {
      ...local,
      reply: res.reply,
      speechText: res.reply,
      actionSummary: res.actionSummary,
      undo: res.undo,
      isError: false,
      confidence: 1,
    };
  } catch (err) {
    if (err instanceof LlmUnavailableError) {
      const msg = unavailableMessage(err.reason);
      return { ...local, reply: msg, speechText: msg };
    }
    if (err instanceof Error && /Nenhum lembrete em aberto/.test(err.message)) {
      const msg = 'Não achei um lembrete em aberto com esse nome.';
      return { ...local, reply: msg, speechText: msg };
    }
    return local;
  }
}

export async function askMeridianAssistant(
  userMessage: string,
  _unusedKey?: string,
  _options?: { onProgress?: (status: string) => void }
): Promise<MeridianAiResult> {
  const local = (await processNaturalCommand(userMessage)) || (await processVoiceCommand(userMessage));
  if (!shouldAskLlm(local, userMessage)) return local;
  return askLlmFallback(userMessage, local);
}
