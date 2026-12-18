import React, { useMemo, useState } from 'react';
import { Plus, RotateCcw, Trash2, Wallet, X } from 'lucide-react';
import { Dialog } from '../../components/Dialog';
import type { FinanceDailyExpense, FinanceData } from '../../database/types';
import { getTodayStr } from '../../utils/dates';
import {
  FINANCE_CATEGORIES,
  formatCurrency,
  formatMonthLabel,
  parseCurrencyInput,
} from './financeEngine';

interface FinanceGastosMesTabProps {
  finance: FinanceData;
  currentMonth: string;
  onCommit: (next: FinanceData, toastMsg?: string) => Promise<void>;
}

export function FinanceGastosMesTab({
  finance,
  currentMonth,
  onCommit,
}: FinanceGastosMesTabProps) {
  const saldoEmConta =
    finance.saldoEmConta !== undefined &&
    finance.saldoEmConta !== null &&
    !Number.isNaN(Number(finance.saldoEmConta))
      ? Number(Number(finance.saldoEmConta).toFixed(2))
      : 0;

  const allDaily = finance.dailyExpenses || [];

  const monthDaily = useMemo(
    () =>
      allDaily
        .filter((item) => (item.mes || (item.data || '').slice(0, 7)) === currentMonth)
        .sort(
          (a, b) =>
            (b.data || '').localeCompare(a.data || '') || (b.createdAt || 0) - (a.createdAt || 0)
        ),
    [allDaily, currentMonth]
  );

  const totalGastoMes = useMemo(
    () =>
      Number(monthDaily.reduce((acc, i) => acc + (Number(i.valor) || 0), 0).toFixed(2)),
    [monthDaily]
  );

  const baseConta = Math.max(saldoEmConta + totalGastoMes, 0);
  const pctContaGasta =
    baseConta > 0 ? Math.min(100, Math.round((totalGastoMes / baseConta) * 100)) : 0;

  const [modalOpen, setModalOpen] = useState(false);
  const [nome, setNome] = useState('');
  const [categoria, setCategoria] = useState<string>('Alimentação');
  const [valor, setValor] = useState('');
  const [data, setData] = useState(() => {
    const today = getTodayStr();
    return today.startsWith(currentMonth) ? today : `${currentMonth}-01`;
  });
  const [obs, setObs] = useState('');
  const [undoBanner, setUndoBanner] = useState<{
    message: string;
    prevFinance: FinanceData;
  } | null>(null);

  const openNew = () => {
    const today = getTodayStr();
    setNome('');
    setCategoria('Alimentação');
    setValor('');
    setData(today.startsWith(currentMonth) ? today : `${currentMonth}-01`);
    setObs('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNome = nome.trim();
    const parsedValor = parseCurrencyInput(valor);
    if (!cleanNome || parsedValor <= 0) return;

    const now = Date.now();
    const itemDate = data && data.startsWith(currentMonth) ? data : `${currentMonth}-01`;
    const novo: FinanceDailyExpense = {
      id:
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `dexp_${crypto.randomUUID()}`
          : `dexp_${now}`,
      nome: cleanNome,
      categoria,
      valor: parsedValor,
      data: itemDate,
      mes: currentMonth,
      observacao: obs.trim(),
      createdAt: now,
      updatedAt: now,
    };

    const nextSaldo = Number((saldoEmConta - parsedValor).toFixed(2));
    await onCommit(
      {
        ...finance,
        saldoEmConta: nextSaldo,
        saldoUpdatedAt: now,
        updatedAt: now,
        dailyExpenses: [novo, ...allDaily],
      },
      `Gasto registrado (−${formatCurrency(parsedValor)} do saldo em conta).`
    );
    setModalOpen(false);
  };

  const handleDelete = async (item: FinanceDailyExpense) => {
    const prev = structuredClone(finance);
    const val = Number(item.valor) || 0;
    const nextSaldo = Number((saldoEmConta + val).toFixed(2));
    const now = Date.now();

    await onCommit({
      ...finance,
      saldoEmConta: nextSaldo,
      saldoUpdatedAt: now,
      updatedAt: now,
      dailyExpenses: allDaily.filter((d) => d.id !== item.id),
    });
    setUndoBanner({
      message: `Removido "${item.nome}" (+${formatCurrency(val)} estornado ao saldo em conta).`,
      prevFinance: prev,
    });
  };

  const handleUndo = async () => {
    if (!undoBanner) return;
    const prev = undoBanner.prevFinance;
    setUndoBanner(null);
    await onCommit(prev, 'Alteração desfeita.');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {undoBanner && (
        <div
          className="card"
          style={{
            padding: '10px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <span style={{ fontSize: '0.8rem', color: 'var(--text-primary)' }}>{undoBanner.message}</span>
          <div style={{ display: 'inline-flex', gap: 6 }}>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: 28, padding: '0 10px', fontSize: '0.74rem' }}
              onClick={() => void handleUndo()}
            >
              <RotateCcw size={12} />
              <span>Desfazer</span>
            </button>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 26, height: 26 }}
              onClick={() => setUndoBanner(null)}
              aria-label="Fechar aviso"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {/* Resumo de Gastos do Mês (Conta / Pix / Débito / Dinheiro) */}
      <section className="card fin-panel" style={{ padding: '20px 22px' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <span className="fin-eyebrow">Dinheiro gasto · {formatMonthLabel(currentMonth)}</span>
            <div className="fin-hero-balance fin-num" style={{ fontSize: '2rem', marginTop: 4, lineHeight: 1.1 }}>
              {formatCurrency(totalGastoMes)}
            </div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block' }}>
              Em conta (hoje)
            </span>
            <span className="fin-num" style={{ fontSize: '1.05rem', fontWeight: 600, color: 'var(--accent-bronze-active)' }}>
              {formatCurrency(saldoEmConta)}
            </span>
          </div>
        </div>

        <div style={{ marginTop: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: 6 }}>
            <span>% da conta gasta no mês</span>
            <strong className="fin-num">{pctContaGasta}%</strong>
          </div>
          <div className="fin-flow-track">
            <div className="fin-flow-paid" style={{ width: `${pctContaGasta}%` }} />
          </div>
        </div>

        <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-primary" style={{ minHeight: 34, fontSize: '0.8rem' }} onClick={openNew}>
            <Plus size={14} />
            <span>Novo gasto (Pix / Débito / Dinheiro)</span>
          </button>
        </div>
      </section>

      {/* Lista estritamente do mês selecionado */}
      <section className="card" style={{ overflow: 'hidden' }}>
        <div className="fin-list-header">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <span className="fin-eyebrow">Lançamentos de {formatMonthLabel(currentMonth)}</span>
            {monthDaily.length > 0 && (
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {monthDaily.length}
              </span>
            )}
          </div>
          <strong className="fin-num" style={{ fontSize: '0.86rem' }}>
            {formatCurrency(totalGastoMes)}
          </strong>
        </div>

        {monthDaily.length === 0 ? (
          <div className="fin-empty-state" style={{ padding: '28px 18px' }}>
            <Wallet size={22} color="var(--text-muted)" />
            <p style={{ margin: '8px 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Nenhum gasto registrado em {formatMonthLabel(currentMonth)}.
            </p>
          </div>
        ) : (
          <div className="fin-items-list">
            {monthDaily.map((item) => (
              <div key={item.id} className="fin-item" style={{ flexWrap: 'wrap' }}>
                <div className="fin-item-main">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span className="fin-item-title">{item.nome}</span>
                    <span className="badge">{item.categoria}</span>
                  </div>
                  <div className="fin-item-meta">
                    {item.data}
                    {' · Descontado da conta'}
                    {item.observacao ? ` · ${item.observacao}` : ''}
                  </div>
                </div>
                <div className="fin-item-right" style={{ gap: 8 }}>
                  <strong className="fin-num" style={{ fontSize: '0.92rem' }}>
                    −{formatCurrency(item.valor)}
                  </strong>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 26, height: 26 }}
                    onClick={() => void handleDelete(item)}
                    aria-label={`Excluir ${item.nome}`}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <Dialog open={modalOpen} title="Novo gasto do mês" onClose={() => setModalOpen(false)}>
        <form className="form-grid" onSubmit={(e) => void handleSave(e)}>
          <label className="field">
            <span className="field-label">Descrição *</span>
            <input
              type="text"
              className="input"
              autoFocus
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex.: Almoço, Mercado, Uber, Farmácia..."
              required
            />
          </label>

          <div className="form-row-2">
            <label className="field">
              <span className="field-label">Valor (R$) *</span>
              <input
                type="text"
                inputMode="decimal"
                className="input fin-num"
                value={valor}
                onChange={(e) => setValor(e.target.value)}
                placeholder="0,00"
                required
              />
            </label>
            <label className="field">
              <span className="field-label">Data</span>
              <input
                type="date"
                className="input"
                value={data}
                onChange={(e) => setData(e.target.value)}
              />
            </label>
          </div>

          <label className="field">
            <span className="field-label">Categoria</span>
            <select
              className="input"
              value={categoria}
              onChange={(e) => setCategoria(e.target.value)}
            >
              {FINANCE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span className="field-label">Observação (opcional)</span>
            <input
              type="text"
              className="input"
              value={obs}
              onChange={(e) => setObs(e.target.value)}
              placeholder="Ex.: Pix, Débito, Dinheiro..."
            />
          </label>

          <div className="form-actions" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary">
              Salvar e descontar da conta
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
