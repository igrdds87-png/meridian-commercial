import { useMemo, useState } from 'react';
import { Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { Dialog } from '../../components/Dialog';
import type { FinanceData, FinanceReceivable } from '../../database/types';
import { getTodayStr } from '../../utils/dates';
import {
  formatCurrency,
  formatInputNumber,
  formatMonthLabel,
  parseCurrencyInput,
} from './financeEngine';

interface FinanceSaldoTabProps {
  finance: FinanceData;
  currentMonth: string;
  receitasPrevistas: number;
  despesasPendentes: number;
  gastosMesTotal?: number;
  onNewExpense?: () => void;
  onNewIncome?: () => void;
  onCommit: (next: FinanceData, toastMsg?: string) => Promise<void>;
}

export function FinanceSaldoTab({
  finance,
  currentMonth,
  receitasPrevistas,
  despesasPendentes,
  gastosMesTotal = 0,
  onNewExpense,
  onNewIncome,
  onCommit,
}: FinanceSaldoTabProps) {
  const saldoEmConta =
    finance.saldoEmConta !== undefined &&
    finance.saldoEmConta !== null &&
    !Number.isNaN(Number(finance.saldoEmConta))
      ? Number(Number(finance.saldoEmConta).toFixed(2))
      : 0;
  const receivables = finance.receivables || [];

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<FinanceReceivable | null>(null);
  const [formNome, setFormNome] = useState('');
  const [formValor, setFormValor] = useState('');
  const [formObs, setFormObs] = useState('');
  const [formData, setFormData] = useState(getTodayStr());

  const [abatingId, setAbatingId] = useState<string | null>(null);
  const [abateDraft, setAbateDraft] = useState('');

  const [undoBanner, setUndoBanner] = useState<{
    message: string;
    prevFinance: FinanceData;
  } | null>(null);

  const pendingReceivables = useMemo(
    () => receivables.filter((r) => r.status === 'pendente' && r.valorRestante > 0),
    [receivables]
  );
  const receivedReceivables = useMemo(
    () => receivables.filter((r) => r.status === 'recebido' || r.valorRestante <= 0),
    [receivables]
  );

  const totalAReceber = useMemo(
    () => Number(pendingReceivables.reduce((acc, r) => acc + r.valorRestante, 0).toFixed(2)),
    [pendingReceivables]
  );
  const projecaoSobraMes = Number(
    (receitasPrevistas - gastosMesTotal - despesasPendentes).toFixed(2)
  );
  const totalProjetadoComDividas = Number(
    (projecaoSobraMes + totalAReceber).toFixed(2)
  );

  const fmtSigned = (val: number, sign: '+' | '−') =>
    Math.abs(val) < 0.005 ? formatCurrency(0) : `${sign}${formatCurrency(Math.abs(val))}`;

  const openNewReceivable = () => {
    setEditingItem(null);
    setFormNome('');
    setFormValor('');
    setFormObs('');
    setFormData(getTodayStr());
    setModalOpen(true);
  };

  const openEditReceivable = (item: FinanceReceivable) => {
    setEditingItem(item);
    setFormNome(item.nome);
    setFormValor(formatInputNumber(item.valorRestante));
    setFormObs(item.observacao || '');
    setFormData(item.data || getTodayStr());
    setModalOpen(true);
  };

  const handleSaveReceivable = async (e: React.FormEvent) => {
    e.preventDefault();
    const nome = formNome.trim();
    const valor = parseCurrencyInput(formValor);
    if (!nome || valor <= 0) return;

    const now = Date.now();
    let nextList: FinanceReceivable[];
    if (editingItem) {
      nextList = receivables.map((r) =>
        r.id === editingItem.id
          ? {
              ...r,
              nome,
              valorTotal: Math.max(r.valorTotal, valor),
              valorRestante: valor,
              observacao: formObs.trim(),
              data: formData || getTodayStr(),
              status: valor > 0 ? 'pendente' : 'recebido',
              updatedAt: now,
            }
          : r
      );
    } else {
      const novo: FinanceReceivable = {
        id:
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? `rec_${crypto.randomUUID()}`
            : `rec_${now}`,
        nome,
        valorTotal: valor,
        valorRestante: valor,
        observacao: formObs.trim(),
        data: formData || getTodayStr(),
        status: 'pendente',
        updatedAt: now,
      };
      nextList = [novo, ...receivables];
    }

    await onCommit(
      { ...finance, receivables: nextList },
      editingItem ? 'Registro atualizado.' : 'Pessoa adicionada à lista.'
    );
    setModalOpen(false);
  };

  const handleDeleteReceivable = async (item: FinanceReceivable) => {
    const prev = structuredClone(finance);
    const nextList = receivables.filter((r) => r.id !== item.id);
    await onCommit({ ...finance, receivables: nextList });
    setUndoBanner({ message: `Removido "${item.nome}".`, prevFinance: prev });
  };

  const applyPayment = async (item: FinanceReceivable, amount: number) => {
    const effective = Number(Math.min(item.valorRestante, Math.max(0, amount)).toFixed(2));
    if (effective <= 0) return;

    const prev = structuredClone(finance);
    const remaining = Number((item.valorRestante - effective).toFixed(2));
    const nextList: FinanceReceivable[] = receivables.map((r) =>
      r.id === item.id
        ? {
            ...r,
            valorRestante: remaining,
            status: remaining <= 0 ? 'recebido' : 'pendente',
            updatedAt: Date.now(),
          }
        : r
    );
    const nextSaldo = Number((saldoEmConta + effective).toFixed(2));
    const now = Date.now();

    await onCommit({
      ...finance,
      saldoEmConta: nextSaldo,
      saldoUpdatedAt: now,
      updatedAt: now,
      receivables: nextList,
    });
    setAbatingId(null);
    setAbateDraft('');
    setUndoBanner({
      message:
        remaining <= 0
          ? `Quitado ${formatCurrency(effective)} de ${item.nome}.`
          : `Abatido ${formatCurrency(effective)} de ${item.nome} (faltam ${formatCurrency(remaining)}).`,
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

      {/* Ações principais no topo da aba Resumo */}
      {(onNewIncome || onNewExpense) && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {onNewIncome && (
            <button type="button" className="btn btn-primary" style={{ flex: '1 1 160px' }} onClick={onNewIncome}>
              <Plus size={15} />
              <span>Nova Receita</span>
            </button>
          )}
          {onNewExpense && (
            <button type="button" className="btn btn-secondary" style={{ flex: '1 1 160px' }} onClick={onNewExpense}>
              <Plus size={15} />
              <span>Nova Despesa</span>
            </button>
          )}
        </div>
      )}

      {/* Bloco principal limpo: Projeção do mês em destaque */}
      <section className="card fin-panel" style={{ padding: '22px 24px' }}>
        <div>
          <span className="fin-eyebrow">Projeção do mês</span>
          <div
            className="fin-hero-balance fin-num"
            style={{
              fontSize: '2.2rem',
              marginTop: 6,
              lineHeight: 1.1,
              color: projecaoSobraMes >= 0 ? 'var(--text-primary)' : 'var(--status-danger)',
            }}
          >
            {formatCurrency(projecaoSobraMes)}
          </div>
        </div>

        <div
          style={{
            marginTop: 18,
            paddingTop: 14,
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            justifyContent: 'space-between',
            gap: 16,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', display: 'block' }}>
              Pessoas me devendo
            </span>
            <span className="fin-num" style={{ fontSize: '0.98rem', fontWeight: 600 }}>
              {formatCurrency(totalAReceber)}
            </span>
          </div>
          <div style={{ textAlign: 'right' }}>
            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', display: 'block' }}>
              Projeção final
            </span>
            <span
              className="fin-num"
              style={{
                fontSize: '0.98rem',
                fontWeight: 600,
                color: totalProjetadoComDividas >= 0 ? 'var(--accent-bronze-active)' : 'var(--status-danger)',
              }}
            >
              {formatCurrency(totalProjetadoComDividas)}
            </span>
          </div>
        </div>
      </section>

      {/* Resumo enxuto do mês */}
      <section className="card fin-panel" style={{ padding: '18px 22px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 12 }}>
          <span className="fin-eyebrow">Resumo do mês · {formatMonthLabel(currentMonth)}</span>
        </div>

        <div className="fin-divider-list">
          <div className="fin-static-row">
            <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>Receitas do mês</span>
            <strong
              className="fin-num"
              style={{ color: receitasPrevistas > 0 ? 'var(--status-success)' : 'var(--text-primary)' }}
            >
              {fmtSigned(receitasPrevistas, '+')}
            </strong>
          </div>
          <div className="fin-static-row">
            <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>Dinheiro gasto no mês</span>
            <strong className="fin-num">{fmtSigned(gastosMesTotal, '−')}</strong>
          </div>
          <div className="fin-static-row">
            <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>Contas pendentes</span>
            <strong className="fin-num">{fmtSigned(despesasPendentes, '−')}</strong>
          </div>
          {totalAReceber > 0 && (
            <div className="fin-static-row">
              <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>Pessoas me devendo</span>
              <strong className="fin-num" style={{ color: 'var(--status-success)' }}>
                {fmtSigned(totalAReceber, '+')}
              </strong>
            </div>
          )}
          <div className="fin-static-row">
            <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>Projeção final</span>
            <strong
              className="fin-num"
              style={{
                color: totalProjetadoComDividas >= 0 ? 'var(--accent-bronze-active)' : 'var(--status-danger)',
              }}
            >
              {formatCurrency(totalProjetadoComDividas)}
            </strong>
          </div>
        </div>
      </section>

      {/* Seção Pessoas me devendo */}
      <section className="card" style={{ overflow: 'hidden' }}>
        <div className="fin-list-header">
          <div>
            <span className="fin-eyebrow">Pessoas me devendo</span>
            {pendingReceivables.length > 0 && (
              <span style={{ marginLeft: 8, fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {pendingReceivables.length}
              </span>
            )}
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ minHeight: 30, padding: '0 10px', fontSize: '0.76rem' }}
            onClick={openNewReceivable}
          >
            <Plus size={13} />
            <span>Adicionar</span>
          </button>
        </div>

        {pendingReceivables.length === 0 && receivedReceivables.length === 0 ? (
          <div className="fin-empty-state" style={{ padding: '26px 18px' }}>
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Nenhuma pessoa te devendo no momento.
            </p>
          </div>
        ) : (
          <div className="fin-items-list">
            {pendingReceivables.map((item) => (
              <div key={item.id} className="fin-item" style={{ flexWrap: 'wrap' }}>
                <div className="fin-item-main">
                  <div className="fin-item-title">{item.nome}</div>
                  <div className="fin-item-meta">
                    Falta {formatCurrency(item.valorRestante)}
                    {item.valorTotal !== item.valorRestante ? ` de ${formatCurrency(item.valorTotal)}` : ''}
                    {item.observacao ? ` · ${item.observacao}` : ''}
                  </div>
                </div>

                {abatingId === item.id ? (
                  <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                    <input
                      type="text"
                      inputMode="decimal"
                      autoFocus
                      className="input fin-num"
                      style={{ width: 92, minHeight: 30, padding: '3px 8px', fontSize: '0.8rem' }}
                      value={abateDraft}
                      onChange={(e) => setAbateDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void applyPayment(item, parseCurrencyInput(abateDraft));
                        if (e.key === 'Escape') setAbatingId(null);
                      }}
                      placeholder="Valor"
                    />
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ minHeight: 30, padding: '0 9px', fontSize: '0.72rem' }}
                      onClick={() => void applyPayment(item, parseCurrencyInput(abateDraft))}
                    >
                      OK
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 26, height: 26 }}
                      onClick={() => setAbatingId(null)}
                      aria-label="Cancelar"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ) : (
                  <div className="fin-item-right" style={{ gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ minHeight: 28, padding: '0 8px', fontSize: '0.72rem' }}
                      onClick={() => {
                        setAbatingId(item.id);
                        setAbateDraft('');
                      }}
                    >
                      Abater
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ minHeight: 28, padding: '0 8px', fontSize: '0.72rem' }}
                      onClick={() => void applyPayment(item, item.valorRestante)}
                    >
                      Recebido
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 26, height: 26 }}
                      onClick={() => openEditReceivable(item)}
                      aria-label={`Editar ${item.nome}`}
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 26, height: 26 }}
                      onClick={() => void handleDeleteReceivable(item)}
                      aria-label={`Excluir ${item.nome}`}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                )}
              </div>
            ))}

            {receivedReceivables.map((item) => (
              <div key={item.id} className="fin-item" style={{ opacity: 0.56 }}>
                <div className="fin-item-main">
                  <div className="fin-item-title paid strike">{item.nome}</div>
                  <div className="fin-item-meta">
                    Quitado · {formatCurrency(item.valorTotal)}
                    {item.observacao ? ` · ${item.observacao}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 26, height: 26 }}
                  onClick={() => void handleDeleteReceivable(item)}
                  aria-label={`Excluir ${item.nome}`}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <Dialog
        open={modalOpen}
        title={editingItem ? 'Editar pessoa me devendo' : 'Nova pessoa me devendo'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={(e) => void handleSaveReceivable(e)} className="form-grid">
          <label className="field">
            <span className="field-label">Pessoa *</span>
            <input
              type="text"
              className="input"
              value={formNome}
              onChange={(e) => setFormNome(e.target.value)}
              placeholder="Ex.: Conta principal"
              autoFocus
            />
          </label>
          <div className="form-row-2">
            <label className="field">
              <span className="field-label">Valor (R$) *</span>
              <input
                type="text"
                inputMode="decimal"
                className="input fin-num"
                value={formValor}
                onChange={(e) => setFormValor(e.target.value)}
                placeholder="150,00"
              />
            </label>
            <label className="field">
              <span className="field-label">Data</span>
              <input
                type="date"
                className="input"
                value={formData}
                onChange={(e) => setFormData(e.target.value)}
              />
            </label>
          </div>
          <label className="field">
            <span className="field-label">Observação (opcional)</span>
            <input
              type="text"
              className="input"
              value={formObs}
              onChange={(e) => setFormObs(e.target.value)}
              placeholder="Ex.: Empréstimo"
            />
          </label>
          <div className="form-actions" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary">
              Salvar
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
