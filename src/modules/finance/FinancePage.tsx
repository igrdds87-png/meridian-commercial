import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { context as assistantContext } from '../../services/engine/naturalShared';
import {
  ArrowDownRight,
  Calculator,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Download,
  MoreHorizontal,
  Pencil,
  Plus,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { Dialog } from '../../components/Dialog';
import { importLegacyFinanceJsonFile } from '../../database/backupService';
import { saveFinanceData } from '../../database/repositories';
import type { FinanceData, FinanceExpense } from '../../database/types';
import { migrateLegacyFinanceFromCloud } from '../../services/cloudSync';
import { FinanceExpenseItem } from './FinanceExpenseItem';
import { FinanceExpenseModal } from './FinanceExpenseModal';
import { FinanceExtratoTab } from './FinanceExtratoTab';
import { FinancePixHud } from './FinancePixHud';
import { FinanceSaldoTab } from './FinanceSaldoTab';
import { countsInMonthTotals } from '../../config/buildFlags';
import {
  addMonths,
  buildStatusKey,
  calculateMonthSummary,
  formatCurrency,
  formatInputNumber,
  formatMonthLabel,
  formatShortMonthLabel,
  getCurrentMonthKey,
  getExpensesForMonth,
  getIncomeEntriesForMonth,
  getIncomeForMonth,
  parseCurrencyInput,
  splitCurrencyParts,
  type ProjectedFinanceExpense,
} from './financeEngine';

type FinanceTab = 'resumo' | 'extrato' | 'contas' | 'compartilhados';
type BillFilter = 'todas' | 'pendentes' | 'pagas';

function EditableIncomeRow({
  label,
  value,
  isCustom,
  monthKey,
  onSaveMonth,
  onSaveDefault,
  onResetMonth,
}: {
  label: string;
  value: number;
  isCustom: boolean;
  monthKey: string;
  onSaveMonth: (v: number) => void;
  onSaveDefault: (v: number) => void;
  onResetMonth: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(formatInputNumber(value));

  const startEdit = () => {
    setDraft(formatInputNumber(value));
    setEditing(true);
  };

  const commit = (scope: 'month' | 'default') => {
    const parsed = parseCurrencyInput(draft);
    if (scope === 'month') onSaveMonth(parsed);
    else onSaveDefault(parsed);
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="fin-income-edit">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <span className="fin-eyebrow">{label}</span>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 26, height: 26 }}
            onClick={() => setEditing(false)}
            aria-label="Cancelar edição"
          >
            <X size={14} />
          </button>
        </div>

        <input
          type="text"
          inputMode="decimal"
          autoFocus
          className="input fin-num"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit('month');
            if (e.key === 'Escape') setEditing(false);
          }}
          placeholder="0,00"
          style={{ marginBottom: 8 }}
        />

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1, minHeight: 36, fontSize: '0.78rem', padding: '0 10px' }}
            onClick={() => commit('month')}
          >
            <Check size={13} />
            <span>Só em {formatShortMonthLabel(monthKey)}</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ flex: 1, minHeight: 36, fontSize: '0.78rem', padding: '0 10px' }}
            onClick={() => commit('default')}
          >
            Definir padrão
          </button>
        </div>

        {isCustom && (
          <button
            type="button"
            className="btn btn-ghost"
            style={{ width: '100%', minHeight: 30, fontSize: '0.74rem', marginTop: 4 }}
            onClick={() => {
              onResetMonth();
              setEditing(false);
            }}
          >
            Restaurar padrão neste mês
          </button>
        )}
      </div>
    );
  }

  return (
    <button type="button" className="fin-income-row" onClick={startEdit}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
          {label}
        </span>
        {isCustom && <span className="badge">Ajustado</span>}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className="fin-num" style={{ fontSize: '0.9rem', fontWeight: 600 }}>
          {formatCurrency(value)}
        </span>
        <Pencil size={12} color="var(--text-muted)" />
      </div>
    </button>
  );
}

