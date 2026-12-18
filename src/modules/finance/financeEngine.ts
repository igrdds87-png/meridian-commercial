import type {
  FinanceExpense,
  FinanceIncomeConfig,
  FinanceIncomeEntry,
  FinanceStatusMap,
} from '../../database/types';

export const FINANCE_CATEGORIES = [
  'Carro',
  'Tecnologia',
  'Presentes',
  'Entretenimento',
  'Higiene',
  'Alimentação',
  'Moradia',
  'Saúde',
  'Outros',
] as const;

const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const SHORT_MONTH_NAMES = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

export function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function parseMonthKey(monthKey: string): { year: number; month: number } {
  const [yearStr, monthStr] = String(monthKey).split('-');
  return {
    year: Number(yearStr) || new Date().getFullYear(),
    month: Number(monthStr) || 1,
  };
}

export function formatMonthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function addMonths(monthKey: string, delta: number): string {
  const { year, month } = parseMonthKey(monthKey);
  const total = year * 12 + (month - 1) + delta;
  const newYear = Math.floor(total / 12);
  const newMonth = (((total % 12) + 12) % 12) + 1;
  return formatMonthKey(newYear, newMonth);
}

export function diffMonths(fromMonthKey: string, toMonthKey: string): number {
  const from = parseMonthKey(fromMonthKey);
  const to = parseMonthKey(toMonthKey);
  return (to.year - from.year) * 12 + (to.month - from.month);
}

export function formatMonthLabel(monthKey: string): string {
  const { year, month } = parseMonthKey(monthKey);
  return `${MONTH_NAMES[month - 1] || 'Mês'} ${year}`;
}

export function formatShortMonthLabel(monthKey: string): string {
  const { year, month } = parseMonthKey(monthKey);
  return `${SHORT_MONTH_NAMES[month - 1] || 'Mês'}/${year}`;
}

export function formatCurrency(value: number): string {
  const num = Number(value) || 0;
  return num.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function splitCurrencyParts(value: number): { main: string; cents: string } {
  const formatted = formatCurrency(value);
  const commaIdx = formatted.lastIndexOf(',');
  if (commaIdx === -1) return { main: formatted, cents: '' };
  return {
    main: formatted.slice(0, commaIdx),
    cents: formatted.slice(commaIdx),
  };
}

export function parseCurrencyInput(raw: string | number): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? Math.max(0, raw) : 0;
  let cleaned = String(raw || '')
    .trim()
    .replace(/R\$\s?/gi, '')
    .replace(/\s/g, '');
  if (cleaned.includes(',')) {
    // Formato brasileiro: 1.234,56 -> pontos são milhar, vírgula é decimal
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    // 1.500 ou 1.234.567 -> milhar sem decimais
    cleaned = cleaned.replace(/\./g, '');
  }
  // Caso restante (ex.: 10.5 vindo de teclado numérico): o ponto é o decimal
  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) ? Math.max(0, Math.round(parsed * 100) / 100) : 0;
}

export function formatInputNumber(value: number): string {
  return (Number(value) || 0).toFixed(2).replace('.', ',');
}

export function buildStatusKey(expenseId: string, monthKey: string): string {
  return `status_${expenseId}_${monthKey}`;
}

export interface MonthIncomeInfo {
  salario: number;
  extra: number;
  isSalarioCustom: boolean;
  isExtraCustom: boolean;
}

export function getIncomeForMonth(
  config: FinanceIncomeConfig,
  monthKey: string
): MonthIncomeInfo {
  const override = config?.overrides?.[monthKey] || {};
  return {
    salario:
      typeof override.salario === 'number' ? override.salario : config.defaults.salario,
    extra: typeof override.extra === 'number' ? override.extra : config.defaults.extra,
    isSalarioCustom: typeof override.salario === 'number',
    isExtraCustom: typeof override.extra === 'number',
  };
}

export interface ProjectedFinanceExpense extends FinanceExpense {
  parcelaAtual: number | null;
  isUltimaParcela: boolean;
  parcelaLabel: string;
  statusKey: string;
  pago: boolean;
}

export function projectExpenseForMonth(
  expense: FinanceExpense,
  targetMonth: string
): Omit<ProjectedFinanceExpense, 'statusKey' | 'pago'> | null {
  if (!expense || !expense.mesInicio) return null;

  if (Array.isArray(expense.mesesExcluidos) && expense.mesesExcluidos.includes(targetMonth)) {
    return null;
  }

  if (expense.mesFim && diffMonths(expense.mesFim, targetMonth) > 0) {
    return null;
  }

  const diff = diffMonths(expense.mesInicio, targetMonth);

  if (expense.recorrente) {
    if (diff < 0) return null;
    return {
      ...expense,
      parcelaAtual: null,
      isUltimaParcela: false,
      parcelaLabel: 'Recorrente',
    };
  }

  const parcelaInicial = Number(expense.parcelaInicial) || 1;
  const totalParcelas = Number(expense.totalParcelas) || 1;
  const parcelaAtual = parcelaInicial + diff;

  if (parcelaAtual < 1 || parcelaAtual > totalParcelas) {
    return null;
  }

  const isAvista = totalParcelas === 1;

  return {
    ...expense,
    parcelaAtual,
    isUltimaParcela: parcelaAtual === totalParcelas,
    parcelaLabel: isAvista ? 'À vista (1/1)' : `${parcelaAtual} de ${totalParcelas}`,
  };
}

