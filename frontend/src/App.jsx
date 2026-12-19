import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/auth/ProtectedRoute.jsx';
import { RoleRoute } from './components/auth/RoleRoute.jsx';
import { AppShell } from './components/layout/AppShell.jsx';
import { PageSkeleton } from './components/ui/skeleton.jsx';
import { ToastProvider } from './components/ui/toast.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { LoginPage } from './pages/auth/LoginPage.jsx';
import { RegisterPage } from './pages/auth/RegisterPage.jsx';

const AdminOrganizationsPage = lazy(() =>
  import('./pages/admin/AdminOrganizationsPage.jsx').then((m) => ({
    default: m.AdminOrganizationsPage,
  }))
);
const DashboardPage = lazy(() =>
  import('./pages/dashboard/DashboardPage.jsx').then((m) => ({ default: m.DashboardPage }))
);
const EmergencyRequestDetailPage = lazy(() =>
  import('./pages/emergency/EmergencyRequestDetailPage.jsx').then((m) => ({
    default: m.EmergencyRequestDetailPage,
  }))
);
const EmergencyRequestsListPage = lazy(() =>
  import('./pages/emergency/EmergencyRequestsListPage.jsx').then((m) => ({
    default: m.EmergencyRequestsListPage,
  }))
);
const NewEmergencyRequestPage = lazy(() =>
  import('./pages/emergency/NewEmergencyRequestPage.jsx').then((m) => ({
    default: m.NewEmergencyRequestPage,
  }))
);
const CsvImportPage = lazy(() =>
  import('./pages/inventory/CsvImportPage.jsx').then((m) => ({ default: m.CsvImportPage }))
);
const InventoryPage = lazy(() =>
  import('./pages/inventory/InventoryPage.jsx').then((m) => ({ default: m.InventoryPage }))
);
const LendingAgreementDetailPage = lazy(() =>
  import('./pages/lending/LendingAgreementDetailPage.jsx').then((m) => ({
    default: m.LendingAgreementDetailPage,
  }))
);
const LendingAgreementsPage = lazy(() =>
  import('./pages/lending/LendingAgreementsPage.jsx').then((m) => ({
    default: m.LendingAgreementsPage,
  }))
);
const NotificationsPage = lazy(() =>
  import('./pages/notifications/NotificationsPage.jsx').then((m) => ({
    default: m.NotificationsPage,
  }))
);
const OrganizationOnboardingPage = lazy(() =>
  import('./pages/organization/OrganizationOnboardingPage.jsx').then((m) => ({
    default: m.OrganizationOnboardingPage,
  }))
);
const OrganizationProfilePage = lazy(() =>
  import('./pages/organization/OrganizationProfilePage.jsx').then((m) => ({
    default: m.OrganizationProfilePage,
  }))
);
const ReservationDetailPage = lazy(() =>
  import('./pages/reservations/ReservationDetailPage.jsx').then((m) => ({
    default: m.ReservationDetailPage,
  }))
);
const ReservationsPage = lazy(() =>
  import('./pages/reservations/ReservationsPage.jsx').then((m) => ({
    default: m.ReservationsPage,
  }))
);
const SystemStatusPage = lazy(() =>
  import('./pages/system/SystemStatusPage.jsx').then((m) => ({
    default: m.SystemStatusPage,
  }))
);

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <Suspense fallback={<PageSkeleton />}>
          <Routes>
            {/* Public authentication routes */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />

            {/* Authenticated application shell */}
            <Route
              element={
                <ProtectedRoute>
                  <AppShell />
                </ProtectedRoute>
              }
            >
              <Route path="/" element={<DashboardPage />} />
              <Route path="/onboarding/organization" element={<OrganizationOnboardingPage />} />
              <Route path="/organization" element={<OrganizationProfilePage />} />
              <Route
                path="/admin/organizations"
                element={
                  <RoleRoute allowedRoles={['admin']}>
                    <AdminOrganizationsPage />
                  </RoleRoute>
                }
              />
              <Route path="/emergency-requests" element={<EmergencyRequestsListPage />} />
              <Route path="/emergency-requests/new" element={<NewEmergencyRequestPage />} />
              <Route path="/emergency-requests/:id" element={<EmergencyRequestDetailPage />} />
              <Route path="/inventory" element={<InventoryPage />} />
              <Route path="/inventory/import" element={<CsvImportPage />} />
              <Route path="/reservations" element={<ReservationsPage />} />
              <Route path="/reservations/:id" element={<ReservationDetailPage />} />
              <Route path="/lending-agreements" element={<LendingAgreementsPage />} />
              <Route path="/lending-agreements/:id" element={<LendingAgreementDetailPage />} />
              <Route path="/notifications" element={<NotificationsPage />} />
              <Route path="/system-status" element={<SystemStatusPage />} />
            </Route>

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </AuthProvider>
    </ToastProvider>
  );
}
