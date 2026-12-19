import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './AppContext';
import { MeridianIntroSplash } from '../components/MeridianIntroSplash';
import { OnboardingFlow } from '../components/OnboardingFlow';
import { WhatsNewModal } from '../components/WhatsNewModal';
import { AppShell } from '../layouts/AppShell';
import { AgendaPage } from '../modules/agenda/AgendaPage';
import { DashboardPage } from '../modules/dashboard/DashboardPage';
import { FacultyPage } from '../modules/faculty/FacultyPage';
import { FinancePage } from '../modules/finance/FinancePage';
import { RemindersPage } from '../modules/reminders/RemindersPage';
import { SettingsPage } from '../modules/settings/SettingsPage';
import { TravelPage } from '../modules/travel/TravelPage';

function AppRoutes() {
  const { data, ready, cloudMeta, introEnabled, introActive, introRunId, finishIntro, isLocked } = useApp();
  const showIntro = introActive;
  const mods = data.userPreferences.enabledModules;
  const financasEnabled = mods?.financas !== false;
  const lembretesEnabled = mods?.lembretes !== false;
  const agendaEnabled = mods?.agenda !== false;
  const faculdadeEnabled = Boolean(mods?.faculdade);
  const viagemEnabled = Boolean(mods?.viagem);

  const hasExistingData =
    data.reminders.length > 0 ||
    data.calendarEvents.length > 0 ||
    data.finance.expenses.length > 0 ||
    (data.finance.incomes?.length || 0) > 0 ||
    (data.finance.dailyExpenses?.length || 0) > 0 ||
    (data.trips?.length || 0) > 0;
  const onboardingCompleted =
    data.userPreferences.onboardingCompleted === true ||
    (cloudMeta.connected && hasExistingData);

  return (
    <>
      {(introEnabled || introActive) && (
        <MeridianIntroSplash active={showIntro} runId={introRunId} onFinish={finishIntro} />
      )}

      {!ready ? (
        <div
          style={{
            minHeight: '100dvh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'var(--bg-canvas)',
            color: 'var(--text-secondary)',
            fontSize: '0.88rem',
          }}
        >
          Carregando Meridian...
        </div>
      ) : !onboardingCompleted ? (
        <OnboardingFlow />
      ) : (
        <AppShell>
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/financeiro" element={financasEnabled ? <FinancePage /> : <Navigate to="/" replace />} />
            <Route path="/faculdade" element={faculdadeEnabled ? <FacultyPage /> : <Navigate to="/" replace />} />
            <Route path="/lembretes" element={lembretesEnabled ? <RemindersPage /> : <Navigate to="/" replace />} />
            <Route path="/agenda" element={agendaEnabled ? <AgendaPage /> : <Navigate to="/" replace />} />
            <Route path="/viagem" element={viagemEnabled ? <TravelPage /> : <Navigate to="/" replace />} />
            <Route path="/configuracoes" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AppShell>
      )}

      {ready && onboardingCompleted && <WhatsNewModal blocked={introActive || isLocked} />}
    </>
  );
}

export function App() {
  return (
    <HashRouter>
      <AppProvider>
        <AppRoutes />
      </AppProvider>
    </HashRouter>
  );
}
