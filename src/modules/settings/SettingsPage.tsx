import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  Bell,
  Cloud,
  CloudOff,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Link2,
  Lock,
  Monitor,
  Moon,
  Play,
  Plus,
  RefreshCw,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { BackButton } from '../../components/BackButton';
import { Dialog } from '../../components/Dialog';
import {
  applyImportedBackup,
  exportEncryptedMeridianBackup,
  exportStandardJsonBackup,
  importLegacyFinanceJsonFile,
  parseBackupFile,
  type ParsedBackupPreview,
} from '../../database/backupService';
import {
  deleteAppLink,
  saveAllAppLinks,
  saveAppLink,
  saveNotificationSettings,
  saveUserPreferences,
} from '../../database/repositories';
import type { AppLink } from '../../database/types';
import {
  isPlatformBiometricAvailable,
  registerDeviceBiometric,
} from '../../services/biometricService';
import {
  disconnectCloudSync,
  migrateLegacyFinanceFromCloud,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../../services/cloudSync';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import {
  getWebPushStatus,
  subscribeWebPush,
  type WebPushStatus,
} from '../../services/webPushService';
import { generateSaltHex, hashPinWithSalt } from '../../services/cryptoService';
import {
  dispatchLocalNotification,
  getNotificationPermission,
  isNotificationApiSupported,
  requestNotificationPermissionManual,
} from '../../services/notificationService';
import { validateHttpsUrl } from '../../services/urlValidation';

