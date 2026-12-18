import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  CheckSquare,
  GraduationCap,
  Plane,
  Wallet,
} from 'lucide-react';
import { useApp } from '../app/AppContext';
import { DEFAULT_ENABLED_MODULES } from '../database/db';
import { saveUserPreferences } from '../database/repositories';
import type { EnabledModulesConfig } from '../database/types';
import {
  getAuthenticatedProfileFirstName,
  pushEncryptedSyncNow,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
  syncWithCloudNow,
} from '../services/cloudSync';
import { isSupabaseConfigured } from '../services/supabaseClient';
import { MeridianLogo } from './MeridianLogo';

const MODULE_OPTIONS: Array<{
  key: keyof EnabledModulesConfig;
  label: string;
  desc: string;
  icon: typeof Wallet;
}> = [
  { key: 'lembretes', label: 'Lembretes', desc: 'Listas, tarefas rápidas e alertas', icon: CheckSquare },
  { key: 'agenda', label: 'Agenda', desc: 'Compromissos, datas e visão mensal', icon: Calendar },
  { key: 'financas', label: 'Finanças', desc: 'Saldo, receitas, contas e cartão', icon: Wallet },
  {
    key: 'faculdade',
    label: 'Estudos / Faculdade',
    desc: 'Disciplinas, provas e calendário acadêmico',
    icon: GraduationCap,
  },
  { key: 'viagem', label: 'Viagem', desc: 'Roteiros dia a dia, mala e reservas', icon: Plane },
];

