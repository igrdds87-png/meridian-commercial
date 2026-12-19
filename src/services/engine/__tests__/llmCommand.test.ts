import { describe, expect, it } from 'vitest';
import { isLikelyQuestion, normalizeLlmCommand } from '../llmCommand';

const LISTS = ['Geral', 'Contas a Pagar'];

describe('normalizeLlmCommand', () => {
  it('aceita ações de escrita conhecidas e descarta o texto de resposta da IA', () => {
    const out = normalizeLlmCommand(
      { acao: 'registrar_financa', dados: { valor: 40, titulo: 'Mercado' }, resposta: 'texto da IA' },
      LISTS
    );
    expect(out?.acao).toBe('registrar_financa');
    expect(out?.dados.valor).toBe(40);
    expect((out as { resposta?: string }).resposta).toBeUndefined();
  });
  it('rejeita nao_entendi, consultar, excluir e ações inventadas', () => {
    for (const acao of ['nao_entendi', 'consultar', 'excluir_lembrete', 'apagar_tudo']) {
      expect(normalizeLlmCommand({ acao, dados: {} }, LISTS)).toBeNull();
    }
  });
  it('rejeita lixo', () => {
    expect(normalizeLlmCommand(null, LISTS)).toBeNull();
    expect(normalizeLlmCommand('texto', LISTS)).toBeNull();
  });
  it('só usa lista que já existe, sem criar lista nova', () => {
    expect(normalizeLlmCommand({ acao: 'criar_lembrete', dados: { titulo: 'x', lista: 'contas a pagar' } }, LISTS)?.dados.lista).toBe('Contas a Pagar');
    expect(normalizeLlmCommand({ acao: 'criar_lembrete', dados: { titulo: 'x', lista: 'Inventada' } }, LISTS)?.dados.lista).toBeNull();
  });
});

describe('isLikelyQuestion', () => {
  it('perguntas puras não vão para a IA', () => {
    for (const m of ['quanto gastei esse mês?', 'qual minha próxima prova', 'que horas são', 'tenho algo amanhã?']) {
      expect(isLikelyQuestion(m)).toBe(true);
    }
  });
  it('pedidos, mesmo em forma de pergunta, vão para a IA', () => {
    for (const m of ['me lembra de ligar pro João sexta', 'tem como anotar 40 no mercado?', 'quando puder, marca dentista dia 12', 'paguei 45 no almoço']) {
      expect(isLikelyQuestion(m)).toBe(false);
    }
  });
});
