/**
 * Flags de compilação. A versão "pessoal" do Meridian é o mesmo código do app,
 * compilado com VITE_PERSONAL_BUILD=true. Recebe todas as atualizações; só muda
 * o que estiver atrás destas flags.
 */
export const PERSONAL_BUILD = import.meta.env.VITE_PERSONAL_BUILD === 'true';


/**
 * Versão pessoal: cartão e contas compartilhadas ficam fora dos totais do mês
 * (projeção, "pago" e "falta pagar"). A versão oficial soma tudo, como sempre.
 */
export function countsInMonthTotals(exp: { tipo?: string; responsavel?: string }): boolean {
  if (!PERSONAL_BUILD) return true;
  return exp.tipo !== 'cartao' && exp.responsavel !== 'Compartilhado';
}