export function OnboardingFlow() {
  const { data, cloudMeta, refreshCloudMeta, refreshData, showToast } = useApp();

  const [step, setStep] = useState<1 | 2 | 3>(cloudMeta.connected ? 2 : 1);
  const [checkingCloud, setCheckingCloud] = useState(false);

  // Etapa 1: Auth
  const [showEmailAuth, setShowEmailAuth] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  // Etapa 2: Nome
  const [name, setName] = useState(data.userPreferences.userName || '');

  // Etapa 3: Módulos
  const [modules, setModules] = useState<EnabledModulesConfig>({
    ...DEFAULT_ENABLED_MODULES,
    ...(data.userPreferences.enabledModules || {}),
  });
  const [saving, setSaving] = useState(false);

  const syncedAfterLoginRef = useRef(false);

  // Assim que logar na Etapa 1, busca o estado na nuvem primeiro:
  // se já houver onboardingCompleted: true na nuvem, restaura e entra direto no app.
  useEffect(() => {
    if (!cloudMeta.connected || syncedAfterLoginRef.current) return;
    syncedAfterLoginRef.current = true;

    let cancelled = false;
    const hydrateFromCloud = async () => {
      setCheckingCloud(true);
      try {
        await syncWithCloudNow();
        await refreshData({ skipCloudPush: true });
      } catch {
        // segue fluxo local se nuvem estiver vazia ou offline
      }
      if (cancelled) return;
      const firstName = await getAuthenticatedProfileFirstName();
      if (!cancelled && firstName) {
        setName((prev) => prev.trim() || firstName);
      }
      if (!cancelled) {
        setStep(2);
        setCheckingCloud(false);
      }
    };
    void hydrateFromCloud();
    return () => {
      cancelled = true;
    };
  }, [cloudMeta.connected, refreshData]);

  const handleGoogle = async () => {
    setAuthError('');
    setAuthLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erro ao continuar com Google.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      if (authMode === 'login') {
        await signInWithEmail(email, password);
        refreshCloudMeta();
      } else {
        const res = await signUpWithEmail(email, password);
        if (res.needsConfirmation) {
          showToast('Conta criada! Confirme o link no seu e-mail e entre novamente.', 'info');
        } else {
          refreshCloudMeta();
        }
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erro ao autenticar.');
    } finally {
      setAuthLoading(false);
    }
  };

  const toggleModule = (key: keyof EnabledModulesConfig) => {
    setModules((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const activeCount = Object.values(modules).filter(Boolean).length;

  const handleFinish = async () => {
    if (activeCount === 0 || saving) return;
    setSaving(true);
    try {
      await saveUserPreferences({
        ...data.userPreferences,
        userName: name.trim(),
        enabledModules: modules,
        onboardingCompleted: true,
      });
      await refreshData({ skipCloudPush: true });
      try {
        await pushEncryptedSyncNow();
      } catch {
        // se estiver offline, sincroniza depois automaticamente
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100dvh',
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'calc(24px + env(safe-area-inset-top, 0px)) 18px calc(24px + env(safe-area-inset-bottom, 0px))',
        backgroundColor: 'var(--bg-canvas)',
        boxSizing: 'border-box',
      }}
    >
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: 440,
          padding: 24,
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
        }}
      >
        {/* Topo discreto com logo + indicador 1/3, 2/3, 3/3 */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <MeridianLogo size={34} />
          <span className="badge">{step}/3</span>
        </div>

        {/* ETAPA 1: CONTA NA NUVEM */}
        {step === 1 && (
          <div className="form-grid">
            <div>
              <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 600 }}>
                Bem-vindo à Meridian
              </h1>
              <p style={{ margin: '6px 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                Entre com sua conta para salvar e sincronizar seus dados na nuvem com segurança.
              </p>
            </div>

            {checkingCloud ? (
              <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', padding: '12px 0' }}>
                Verificando sua conta na nuvem...
              </div>
            ) : (
              <>
                {authError && <div className="form-error">{authError}</div>}

                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ width: '100%', minHeight: 46 }}
                  disabled={authLoading || !isSupabaseConfigured}
                  onClick={() => void handleGoogle()}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                    />
                  </svg>
                  <span>{authLoading ? 'Conectando...' : 'Continuar com Google'}</span>
                </button>

                <div style={{ textAlign: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ minHeight: 32, fontSize: '0.8rem' }}
                    onClick={() => setShowEmailAuth((v) => !v)}
                  >
                    {showEmailAuth ? 'Ocultar e-mail e senha' : 'Usar e-mail e senha'}
                  </button>
                </div>

                {showEmailAuth && (
                  <form className="form-grid" onSubmit={(e) => void handleEmailSubmit(e)}>
                    <div className="fin-segment">
                      <button
                        type="button"
                        className={`fin-segment-btn ${authMode === 'login' ? 'active' : ''}`}
                        onClick={() => setAuthMode('login')}
                      >
                        Entrar
                      </button>
                      <button
                        type="button"
                        className={`fin-segment-btn ${authMode === 'signup' ? 'active' : ''}`}
                        onClick={() => setAuthMode('signup')}
                      >
                        Criar conta
                      </button>
                    </div>

                    <label className="field">
                      <span className="field-label">E-mail</span>
                      <input
                        type="email"
                        className="input"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="voce@email.com"
                        required
                      />
                    </label>

                    <label className="field">
                      <span className="field-label">Senha</span>
                      <input
                        type="password"
                        className="input"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Mínimo 6 caracteres"
                        minLength={6}
                        required
                      />
                    </label>

                    <button
                      type="submit"
                      className="btn btn-secondary"
                      disabled={authLoading || !isSupabaseConfigured}
                    >
                      {authMode === 'login' ? 'Entrar' : 'Criar conta'}
                    </button>
                  </form>
                )}
              </>
            )}
          </div>
        )}

        {/* ETAPA 2: COMO PREFERE SER CHAMADO */}
        {step === 2 && (
          <form
            className="form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) setStep(3);
            }}
          >
            <div>
              <h1 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 600 }}>
                Como prefere ser chamado?
              </h1>
              <p style={{ margin: '6px 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                Usaremos esse nome na saudação inicial da sua Meridian.
              </p>
            </div>

            <label className="field">
              <span className="field-label">Seu nome</span>
              <input
                type="text"
                className="input"
                autoFocus
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Digite seu nome"
                required
              />
            </label>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%', minHeight: 44 }}
              disabled={!name.trim()}
            >
              Continuar
            </button>
          </form>
        )}

        {/* ETAPA 3: ESCOLHA SUAS FUNCIONALIDADES */}
        {step === 3 && (
          <div className="form-grid">
            <div>
              <h1 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 600 }}>
                Escolha suas funcionalidades
              </h1>
              <p style={{ margin: '6px 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                Selecione o que deseja exibir na tela e na barra inicial.
              </p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {MODULE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = modules[opt.key];
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => toggleModule(opt.key)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: '12px 14px',
                      borderRadius: 'var(--radius-sm)',
                      border: `1px solid ${active ? 'var(--accent-bronze)' : 'var(--border-subtle)'}`,
                      backgroundColor: 'var(--bg-elevated)',
                      color: 'var(--text-primary)',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      <Icon
                        size={17}
                        color={active ? 'var(--accent-bronze)' : 'var(--text-muted)'}
                        style={{ flexShrink: 0 }}
                      />
                      <div>
                        <div style={{ fontSize: '0.88rem', fontWeight: 600 }}>{opt.label}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                          {opt.desc}
                        </div>
                      </div>
                    </div>
                    <span
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: 6,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        border: `1px solid ${active ? 'var(--accent-bronze)' : 'var(--border-subtle)'}`,
                        backgroundColor: active ? 'var(--accent-bronze)' : 'transparent',
                        color: '#fff',
                      }}
                    >
                      {active && <Check size={13} />}
                    </span>
                  </button>
                );
              })}
            </div>

            <p style={{ margin: 0, fontSize: '0.76rem', color: 'var(--text-muted)', textAlign: 'center' }}>
              Você pode ativar ou desativar qualquer módulo depois em Configurações.
            </p>

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setStep(2)}
                disabled={saving}
              >
                Voltar
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1, minHeight: 44 }}
                disabled={activeCount === 0 || saving}
                onClick={() => void handleFinish()}
              >
                {saving ? 'Preparando...' : 'Começar'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
