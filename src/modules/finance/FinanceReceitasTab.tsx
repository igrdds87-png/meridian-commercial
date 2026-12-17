import { useMemo, useState } from 'react';
import { Check, Clock, Pencil, Plus, RotateCcw, Trash2, Wallet, X } from 'lucide-react';
import { Dialog } from '../../components/Dialog';
import type {
  FinanceData,
  FinanceIncomeCategory,
  FinanceIncomeEntry,
  FinanceIncomeStatus,
} from '../../database/types';
import { getTodayStr } from '../../utils/dates';
import {
  formatCurrency,
  formatInputNumber,
  formatMonthLabel,
  getIncomeEntriesForMonth,
  parseCurrencyInput,
} from './financeEngine';

const INCOME_CATEGORIES: FinanceIncomeCategory[] = [
  'Salário',
  'Benefícios / Vale',
  'Renda extra',
  'Extra',
  'Outro',
];

function getSafeSaldo(val: unknown): number {
  if (val !== undefined && val !== null && !Number.isNaN(Number(val)) && Number.isFinite(Number(val))) {
    return Number(Number(val).toFixed(2));
  }
  return 0;
}

function resolveIncomeStatus(item: FinanceIncomeEntry): FinanceIncomeStatus {
  if (item.status === 'previsto' || item.status === 'recebido') return item.status;
  return item.somadoEmConta === false ? 'previsto' : 'recebido';
}

interface FinanceReceitasTabProps {
  finance: FinanceData;
  currentMonth: string;
  onCommit: (next: FinanceData, toastMsg?: string) => Promise<void>;
}

