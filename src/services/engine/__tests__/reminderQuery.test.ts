import { describe, expect, it } from 'vitest';
import { answerReminderQuestion as q } from '../reminderQuery';

const now = new Date(2026, 11, 19, 12, 1);
const R = (id: string, title: string, date: string, time: string, listId: string, completed = false) =>
  ({ id, title, date, time, listId, completed, description: '', priority: 'Normal' }) as never;
const snap = {
  reminderLists: [{ id: 'h', name: 'higiene' }, { id: 'c', name: 'Contas' }, { id: 'g', name: 'Geral' }] as never[],
  reminders: [
    R('1', 'cortar o cabelo', '2026-11-30', '', 'h', true),
    R('2', 'fazer a barba', '2026-12-03', '', 'h'),
    R('3', 'limpar o rosto', '2026-12-06', '', 'h'),
    R('4', 'pagar internet', '2026-12-18', '', 'c'),
    R('5', 'ligar pro seu João', '2026-12-19', '10:00', 'g'),
    R('6', 'reunião', '2026-12-19', '18:00', 'g'),
    R('7', 'comprar pão', '2026-12-20', '', 'g'),
  ],
  academicActivities: [] as never[],
};

describe('answerReminderQuestion', () => {
  it('responde atrasados em frase, sem concluídos e sem os que ainda não venceram', () => {
    const a = q('temos algum lembrete atrasado', snap, now)!;
    expect(a.reply.startsWith('Sim, você tem 4 lembretes atrasados')).toBe(true);
    expect(a.reply).not.toContain('cortar o cabelo');
    expect(a.reply).not.toContain('reunião');
    expect(a.reply).toContain('(há 16 dias)');
  });
  it('filtra por lista', () => {
    const a = q('tem algum lembrete atrasado na lista higiene?', snap, now)!;
    expect(a.reply).toContain('2 lembretes atrasados na lista higiene');
    expect(a.reply).not.toContain('internet');
  });
  it('hoje, amanhã e em aberto', () => {
    expect(q('quais lembretes eu tenho hoje', snap, now)!.reply).toContain('Para hoje você tem 2 lembretes');
    expect(q('tenho lembrete amanhã?', snap, now)!.reply).toContain('Para amanhã você tem 1 lembrete');
    expect(q('quantos lembretes pendentes eu tenho', snap, now)!.reply).toContain('6 lembretes em aberto, sendo 4 atrasados');
  });
  it('diz que não há atrasados', () => {
    const a = q('tem algum lembrete atrasado?', { ...snap, reminders: [R('9', 'x', '2026-12-25', '', 'g')] }, now)!;
    expect(a.reply.startsWith('Não, você não tem nenhum lembrete atrasado')).toBe(true);
  });
  it('não intercepta pedidos de criar, concluir nem outros assuntos', () => {
    expect(q('crie um lembrete atrasado amanhã', snap, now)).toBeNull();
    expect(q('adicione lembrete ligar pro joão hoje', snap, now)).toBeNull();
    expect(q('conclua o lembrete pagar internet', snap, now)).toBeNull();
    expect(q('quanto gastei esse mês', snap, now)).toBeNull();
  });
});