export function FinancePage() {
  const { data, refreshData, showToast, quickCreateTarget, consumeQuickCreate, cloudMeta } = useApp();

  const todayMonth = useMemo(() => getCurrentMonthKey(), []);
  const [currentMonth, setCurrentMonth] = useState(() => window.location.hash.includes('assistant=pix') && assistantContext.pix.month ? assistantContext.pix.month : todayMonth);
  const [activeTab, setActiveTab] = useState<FinanceTab>('resumo');
  const [resumoExpanded, setResumoExpanded] = useState(false);
  const [billFilter, setBillFilter] = useState<BillFilter>('todas');
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<FinanceExpense | null>(null);

  // Modal Nova Receita (Só neste mês ou Repetir todo mês) + Edição
  const [incomeModalOpen, setIncomeModalOpen] = useState(false);
  const [editingIncomeId, setEditingIncomeId] = useState<string | null>(null);
  const [editingFixedField, setEditingFixedField] = useState<'salario' | 'extra' | null>(null);
  const [incomeType, setIncomeType] = useState<'fixa' | 'extra'>('extra');
  const [incomeName, setIncomeName] = useState('');
  const [incomeAmount, setIncomeAmount] = useState('');
  const [incomeDate, setIncomeDate] = useState('');
  const [incomeCategory, setIncomeCategory] = useState('Renda extra');
  const [incomeReceived, setIncomeReceived] = useState(true);
  const [incomeError, setIncomeError] = useState('');
  const [extratoUndo, setExtratoUndo] = useState<{ message: string; prev: FinanceData } | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    const onDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [moreMenuOpen]);

  // Migração direta do Financeiro Antigo dentro da aba Finanças
  const [migrateOpen, setMigrateOpen] = useState(false);
  const [migrateMode, setMigrateMode] = useState<'replace' | 'merge'>('replace');
  const [migrateToken, setMigrateToken] = useState('');
  const [migrating, setMigrating] = useState(false);
  const [migrateError, setMigrateError] = useState('');
  const legacyFileInputRef = useRef<HTMLInputElement | null>(null);

  const [pixMode, setPixMode] = useState(() => window.location.hash.includes('assistant=pix'));
  const [pixSelectedIds, setPixSelectedIds] = useState<Set<string>>(() => new Set(window.location.hash.includes('assistant=pix') ? assistantContext.pix.ids : []));
  const [pixManualDelta, setPixManualDelta] = useState(() => window.location.hash.includes('assistant=pix') ? assistantContext.pix.delta : 0);
  useEffect(() => { assistantContext.month=currentMonth;assistantContext.displayedMonth=currentMonth; },[currentMonth]);
  useEffect(() => { if(pixMode) assistantContext.pix={ids:[...pixSelectedIds],delta:pixManualDelta,month:currentMonth}; },[pixMode,pixSelectedIds,pixManualDelta,currentMonth]);
  useEffect(() => {
    const apply = (event: Event) => {
      const detail = (event as CustomEvent<{ ids: string[]; delta: number; month: string }>).detail;
      if (!detail || !Array.isArray(detail.ids) || !Number.isFinite(detail.delta)) return;
      setPixMode(true); setPixSelectedIds(new Set(detail.ids)); setPixManualDelta(detail.delta);
      if (/^\d{4}-\d{2}$/.test(detail.month)) setCurrentMonth(detail.month);
    };
    window.addEventListener('meridian:pix', apply);
    return () => window.removeEventListener('meridian:pix', apply);
  }, []);

  const finance = data.finance;

  useEffect(() => {
    if (quickCreateTarget === 'expense') {
      consumeQuickCreate();
      setEditingExpense(null);
      setModalOpen(true);
    }
  }, [quickCreateTarget, consumeQuickCreate]);

  const persistFinance = async (next: FinanceData) => {
    const now = Date.now();
    await saveFinanceData({
      ...next,
      updatedAt: next.updatedAt || now,
    });
    await refreshData();
  };

  const incomeInfo = useMemo(
    () => getIncomeForMonth(finance.incomeConfig, currentMonth),
    [finance.incomeConfig, currentMonth]
  );

  const monthIncomes = useMemo(
    () => getIncomeEntriesForMonth(finance.incomes, currentMonth),
    [finance.incomes, currentMonth]
  );

  const monthExpenses = useMemo(
    () => getExpensesForMonth(finance.expenses, currentMonth, finance.statuses),
    [finance.expenses, currentMonth, finance.statuses]
  );

  const summary = useMemo(
    () => calculateMonthSummary(monthExpenses, incomeInfo, monthIncomes),
    [monthExpenses, incomeInfo, monthIncomes]
  );

  const saldoEmConta =
    finance.saldoEmConta !== undefined &&
    finance.saldoEmConta !== null &&
    !Number.isNaN(Number(finance.saldoEmConta))
      ? Number(Number(finance.saldoEmConta).toFixed(2))
      : 0;

  const monthDailyExpenses = useMemo(
    () =>
      (finance.dailyExpenses || []).filter(
        (d) => (d.mes || (d.data || '').slice(0, 7)) === currentMonth
      ),
    [finance.dailyExpenses, currentMonth]
  );

  const totalGastosMes = useMemo(() => {
    const dailySum = monthDailyExpenses.reduce((acc, d) => acc + (Number(d.valor) || 0), 0);
    const paidExpensesSum = monthExpenses
      .filter(countsInMonthTotals)
      .filter((e) => e.pago)
      .reduce((acc, e) => acc + (Number(e.valor) || 0), 0);
    return Number((dailySum + paidExpensesSum).toFixed(2));
  }, [monthDailyExpenses, monthExpenses]);

  const totalPendentesUnificado = useMemo(
    () =>
      Number(
        monthExpenses
          .filter(countsInMonthTotals)
          .filter((e) => !e.pago)
          .reduce((acc, e) => acc + (Number(e.valor) || 0), 0)
          .toFixed(2)
      ),
    [monthExpenses]
  );

  const compartilhadosCount = useMemo(
    () => summary.compartilhadoFixos.length + summary.cartaoItems.length,
    [summary.compartilhadoFixos.length, summary.cartaoItems.length]
  );

  const pixSelectedItems = useMemo(
    () => monthExpenses.filter((item) => pixSelectedIds.has(item.id)),
    [monthExpenses, pixSelectedIds]
  );

  const filteredIgorBills = useMemo(
    () =>
      summary.pessoalFixos.filter((item) => {
        if (billFilter === 'pendentes') return !item.pago;
        if (billFilter === 'pagas') return item.pago;
        return true;
      }),
    [summary.pessoalFixos, billFilter]
  );

  const filteredSubtotal = useMemo(
    () =>
      Math.round(
        filteredIgorBills.reduce((acc, item) => acc + (Number(item.valor) || 0), 0) * 100
      ) / 100,
    [filteredIgorBills]
  );

  const categoryBreakdown = useMemo(() => {
    const totals = new Map<string, number>();
    summary.pessoalFixos.forEach((item) => {
      const cat = item.categoria || 'Outros';
      totals.set(cat, (totals.get(cat) || 0) + (Number(item.valor) || 0));
    });
    const grand = summary.totalIgorFixos || 1;
    return Array.from(totals.entries())
      .map(([name, total]) => ({
        name,
        total: Math.round(total * 100) / 100,
        percent: Math.round((total / grand) * 100),
      }))
      .sort((a, b) => b.total - a.total);
  }, [summary.pessoalFixos, summary.totalIgorFixos]);

  const projection = useMemo(() => {
    if (summary.alivioProximoMes > 0) {
      return {
        isNextMonth: true,
        monthLabel: '',
        amount: summary.alivioProximoMes,
        names: summary.igorEncerrando.map((i) => i.nome),
      };
    }

    const withRemaining = summary.pessoalFixos
      .filter(
        (i) =>
          !i.recorrente &&
          i.totalParcelas > 0 &&
          i.parcelaAtual != null &&
          i.parcelaAtual <= i.totalParcelas
      )
      .map((i) => ({
        nome: i.nome,
        valor: Number(i.valor) || 0,
        monthsUntilEnd: i.totalParcelas - (i.parcelaAtual || 1),
      }));

    if (withRemaining.length === 0) return null;

    const minRemaining = Math.min(...withRemaining.map((i) => i.monthsUntilEnd));
    const endingThen = withRemaining.filter((i) => i.monthsUntilEnd === minRemaining);
    const reliefMonth = addMonths(currentMonth, minRemaining + 1);
    const reliefAmount =
      Math.round(endingThen.reduce((acc, item) => acc + item.valor, 0) * 100) / 100;

    return {
      isNextMonth: false,
      monthLabel: formatShortMonthLabel(reliefMonth),
      amount: reliefAmount,
      names: endingThen.map((i) => i.nome),
    };
  }, [summary.alivioProximoMes, summary.igorEncerrando, summary.pessoalFixos, currentMonth]);

  /* ==================== AÇÕES FINANCEIRAS ==================== */

  const handleTogglePaid = async (expenseId: string, isPaid: boolean) => {
    const key = buildStatusKey(expenseId, currentMonth);
    const prevPaid = finance.statuses[key] === 'pago';
    const item = monthExpenses.find((e) => e.id === expenseId);
    const valor = Number(item?.valor) || 0;

    let nextSaldo = saldoEmConta;
    if (prevPaid !== isPaid && valor > 0) {
      nextSaldo = Number((saldoEmConta + (isPaid ? -valor : valor)).toFixed(2));
    }

    const now = Date.now();
    const next: FinanceData = {
      ...finance,
      saldoEmConta: nextSaldo,
      saldoUpdatedAt: prevPaid !== isPaid && valor > 0 ? now : finance.saldoUpdatedAt,
      updatedAt: now,
      statuses: {
        ...finance.statuses,
        [key]: isPaid ? 'pago' : 'pendente',
      },
    };
    await persistFinance(next);
    if (prevPaid !== isPaid && valor > 0) {
      showToast(
        isPaid
          ? `Marcado como pago (${formatCurrency(valor)}).`
          : `Desmarcado como pendente (${formatCurrency(valor)}).`,
        'info'
      );
    }
  };

  const handleMarkListPaid = async (items: ProjectedFinanceExpense[], isPaid: boolean) => {
    const updates: Record<string, 'pago' | 'pendente'> = {};
    let totalDelta = 0;
    items.forEach((item) => {
      const key = buildStatusKey(item.id, currentMonth);
      const prevPaid = finance.statuses[key] === 'pago';
      if (prevPaid !== isPaid) {
        totalDelta += isPaid ? -(Number(item.valor) || 0) : Number(item.valor) || 0;
      }
      updates[key] = isPaid ? 'pago' : 'pendente';
    });
    const nextSaldo = Number((saldoEmConta + totalDelta).toFixed(2));
    const now = Date.now();
    await persistFinance({
      ...finance,
      saldoEmConta: nextSaldo,
      saldoUpdatedAt: totalDelta !== 0 ? now : finance.saldoUpdatedAt,
      updatedAt: now,
      statuses: {
        ...finance.statuses,
        ...updates,
      },
    });
    showToast(
      totalDelta !== 0
        ? `Fatura marcada como paga (${formatCurrency(Math.abs(totalDelta))}).`
        : 'Fatura marcada como paga.',
      'success'
    );
  };

  const handleUpdateIncome = async (
    field: 'salario' | 'extra',
    value: number | null,
    scope: 'default' | 'month' | 'reset'
  ) => {
    const nextConfig = {
      defaults: { ...finance.incomeConfig.defaults },
      overrides: { ...finance.incomeConfig.overrides },
    };

    if (scope === 'default' && value != null) {
      nextConfig.defaults[field] = value;
      if (nextConfig.overrides[currentMonth]) {
        const copy = { ...nextConfig.overrides[currentMonth] };
        delete copy[field];
        if (Object.keys(copy).length === 0) delete nextConfig.overrides[currentMonth];
        else nextConfig.overrides[currentMonth] = copy;
      }
      showToast('Valor padrão atualizado.', 'success');
    } else if (scope === 'month' && value != null) {
      nextConfig.overrides[currentMonth] = {
        ...(nextConfig.overrides[currentMonth] || {}),
        [field]: value,
      };
      showToast(`Ajustado para ${formatShortMonthLabel(currentMonth)}.`, 'success');
    } else if (scope === 'reset') {
      if (nextConfig.overrides[currentMonth]) {
        const copy = { ...nextConfig.overrides[currentMonth] };
        delete copy[field];
        if (Object.keys(copy).length === 0) delete nextConfig.overrides[currentMonth];
        else nextConfig.overrides[currentMonth] = copy;
      }
      showToast('Valor restaurado para o padrão.', 'info');
    }

    await persistFinance({
      ...finance,
      incomeConfig: nextConfig,
    });
  };

  const handleSaveExpense = async (expense: FinanceExpense, isEditing: boolean) => {
    const nextExpenses = isEditing
      ? finance.expenses.map((e) => (e.id === expense.id ? expense : e))
      : [...finance.expenses, expense];
    await persistFinance({
      ...finance,
      expenses: nextExpenses,
    });
    setModalOpen(false);
    setEditingExpense(null);
    showToast(isEditing ? 'Despesa atualizada.' : 'Despesa adicionada.', 'success');
  };

  const handleDeleteExpense = async (expenseId: string, mode: 'month' | 'from_here' | 'all') => {
    let nextExpenses: FinanceExpense[];
    if (mode === 'all') {
      nextExpenses = finance.expenses.filter((e) => e.id !== expenseId);
    } else if (mode === 'month') {
      nextExpenses = finance.expenses.map((e) => {
        if (e.id !== expenseId) return e;
        const excluded = new Set(e.mesesExcluidos || []);
        excluded.add(currentMonth);
        return { ...e, mesesExcluidos: Array.from(excluded) };
      });
    } else {
      const prevMonth = addMonths(currentMonth, -1);
      nextExpenses = finance.expenses.map((e) =>
        e.id === expenseId ? { ...e, mesFim: prevMonth } : e
      );
    }

    await persistFinance({
      ...finance,
      expenses: nextExpenses,
    });
    setModalOpen(false);
    setEditingExpense(null);
    if (mode === 'month') {
      showToast(`Removida apenas de ${formatShortMonthLabel(currentMonth)}.`, 'info');
    } else if (mode === 'from_here') {
      showToast(`Encerrada a partir de ${formatShortMonthLabel(currentMonth)}.`, 'info');
    } else {
      showToast('Despesa excluída.', 'info');
    }
  };

  const handleOpenEdit = (projected: ProjectedFinanceExpense) => {
    const raw = finance.expenses.find((e) => e.id === projected.id) || projected;
    setEditingExpense(raw);
    setModalOpen(true);
  };

  const openNewIncomeModal = () => {
    const today = new Date();
    const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    setEditingIncomeId(null);
    setEditingFixedField(null);
    setIncomeType('extra');
    setIncomeName('');
    setIncomeAmount('');
    setIncomeDate(todayIso.startsWith(currentMonth) ? todayIso : `${currentMonth}-01`);
    setIncomeCategory('Renda extra');
    setIncomeReceived(true);
    setIncomeError('');
    setIncomeModalOpen(true);
  };

  const handleSaveNewIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    setIncomeError('');
    const val = parseCurrencyInput(incomeAmount);
    if (val <= 0) {
      setIncomeError('Informe um valor maior que zero.');
      return;
    }
    const now = Date.now();

    if (incomeType === 'fixa') {
      const targetField = editingFixedField || 'salario';
      const nextConfig = {
        defaults: { ...finance.incomeConfig.defaults, [targetField]: val },
        overrides: { ...finance.incomeConfig.overrides },
      };
      await persistFinance({ ...finance, incomeConfig: nextConfig, updatedAt: now });
      showToast('Receita mensal fixa atualizada.', 'success');
    } else if (editingIncomeId) {
      const nextIncomes = (finance.incomes || []).map((inc) =>
        inc.id === editingIncomeId
          ? {
              ...inc,
              nome: incomeName.trim() || 'Receita avulsa',
              categoria: (incomeCategory || 'Renda extra') as typeof inc.categoria,
              valor: val,
              data: incomeDate || inc.data,
              mes: (incomeDate || '').slice(0, 7) || currentMonth,
              status: (incomeReceived ? 'recebido' : 'previsto') as 'recebido' | 'previsto',
              somadoEmConta: incomeReceived,
              updatedAt: now,
            }
          : inc
      );
      await persistFinance({ ...finance, updatedAt: now, incomes: nextIncomes });
      showToast('Receita atualizada.', 'success');
    } else {
      const today = new Date();
      const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      const chosenDate = incomeDate || (todayIso.startsWith(currentMonth) ? todayIso : `${currentMonth}-01`);
      const entry = {
        id: `inc_${now}`,
        nome: incomeName.trim() || 'Receita avulsa',
        categoria: (incomeCategory || 'Renda extra') as 'Renda extra',
        valor: val,
        data: chosenDate,
        mes: chosenDate.slice(0, 7) || currentMonth,
        status: (incomeReceived ? 'recebido' : 'previsto') as 'recebido' | 'previsto',
        somadoEmConta: incomeReceived,
        createdAt: now,
        updatedAt: now,
      };
      await persistFinance({
        ...finance,
        updatedAt: now,
        incomes: [entry, ...(finance.incomes || [])],
      });
      showToast(
        incomeReceived
          ? `Receita registrada (+${formatCurrency(val)}).`
          : 'Receita prevista adicionada.',
        'success'
      );
    }

    setEditingIncomeId(null);
    setEditingFixedField(null);
    setIncomeName('');
    setIncomeAmount('');
    setIncomeError('');
    setIncomeModalOpen(false);
  };

  const handleTogglePixMode = () => {
    setPixMode((prev) => {
      const next = !prev;
      if (next && window.innerWidth < 960 && activeTab === 'resumo') {
        setActiveTab('contas');
      }
      if (!next) {
        setPixSelectedIds(new Set());
        setPixManualDelta(0);
      }
      return next;
    });
  };

  const handleTogglePixSelect = (item: ProjectedFinanceExpense) => {
    setPixSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
  };

  /* ==================== MIGRAÇÃO DO FINANCEIRO ANTIGO ==================== */
  const handleMigrateViaCloud = async (tokenOverride?: string) => {
    setMigrateError('');
    setMigrating(true);
    try {
      const res = await migrateLegacyFinanceFromCloud(tokenOverride, 'merge');
      setMigrateToken('');
      setMigrateOpen(false);
      await refreshData();
      showToast(
        `Migração concluída: ${res.expensesCount} lançamentos e ${res.statusesCount} status importados.`,
        'success'
      );
    } catch (err) {
      setMigrateError(err instanceof Error ? err.message : 'Erro ao importar dados antigos.');
    } finally {
      setMigrating(false);
    }
  };

  const handleMigrateViaJson = async (file: File | null) => {
    if (!file) return;
    setMigrateError('');
    setMigrating(true);
    try {
      const res = await importLegacyFinanceJsonFile(file, migrateMode);
      setMigrateOpen(false);
      await refreshData();
      if (res.referenceMonth) {
        setCurrentMonth(res.referenceMonth);
      }
      showToast(
        `Carga financeira concluída: ${res.expensesCount} lançamentos carregados${
          res.referenceMonth ? ` (${formatShortMonthLabel(res.referenceMonth)})` : ''
        }.`,
        'success'
      );
    } catch (err) {
      setMigrateError(err instanceof Error ? err.message : 'Erro ao ler o arquivo JSON.');
    } finally {
      setMigrating(false);
      if (legacyFileInputRef.current) legacyFileInputRef.current.value = '';
    }
  };

  /* ==================== CÁLCULOS VISUAIS ==================== */

  const isPositive = summary.saldoPrevisto >= 0;
  const saldoParts = splitCurrencyParts(summary.saldoPrevisto);
  const saldoLivre = Math.max(0, summary.saldoPrevisto);
  const flowBase = Math.max(summary.totalEntradas, summary.totalIgorFixos, 1);
  const paidPct = Math.min(100, (summary.totalIgorPago / flowBase) * 100);
  const pendingPct = Math.min(100 - paidPct, (summary.totalIgorPendente / flowBase) * 100);
  const pendingCount = summary.igorTotalCount - summary.igorPaidCount;
  const totalIgorParts = splitCurrencyParts(summary.totalIgorFixos);
  const combinedMomCardParts = splitCurrencyParts(summary.totalMaeFixos + summary.totalCartao);
  const allCardPaid =
    summary.cartaoItems.length > 0 && summary.cartaoItems.every((item) => item.pago);

  return (
    <div style={{ paddingBottom: pixMode ? 120 : 0 }}>
      {/* Topo limpo: Finanças à esquerda, seletor de mês + Soma Pix + menu ••• à direita */}
      <div
        className="module-header"
        style={{ alignItems: 'center', marginBottom: 14, gap: 12 }}
      >
        <h1 className="module-title" style={{ margin: 0 }}>
          Finanças
        </h1>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <div className="fin-month-stepper">
            <button
              type="button"
              className="icon-btn"
              aria-label="Mês anterior"
              onClick={() => setCurrentMonth((m) => addMonths(m, -1))}
            >
              <ChevronLeft size={17} />
            </button>

            <button
              type="button"
              className="fin-month-label"
              onClick={() => setCurrentMonth(todayMonth)}
              title="Voltar ao mês atual"
            >
              {formatMonthLabel(currentMonth)}
            </button>

            <button
              type="button"
              className="icon-btn"
              aria-label="Próximo mês"
              onClick={() => setCurrentMonth((m) => addMonths(m, 1))}
            >
              <ChevronRight size={17} />
            </button>
          </div>

          <button
            type="button"
            className="icon-btn"
            style={pixMode ? { color: 'var(--accent-bronze)' } : undefined}
            onClick={handleTogglePixMode}
            title="Soma Pix"
            aria-label="Soma Pix"
            aria-pressed={pixMode}
          >
            <Calculator size={16} />
          </button>

          <div ref={moreMenuRef} style={{ position: 'relative' }}>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setMoreMenuOpen((v) => !v)}
              title="Mais opções"
              aria-label="Mais opções"
              aria-expanded={moreMenuOpen}
            >
              <MoreHorizontal size={17} />
            </button>
            {moreMenuOpen && (
              <div className="meridian-solid-popover" role="menu" style={{ right: 0, minWidth: 180 }}>
                <button
                  type="button"
                  className="top-nav-popover-item"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setMigrateError('');
                    setMigrateOpen(true);
                  }}
                >
                  <Download size={14} />
                  <span>Migrar dados</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 4 Sub-abas minimalistas (texto + linha fina embaixo da ativa) */}
      <div className="fin-tabs" role="tablist" aria-label="Visões de Finanças" style={{ marginBottom: 18 }}>
        {(
          [
            { id: 'resumo', label: 'Resumo' },
            { id: 'extrato', label: 'Extrato' },
            { id: 'contas', label: `Minhas Contas (${summary.igorTotalCount})` },
            { id: 'compartilhados', label: `Cartão & Compartilhados (${compartilhadosCount})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`fin-tab-btn ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ==================== ABA 1: RESUMO ==================== */}
      {activeTab === 'resumo' && (
        <FinanceSaldoTab
          finance={finance}
          currentMonth={currentMonth}
          receitasPrevistas={summary.totalEntradas}
          despesasPendentes={totalPendentesUnificado}
          gastosMesTotal={totalGastosMes}
          onNewExpense={() => {
            setEditingExpense(null);
            setModalOpen(true);
          }}
          onNewIncome={openNewIncomeModal}
          onCommit={async (next, msg) => {
            await persistFinance(next);
            if (msg) showToast(msg, 'success');
          }}
        />
      )}

      {/* ==================== ABA 2: EXTRATO ==================== */}
      {activeTab === 'extrato' && (
        <>
          {extratoUndo && (
            <div
              className="card"
              style={{
                padding: '10px 14px',
                marginBottom: 12,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontSize: '0.82rem' }}>{extratoUndo.message}</span>
              <div style={{ display: 'inline-flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ minHeight: 28, padding: '0 10px', fontSize: '0.74rem' }}
                  onClick={() => {
                    const prev = extratoUndo.prev;
                    setExtratoUndo(null);
                    void persistFinance(prev);
                    showToast('Exclusão desfeita.', 'success');
                  }}
                >
                  Desfazer
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 26, height: 26 }}
                  onClick={() => setExtratoUndo(null)}
                  aria-label="Fechar aviso"
                >
                  <X size={13} />
                </button>
              </div>
            </div>
          )}
          <FinanceExtratoTab
            finance={finance}
            currentMonth={currentMonth}
            incomeInfo={incomeInfo}
            monthIncomes={monthIncomes}
            monthExpenses={monthExpenses}
            onEditIncomeEntry={(entry) => {
              setEditingIncomeId(entry.id);
              setEditingFixedField(null);
              setIncomeType('extra');
              setIncomeName(entry.nome);
              setIncomeAmount(String(entry.valor).replace('.', ','));
              setIncomeDate(entry.data || `${currentMonth}-01`);
              setIncomeCategory(entry.categoria || 'Renda extra');
              setIncomeReceived(entry.status !== 'previsto');
              setIncomeError('');
              setIncomeModalOpen(true);
            }}
            onEditFixedIncome={(field, currentAmount) => {
              setEditingIncomeId(null);
              setEditingFixedField(field);
              setIncomeType('fixa');
              setIncomeName('');
              setIncomeAmount(String(currentAmount).replace('.', ','));
              setIncomeError('');
              setIncomeModalOpen(true);
            }}
            onDeleteIncomeEntry={(id) => {
              const prev = structuredClone(finance);
              const nextIncomes = (finance.incomes || []).filter((i) => i.id !== id);
              void persistFinance({ ...finance, updatedAt: Date.now(), incomes: nextIncomes });
              setExtratoUndo({ message: 'Receita apagada.', prev });
            }}
            onDeleteFixedIncome={(field) => {
              const prev = structuredClone(finance);
              void handleUpdateIncome(field, 0, 'default');
              setExtratoUndo({ message: 'Receita mensal fixa removida.', prev });
            }}
            onDeleteDailyExpense={(id) => {
              const prev = structuredClone(finance);
              const nextDaily = (finance.dailyExpenses || []).filter((d) => d.id !== id);
              void persistFinance({ ...finance, updatedAt: Date.now(), dailyExpenses: nextDaily });
              setExtratoUndo({ message: 'Gasto apagado.', prev });
            }}
            onEditExpense={handleOpenEdit}
            onDeleteExpense={(id) => {
              const prev = structuredClone(finance);
              void handleDeleteExpense(id, 'all');
              setExtratoUndo({ message: 'Despesa apagada.', prev });
            }}
          />
        </>
      )}

      {/* ==================== PAINEL RECOLHÍVEL DE RESUMO NO TOPO DE MINHAS CONTAS ==================== */}
      {activeTab === 'contas' && (
        <div style={{ marginBottom: 16 }}>
          <button
            type="button"
            className="card"
            style={{
              width: '100%',
              padding: '12px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              cursor: 'pointer',
              marginBottom: resumoExpanded ? 14 : 0,
              textAlign: 'left',
            }}
            onClick={() => setResumoExpanded((v) => !v)}
          >
            <div>
              <span className="fin-eyebrow">Resumo do mês</span>
              <span className="fin-num" style={{ marginLeft: 10, fontSize: '0.84rem', fontWeight: 600 }}>
                Receita {formatCurrency(summary.totalEntradas)} · Pago {formatCurrency(totalGastosMes)} · Falta pagar {formatCurrency(totalPendentesUnificado)}
              </span>
            </div>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
              {resumoExpanded ? 'Recolher' : 'Expandir'}
            </span>
          </button>

          {resumoExpanded && (
            <div className="fin-summary-grid">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* Card Principal de Orçamento */}
            <section className="card fin-panel">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="fin-eyebrow">Orçamento do mês</span>
                <span className="fin-num" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  {summary.igorPaidCount}/{summary.igorTotalCount} pagas
                </span>
              </div>

              <div className={`fin-hero-balance fin-num ${isPositive ? '' : 'negative'}`}>
                <span>{saldoParts.main}</span>
                {saldoParts.cents && <span className="fin-cents">{saldoParts.cents}</span>}
              </div>

              <p className="fin-num" style={{ margin: '6px 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                Entradas {formatCurrency(summary.totalEntradas)} − Minhas contas{' '}
                {formatCurrency(summary.totalIgorFixos)}
              </p>

              {/* Barra de Fluxo de 3 Segmentos */}
              <div style={{ marginTop: 18 }}>
                <div
                  className="fin-flow-track"
                  role="img"
                  aria-label="Fluxo mensal: já pago, falta pagar e saldo livre"
                >
                  {paidPct > 0 && (
                    <div className="fin-flow-paid" style={{ width: `${paidPct}%` }} />
                  )}
                  {pendingPct > 0 && (
                    <div className="fin-flow-pending" style={{ width: `${pendingPct}%` }} />
                  )}
                </div>

                <div className="fin-flow-legend">
                  <div>
                    <div className="fin-legend-label">
                      <span className="fin-dot paid" />
                      <span>Já pago</span>
                    </div>
                    <div className="fin-legend-val fin-num">{formatCurrency(summary.totalIgorPago)}</div>
                  </div>

                  <div>
                    <div className="fin-legend-label">
                      <span className="fin-dot pending" />
                      <span>Falta pagar</span>
                    </div>
                    <div className="fin-legend-val fin-num">{formatCurrency(summary.totalIgorPendente)}</div>
                  </div>

                  <div>
                    <div className="fin-legend-label">
                      <span className="fin-dot free" />
                      <span>Saldo livre</span>
                    </div>
                    <div className="fin-legend-val fin-num" style={{ color: 'var(--text-secondary)' }}>
                      {formatCurrency(saldoLivre)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Projeção de Queda de Parcelas */}
              {projection && (
                <div className="fin-projection-row">
                  <ArrowDownRight size={15} color="var(--accent-bronze-active)" style={{ flexShrink: 0, marginTop: 2 }} />
                  <p style={{ margin: 0 }}>
                    {projection.isNextMonth ? (
                      <>
                        Próximo mês: parcelas caem{' '}
                        <strong className="fin-num">{formatCurrency(projection.amount)}</strong>{' '}
                        <span style={{ color: 'var(--text-muted)' }}>({projection.names.join(', ')})</span>
                      </>
                    ) : (
                      <>
                        Próxima queda em{' '}
                        <strong className="fin-num">{projection.monthLabel}</strong>:{' '}
                        <strong className="fin-num">−{formatCurrency(projection.amount)}</strong>{' '}
                        <span style={{ color: 'var(--text-muted)' }}>({projection.names.join(', ')})</span>
                      </>
                    )}
                  </p>
                </div>
              )}

              {/* Linhas de Renda Editáveis + Atalhos */}
              <div className="fin-divider-list">
                <EditableIncomeRow
                  label="Salário"
                  value={incomeInfo.salario}
                  isCustom={incomeInfo.isSalarioCustom}
                  monthKey={currentMonth}
                  onSaveMonth={(v) => void handleUpdateIncome('salario', v, 'month')}
                  onSaveDefault={(v) => void handleUpdateIncome('salario', v, 'default')}
                  onResetMonth={() => void handleUpdateIncome('salario', null, 'reset')}
                />

                <EditableIncomeRow
                  label="Grana extra"
                  value={incomeInfo.extra}
                  isCustom={incomeInfo.isExtraCustom}
                  monthKey={currentMonth}
                  onSaveMonth={(v) => void handleUpdateIncome('extra', v, 'month')}
                  onSaveDefault={(v) => void handleUpdateIncome('extra', v, 'default')}
                  onResetMonth={() => void handleUpdateIncome('extra', null, 'reset')}
                />

                <button
                  type="button"
                  className="fin-income-row fin-mobile-only-row"
                  onClick={() => setActiveTab('contas')}
                >
                  <span style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                    Minhas contas ({summary.igorTotalCount})
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <strong className="fin-num" style={{ fontSize: '0.9rem' }}>
                      {formatCurrency(summary.totalIgorFixos)}
                    </strong>
                    <ChevronRight size={14} color="var(--text-muted)" />
                  </span>
                </button>

                <button
                  type="button"
                  className="fin-income-row"
                  onClick={() => setActiveTab('compartilhados')}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                      Cartão & Compartilhados
                    </div>
                    <div className="fin-num" style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: 2 }}>
                      Fixos {formatCurrency(summary.totalMaeFixos)} · Cartão{' '}
                      {formatCurrency(summary.totalCartao)} · fora do saldo
                    </div>
                  </div>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    <strong className="fin-num" style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                      {formatCurrency(summary.totalMaeFixos + summary.totalCartao)}
                    </strong>
                    <ChevronRight size={14} color="var(--text-muted)" />
                  </span>
                </button>
              </div>
            </section>

            {/* Distribuição por Categoria */}
            {categoryBreakdown.length > 0 && (
              <section className="card fin-panel">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                  <span className="fin-eyebrow">Distribuição por categoria</span>
                  <span className="fin-num" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                    {formatCurrency(summary.totalIgorFixos)}
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {categoryBreakdown.map((cat) => (
                    <div key={cat.name}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: 5 }}>
                        <span style={{ fontWeight: 500 }}>{cat.name}</span>
                        <span style={{ display: 'inline-flex', gap: 10 }}>
                          <span className="fin-num" style={{ color: 'var(--text-muted)', fontSize: '0.76rem' }}>
                            {String(cat.percent).padStart(2, '0')}%
                          </span>
                          <strong className="fin-num">{formatCurrency(cat.total)}</strong>
                        </span>
                      </div>
                      <div className="fin-cat-track">
                        <div className="fin-cat-fill" style={{ width: `${Math.max(3, cat.percent)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
          )}
        </div>
      )}

      {/* ==================== ABA 2: MINHAS CONTAS ==================== */}
      {activeTab === 'contas' && (
        <div className="fin-bills-grid">
          <section className="card fin-panel">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div className="fin-eyebrow">Minhas contas</div>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ minHeight: 28, padding: '0 9px', fontSize: '0.73rem' }}
                onClick={() => {
                  setIncomeType('extra');
                  setIncomeName('');
                  setIncomeAmount('');
                  setIncomeReceived(true);
                  setIncomeModalOpen(true);
                }}
              >
                <Plus size={12} />
                <span>Receita</span>
              </button>
            </div>
            <div className="fin-hero-balance fin-num" style={{ fontSize: '2rem' }}>
              <span>{totalIgorParts.main}</span>
              {totalIgorParts.cents && <span className="fin-cents">{totalIgorParts.cents}</span>}
            </div>

            <div className="fin-flow-track" style={{ marginTop: 14 }}>
              <div className="fin-flow-paid" style={{ width: `${summary.igorProgress}%` }} />
              {summary.igorProgress < 100 && (
                <div className="fin-flow-pending" style={{ width: `${100 - summary.igorProgress}%` }} />
              )}
            </div>

            <div className="fin-divider-list" style={{ marginTop: 14 }}>
              <div className="fin-static-row">
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>Receita do mês</span>
                <strong className="fin-num">{formatCurrency(summary.totalEntradas)}</strong>
              </div>
              <div className="fin-static-row">
                <span className="fin-legend-label">
                  <span className="fin-dot paid" />
                  <span>Já pago</span>
                </span>
                <strong className="fin-num">{formatCurrency(summary.totalIgorPago)}</strong>
              </div>
              <div className="fin-static-row">
                <span className="fin-legend-label">
                  <span className="fin-dot pending" />
                  <span>Falta pagar</span>
                </span>
                <strong className="fin-num">{formatCurrency(summary.totalIgorPendente)}</strong>
              </div>
              <div className="fin-static-row">
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>Saldo previsto (mês)</span>
                <strong
                  className="fin-num"
                  style={{ color: summary.saldoPrevisto >= 0 ? 'var(--text-primary)' : 'var(--danger, #e55353)' }}
                >
                  {formatCurrency(summary.saldoPrevisto)}
                </strong>
              </div>
            </div>

            <div className="fin-segment" style={{ marginTop: 14 }}>
              {(
                [
                  { id: 'todas', label: `Todas (${summary.igorTotalCount})` },
                  { id: 'pendentes', label: `Pendentes (${pendingCount})` },
                  { id: 'pagas', label: `Pagas (${summary.igorPaidCount})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`fin-segment-btn ${billFilter === f.id ? 'active' : ''}`}
                  onClick={() => setBillFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </section>

          <section className="card" style={{ overflow: 'hidden' }}>
            {filteredIgorBills.length === 0 ? (
              <div className="fin-empty-state">
                {billFilter === 'pendentes' && summary.igorTotalCount > 0 ? (
                  <>
                    <CheckCircle2 size={24} color="var(--accent-bronze)" />
                    <p style={{ margin: '8px 0 0', fontWeight: 500 }}>Tudo pago neste mês</p>
                  </>
                ) : (
                  <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.84rem' }}>
                    Nenhuma conta neste filtro.
                  </p>
                )}
              </div>
            ) : (
              <>
                <div className="fin-items-list">
                  {filteredIgorBills.map((item) => (
                    <FinanceExpenseItem
                      key={item.id}
                      item={item}
                      onTogglePaid={(id, paid) => void handleTogglePaid(id, paid)}
                      onEdit={handleOpenEdit}
                      pixMode={pixMode}
                      pixSelected={pixSelectedIds.has(item.id)}
                      onTogglePixSelect={handleTogglePixSelect}
                    />
                  ))}
                </div>
                <div className="fin-list-footer">
                  <span className="fin-num" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                    {filteredIgorBills.length}{' '}
                    {filteredIgorBills.length === 1 ? 'lançamento' : 'lançamentos'}
                  </span>
                  <strong className="fin-num" style={{ fontSize: '0.9rem' }}>
                    {formatCurrency(filteredSubtotal)}
                  </strong>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* ==================== ABA 3: CARTÃO & COMPARTILHADOS ==================== */}
      {activeTab === 'compartilhados' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <section className="card fin-panel" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <div className="fin-eyebrow">Cartão & Compartilhados</div>
              <div className="fin-hero-balance fin-num" style={{ fontSize: '2rem' }}>
                <span>{combinedMomCardParts.main}</span>
                {combinedMomCardParts.cents && (
                  <span className="fin-cents">{combinedMomCardParts.cents}</span>
                )}
              </div>
            </div>
            <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Contas compartilhadas e fatura do cartão · fora do saldo pessoal
            </p>
          </section>

          <div className="fin-two-col">
            {/* Contas Compartilhadas */}
            <section className="card" style={{ overflow: 'hidden' }}>
              <div className="fin-list-header">
                <span className="fin-eyebrow">Contas compartilhadas ({summary.compartilhadoFixos.length})</span>
                <strong className="fin-num" style={{ fontSize: '0.88rem' }}>
                  {formatCurrency(summary.totalMaeFixos)}
                </strong>
              </div>

              {summary.compartilhadoFixos.length === 0 ? (
                <div className="fin-empty-state">
                  <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.84rem' }}>
                    Nenhuma conta neste ciclo.
                  </p>
                </div>
              ) : (
                <div className="fin-items-list">
                  {summary.compartilhadoFixos.map((item) => (
                    <FinanceExpenseItem
                      key={item.id}
                      item={item}
                      onTogglePaid={(id, paid) => void handleTogglePaid(id, paid)}
                      onEdit={handleOpenEdit}
                      pixMode={pixMode}
                      pixSelected={pixSelectedIds.has(item.id)}
                      onTogglePixSelect={handleTogglePixSelect}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Cartão */}
            <section className="card" style={{ overflow: 'hidden' }}>
              <div className="fin-list-header">
                <span className="fin-eyebrow">Cartão ({summary.cartaoItems.length})</span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 12 }}>
                  {summary.cartaoItems.length > 0 && !allCardPaid && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ minHeight: 28, padding: '0 6px', fontSize: '0.75rem', textDecoration: 'underline' }}
                      onClick={() => void handleMarkListPaid(summary.cartaoItems, true)}
                    >
                      Marcar tudo pago
                    </button>
                  )}
                  <strong className="fin-num" style={{ fontSize: '0.88rem' }}>
                    {formatCurrency(summary.totalCartao)}
                  </strong>
                </div>
              </div>

              {summary.cartaoItems.length === 0 ? (
                <div className="fin-empty-state">
                  <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.84rem' }}>
                    Nenhum lançamento no cartão neste ciclo.
                  </p>
                </div>
              ) : (
                <div className="fin-items-list">
                  {summary.cartaoItems.map((item) => (
                    <FinanceExpenseItem
                      key={item.id}
                      item={item}
                      onTogglePaid={(id, paid) => void handleTogglePaid(id, paid)}
                      onEdit={handleOpenEdit}
                      pixMode={pixMode}
                      pixSelected={pixSelectedIds.has(item.id)}
                      onTogglePixSelect={handleTogglePixSelect}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* HUD Flutuante da Calculadora Soma Pix via Portal para nunca depender de transform ancestral */}
      {pixMode &&
        typeof document !== 'undefined' &&
        createPortal(
          <FinancePixHud
            selectedItems={pixSelectedItems}
            manualDelta={pixManualDelta}
            onAdjustManual={(delta) =>
              setPixManualDelta((prev) => Math.round((prev + delta) * 100) / 100)
            }
            onClearAll={() => {
              setPixSelectedIds(new Set());
              setPixManualDelta(0);
            }}
            onClose={() => {
              setPixMode(false);
              setPixSelectedIds(new Set());
              setPixManualDelta(0);
            }}
          />,
          document.body
        )}

      {/* Modal Nativo de Despesa */}
      <FinanceExpenseModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingExpense(null);
        }}
        onSave={(exp, isEdit) => void handleSaveExpense(exp, isEdit)}
        onDelete={(id, mode) => void handleDeleteExpense(id, mode)}
        initialExpense={editingExpense}
        currentMonth={currentMonth}
        defaultTab={activeTab === 'resumo' || activeTab === 'extrato' ? 'contas' : activeTab}
      />

      {/* Modal: Nova Receita (Mensal fixa ou Avulsa/Extra) */}
      <Dialog
        open={incomeModalOpen}
        onClose={() => setIncomeModalOpen(false)}
        title={editingIncomeId || editingFixedField ? 'Editar Receita' : 'Nova Receita'}
      >
        <form className="form-grid" onSubmit={(e) => void handleSaveNewIncome(e)} noValidate>
          <div className="field">
            <span className="field-label">Frequência</span>
            <div className="fin-segment">
              <button
                type="button"
                className={`fin-segment-btn ${incomeType === 'extra' ? 'active' : ''}`}
                onClick={() => setIncomeType('extra')}
              >
                Só neste mês
              </button>
              <button
                type="button"
                className={`fin-segment-btn ${incomeType === 'fixa' ? 'active' : ''}`}
                onClick={() => setIncomeType('fixa')}
              >
                Repetir todo mês
              </button>
            </div>
            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 4 }}>
              {incomeType === 'extra'
                ? 'Conta apenas neste mês e zera automaticamente nos próximos.'
                : 'Repete automaticamente como receita fixa em todos os meses.'}
            </span>
          </div>

          {incomeType === 'extra' && (
            <>
              <label className="field">
                <span className="field-label">Descrição</span>
                <input
                  type="text"
                  className="input"
                  value={incomeName}
                  onChange={(e) => setIncomeName(e.target.value)}
                  placeholder="Ex.: Freelance, Reembolso, Comissão..."
                />
              </label>

              <div className="form-row-2">
                <label className="field">
                  <span className="field-label">Data</span>
                  <input
                    type="date"
                    className="input"
                    value={incomeDate}
                    onChange={(e) => setIncomeDate(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Categoria</span>
                  <select
                    className="input"
                    value={incomeCategory}
                    onChange={(e) => setIncomeCategory(e.target.value)}
                  >
                    <option value="Salário">Salário</option>
                    <option value="Renda extra">Renda extra</option>
                    <option value="Benefícios / Vale">Benefícios / Vale</option>
                    <option value="Reembolso">Reembolso</option>
                    <option value="Outros">Outros</option>
                  </select>
                </label>
              </div>
            </>
          )}

          <label className="field">
            <span className="field-label">Valor (R$) *</span>
            <input
              type="text"
              inputMode="decimal"
              className="input fin-num"
              autoFocus
              value={incomeAmount}
              onChange={(e) => {
                setIncomeAmount(e.target.value);
                if (incomeError) setIncomeError('');
              }}
              placeholder="0,00"
            />
          </label>

          {incomeType === 'extra' && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={incomeReceived}
                onChange={(e) => setIncomeReceived(e.target.checked)}
              />
              <span>Já recebido</span>
            </label>
          )}

          {incomeError && <div className="form-error">{incomeError}</div>}

          <div className="form-actions" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setIncomeModalOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary">
              {editingIncomeId || editingFixedField ? 'Salvar alterações' : 'Salvar receita'}
            </button>
          </div>
        </form>
      </Dialog>

      {/* Modal: Importar / Migrar Dados do Financeiro Antigo */}
      <Dialog
        open={migrateOpen}
        onClose={() => setMigrateOpen(false)}
        title="Importar do Financeiro Antigo"
      >
        <div className="form-grid">
          <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
            Puxe todos os seus lançamentos, salários, parcelas, <strong>Minhas Contas</strong>,{' '}
            <strong>Cartão & Compartilhados</strong> e históricos de pagamento salvos no aplicativo anterior
            sem perder nenhum centavo.
          </p>

          {migrateError && <div className="form-error">{migrateError}</div>}

          {cloudMeta.connected && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={migrating}
              onClick={() => void handleMigrateViaCloud()}
            >
              <Cloud size={16} />
              <span>
                {migrating
                  ? 'Importando da nuvem...'
                  : `Importar em 1 clique (@${cloudMeta.username})`}
              </span>
            </button>
          )}

          <form
            className="form-grid"
            style={{
              borderTop: cloudMeta.connected ? '1px solid var(--border-subtle)' : undefined,
              paddingTop: cloudMeta.connected ? 12 : 0,
            }}
            onSubmit={(e) => {
              e.preventDefault();
              void handleMigrateViaCloud(migrateToken);
            }}
          >
            <label className="field">
              <span className="field-label">
                {cloudMeta.connected
                  ? 'Ou informe outra chave do GitHub (escopo gist)'
                  : 'Chave do GitHub utilizada no financeiro antigo (escopo gist)'}
              </span>
              <input
                type="password"
                className="input"
                value={migrateToken}
                onChange={(e) => setMigrateToken(e.target.value)}
                placeholder="ghp_... ou github_pat_..."
                autoComplete="off"
              />
            </label>
            <button
              type="submit"
              className={cloudMeta.connected ? 'btn btn-secondary' : 'btn btn-primary'}
              disabled={migrating || !migrateToken.trim()}
            >
              <Cloud size={15} />
              <span>{migrating ? 'Importando...' : 'Importar do Gist Antigo'}</span>
            </button>
          </form>

          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="fin-segment">
              <button
                type="button"
                className={`fin-segment-btn ${migrateMode === 'replace' ? 'active' : ''}`}
                onClick={() => setMigrateMode('replace')}
              >
                Substituir lançamentos atuais
              </button>
              <button
                type="button"
                className={`fin-segment-btn ${migrateMode === 'merge' ? 'active' : ''}`}
                onClick={() => setMigrateMode('merge')}
              >
                Mesclar com atuais
              </button>
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ width: '100%' }}
              disabled={migrating}
              onClick={() => legacyFileInputRef.current?.click()}
            >
              <Upload size={15} />
              <span>Importar arquivo .json de lançamentos</span>
            </button>
            <input
              ref={legacyFileInputRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={(e) => void handleMigrateViaJson(e.target.files?.[0] || null)}
            />
          </div>
        </div>
      </Dialog>
    </div>
  );
}