export function getExpensesForMonth(
  expenses: FinanceExpense[],
  targetMonth: string,
  statusMap: FinanceStatusMap
): ProjectedFinanceExpense[] {
  const projected: ProjectedFinanceExpense[] = [];

  for (const expense of expenses) {
    const item = projectExpenseForMonth(expense, targetMonth);
    if (!item) continue;

    const statusKey = buildStatusKey(expense.id, targetMonth);
    const isPaid = statusMap[statusKey] === 'pago';

    projected.push({
      ...item,
      statusKey,
      pago: isPaid,
    });
  }

  return projected.sort((a, b) => {
    const dayA = a.diaVencimento ?? 99;
    const dayB = b.diaVencimento ?? 99;
    if (dayA !== dayB) return dayA - dayB;
    return b.valor - a.valor;
  });
}

export function getIncomeEntriesForMonth(
  incomes: FinanceIncomeEntry[] | undefined,
  monthKey: string
): FinanceIncomeEntry[] {
  if (!Array.isArray(incomes)) return [];
  return incomes
    .filter((item) => {
      if (item.mes) return item.mes === monthKey;
      return typeof item.data === 'string' && item.data.startsWith(monthKey);
    })
    .sort((a, b) => (b.data || '').localeCompare(a.data || '') || (b.createdAt || 0) - (a.createdAt || 0));
}

export interface MonthFinanceSummary {
  salario: number;
  extra: number;
  receitasLancadas: FinanceIncomeEntry[];
  totalReceitasLancadas: number;
  totalEntradas: number;
  pessoalFixos: ProjectedFinanceExpense[];
  totalIgorFixos: number;
  totalIgorPago: number;
  totalIgorPendente: number;
  igorPaidCount: number;
  igorTotalCount: number;
  igorProgress: number;
  saldoPrevisto: number;
  compartilhadoFixos: ProjectedFinanceExpense[];
  cartaoItems: ProjectedFinanceExpense[];
  totalMaeFixos: number;
  totalMaeFixosPago: number;
  totalCartao: number;
  totalCartaoPago: number;
  totalMaeCartao: number;
  totalCompartilhadoGeral: number;
  totalMaeGeralPago: number;
  igorEncerrando: ProjectedFinanceExpense[];
  alivioProximoMes: number;
}

/**
 * Regra de negócio original preservada 100%:
 * - Gasto Fixo (Pessoal) inclui APENAS itens com responsavel === 'Pessoal' && tipo === 'fixo'.
 * - Contas Compartilhadas e Cartão NÃO abatem do saldo previsto pessoal.
 */
export function calculateMonthSummary(
  monthExpenses: ProjectedFinanceExpense[],
  incomeForMonth: MonthIncomeInfo,
  monthIncomes: FinanceIncomeEntry[] = []
): MonthFinanceSummary {
  const pessoalFixos = monthExpenses.filter(
    (item) => item.responsavel === 'Pessoal' && item.tipo === 'fixo'
  );
  const compartilhadoFixos = monthExpenses.filter(
    (item) => item.responsavel === 'Compartilhado' && item.tipo === 'fixo'
  );
  const cartaoItems = monthExpenses.filter((item) => item.tipo === 'cartao');

  const sum = (list: ProjectedFinanceExpense[]) =>
    Math.round(list.reduce((acc, item) => acc + (Number(item.valor) || 0), 0) * 100) / 100;

  const totalIgorFixos = sum(pessoalFixos);
  const totalIgorPago = sum(pessoalFixos.filter((item) => item.pago));
  const totalIgorPendente = Math.round((totalIgorFixos - totalIgorPago) * 100) / 100;
  const igorPaidCount = pessoalFixos.filter((item) => item.pago).length;
  const igorProgress =
    totalIgorFixos > 0 ? Math.min(100, Math.round((totalIgorPago / totalIgorFixos) * 100)) : 100;

  const salario = Number(incomeForMonth?.salario) || 0;
  const extra = Number(incomeForMonth?.extra) || 0;
  const totalReceitasLancadas =
    Math.round(monthIncomes.reduce((acc, item) => acc + (Number(item.valor) || 0), 0) * 100) / 100;
  const totalEntradas = Math.round((salario + extra + totalReceitasLancadas) * 100) / 100;
  const saldoPrevisto = Math.round((totalEntradas - totalIgorFixos) * 100) / 100;

  const totalMaeFixos = sum(compartilhadoFixos);
  const totalMaeFixosPago = sum(compartilhadoFixos.filter((item) => item.pago));
  const totalCartao = sum(cartaoItems);
  const totalCartaoPago = sum(cartaoItems.filter((item) => item.pago));

  const maeCartaoItems = cartaoItems.filter((item) => item.responsavel === 'Compartilhado');
  const totalMaeCartao = sum(maeCartaoItems);
  const totalCompartilhadoGeral = Math.round((totalMaeFixos + totalMaeCartao) * 100) / 100;
  const totalMaeGeralPago =
    Math.round((totalMaeFixosPago + sum(maeCartaoItems.filter((item) => item.pago))) * 100) / 100;

  const igorEncerrando = pessoalFixos.filter((item) => !item.recorrente && item.isUltimaParcela);
  const alivioProximoMes = sum(igorEncerrando);

  return {
    salario,
    extra,
    receitasLancadas: monthIncomes,
    totalReceitasLancadas,
    totalEntradas,
    pessoalFixos,
    totalIgorFixos,
    totalIgorPago,
    totalIgorPendente,
    igorPaidCount,
    igorTotalCount: pessoalFixos.length,
    igorProgress,
    saldoPrevisto,
    compartilhadoFixos,
    cartaoItems,
    totalMaeFixos,
    totalMaeFixosPago,
    totalCartao,
    totalCartaoPago,
    totalMaeCartao,
    totalCompartilhadoGeral,
    totalMaeGeralPago,
    igorEncerrando,
    alivioProximoMes,
  };
}
