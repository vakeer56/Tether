import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/auth/ProtectedRoute.jsx';
import { RoleRoute } from './components/auth/RoleRoute.jsx';
import { AppShell } from './components/layout/AppShell.jsx';
import { ToastProvider } from './components/ui/toast.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { AdminOrganizationsPage } from './pages/admin/AdminOrganizationsPage.jsx';
import { LoginPage } from './pages/auth/LoginPage.jsx';
import { RegisterPage } from './pages/auth/RegisterPage.jsx';
import { ModulePlaceholderPage } from './pages/common/ModulePlaceholderPage.jsx';
import { DashboardPage } from './pages/dashboard/DashboardPage.jsx';
import { EmergencyRequestDetailPage } from './pages/emergency/EmergencyRequestDetailPage.jsx';
import { EmergencyRequestsListPage } from './pages/emergency/EmergencyRequestsListPage.jsx';
import { NewEmergencyRequestPage } from './pages/emergency/NewEmergencyRequestPage.jsx';
import { CsvImportPage } from './pages/inventory/CsvImportPage.jsx';
import { InventoryPage } from './pages/inventory/InventoryPage.jsx';
import { OrganizationOnboardingPage } from './pages/organization/OrganizationOnboardingPage.jsx';
import { OrganizationProfilePage } from './pages/organization/OrganizationProfilePage.jsx';
import { SystemStatusPage } from './pages/system/SystemStatusPage.jsx';

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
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
            <Route
              path="/reservations"
              element={
                <ModulePlaceholderPage
                  title="Reservations"
                  description="Incoming and outgoing reservation requests, stock verification, and atomic holds."
                  phase="the next frontend phase"
                />
              }
            />
            <Route
              path="/lending-agreements"
              element={
                <ModulePlaceholderPage
                  title="Lending Agreements"
                  description="Replacement-backed lending workflows, risk assessment, and verification."
                  phase="the next frontend phase"
                />
              }
            />
            <Route
              path="/notifications"
              element={
                <ModulePlaceholderPage
                  title="Notifications"
                  description="Organization-scoped alerts for requests, reservations, lending deadlines, and disputes."
                  phase="the next frontend phase"
                />
              }
            />
            <Route path="/system-status" element={<SystemStatusPage />} />
          </Route>

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </ToastProvider>
  );
}
