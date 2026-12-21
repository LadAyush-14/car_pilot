import { useEffect, useState } from 'react';
import { apiClient, getAuthToken, initApiBaseUrl, setAuthToken } from './api/client';
import { LayoutShell } from './components/LayoutShell';
import { PostgresSetupScreen } from './components/PostgresSetupScreen';
import { RoleGuard } from './components/RoleGuard';
import { AgentsPage } from './features/agents/AgentsPage';
import { LoginView } from './features/auth/LoginView';
import { ClosingPage } from './features/closing/ClosingPage';
import { CrmPage } from './features/crm/CrmPage';
import { DealerAdminPage } from './features/dealer-admin/DealerAdminPage';
import { OverviewPage } from './features/overview/OverviewPage';
import { ProfitLedgerPage } from './features/profit-ledger/ProfitLedgerPage';
import { PurchasePage } from './features/purchase/PurchasePage';
import { VehicleDetailModal } from './features/purchase/VehicleDetailModal';
import { RefurbishmentPage } from './features/refurbishment/RefurbishmentPage';
import { RtoInsurancePage } from './features/rto-insurance/RtoInsurancePage';
import { SalesReadyPage } from './features/sales-ready/SalesReadyPage';
import { VouchersPage } from './features/vouchers/VouchersPage';
import { useHealthCheck } from './hooks/useHealthCheck';
import { ActiveModule, AuthUser } from './types';

function defaultModuleForRole(role: AuthUser['role']): ActiveModule {
  return role === 'Admin' ? 'overview' : 'purchase';
}

export function App() {
  const [apiInitialized, setApiInitialized] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [activeModule, setActiveModule] = useState<ActiveModule>('overview');
  const [openPurchaseCreateKey, setOpenPurchaseCreateKey] = useState(0);
  const [inspectedVehicle, setInspectedVehicle] = useState<any>(null);

  useEffect(() => {
    initApiBaseUrl().finally(() => setApiInitialized(true));
  }, []);

  const healthQuery = useHealthCheck();
  const isDbConnected =
    apiInitialized &&
    healthQuery.isSuccess &&
    healthQuery.data.database === 'connected';

  useEffect(() => {
    if (!isDbConnected) return;

    const token = getAuthToken();
    if (!token) {
      setAuthChecked(true);
      return;
    }

    apiClient
      .get<{ user: AuthUser }>('/api/auth/me')
      .then((res) => {
        setUser(res.data.user);
        setActiveModule(defaultModuleForRole(res.data.user.role));
      })
      .catch(() => {
        setAuthToken(null);
        setUser(null);
      })
      .finally(() => setAuthChecked(true));
  }, [isDbConnected]);

  if (!apiInitialized || healthQuery.isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-700 flex items-center justify-center text-sm">
        Connecting to MotorLedger local services...
      </div>
    );
  }

  if (healthQuery.isError || healthQuery.data?.database !== 'connected') {
    return (
      <PostgresSetupScreen
        apiReachable={Boolean(healthQuery.data)}
        databaseError={
          healthQuery.data?.databaseError ||
          (healthQuery.error as Error | undefined)?.message
        }
        onRetry={() => healthQuery.refetch()}
        isRetrying={healthQuery.isFetching}
      />
    );
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-700 flex items-center justify-center text-sm">
        Verifying session...
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        onLoginSuccess={(u) => {
          setUser(u);
          setActiveModule(defaultModuleForRole(u.role));
        }}
      />
    );
  }

  const handleLogout = async () => {
    try {
      await apiClient.post('/api/auth/logout');
    } finally {
      setAuthToken(null);
      setUser(null);
      setActiveModule('overview');
    }
  };

  const renderModule = () => {
    switch (activeModule) {
      case 'overview':
        return (
          <RoleGuard user={user} allowedRoles={['Admin']}>
            <OverviewPage onNavigate={setActiveModule} />
          </RoleGuard>
        );
      case 'purchase':
        return <PurchasePage userRole={user.role} openCreateSignal={openPurchaseCreateKey} />;
      case 'refurbishment':
        return <RefurbishmentPage />;
      case 'sales_ready':
        return (
          <RoleGuard user={user} allowedRoles={['Admin']}>
            <SalesReadyPage />
          </RoleGuard>
        );
      case 'crm':
        return (
          <CrmPage
            userRole={user.role}
            onCloseDeal={
              user.role === 'Admin' ? () => setActiveModule('closing') : undefined
            }
          />
        );
      case 'closing':
        return (
          <RoleGuard user={user} allowedRoles={['Admin']}>
            <ClosingPage />
          </RoleGuard>
        );
      case 'profit_ledger':
        return (
          <RoleGuard user={user} allowedRoles={['Admin']}>
            <ProfitLedgerPage />
          </RoleGuard>
        );
      case 'vouchers':
        return <VouchersPage />;
      case 'agents':
        return (
          <RoleGuard user={user} allowedRoles={['Admin']}>
            <AgentsPage />
          </RoleGuard>
        );
      case 'rto_insurance':
        return <RtoInsurancePage />;
      case 'dealer_admin':
        return (
          <RoleGuard user={user} allowedRoles={['Admin']}>
            <DealerAdminPage />
          </RoleGuard>
        );
      default:
        return <PurchasePage userRole={user.role} />;
    }
  };

  const openNewPurchase = () => {
    setActiveModule('purchase');
    setOpenPurchaseCreateKey((k) => k + 1);
  };

  const handleInspectVehicle = async (vehicleId: string) => {
    try {
      const res = await apiClient.get<{ vehicle: any }>(`/api/vehicles/${vehicleId}`);
      setInspectedVehicle(res.data.vehicle);
    } catch {
      setInspectedVehicle(null);
    }
  };

  return (
    <>
      <LayoutShell
        user={user}
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        onInspectVehicle={handleInspectVehicle}
        primaryAction={{
          label: '+ New Car Purchase',
          onClick: openNewPurchase,
        }}
        onLogout={handleLogout}
      >
        {renderModule()}
      </LayoutShell>

      <VehicleDetailModal
        open={Boolean(inspectedVehicle)}
        onClose={() => setInspectedVehicle(null)}
        userRole={user.role}
        vehicle={inspectedVehicle}
      />
    </>
  );
}

export default App;
