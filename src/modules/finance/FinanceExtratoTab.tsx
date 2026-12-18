import { useMemo, useState } from 'react';
import { Wallet } from 'lucide-react';
import type { FinanceData, FinanceIncomeEntry } from '../../database/types';
import {
  formatCurrency,
  formatMonthLabel,
  type MonthIncomeInfo,
  type ProjectedFinanceExpense,
} from './financeEngine';

type ExtratoFilter = 'todos' | 'entradas' | 'saidas';

interface ExtratoRow {
  id: string;
  kind: 'entrada' | 'saida';
  date: string;
  title: string;
  category: string;
  amount: number;
  meta?: string;
}

interface FinanceExtratoTabProps {
  finance: FinanceData;
  currentMonth: string;
  incomeInfo: MonthIncomeInfo;
  monthIncomes: FinanceIncomeEntry[];
  monthExpenses: ProjectedFinanceExpense[];
}

export function FinanceExtratoTab({
  finance,
  currentMonth,
  incomeInfo,
  monthIncomes,
  monthExpenses,
}: FinanceExtratoTabProps) {
  const [filter, setFilter] = useState<ExtratoFilter>('todos');

  const rows = useMemo<ExtratoRow[]>(() => {
    const list: ExtratoRow[] = [];

    if (incomeInfo.salario > 0) {
      list.push({
        id: `inc-sal-${currentMonth}`,
        kind: 'entrada',
        date: `${currentMonth}-01`,
        title: 'Receita mensal (fixa)',
        category: 'Salário',
        amount: incomeInfo.salario,
        meta: 'Fixa mensal',
      });
    }

    if (incomeInfo.extra > 0) {
      list.push({
        id: `inc-ext-${currentMonth}`,
        kind: 'entrada',
        date: `${currentMonth}-01`,
        title: 'Renda extra padrão',
        category: 'Renda extra',
        amount: incomeInfo.extra,
        meta: 'Mensal',
      });
    }

    for (const inc of monthIncomes) {
      const status = inc.status || (inc.somadoEmConta === false ? 'previsto' : 'recebido');
      list.push({
        id: `inc-${inc.id}`,
        kind: 'entrada',
        date: inc.data || `${currentMonth}-01`,
        title: inc.nome,
        category: inc.categoria || 'Receita',
        amount: Number(inc.valor) || 0,
        meta: status === 'recebido' ? 'Recebido' : 'Previsto',
      });
    }

    const monthDaily = (finance.dailyExpenses || []).filter(
      (d) => (d.mes || (d.data || '').slice(0, 7)) === currentMonth
    );
    for (const d of monthDaily) {
      list.push({
        id: `daily-${d.id}`,
        kind: 'saida',
        date: d.data || `${currentMonth}-01`,
        title: d.nome,
        category: d.categoria || 'Gasto avulso',
        amount: Number(d.valor) || 0,
        meta: d.observacao || 'Conta / Pix',
      });
    }

    for (const exp of monthExpenses) {
      const dayStr = String(exp.diaVencimento ?? 1).padStart(2, '0');
      list.push({
        id: `exp-${exp.id}-${currentMonth}`,
        kind: 'saida',
        date: `${currentMonth}-${dayStr}`,
        title: exp.nome,
        category: exp.categoria || 'Conta',
        amount: Number(exp.valor) || 0,
        meta: `${exp.tipo === 'cartao' ? 'Cartão' : 'Conta fixa'} · ${exp.pago ? 'Pago' : 'Pendente'}`,
      });
    }

    return list.sort((a, b) => b.date.localeCompare(a.date));
  }, [finance.dailyExpenses, currentMonth, incomeInfo, monthIncomes, monthExpenses]);

  const filtered = useMemo(() => {
    if (filter === 'entradas') return rows.filter((r) => r.kind === 'entrada');
    if (filter === 'saidas') return rows.filter((r) => r.kind === 'saida');
    return rows;
  }, [rows, filter]);

  const totalEntradas = useMemo(
    () =>
      Number(
        rows
          .filter((r) => r.kind === 'entrada')
          .reduce((acc, r) => acc + r.amount, 0)
          .toFixed(2)
      ),
    [rows]
  );

  const totalSaidas = useMemo(
    () =>
      Number(
        rows
          .filter((r) => r.kind === 'saida')
          .reduce((acc, r) => acc + r.amount, 0)
          .toFixed(2)
      ),
    [rows]
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Filtro simples + totais */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div className="fin-segment" style={{ width: 'auto' }}>
          {(
            [
              { id: 'todos', label: 'Todos' },
              { id: 'entradas', label: 'Entradas' },
              { id: 'saidas', label: 'Saídas' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              className={`fin-segment-btn ${filter === f.id ? 'active' : ''}`}
              style={{ padding: '5px 12px' }}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'inline-flex', gap: 14, fontSize: '0.82rem' }}>
          <span className="fin-num" style={{ color: 'var(--status-success)', fontWeight: 600 }}>
            +{formatCurrency(totalEntradas)}
          </span>
          <span className="fin-num" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
            −{formatCurrency(totalSaidas)}
          </span>
        </div>
      </div>

      {/* Lista cronológica estilo extrato bancário */}
      <section className="card" style={{ overflow: 'hidden' }}>
        <div className="fin-list-header">
          <span className="fin-eyebrow">Extrato · {formatMonthLabel(currentMonth)}</span>
          <span className="fin-num" style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            {filtered.length} {filtered.length === 1 ? 'lançamento' : 'lançamentos'}
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="fin-empty-state" style={{ padding: '28px 18px' }}>
            <Wallet size={20} color="var(--text-muted)" />
            <p style={{ margin: '8px 0 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              Nenhuma movimentação neste filtro em {formatMonthLabel(currentMonth)}.
            </p>
          </div>
        ) : (
          <div className="fin-items-list">
            {filtered.map((row) => (
              <div key={row.id} className="fin-item" style={{ flexWrap: 'wrap' }}>
                <div className="fin-item-main">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span className="fin-item-title">{row.title}</span>
                    <span className="badge">{row.category}</span>
                  </div>
                  <div className="fin-item-meta">
                    {row.date}
                    {row.meta ? ` · ${row.meta}` : ''}
                  </div>
                </div>
                <strong
                  className="fin-num"
                  style={{
                    fontSize: '0.92rem',
                    color: row.kind === 'entrada' ? 'var(--status-success)' : 'var(--text-primary)',
                  }}
                >
                  {row.kind === 'entrada' ? '+' : '−'}
                  {formatCurrency(row.amount)}
                </strong>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