export function SettingsPage() {
  const {
    data,
    refreshData,
    showToast,
    cloudMeta,
    cloudStatus,
    cloudError: contextCloudError,
    refreshCloudMeta,
    syncCloudNow,
    introEnabled,
    setIntroEnabled,
    replayIntro,
    themePref,
    setThemePref,
  } = useApp();
  const navigate = useNavigate();

  // Conta na Nuvem (Supabase: Google + E-mail/Senha)
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [showEmailAuth, setShowEmailAuth] = useState(false);
  const [cloudConnecting, setCloudConnecting] = useState(false);
  const [cloudError, setCloudError] = useState('');

  // Links Principais
  const [userName, setUserName] = useState(data.userPreferences.userName || '');
  const [greetingMode, setGreetingMode] = useState<'auto' | 'male' | 'female'>(
    data.userPreferences.greetingMode || 'auto'
  );
  const [assistantUrl, setAssistantUrl] = useState(data.userPreferences.assistantUrl);
  const [portalUrl, setPortalUrl] = useState(data.userPreferences.academicPortalUrl);
  const [urlsError, setUrlsError] = useState('');

  // Atalhos Acesso Rápido
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [editingLink, setEditingLink] = useState<AppLink | null>(null);
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState('');

  // PIN & Biometria WebAuthn
  const [_biometricSupported, setBiometricSupported] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinValue, setPinValue] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinTimeout, setPinTimeout] = useState<number>(
    typeof data.userPreferences.pinConfig.inactivityMinutes === 'number'
      ? data.userPreferences.pinConfig.inactivityMinutes
      : 10
  );
  const [pinError, setPinError] = useState('');

  // Backup Criptografado (.meridian)
  const [exportPassOpen, setExportPassOpen] = useState(false);
  const [exportPassword, setExportPassword] = useState('');
  const [exportPasswordConfirm, setExportPasswordConfirm] = useState('');
  const [exportError, setExportError] = useState('');

  // Importação Segura
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const legacyFinanceFileRef = useRef<HTMLInputElement | null>(null);
  const [_legacyImportMode, _setLegacyImportMode] = useState<'merge' | 'replace'>('replace');
  const [legacyGistToken, setLegacyGistToken] = useState('');
  const [_legacyImporting, setLegacyImporting] = useState(false);
  const [_legacyError, setLegacyError] = useState('');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [importPassOpen, setImportPassOpen] = useState(false);
  const [importPassword, setImportPassword] = useState('');
  const [importError, setImportError] = useState('');
  const [importPreview, setImportPreview] = useState<ParsedBackupPreview | null>(null);

  // Notificações
  const [notifPerm, setNotifPerm] = useState(() => getNotificationPermission());
  const [webPushStatus, setWebPushStatus] = useState<WebPushStatus>('inactive');
  const [webPushLoading, setWebPushLoading] = useState(false);

  useEffect(() => {
    void getWebPushStatus(cloudMeta.connected).then(setWebPushStatus);
  }, [cloudMeta.connected]);

  const handleActivateWebPush = async () => {
    setWebPushLoading(true);
    try {
      const res = await subscribeWebPush();
      setWebPushStatus(res.status);
      showToast(res.message, res.ok ? 'success' : 'warning');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao ativar notificações Web Push.', 'danger');
    } finally {
      setWebPushLoading(false);
    }
  };

  useEffect(() => {
    void isPlatformBiometricAvailable().then(setBiometricSupported);
  }, []);

  useEffect(() => {
    setUserName(data.userPreferences.userName || '');
    setGreetingMode(data.userPreferences.greetingMode || 'auto');
    setAssistantUrl(data.userPreferences.assistantUrl);
    setPortalUrl(data.userPreferences.academicPortalUrl);
    setPinTimeout(
      typeof data.userPreferences.pinConfig.inactivityMinutes === 'number'
        ? data.userPreferences.pinConfig.inactivityMinutes
        : 10
    );
  }, [
    data.userPreferences.userName,
    data.userPreferences.greetingMode,
    data.userPreferences.assistantUrl,
    data.userPreferences.academicPortalUrl,
    data.userPreferences.pinConfig.inactivityMinutes,
  ]);

  /* ==================== CONTA NA NUVEM (SUPABASE) ==================== */
  const handleGoogleLogin = async () => {
    setCloudError('');
    setCloudConnecting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Erro ao entrar com Google.');
    } finally {
      setCloudConnecting(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setCloudError('');
    setCloudConnecting(true);
    try {
      if (authMode === 'login') {
        await signInWithEmail(authEmail, authPassword);
        setAuthPassword('');
        refreshCloudMeta();
        await syncCloudNow(true);
        showToast('Conta conectada e sincronizada.', 'success');
      } else {
        const res = await signUpWithEmail(authEmail, authPassword);
        setAuthPassword('');
        if (res.needsConfirmation) {
          showToast('Conta criada! Confirme o link enviado ao seu e-mail para entrar.', 'info');
        } else {
          refreshCloudMeta();
          await syncCloudNow(true);
          showToast('Conta criada e sincronizada.', 'success');
        }
      }
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Erro na autenticação.');
    } finally {
      setCloudConnecting(false);
    }
  };

  const handleDisconnectCloud = async () => {
    await disconnectCloudSync();
    refreshCloudMeta();
    showToast('Sessão encerrada neste aparelho.', 'info');
  };

  const handleToggleOptionalModule = async (
    mod: 'lembretes' | 'agenda' | 'financas' | 'faculdade' | 'viagem',
    enabled: boolean
  ) => {
    const cur = data.userPreferences.enabledModules;
    const next = {
      lembretes: cur?.lembretes !== false,
      agenda: cur?.agenda !== false,
      financas: cur?.financas !== false,
      faculdade: Boolean(cur?.faculdade),
      viagem: Boolean(cur?.viagem),
      [mod]: enabled,
    };
    const activeCount = Object.values(next).filter(Boolean).length;
    if (activeCount === 0) {
      showToast('Mantenha pelo menos 1 módulo ativo.', 'warning');
      return;
    }
    await saveUserPreferences({
      ...data.userPreferences,
      enabledModules: next,
    });
    await refreshData();
    const labels: Record<typeof mod, string> = {
      lembretes: 'Lembretes',
      agenda: 'Agenda',
      financas: 'Finanças',
      faculdade: 'Estudos / Faculdade',
      viagem: 'Viagem',
    };
    showToast(
      enabled ? `Módulo ${labels[mod]} ativado.` : `Módulo ${labels[mod]} desativado.`,
      'info'
    );
  };

  const handleSaveUserName = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveUserPreferences({
      ...data.userPreferences,
      userName: userName.trim(),
      greetingMode,
    });
    await refreshData();
    showToast('Perfil atualizado.', 'success');
  };

  /* ==================== LINKS PRINCIPAIS ==================== */
  const handleSaveMainUrls = async (e: React.FormEvent) => {
    e.preventDefault();
    setUrlsError('');
    const aCheck = validateHttpsUrl(assistantUrl, true);
    if (!aCheck.valid) {
      setUrlsError(`Assistente: ${aCheck.error}`);
      return;
    }
    const pCheck = validateHttpsUrl(portalUrl, true);
    if (!pCheck.valid) {
      setUrlsError(`Portal Acadêmico: ${pCheck.error}`);
      return;
    }

    await saveUserPreferences({
      ...data.userPreferences,
      assistantUrl: aCheck.normalized,
      academicPortalUrl: pCheck.normalized,
    });
    await refreshData();
    showToast('Endereços externos salvos.', 'success');
  };

  /* ==================== ATALHOS ==================== */
  const openNewLink = () => {
    setEditingLink(null);
    setLinkLabel('');
    setLinkUrl('');
    setLinkError('');
    setLinkModalOpen(true);
  };

  const openEditLink = (link: AppLink) => {
    setEditingLink(link);
    setLinkLabel(link.label);
    setLinkUrl(link.url);
    setLinkError('');
    setLinkModalOpen(true);
  };

  const handleSaveLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setLinkError('');
    if (!linkLabel.trim()) {
      setLinkError('Informe o nome do atalho.');
      return;
    }
    const check = validateHttpsUrl(linkUrl, Boolean(editingLink?.isSystem));
    if (!check.valid) {
      setLinkError(check.error || 'URL inválida.');
      return;
    }

    await saveAppLink({
      id: editingLink?.id,
      label: linkLabel.trim(),
      url: check.normalized,
      order: editingLink ? editingLink.order : data.appLinks.length,
      visible: editingLink ? editingLink.visible : true,
      isSystem: editingLink?.isSystem || false,
    });
    await refreshData();
    setLinkModalOpen(false);
    showToast('Atalho atualizado.', 'success');
  };

  const moveLink = async (index: number, delta: -1 | 1) => {
    const next = [...data.appLinks];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    await saveAllAppLinks(next);
    await refreshData();
  };

  const toggleLinkVisible = async (link: AppLink) => {
    await saveAppLink({ ...link, visible: !link.visible });
    await refreshData();
  };

  /* ==================== PIN & BIOMETRIA (BLOQUEIO 10 MIN) ==================== */
  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    const cleaned = pinValue.replace(/\D/g, '');
    if (cleaned.length < 4 || cleaned.length > 6) {
      setPinError('O PIN deve conter entre 4 e 6 dígitos numéricos.');
      return;
    }
    if (cleaned !== pinConfirm.replace(/\D/g, '')) {
      setPinError('Os dois campos de PIN não coincidem.');
      return;
    }
    const salt = generateSaltHex(16);
    const hash = await hashPinWithSalt(cleaned, salt);
    await saveUserPreferences({
      ...data.userPreferences,
      pinConfig: {
        ...data.userPreferences.pinConfig,
        enabled: true,
        salt,
        hash,
        inactivityMinutes: pinTimeout,
      },
    });
    await refreshData({ skipCloudPush: true });
    setPinValue('');
    setPinConfirm('');
    setPinModalOpen(false);
    showToast('Bloqueio por PIN local ativado.', 'success');
  };

  const _handleEnableBiometric = async () => {
    try {
      const credId = await registerDeviceBiometric();
      await saveUserPreferences({
        ...data.userPreferences,
        pinConfig: {
          ...data.userPreferences.pinConfig,
          enabled: true,
          biometricEnabled: true,
          biometricCredentialId: credId,
          inactivityMinutes: pinTimeout,
        },
      });
      await refreshData({ skipCloudPush: true });
      showToast('Biometria do dispositivo ativada para desbloqueio em 1 toque.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Não foi possível cadastrar biometria.', 'warning');
    }
  };

  const _handleDisableBiometric = async () => {
    const stillHasPin = Boolean(data.userPreferences.pinConfig.hash);
    await saveUserPreferences({
      ...data.userPreferences,
      pinConfig: {
        ...data.userPreferences.pinConfig,
        enabled: stillHasPin,
        biometricEnabled: false,
        biometricCredentialId: '',
      },
    });
    await refreshData({ skipCloudPush: true });
    showToast('Biometria desativada neste dispositivo.', 'info');
  };

  const _handleUpdatePinTimeout = async (minutes: number) => {
    setPinTimeout(minutes);
    await saveUserPreferences({
      ...data.userPreferences,
      pinConfig: {
        ...data.userPreferences.pinConfig,
        inactivityMinutes: minutes,
      },
    });
    await refreshData({ skipCloudPush: true });
    showToast('Tempo de bloqueio automático atualizado.', 'info');
  };

  const _handleDisableAllLock = async () => {
    await saveUserPreferences({
      ...data.userPreferences,
      pinConfig: {
        enabled: false,
        salt: '',
        hash: '',
        inactivityMinutes: 10,
        biometricEnabled: false,
        biometricCredentialId: '',
      },
    });
    await refreshData({ skipCloudPush: true });
    showToast('Bloqueio de tela desativado.', 'info');
  };

  /* ==================== BACKUP & IMPORTAÇÃO ==================== */
  const handleExportJson = async () => {
    const file = await exportStandardJsonBackup();
    showToast(`Backup padrão exportado: ${file}`, 'success');
  };

  const handleExportEncrypted = async (e: React.FormEvent) => {
    e.preventDefault();
    setExportError('');
    if (exportPassword.length < 4) {
      setExportError('Defina uma senha com pelo menos 4 caracteres.');
      return;
    }
    if (exportPassword !== exportPasswordConfirm) {
      setExportError('As senhas informadas não coincidem.');
      return;
    }
    try {
      const file = await exportEncryptedMeridianBackup(exportPassword);
      setExportPassword('');
      setExportPasswordConfirm('');
      setExportPassOpen(false);
      showToast(`Backup criptografado exportado: ${file}`, 'success');
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Erro ao criptografar backup.');
    }
  };

  const handleFileChosen = async (file: File | null) => {
    if (!file) return;
    setImportError('');
    setPendingFile(file);
    try {
      const preview = await parseBackupFile(file);
      setImportPreview(preview);
    } catch (err) {
      if (err instanceof Error && err.message === 'PASSWORD_REQUIRED') {
        setImportPassword('');
        setImportPassOpen(true);
      } else {
        showToast(err instanceof Error ? err.message : 'Arquivo inválido.', 'danger');
      }
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDecryptImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingFile) return;
    setImportError('');
    try {
      const preview = await parseBackupFile(pendingFile, importPassword);
      setImportPassOpen(false);
      setImportPassword('');
      setImportPreview(preview);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Erro ao descriptografar arquivo.');
    }
  };

  const handleApplyImport = async (mode: 'merge' | 'replace') => {
    if (!importPreview) return;
    try {
      await applyImportedBackup(importPreview.payload, mode, {
        downloadSafetyBackup: mode === 'replace',
      });
      await refreshData();
      setImportPreview(null);
      setPendingFile(null);
      showToast(
        mode === 'replace'
          ? 'Dados substituídos (backup automático de segurança baixado antes).'
          : 'Dados mesclados com sucesso.',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao importar dados.', 'danger');
    }
  };

  /* ==================== MIGRAÇÃO DO SISTEMA FINANCEIRO ANTIGO ==================== */
  const _handleImportLegacyFinanceFile = async (file: File | null) => {
    if (!file) return;
    setLegacyError('');
    setLegacyImporting(true);
    try {
      const res = await importLegacyFinanceJsonFile(file, _legacyImportMode);
      await refreshData();
      showToast(
        `${res.expensesCount} lançamentos importados para Finanças (${
          _legacyImportMode === 'replace' ? 'base financeira substituída' : 'mesclados'
        }).`,
        'success'
      );
    } catch (err) {
      setLegacyError(err instanceof Error ? err.message : 'Erro ao importar arquivo financeiro.');
    } finally {
      setLegacyImporting(false);
      if (legacyFinanceFileRef.current) legacyFinanceFileRef.current.value = '';
    }
  };

  const _handleImportLegacyFinanceConnected = async () => {
    setLegacyError('');
    setLegacyImporting(true);
    try {
      const res = await migrateLegacyFinanceFromCloud(undefined, 'merge');
      await refreshData();
      showToast(
        `Migração concluída: ${res.expensesCount} lançamentos e ${res.statusesCount} status importados para Finanças.`,
        'success'
      );
    } catch (err) {
      setLegacyError(err instanceof Error ? err.message : 'Erro ao importar do Gist antigo.');
    } finally {
      setLegacyImporting(false);
    }
  };

  const _handleImportLegacyFinanceGist = async (e: React.FormEvent) => {
    e.preventDefault();
    setLegacyError('');
    setLegacyImporting(true);
    try {
      const res = await migrateLegacyFinanceFromCloud(legacyGistToken, 'merge');
      setLegacyGistToken('');
      await refreshData();
      showToast(
        `Migração via Gist concluída: ${res.expensesCount} lançamentos importados para Finanças.`,
        'success'
      );
    } catch (err) {
      setLegacyError(err instanceof Error ? err.message : 'Erro ao importar do Gist antigo.');
    } finally {
      setLegacyImporting(false);
    }
  };

  /* ==================== NOTIFICAÇÕES ==================== */
  const handleToggleNotifications = async (enable: boolean) => {
    if (enable) {
      const perm = await requestNotificationPermissionManual();
      setNotifPerm(perm);
      if (perm !== 'granted') {
        showToast('Permissão de notificação não concedida pelo navegador.', 'warning');
        return;
      }
    }
    await saveNotificationSettings({
      ...data.notificationSettings,
      enabled: enable,
    });
    await refreshData();
    showToast(enable ? 'Notificações locais ativadas.' : 'Notificações locais desativadas.', 'info');
  };

  const pinCfg = data.userPreferences.pinConfig;
  const pinEnabled = Boolean(pinCfg.enabled && pinCfg.hash);
  const biometricEnabled = Boolean(pinCfg.enabled && pinCfg.biometricEnabled && pinCfg.biometricCredentialId);
  const _anyLockActive = pinEnabled || biometricEnabled;

  void [_biometricSupported, _legacyImportMode, _setLegacyImportMode, _legacyImporting, _legacyError, _handleEnableBiometric, _handleDisableBiometric, _handleUpdatePinTimeout, _handleDisableAllLock, _handleImportLegacyFinanceFile, _handleImportLegacyFinanceConnected, _handleImportLegacyFinanceGist, _anyLockActive];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div>
        <div className="back-nav-row">
          <BackButton label="Voltar" onClick={() => navigate('/')} />
        </div>
        <div className="module-header" style={{ marginBottom: 4 }}>
          <div>
            <h1 className="module-title">Configurações</h1>
            <p className="module-subtitle">
              Nuvem criptografada Zero-Knowledge, aparência, atalhos e backups
            </p>
          </div>
        </div>
      </div>

      {/* AVISO DISCRETO QUANDO A NUVEM AINDA NÃO ESTÁ CONFIGURADA */}
      {!cloudMeta.connected && (
        <section
          className="card"
          style={{
            padding: '14px 18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
            Seus dados estão salvos apenas neste aparelho. Conecte sua nuvem gratuita para sincronizar entre celular e computador.
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ minHeight: 36, fontSize: '0.8rem', padding: '0 12px' }}
            onClick={() =>
              document.getElementById('meridian-cloud-sync')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }
          >
            <Cloud size={14} color="var(--accent-bronze)" />
            <span>Configurar minha nuvem</span>
          </button>
        </section>
      )}

      {/* AVISO DISCRETO DE WEB PUSH (PWA / NAVEGADOR) QUANDO LOGADO E AINDA SEM PUSH ATIVO */}
      {cloudMeta.connected &&
        webPushStatus !== 'native_apk' &&
        webPushStatus !== 'active' &&
        webPushStatus !== 'unsupported' &&
        webPushStatus !== 'unconfigured' && (
          <section
            className="card"
            style={{
              padding: '14px 18px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              {webPushStatus === 'needs_install'
                ? 'No iPhone, toque em Compartilhar → "Adicionar à Tela de Início" e abra por lá para ativar notificações com o app fechado.'
                : 'Ative as notificações Web Push para receber lembretes mesmo com o app fechado.'}
            </div>
            {webPushStatus !== 'needs_install' && (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ minHeight: 36, fontSize: '0.8rem', padding: '0 12px' }}
                disabled={webPushLoading}
                onClick={() => void handleActivateWebPush()}
              >
                <Bell size={14} color="var(--accent-bronze)" />
                <span>{webPushLoading ? 'Ativando...' : 'Ativar notificações'}</span>
              </button>
            )}
          </section>
        )}

      {/* APARÊNCIA (TEMA: SISTEMA / CLARO / ESCURO) */}
      <section className="card" style={{ padding: 20 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 600 }}>Aparência</h2>
            <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Escolha entre automático do sistema, branco fosco ou obsidiana escuro
            </p>
          </div>

          <div className="tab-group" role="radiogroup" aria-label="Tema da interface">
            <button
              type="button"
              className={`tab-btn ${themePref === 'system' ? 'active' : ''}`}
              onClick={() => setThemePref('system')}
            >
              <Monitor size={14} />
              <span>Sistema</span>
            </button>
            <button
              type="button"
              className={`tab-btn ${themePref === 'light' ? 'active' : ''}`}
              onClick={() => setThemePref('light')}
            >
              <Sun size={14} />
              <span>Claro</span>
            </button>
            <button
              type="button"
              className={`tab-btn ${themePref === 'dark' ? 'active' : ''}`}
              onClick={() => setThemePref('dark')}
            >
              <Moon size={14} />
              <span>Escuro</span>
            </button>
          </div>
        </div>
      </section>

      {/* MÓDULOS & PERFIL */}
      <section className="card" style={{ padding: 20 }}>
        <h2 style={{ margin: '0 0 4px', fontSize: '0.96rem', fontWeight: 600 }}>Módulos ativos</h2>
        <p style={{ margin: '0 0 14px', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
          Escolha quais módulos aparecem na sua barra inicial (mínimo de 1 ativo)
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {webPushStatus !== 'native_apk' && webPushStatus !== 'unsupported' && (
            <div
              style={{
                padding: '12px 14px',
                borderRadius: 'var(--radius-sm)',
                backgroundColor: 'var(--bg-elevated)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <div style={{ fontSize: '0.88rem', fontWeight: 500 }}>
                  Web Push (app fechado · Android / iPhone PWA):{' '}
                  <strong>
                    {webPushStatus === 'active'
                      ? 'Ativas'
                      : webPushStatus === 'needs_install'
                        ? 'Precisa instalar na Tela de Início no iPhone'
                        : 'Desativadas'}
                  </strong>
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  {webPushStatus === 'needs_install'
                    ? 'Toque em Compartilhar → "Adicionar à Tela de Início" no Safari e abra o app instalado.'
                    : webPushStatus === 'needs_login'
                      ? 'Entre na sua conta na nuvem acima para ativar.'
                      : 'Dispara alertas no celular mesmo com o navegador fechado.'}
                </div>
              </div>
              {webPushStatus !== 'active' &&
                webPushStatus !== 'needs_install' &&
                webPushStatus !== 'needs_login' &&
                webPushStatus !== 'unconfigured' && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ minHeight: 36, fontSize: '0.8rem', padding: '0 12px' }}
                    disabled={webPushLoading}
                    onClick={() => void handleActivateWebPush()}
                  >
                    <Bell size={14} />
                    <span>{webPushLoading ? 'Ativando...' : 'Ativar notificações'}</span>
                  </button>
                )}
            </div>
          )}

          {(
            [
              { key: 'lembretes', title: 'Lembretes', desc: 'Listas, tarefas rápidas e alertas' },
              { key: 'agenda', title: 'Agenda', desc: 'Compromissos, datas e visão mensal' },
              { key: 'financas', title: 'Finanças', desc: 'Saldo, receitas, contas e cartão' },
              { key: 'faculdade', title: 'Estudos / Faculdade', desc: 'Disciplinas, provas, trabalhos e calendário acadêmico' },
              { key: 'viagem', title: 'Viagem', desc: 'Roteiros dia a dia, mala e reservas' },
            ] as const
          ).map((item) => {
            const cur = data.userPreferences.enabledModules;
            const checked =
              item.key === 'faculdade' || item.key === 'viagem'
                ? Boolean(cur?.[item.key])
                : cur?.[item.key] !== false;
            return (
              <label
                key={item.key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  cursor: 'pointer',
                }}
              >
                <div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 500 }}>{item.title}</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    {item.desc}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => void handleToggleOptionalModule(item.key, e.target.checked)}
                />
              </label>
            );
          })}

          <form
            className="form-grid"
            style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 14, marginTop: 4 }}
            onSubmit={(e) => void handleSaveUserName(e)}
          >
            <label className="field">
              <span className="field-label">Seu nome (opcional)</span>
              <input
                type="text"
                className="input"
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                placeholder="Como prefere ser chamado"
                maxLength={80}
              />
            </label>
            <label className="field">
              <span className="field-label">Tratamento na saudação</span>
              <select
                className="input"
                value={greetingMode}
                onChange={(e) => setGreetingMode(e.target.value as 'auto' | 'male' | 'female')}
              >
                <option value="auto">Automático (pelo nome)</option>
                <option value="male">Bem-vindo</option>
                <option value="female">Bem-vinda</option>
              </select>
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-secondary">
                Salvar perfil
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* 1. CONTA NA NUVEM (SUPABASE) */}
      <section id="meridian-cloud-sync" className="card" style={{ padding: 20 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            marginBottom: 14,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Cloud size={18} color="var(--accent-bronze)" />
            <h2 style={{ margin: 0, fontSize: '1rem' }}>Conta na Nuvem</h2>
          </div>
          <span className={`badge ${cloudMeta.connected ? 'badge-accent' : ''}`}>
            {cloudMeta.connected
              ? cloudStatus === 'syncing'
                ? 'Sincronizando...'
                : 'Conectado'
              : 'Somente local'}
          </span>
        </div>

        {cloudMeta.connected ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div
              style={{
                padding: 14,
                borderRadius: 'var(--radius-sm)',
                backgroundColor: 'var(--bg-elevated)',
                fontSize: '0.84rem',
                color: 'var(--text-secondary)',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div>
                E-mail conectado:{' '}
                <strong style={{ color: 'var(--text-primary)' }}>{cloudMeta.username}</strong>
              </div>
              <div>
                Última sincronização:{' '}
                <strong style={{ color: 'var(--text-primary)' }}>
                  {cloudMeta.lastSyncedAt
                    ? new Date(cloudMeta.lastSyncedAt).toLocaleString('pt-BR')
                    : 'Agora'}
                </strong>
              </div>
            </div>

            {contextCloudError && <div className="form-error">{contextCloudError}</div>}

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={cloudStatus === 'syncing'}
                onClick={() => void syncCloudNow(false)}
              >
                <RefreshCw size={15} className={cloudStatus === 'syncing' ? 'spin-icon' : undefined} />
                <span>{cloudStatus === 'syncing' ? 'Sincronizando...' : 'Sincronizar agora'}</span>
              </button>
              <button type="button" className="btn btn-danger" onClick={() => void handleDisconnectCloud()}>
                <CloudOff size={15} />
                <span>Sair</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="form-grid">
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              Entre com sua conta para sincronizar seus dados entre celular e computador com segurança.
            </p>

            {!isSupabaseConfigured && (
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Sincronização em nuvem aguardando configuração do servidor. O modo local e o backup em arquivo funcionam normalmente.
              </div>
            )}

            {cloudError && <div className="form-error">{cloudError}</div>}

            <button
              type="button"
              className="btn btn-primary"
              disabled={cloudConnecting || !isSupabaseConfigured}
              onClick={() => void handleGoogleLogin()}
            >
              <Cloud size={15} />
              <span>{cloudConnecting ? 'Conectando...' : 'Entrar com Google'}</span>
            </button>

            <div>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ padding: '0 4px', minHeight: 30, fontSize: '0.8rem' }}
                onClick={() => setShowEmailAuth((v) => !v)}
              >
                {showEmailAuth ? 'Ocultar login com e-mail' : 'Ou entrar com e-mail e senha'}
              </button>
            </div>

            {showEmailAuth && (
              <form className="form-grid" onSubmit={(e) => void handleEmailAuth(e)}>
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
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="voce@email.com"
                    required
                  />
                </label>

                <label className="field">
                  <span className="field-label">Senha</span>
                  <input
                    type="password"
                    className="input"
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    minLength={6}
                    required
                  />
                </label>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="submit"
                    className="btn btn-secondary"
                    disabled={cloudConnecting || !isSupabaseConfigured}
                  >
                    {authMode === 'login' ? 'Entrar' : 'Criar conta'}
                  </button>
                </div>
              </form>
            )}

            <div
              style={{
                borderTop: '1px solid var(--border-subtle)',
                paddingTop: 12,
                marginTop: 4,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                Prefere usar offline? Faça backup em arquivo:
              </span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ minHeight: 34, fontSize: '0.78rem', padding: '0 10px' }}
                  onClick={() => void handleExportJson()}
                >
                  <Download size={13} />
                  <span>Exportar JSON</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ minHeight: 34, fontSize: '0.78rem', padding: '0 10px' }}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={13} />
                  <span>Importar JSON</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 2B. ABERTURA CINEMATOGRÁFICA (5s · IMAX 70mm + WEB AUDIO API) */}
      <section className="card" style={{ padding: 20 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 4 }}>
              <Play size={16} color="var(--accent-bronze)" />
              <h2 style={{ margin: 0, fontSize: '1rem' }}>Abertura Cinematográfica (5s)</h2>
            </div>
            <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Vídeo oficial em tela cheia (<code>intro.mp4</code>) com áudio ativo ao desbloquear.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                fontSize: '0.82rem',
                color: 'var(--text-secondary)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={introEnabled}
                onChange={(e) => {
                  setIntroEnabled(e.target.checked);
                  showToast(
                    e.target.checked
                      ? 'Abertura cinematográfica ativada ao iniciar.'
                      : 'Abertura automática desativada.',
                    'info'
                  );
                }}
              />
              <span>Exibir ao abrir</span>
            </label>

            <button
              type="button"
              className="btn btn-primary"
              style={{ minHeight: 38, padding: '0 14px', fontSize: '0.82rem' }}
              onClick={replayIntro}
            >
              <Play size={14} />
              <span>Rever abertura (com som)</span>
            </button>
          </div>
        </div>
      </section>

      {/* 3. APLICATIVOS EXTERNOS & PORTAL ACADÊMICO */}
      <section className="card" style={{ padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <Link2 size={18} color="var(--accent-bronze)" />
          <h2 style={{ margin: 0, fontSize: '1rem' }}>Aplicativos Externos e Portal</h2>
        </div>

        <form className="form-grid" onSubmit={(e) => void handleSaveMainUrls(e)}>
          {urlsError && <div className="form-error">{urlsError}</div>}

          <label className="field">
            <span className="field-label">URL do Assistente (padrão: Gemini · somente https://)</span>
            <input
              type="url"
              className="input"
              value={assistantUrl}
              onChange={(e) => setAssistantUrl(e.target.value)}
              placeholder="https://gemini.google.com/"
            />
          </label>

          <label className="field">
            <span className="field-label">URL do Portal Acadêmico (somente https://)</span>
            <input
              type="url"
              className="input"
              value={portalUrl}
              onChange={(e) => setPortalUrl(e.target.value)}
              placeholder="https://portal.suafaculdade.edu.br/"
            />
          </label>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary">
              Salvar Endereços
            </button>
          </div>
        </form>
      </section>

      {/* 4. ATALHOS DE COMANDO RÁPIDO */}
      <section className="card" style={{ padding: 20 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 14,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Link2 size={18} color="var(--accent-bronze)" />
            <h2 style={{ margin: 0, fontSize: '1rem' }}>Atalhos de Comando Rápido</h2>
          </div>
          <button type="button" className="btn btn-secondary" onClick={openNewLink}>
            <Plus size={15} />
            <span>Adicionar Atalho</span>
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {data.appLinks.map((link, idx) => (
            <div
              key={link.id}
              className="card"
              style={{
                padding: '10px 12px',
                backgroundColor: 'var(--bg-elevated)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: '0.9rem' }}>{link.label}</strong>
                  {!link.visible && <span className="badge">Oculto</span>}
                </div>
                <div
                  style={{
                    fontSize: '0.78rem',
                    color: 'var(--text-muted)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {link.url || 'Aguardando endereço https://'}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Mover para cima"
                  disabled={idx === 0}
                  onClick={() => void moveLink(idx, -1)}
                >
                  <ArrowUp size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Mover para baixo"
                  disabled={idx === data.appLinks.length - 1}
                  onClick={() => void moveLink(idx, 1)}
                >
                  <ArrowDown size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={link.visible ? 'Ocultar atalho' : 'Exibir atalho'}
                  onClick={() => void toggleLinkVisible(link)}
                >
                  {link.visible ? <Eye size={15} /> : <EyeOff size={15} />}
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Editar ${link.label}`}
                  onClick={() => openEditLink(link)}
                >
                  <Edit3 size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remover ${link.label}`}
                  onClick={async () => {
                    await deleteAppLink(link.id);
                    await refreshData();
                    showToast('Atalho removido.', 'info');
                  }}
                >
                  <Trash2 size={15} color="var(--status-danger)" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 5. BACKUP LOCAL & TRANSFERÊNCIA POR ARQUIVO */}
      <section className="card" style={{ padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <Download size={18} color="var(--accent-bronze)" />
          <h2 style={{ margin: 0, fontSize: '1rem' }}>Backup Manual (.json / .meridian)</h2>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary" onClick={() => void handleExportJson()}>
            <Download size={15} />
            <span>Exportar Padrão (.json)</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setExportPassword('');
              setExportPasswordConfirm('');
              setExportError('');
              setExportPassOpen(true);
            }}
          >
            <Lock size={15} color="var(--accent-bronze)" />
            <span>Exportar Criptografado (.meridian)</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={15} />
            <span>Importar Backup</span>
          </button>

          <input
            ref={fileInputRef}
            id="meridian-backup-import"
            type="file"
            accept=".json,.meridian,application/json"
            style={{ display: 'none' }}
            onChange={(e) => void handleFileChosen(e.target.files?.[0] || null)}
          />
        </div>
      </section>

      {/* 6. NOTIFICAÇÕES LOCAIS (PC E CELULAR PWA) */}
      <section className="card" style={{ padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <Bell size={18} color="var(--accent-bronze)" />
          <h2 style={{ margin: 0, fontSize: '1rem' }}>Notificações Locais (Notification API + PWA)</h2>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {webPushStatus !== 'native_apk' && webPushStatus !== 'unsupported' && (
            <div
              style={{
                padding: '12px 14px',
                borderRadius: 'var(--radius-sm)',
                backgroundColor: 'var(--bg-elevated)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <div style={{ fontSize: '0.88rem', fontWeight: 500 }}>
                  Web Push (app fechado · Android / iPhone PWA):{' '}
                  <strong>
                    {webPushStatus === 'active'
                      ? 'Ativas'
                      : webPushStatus === 'needs_install'
                        ? 'Precisa instalar na Tela de Início no iPhone'
                        : 'Desativadas'}
                  </strong>
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  {webPushStatus === 'needs_install'
                    ? 'Toque em Compartilhar → "Adicionar à Tela de Início" no Safari e abra o app instalado.'
                    : webPushStatus === 'needs_login'
                      ? 'Entre na sua conta na nuvem acima para ativar.'
                      : 'Dispara alertas no celular mesmo com o navegador fechado.'}
                </div>
              </div>
              {webPushStatus !== 'active' &&
                webPushStatus !== 'needs_install' &&
                webPushStatus !== 'needs_login' &&
                webPushStatus !== 'unconfigured' && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ minHeight: 36, fontSize: '0.8rem', padding: '0 12px' }}
                    disabled={webPushLoading}
                    onClick={() => void handleActivateWebPush()}
                  >
                    <Bell size={14} />
                    <span>{webPushLoading ? 'Ativando...' : 'Ativar notificações'}</span>
                  </button>
                )}
            </div>
          )}

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              cursor: 'pointer',
            }}
          >
            <div>
              <div style={{ fontSize: '0.9rem', fontWeight: 500 }}>
                Ativar alertas locais (
                {notifPerm === 'unsupported' ? 'Não suportado' : `Permissão: ${notifPerm}`})
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Solicita permissão somente quando ativado manualmente.
              </div>
            </div>
            <input
              type="checkbox"
              disabled={!isNotificationApiSupported()}
              checked={data.notificationSettings.enabled}
              onChange={(e) => void handleToggleNotifications(e.target.checked)}
            />
          </label>

          {data.notificationSettings.enabled && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 6 }}>
              <div>
                <div className="field-label" style={{ marginBottom: 8 }}>
                  Quando disparar alertas
                </div>
                <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: '0.86rem' }}>
                  {(
                    [
                      ['alertAtTime', 'No horário agendado'],
                      ['alertOneHourBefore', '1 hora antes'],
                      ['alertOneDayBefore', '1 dia antes'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(data.notificationSettings[key])}
                        onChange={async (e) => {
                          await saveNotificationSettings({
                            ...data.notificationSettings,
                            [key]: e.target.checked,
                          });
                          await refreshData();
                        }}
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <div className="field-label" style={{ marginBottom: 8 }}>
                  Módulos monitorados
                </div>
                <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: '0.86rem' }}>
                  {(
                    [
                      ['notifyAgenda', 'Agenda'],
                      ['notifyReminders', 'Lembretes com horário'],
                      ['notifyAcademic', 'Prazos da Faculdade'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={data.notificationSettings[key]}
                        onChange={async (e) => {
                          await saveNotificationSettings({
                            ...data.notificationSettings,
                            [key]: e.target.checked,
                          });
                          await refreshData();
                        }}
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={async () => {
                    const ok = await dispatchLocalNotification(
                      `test-${Date.now()}`,
                      'Meridian — Teste de Notificação',
                      'Alertas locais ativos neste dispositivo (custo R$ 0,00).'
                    );
                    showToast(
                      ok
                        ? 'Notificação de teste disparada.'
                        : 'Não foi possível disparar a notificação. Verifique as permissões do navegador.',
                      ok ? 'success' : 'warning'
                    );
                  }}
                >
                  <Bell size={15} />
                  <span>Testar notificação agora</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Dialog: Atalho */}
      <Dialog
        open={linkModalOpen}
        title={editingLink ? 'Editar Atalho' : 'Novo Atalho'}
        onClose={() => setLinkModalOpen(false)}
      >
        <form className="form-grid" onSubmit={(e) => void handleSaveLink(e)}>
          {linkError && <div className="form-error">{linkError}</div>}
          <label className="field">
            <span className="field-label">Nome *</span>
            <input
              className="input"
              value={linkLabel}
              onChange={(e) => setLinkLabel(e.target.value)}
              placeholder="Ex.: Portal, Biblioteca, Notion"
              required
            />
          </label>
          <label className="field">
            <span className="field-label">Endereço (somente https://)</span>
            <input
              type="url"
              className="input"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://..."
            />
          </label>
          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setLinkModalOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary">
              Salvar Atalho
            </button>
          </div>
        </form>
      </Dialog>

      {/* Dialog: Configurar PIN Local */}
      <Dialog open={pinModalOpen} title="Configurar PIN Local" onClose={() => setPinModalOpen(false)}>
        <form className="form-grid" onSubmit={(e) => void handleSavePin(e)}>
          {pinError && <div className="form-error">{pinError}</div>}
          <label className="field">
            <span className="field-label">Novo PIN (4 a 6 dígitos)</span>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              className="input"
              value={pinValue}
              onChange={(e) => setPinValue(e.target.value.replace(/\D/g, ''))}
              placeholder="••••"
              required
            />
          </label>
          <label className="field">
            <span className="field-label">Confirmar PIN</span>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              className="input"
              value={pinConfirm}
              onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, ''))}
              placeholder="••••"
              required
            />
          </label>
          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setPinModalOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary">
              Ativar PIN
            </button>
          </div>
        </form>
      </Dialog>

      {/* Dialog: Senha para Exportação .meridian */}
      <Dialog
        open={exportPassOpen}
        title="Exportar Backup Criptografado (.meridian)"
        onClose={() => setExportPassOpen(false)}
      >
        <form className="form-grid" onSubmit={(e) => void handleExportEncrypted(e)}>
          {exportError && <div className="form-error">{exportError}</div>}
          <label className="field">
            <span className="field-label">Senha de proteção</span>
            <input
              type="password"
              className="input"
              value={exportPassword}
              onChange={(e) => setExportPassword(e.target.value)}
              required
            />
          </label>
          <label className="field">
            <span className="field-label">Confirmar senha</span>
            <input
              type="password"
              className="input"
              value={exportPasswordConfirm}
              onChange={(e) => setExportPasswordConfirm(e.target.value)}
              required
            />
          </label>
          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setExportPassOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary">
              Criptografar e Baixar
            </button>
          </div>
        </form>
      </Dialog>

      {/* Dialog: Descriptografar Importação .meridian */}
      <Dialog
        open={importPassOpen}
        title="Descriptografar Arquivo .meridian"
        onClose={() => setImportPassOpen(false)}
      >
        <form className="form-grid" onSubmit={(e) => void handleDecryptImport(e)}>
          {importError && <div className="form-error">{importError}</div>}
          <label className="field">
            <span className="field-label">Senha do backup</span>
            <input
              type="password"
              className="input"
              value={importPassword}
              onChange={(e) => setImportPassword(e.target.value)}
              required
              autoFocus
            />
          </label>
          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setImportPassOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary">
              Descriptografar
            </button>
          </div>
        </form>
      </Dialog>

      {/* Dialog: Pré-visualização de Importação */}
      <Dialog
        open={Boolean(importPreview)}
        title="Pré-visualização do Backup"
        onClose={() => {
          setImportPreview(null);
          setPendingFile(null);
        }}
      >
        {importPreview && (
          <div className="form-grid">
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-accent">
                {importPreview.encrypted ? 'Arquivo .meridian (AES-256-GCM)' : 'Arquivo .json padrão'}
              </span>
              <span className="badge badge-success">Esquema validado</span>
            </div>

            <div
              className="card"
              style={{
                padding: 14,
                backgroundColor: 'var(--bg-elevated)',
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 8,
                fontSize: '0.85rem',
              }}
            >
              <div>Lembretes: <strong>{importPreview.counts.reminders}</strong></div>
              <div>Compromissos: <strong>{importPreview.counts.calendarEvents}</strong></div>
              <div>Disciplinas: <strong>{importPreview.counts.academicSubjects}</strong></div>
              <div>Atividades: <strong>{importPreview.counts.academicActivities}</strong></div>
              <div>Despesas Finanças: <strong>{importPreview.counts.financeExpenses}</strong></div>
              <div>Atalhos: <strong>{importPreview.counts.appLinks}</strong></div>
            </div>

            <div className="form-actions" style={{ flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setImportPreview(null);
                  setPendingFile(null);
                }}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => void handleApplyImport('replace')}
              >
                Substituir Tudo
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleApplyImport('merge')}
              >
                Mesclar Dados
              </button>
            </div>
          </div>
        )}
      </Dialog>

      <div
        style={{
          textAlign: 'center',
          fontSize: '0.74rem',
          color: 'var(--text-muted)',
          padding: '8px 0 18px',
        }}
      >
        Versão v{__APP_VERSION__} · Build {__BUILD_TIME__}
      </div>
    </div>
  );
}