export function FinanceReceitasTab({
  finance,
  currentMonth,
  onCommit,
}: FinanceReceitasTabProps) {
  const saldoEmConta = getSafeSaldo(finance.saldoEmConta);
  const allIncomes = finance.incomes || [];

  const monthIncomes = useMemo(
    () => getIncomeEntriesForMonth(allIncomes, currentMonth),
    [allIncomes, currentMonth]
  );

  const totalJaEntrou = useMemo(
    () =>
      Number(
        monthIncomes
          .filter((i) => resolveIncomeStatus(i) === 'recebido')
          .reduce((acc, i) => acc + (Number(i.valor) || 0), 0)
          .toFixed(2)
      ),
    [monthIncomes]
  );

  const totalVaiEntrar = useMemo(
    () =>
      Number(
        monthIncomes
          .filter((i) => resolveIncomeStatus(i) === 'previsto')
          .reduce((acc, i) => acc + (Number(i.valor) || 0), 0)
          .toFixed(2)
      ),
    [monthIncomes]
  );

  const totalReceitasMes = Number((totalJaEntrou + totalVaiEntrar).toFixed(2));

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<FinanceIncomeEntry | null>(null);
  const [formNome, setFormNome] = useState('');
  const [formCategoria, setFormCategoria] = useState<FinanceIncomeCategory>('Salário');
  const [formValor, setFormValor] = useState('');
  const [formData, setFormData] = useState(getTodayStr());
  const [formObs, setFormObs] = useState('');
  const [formStatus, setFormStatus] = useState<FinanceIncomeStatus>('previsto');

  const [undoBanner, setUndoBanner] = useState<{
    message: string;
    prevFinance: FinanceData;
  } | null>(null);

  const openNewIncome = (preset?: { nome: string; categoria: FinanceIncomeCategory }) => {
    setEditingItem(null);
    setFormNome(preset?.nome || '');
    setFormCategoria(preset?.categoria || 'Outro');
    setFormValor('');
    setFormData(getTodayStr());
    setFormObs('');
    setFormStatus('previsto');
    setModalOpen(true);
  };

  const openEditIncome = (item: FinanceIncomeEntry) => {
    setEditingItem(item);
    setFormNome(item.nome);
    setFormCategoria(item.categoria || 'Outro');
    setFormValor(formatInputNumber(item.valor));
    setFormData(item.data || getTodayStr());
    setFormObs(item.observacao || '');
    setFormStatus(resolveIncomeStatus(item));
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const nome = formNome.trim() || formCategoria;
    const valor = parseCurrencyInput(formValor);
    if (valor <= 0) return;

    const now = Date.now();
    let nextIncomes: FinanceIncomeEntry[];
    let nextSaldo = saldoEmConta;
    let saldoChanged = false;

    if (editingItem) {
      const wasRecebido = resolveIncomeStatus(editingItem) === 'recebido';
      const oldContribution = wasRecebido ? Number(editingItem.valor) || 0 : 0;
      const newContribution = formStatus === 'recebido' ? valor : 0;
      const delta = Number((newContribution - oldContribution).toFixed(2));
      if (delta !== 0) {
        nextSaldo = Number((saldoEmConta + delta).toFixed(2));
        saldoChanged = true;
      }

      nextIncomes = allIncomes.map((item) =>
        item.id === editingItem.id
          ? {
              ...item,
              nome,
              categoria: formCategoria,
              valor,
              data: formData || getTodayStr(),
              mes: currentMonth,
              status: formStatus,
              observacao: formObs.trim(),
              somadoEmConta: formStatus === 'recebido',
              updatedAt: now,
            }
          : item
      );
    } else {
      const novo: FinanceIncomeEntry = {
        id:
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? `inc_${crypto.randomUUID()}`
            : `inc_${now}`,
        nome,
        categoria: formCategoria,
        valor,
        data: formData || getTodayStr(),
        mes: currentMonth,
        status: formStatus,
        observacao: formObs.trim(),
        somadoEmConta: formStatus === 'recebido',
        createdAt: now,
        updatedAt: now,
      };
      nextIncomes = [novo, ...allIncomes];
      if (formStatus === 'recebido') {
        nextSaldo = Number((saldoEmConta + valor).toFixed(2));
        saldoChanged = true;
      }
    }

    await onCommit(
      {
        ...finance,
        saldoEmConta: nextSaldo,
        saldoUpdatedAt: saldoChanged ? now : finance.saldoUpdatedAt,
        updatedAt: now,
        incomes: nextIncomes,
      },
      editingItem
        ? 'Receita atualizada.'
        : formStatus === 'recebido'
          ? `Receita recebida (+${formatCurrency(valor)} em conta).`
          : 'Receita prevista adicionada ao mês.'
    );
    setModalOpen(false);
  };

  const handleToggleStatus = async (item: FinanceIncomeEntry) => {
    const prev = structuredClone(finance);
    const currentStatus = resolveIncomeStatus(item);
    const nextStatus: FinanceIncomeStatus = currentStatus === 'recebido' ? 'previsto' : 'recebido';
    const valor = Number(item.valor) || 0;
    const delta = nextStatus === 'recebido' ? valor : -valor;
    const nextSaldo = Number((saldoEmConta + delta).toFixed(2));
    const now = Date.now();

    const nextIncomes = allIncomes.map((i) =>
      i.id === item.id
        ? {
            ...i,
            status: nextStatus,
            somadoEmConta: nextStatus === 'recebido',
            updatedAt: now,
          }
        : i
    );

    await onCommit({
      ...finance,
      saldoEmConta: nextSaldo,
      saldoUpdatedAt: now,
      updatedAt: now,
      incomes: nextIncomes,
    });

    setUndoBanner({
      message:
        nextStatus === 'recebido'
          ? `"${item.nome}" marcada como recebida (+${formatCurrency(valor)} em conta).`
          : `"${item.nome}" voltou para prevista (−${formatCurrency(valor)} do saldo em conta).`,
      prevFinance: prev,
    });
  };

  const handleDelete = async (item: FinanceIncomeEntry) => {
    const prev = structuredClone(finance);
    const wasRecebido = resolveIncomeStatus(item) === 'recebido';
    const valor = Number(item.valor) || 0;
    const nextSaldo = wasRecebido ? Number((saldoEmConta - valor).toFixed(2)) : saldoEmConta;
    const now = Date.now();

    const nextIncomes = allIncomes.filter((i) => i.id !== item.id);

    await onCommit({
      ...finance,
      saldoEmConta: nextSaldo,
      saldoUpdatedAt: wasRecebido ? now : finance.saldoUpdatedAt,
      updatedAt: now,
      incomes: nextIncomes,
    });
    setUndoBanner({
      message: wasRecebido
        ? `Removida "${item.nome}" (−${formatCurrency(valor)} estornado do saldo).`
        : `Removida "${item.nome}" (${formatCurrency(valor)}).`,
      prevFinance: prev,
    });
  };

  const handleUndo = async () => {
    if (!undoBanner) return;
    const now = Date.now();
    const prev = {
      ...undoBanner.prevFinance,
      saldoUpdatedAt: now,
      updatedAt: now,
    };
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

      {/* Resumo de Receitas do Mês */}
      <section className="card fin-panel" style={{ padding: '20px 22px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <span className="fin-eyebrow">Total de receitas · {formatMonthLabel(currentMonth)}</span>
            <div
              className="fin-hero-balance fin-num"
              style={{ fontSize: '2rem', marginTop: 4, lineHeight: 1.1 }}
            >
              {formatCurrency(totalReceitasMes)}
            </div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block' }}>
              Em conta (hoje)
            </span>
            <span
              className="fin-num"
              style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--accent-bronze-active)' }}
            >
              {formatCurrency(saldoEmConta)}
            </span>
          </div>
        </div>

        {/* Já entrou / Vai entrar + Atalhos rápidos */}
        <div
          style={{
            marginTop: 16,
            paddingTop: 14,
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
            <div>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block' }}>
                Já entrou
              </span>
              <span className="fin-num" style={{ fontSize: '0.96rem', fontWeight: 600, color: 'var(--accent-bronze-active)' }}>
                {formatCurrency(totalJaEntrou)}
              </span>
            </div>
            <div>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block' }}>
                Vai entrar
              </span>
              <span className="fin-num" style={{ fontSize: '0.96rem', fontWeight: 600 }}>
                {formatCurrency(totalVaiEntrar)}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: 32, padding: '0 10px', fontSize: '0.76rem' }}
              onClick={() =>
                openNewIncome({ nome: 'Salário', categoria: 'Salário' })
              }
            >
              <Plus size={13} />
              <span>Salário</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: 32, padding: '0 10px', fontSize: '0.76rem' }}
              onClick={() =>
                openNewIncome({ nome: 'Benefícios / Vale', categoria: 'Benefícios / Vale' })
              }
            >
              <Plus size={13} />
              <span>Benefícios / Vale</span>
            </button>
            <button
              type="button"
              className="btn btn-primary"
              style={{ minHeight: 32, padding: '0 12px', fontSize: '0.76rem' }}
              onClick={() => openNewIncome({ nome: '', categoria: 'Outro' })}
            >
              <Plus size={13} />
              <span>Nova Receita</span>
            </button>
          </div>
        </div>
      </section>

      {/* Lista de Entradas lançadas */}
      <section className="card" style={{ overflow: 'hidden' }}>
        <div className="fin-list-header">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <span className="fin-eyebrow">Entradas lançadas</span>
            {monthIncomes.length > 0 && (
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {monthIncomes.length}
              </span>
            )}
          </div>
          <span className="fin-num" style={{ fontSize: '0.84rem', fontWeight: 600 }}>
            {formatCurrency(totalReceitasMes)}
          </span>
        </div>

        {monthIncomes.length === 0 ? (
          <div className="fin-empty-state" style={{ padding: '28px 18px' }}>
            <Wallet size={22} color="var(--text-muted)" />
            <p style={{ margin: '8px 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Nenhuma receita lançada em {formatMonthLabel(currentMonth)}.
            </p>
          </div>
        ) : (
          <div className="fin-items-list">
            {monthIncomes.map((item) => {
              const status = resolveIncomeStatus(item);
              const isRecebido = status === 'recebido';
              return (
                <div key={item.id} className="fin-item" style={{ flexWrap: 'wrap' }}>
                  <div className="fin-item-main">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span className="fin-item-title">{item.nome}</span>
                      <span className="badge">{item.categoria}</span>
                      <span
                        className="badge"
                        style={{
                          color: isRecebido ? 'var(--accent-bronze-active)' : 'var(--text-muted)',
                        }}
                      >
                        {isRecebido ? 'Recebido' : 'Previsto'}
                      </span>
                    </div>
                    <div className="fin-item-meta">
                      {item.data}
                      {isRecebido ? ' · Creditado em conta' : ' · Aguardando cair'}
                      {item.observacao ? ` · ${item.observacao}` : ''}
                    </div>
                  </div>

                  <div className="fin-item-right" style={{ gap: 6, flexWrap: 'wrap' }}>
                    <strong
                      className="fin-num"
                      style={{
                        fontSize: '0.92rem',
                        color: isRecebido ? 'var(--accent-bronze-active)' : 'var(--text-primary)',
                        marginRight: 4,
                      }}
                    >
                      +{formatCurrency(item.valor)}
                    </strong>
                    <button
                      type="button"
                      className={isRecebido ? 'btn btn-secondary' : 'btn btn-primary'}
                      style={{ minHeight: 28, padding: '0 8px', fontSize: '0.72rem' }}
                      onClick={() => void handleToggleStatus(item)}
                      title={isRecebido ? 'Voltar para previsto (estorna do saldo)' : 'Marcar como recebido (soma no saldo)'}
                    >
                      {isRecebido ? <Clock size={12} /> : <Check size={12} />}
                      <span>{isRecebido ? 'Previsto' : 'Recebido'}</span>
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 26, height: 26 }}
                      onClick={() => openEditIncome(item)}
                      aria-label={`Editar ${item.nome}`}
                    >
                      <Pencil size={12} />
                    </button>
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
              );
            })}
          </div>
        )}
      </section>

      <Dialog
        open={modalOpen}
        title={editingItem ? 'Editar receita' : 'Nova Receita'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={(e) => void handleSave(e)} className="form-grid">
          <label className="field">
            <span className="field-label">Tipo</span>
            <select
              className="input"
              value={formCategoria}
              onChange={(e) => {
                const nextCat = e.target.value as FinanceIncomeCategory;
                setFormCategoria(nextCat);
                if (!editingItem) {
                  if (nextCat === 'Outro' || nextCat === 'Extra') {
                    if (
                      formNome === 'Salário' ||
                      formNome === 'Benefícios / Vale' ||
                      formNome === 'Renda extra' ||
                      INCOME_CATEGORIES.includes(formNome as FinanceIncomeCategory)
                    ) {
                      setFormNome('');
                    }
                  } else if (
                    !formNome.trim() ||
                    formNome === 'Salário' ||
                    formNome === 'Benefícios / Vale' ||
                    formNome === 'Renda extra' ||
                    INCOME_CATEGORIES.includes(formNome as FinanceIncomeCategory)
                  ) {
                    setFormNome(nextCat);
                  }
                }
              }}
            >
              {INCOME_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span className="field-label">Título / Descrição *</span>
            <input
              type="text"
              className="input"
              value={formNome}
              onChange={(e) => setFormNome(e.target.value)}
              placeholder={
                formCategoria === 'Outro' || formCategoria === 'Extra'
                  ? 'Digite o título da receita (ex.: Freelance, Reembolso)'
                  : 'Ex.: Salário, Benefícios / Vale, Renda extra'
              }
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
                placeholder="1.200,00"
              />
            </label>
            <label className="field">
              <span className="field-label">Data prevista / recebida</span>
              <input
                type="date"
                className="input"
                value={formData}
                onChange={(e) => setFormData(e.target.value)}
              />
            </label>
          </div>

          <div className="field">
            <span className="field-label">Já foi pago/recebido?</span>
            <div className="fin-segment">
              <button
                type="button"
                className={`fin-segment-btn ${formStatus === 'previsto' ? 'active' : ''}`}
                onClick={() => setFormStatus('previsto')}
              >
                Não (Previsto)
              </button>
              <button
                type="button"
                className={`fin-segment-btn ${formStatus === 'recebido' ? 'active' : ''}`}
                onClick={() => setFormStatus('recebido')}
              >
                Sim (Recebido · +Em Conta)
              </button>
            </div>
          </div>

          <label className="field">
            <span className="field-label">Observação (opcional)</span>
            <input
              type="text"
              className="input"
              value={formObs}
              onChange={(e) => setFormObs(e.target.value)}
              placeholder="Ex.: Caiu no Nubank"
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
