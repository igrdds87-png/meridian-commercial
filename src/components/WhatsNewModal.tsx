import { useEffect, useState } from 'react';
import { MeridianEmblem } from './MeridianLogo';

/**
 * Aviso de novidades: aparece uma única vez por aparelho para cada versão.
 * Para uma próxima novidade, basta trocar WHATS_NEW_ID (e o texto abaixo).
 */
const WHATS_NEW_ID = 'meridian_whatsnew_2_3_0';

function alreadySeen(): boolean {
  try {
    return localStorage.getItem(WHATS_NEW_ID) === '1';
  } catch {
    return true; // sem armazenamento: melhor não mostrar a cada abertura
  }
}

function markSeen() {
  try {
    localStorage.setItem(WHATS_NEW_ID, '1');
  } catch {
    // ignore
  }
}

const CSS = `
.wn-root{position:fixed;inset:0;z-index:150;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(14,15,18,.58);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);animation:wn-fade .5s ease both}
.wn-card{position:relative;overflow:hidden;width:min(420px,100%);max-height:calc(100dvh - 40px);overflow-y:auto;background:var(--bg-surface);border:1px solid var(--border-strong);border-radius:22px;padding:34px 26px 24px;text-align:center;color:var(--text-primary);font-family:var(--font-sans);animation:wn-rise .7s cubic-bezier(.2,.8,.2,1) both}
.wn-glow{position:absolute;left:50%;top:-90px;width:320px;height:320px;margin-left:-160px;border-radius:50%;background:radial-gradient(circle,rgba(179,146,93,.34) 0%,rgba(179,146,93,.10) 45%,rgba(179,146,93,0) 70%);animation:wn-breathe 5s ease-in-out infinite;pointer-events:none}
.wn-emblem{position:relative;width:88px;height:88px;margin:0 auto 18px;display:flex;align-items:center;justify-content:center}
.wn-ring{position:absolute;inset:0;border-radius:50%;border:1px solid var(--accent-bronze);opacity:0;animation:wn-ring 3.2s ease-out infinite}
.wn-ring.b{animation-delay:1.6s}
.wn-title{position:relative;margin:0 0 8px;font-family:var(--font-serif);font-size:1.55rem;line-height:1.2;font-weight:500;letter-spacing:-.01em}
.wn-sub{position:relative;margin:0 auto 20px;max-width:32ch;font-size:.92rem;line-height:1.5;color:var(--text-secondary)}
.wn-list{position:relative;margin:0 0 18px;padding:0;list-style:none;text-align:left;display:grid;gap:10px}
.wn-item{display:flex;gap:12px;align-items:flex-start;padding:12px 14px;border-radius:14px;background:var(--bg-elevated);animation:wn-rise .6s cubic-bezier(.2,.8,.2,1) both}
.wn-item:nth-child(1){animation-delay:.25s}.wn-item:nth-child(2){animation-delay:.38s}
.wn-dot{flex:none;width:8px;height:8px;margin-top:7px;border-radius:50%;background:var(--accent-bronze)}
.wn-item b{display:block;font-size:.92rem;font-weight:600;margin-bottom:2px}
.wn-item span{font-size:.85rem;line-height:1.45;color:var(--text-secondary)}
.wn-beta{position:relative;margin:0 0 20px;padding:11px 14px;border-radius:12px;border:1px solid var(--status-warning-border);background:var(--status-warning-bg);color:var(--status-warning);font-size:.82rem;line-height:1.45;text-align:left;animation:wn-rise .6s .5s cubic-bezier(.2,.8,.2,1) both}
.wn-btn{position:relative;width:100%;min-height:48px;border:0;border-radius:14px;background:var(--btn-primary-bg);color:var(--btn-primary-text);font:600 .95rem var(--font-sans);cursor:pointer}
.wn-btn:hover{background:var(--btn-primary-hover)}
.wn-btn:focus-visible{outline:2px solid var(--accent-bronze);outline-offset:3px}
.wn-out{animation:wn-fade .35s ease reverse both}
@keyframes wn-fade{from{opacity:0}to{opacity:1}}
@keyframes wn-rise{from{opacity:0;transform:translateY(16px) scale(.98)}to{opacity:1;transform:none}}
@keyframes wn-breathe{0%,100%{transform:scale(1);opacity:.85}50%{transform:scale(1.12);opacity:1}}
@keyframes wn-ring{0%{transform:scale(.7);opacity:.55}100%{transform:scale(1.55);opacity:0}}
@media (prefers-reduced-motion:reduce){.wn-root,.wn-card,.wn-glow,.wn-ring,.wn-item,.wn-beta{animation:none!important}.wn-ring{opacity:0}}
`;

export function WhatsNewModal({ blocked }: { blocked: boolean }) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (!blocked && !alreadySeen()) setOpen(true);
  }, [blocked]);

  if (!open) return null;

  const close = () => {
    markSeen();
    setClosing(true);
    window.setTimeout(() => setOpen(false), 350);
  };

  return (
    <div className={closing ? 'wn-root wn-out' : 'wn-root'} role="dialog" aria-modal="true" aria-labelledby="wn-title">
      <style>{CSS}</style>
      <div className="wn-card">
        <div className="wn-glow" />
        <div className="wn-emblem">
          <span className="wn-ring" />
          <span className="wn-ring b" />
          <MeridianEmblem size={64} />
        </div>
        <h2 id="wn-title" className="wn-title">
          A Meridian ficou mais esperta
        </h2>
        <p className="wn-sub">Chegou uma atualização para deixar o dia a dia mais fácil.</p>

        <ul className="wn-list">
          <li className="wn-item">
            <i className="wn-dot" />
            <div>
              <b>Fale do seu jeito</b>
              <span>
                Escreva ou fale um pedido do jeito que vier, como “me lembra de ligar pro João sexta às 10”, e a Meridian
                entende.
              </span>
            </div>
          </li>
          <li className="wn-item">
            <i className="wn-dot" />
            <div>
              <b>Mais segurança no que ela faz</b>
              <span>Ela confere datas e valores antes de salvar, e você pode desfazer logo depois.</span>
            </div>
          </li>
        </ul>

        <p className="wn-beta">
          <strong>Em fase de teste.</strong> Essa novidade ainda está sendo ajustada, então às vezes ela pode não entender
          um pedido. Se isso acontecer, é só tentar escrever de outra forma.
        </p>

        <button type="button" className="wn-btn" onClick={close} autoFocus>
          Entendi
        </button>
      </div>
    </div>
  );
}
