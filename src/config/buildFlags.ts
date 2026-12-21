/**
 * Flags de compilação. A versão "pessoal" do Meridian é o mesmo código do app,
 * compilado com VITE_PERSONAL_BUILD=true. Recebe todas as atualizações; só muda
 * o que estiver atrás destas flags.
 */
export const PERSONAL_BUILD = import.meta.env.VITE_PERSONAL_BUILD === 'true';

/** Versão pessoal: lançamentos de cartão continuam no extrato, mas não entram no total de saídas. */
export const CARD_OUT_OF_EXTRATO_TOTAL = PERSONAL_BUILD;
