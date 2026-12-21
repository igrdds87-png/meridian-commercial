import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { AudioLines, Loader2, Mic, RotateCcw, Send, X } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../app/AppContext';
import { resetNaturalContext } from '../services/engine/naturalEngine';
import { askMeridianAssistant } from '../services/meridianAiService';
function renderInlineMarkdown(line: string) { return line.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g).map((tok, i) => tok.startsWith('**') ? <strong key={i}>{tok.slice(2, -2)}</strong> : tok.startsWith('*') ? <em key={i}>{tok.slice(1, -1)}</em> : tok.startsWith('`') ? <code key={i}>{tok.slice(1, -1)}</code> : <Fragment key={i}>{tok.replace(/\*\*/g, '')}</Fragment>); }
function renderFormattedReply(text: string) { return text.split('\n').map((line, i) => { const cleaned = line.trim().replace(/^#{1,6}\s+/, '').replace(/^[-*]\s+/, '• '); return cleaned ? <div key={i} style={{ marginBottom: 2 }}>{renderInlineMarkdown(cleaned)}</div> : <div key={i} style={{ height: 6 }} />; }); }
/* eslint-disable @typescript-eslint/no-explicit-any */
/** Garante o microfone uma única vez: se já está liberado não pede de novo; se foi bloqueado não insiste. */
async function ensureMicPermission(): Promise<boolean> {
  try {
    const perm = await (navigator as any).permissions?.query?.({ name: 'microphone' });
    if (perm?.state === 'granted') return true;
    if (perm?.state === 'denied') return false;
  } catch { /* sem Permissions API: segue para o pedido direto */ }
  try {
    if (!navigator.mediaDevices?.getUserMedia) return true;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
    await new Promise((r) => window.setTimeout(r, 150));
    return true;
  } catch { return false; }
}
export function MeridianAssistantBar() {
  const { refreshData, showToast, setThemePref } = useApp(); const location = useLocation(); const navigate = useNavigate();
  const [open, setOpen] = useState(false), [input, setInput] = useState(''), [thinking, setThinking] = useState(false), [replyText, setReplyText] = useState(''), [understoodText, setUnderstoodText] = useState(''), [externalUrl, setExternalUrl] = useState(''), [errorText, setErrorText] = useState('');
  const [undoInfo, setUndoInfo] = useState<{ summary: string; fn: () => Promise<void> } | null>(null); const undoTimerRef = useRef<number | null>(null); const inputRef = useRef<HTMLInputElement | null>(null);
  const handleSubmit = useCallback(async (promptText: string) => { const clean = promptText.trim(); if (!clean || thinking) return; setThinking(true); setErrorText(''); setReplyText(''); setExternalUrl(''); setUndoInfo(null); if (undoTimerRef.current != null) window.clearTimeout(undoTimerRef.current); try { const res = await askMeridianAssistant(clean); setInput(''); setUnderstoodText(res.understoodText || clean); setReplyText(res.reply); if (res.externalUrl && /^https:\/\//.test(res.externalUrl)) setExternalUrl(res.externalUrl); if (res.uiAction?.type === 'theme' && ['dark', 'light', 'system'].includes(res.uiAction.value || '')) setThemePref(res.uiAction.value as 'dark' | 'light' | 'system'); if (res.route) { navigate(res.route); setOpen(false); } if (res.actionSummary) await refreshData(); if (res.actionSummary && res.undo) { setUndoInfo({ summary: res.actionSummary, fn: res.undo }); undoTimerRef.current = window.setTimeout(() => setUndoInfo(null), 10000); } } catch { setErrorText('Não consegui concluir o pedido. Confira seus registros.'); } finally { setThinking(false); } }, [navigate, refreshData, thinking, setThemePref]);
  useEffect(() => { if (!open) resetNaturalContext(); }, [open]); useEffect(() => { const toggle = () => setOpen(v => { const next = !v; if (next) window.setTimeout(() => inputRef.current?.focus(), 60); return next; }); const key = (e: KeyboardEvent) => { if (e.altKey && e.key.toLowerCase() === 'm') { e.preventDefault(); toggle(); } else if (e.key === 'Escape' && open) setOpen(false); }; window.addEventListener('meridian:toggle-assistant', toggle); window.addEventListener('keydown', key); return () => { window.removeEventListener('meridian:toggle-assistant', toggle); window.removeEventListener('keydown', key); }; }, [open]); useEffect(() => { const p = new URLSearchParams(location.search); if (p.get('voice') === '1') navigate(location.pathname, { replace: true }); }, [location.pathname, location.search, navigate]);
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const recRef = useRef<any>(null); const [listening, setListening] = useState(false);
  const stopListening = useCallback(() => { try { recRef.current?.stop(); } catch { /* ignore */ } }, []);
  const startListening = useCallback(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { setErrorText('Este aparelho não tem reconhecimento de voz aqui. Digite o pedido.'); return; }
    const run = () => {
    try { recRef.current?.abort(); } catch { /* ignore */ }
    const rec = new SR(); rec.lang = 'pt-BR'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    let finalText = '';
    rec.onresult = (e: any) => { let t = ''; for (let i = 0; i < e.results.length; i++) { t += e.results[i][0].transcript; if (e.results[i].isFinal) finalText = t; } setInput(t); };
    rec.onerror = (e: any) => { setListening(false); if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setErrorText('Permita o microfone para falar com a Meridian.'); else if (e.error !== 'aborted' && e.error !== 'no-speech') setErrorText('Não consegui ouvir. Tente de novo ou digite.'); };
    rec.onend = () => { setListening(false); if (finalText.trim()) void handleSubmit(finalText); };
    recRef.current = rec; setErrorText(''); setReplyText(''); setListening(true);
    try { rec.start(); } catch { setListening(false); }
    };
    setErrorText('');
    void ensureMicPermission().then((ok) => { if (ok) run(); else setErrorText('O microfone está bloqueado. Libere nas permissões do app ou do navegador e tente de novo.'); });
  }, [handleSubmit]);
  useEffect(() => { const h = () => { setOpen(true); startListening(); }; window.addEventListener('meridian:voice-assistant', h); return () => window.removeEventListener('meridian:voice-assistant', h); }, [startListening]);
  useEffect(() => { if (!open) { try { recRef.current?.abort(); } catch { /* ignore */ } setListening(false); } }, [open]);
  /* eslint-enable @typescript-eslint/no-explicit-any */
  const handleUndo = async () => { if (!undoInfo) return; const fn = undoInfo.fn; setUndoInfo(null); try { await fn(); await refreshData(); showToast('Ação desfeita com sucesso.', 'info'); } catch { setErrorText('Não consegui desfazer. Confira os registros.'); } }; if (!open) return null;
  return <div className="meridian-ai-overlay" role="dialog" aria-label="Inteligência Meridian"><div className="meridian-ai-bar"><div className="meridian-ai-head"><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><AudioLines size={15} color="var(--accent-bronze)" /><span className="meridian-ai-title">Inteligência Meridian</span></div><button type="button" className="icon-btn" style={{ width: 28, height: 28 }} onClick={() => setOpen(false)} aria-label="Fechar assistente"><X size={15} /></button></div><form className="meridian-ai-form" onSubmit={e => { e.preventDefault(); void handleSubmit(input); }}><input ref={inputRef} type="text" className="meridian-ai-input" value={input} onChange={e => setInput(e.target.value)} placeholder={listening ? 'Ouvindo...' : "Pergunte sobre agenda, finanças, PDF acadêmico ou dê uma ordem..."} disabled={thinking} /><button type="button" className="meridian-ai-send-btn" onClick={() => (listening ? stopListening() : startListening())} aria-label={listening ? 'Parar de ouvir' : 'Falar'} aria-pressed={listening} style={listening ? { color: 'var(--accent-bronze)' } : undefined} disabled={thinking}><Mic size={14} /></button><button type="submit" className="meridian-ai-send-btn" disabled={thinking || !input.trim()} aria-label="Enviar">{thinking ? <Loader2 size={15} className="spin-icon" /> : <Send size={14} />}</button></form>{thinking && <small role="status">Consultando registros internos...</small>}{errorText && <div className="meridian-ai-error">{errorText}</div>}{replyText && <div className="meridian-ai-reply">{understoodText && <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: 4 }}>Entendido: “{understoodText}”</div>}<div>{renderFormattedReply(replyText)}</div>{externalUrl && <a className="btn btn-secondary" href={externalUrl} target="_blank" rel="noopener noreferrer">Abrir link solicitado</a>}{undoInfo && <div className="meridian-ai-undo-row"><span>{undoInfo.summary}</span><button type="button" className="btn btn-secondary" onClick={() => void handleUndo()}><RotateCcw size={13} /> Desfazer (10s)</button></div>}</div>}</div></div>;
}
