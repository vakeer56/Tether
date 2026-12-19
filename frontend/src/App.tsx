import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useOutlet,
} from 'react-router-dom';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { IntroContext } from './context/IntroContext';
import { ProtectedRoute, RoleRoute } from './components/routing/RouteGuards';
import { TopNavLayout } from './components/layout/TopNavLayout';
import { OpeningSequence } from './components/brand/OpeningSequence';
import { PageTransition } from './components/motion/MotionPrimitives';

import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { DashboardPage } from './pages/DashboardPage';
import OrganizationOnboardingPage from './pages/OrganizationOnboardingPage';
import OrganizationProfilePage from './pages/OrganizationProfilePage';
import AdminOrganizationsPage from './pages/AdminOrganizationsPage';
import { EmergencyRequestsPage } from './pages/EmergencyRequestsPage';
import { NewEmergencyRequestPage } from './pages/NewEmergencyRequestPage';
import { EmergencyRequestDetailPage } from './pages/EmergencyRequestDetailPage';
import AiIdentifyPage from './pages/AiIdentifyPage';
import SupplierNetworkPage from './pages/SupplierNetworkPage';
import InventoryPage from './pages/InventoryPage';
import InventoryImportPage from './pages/InventoryImportPage';
import ReservationsPage from './pages/ReservationsPage';
import ReservationDetailPage from './pages/ReservationDetailPage';
import LendingAgreementsPage from './pages/LendingAgreementsPage';
import LendingAgreementDetailPage from './pages/LendingAgreementDetailPage';
import NotificationsPage from './pages/NotificationsPage';
import SystemStatusPage from './pages/SystemStatusPage';

/**
 * Freezes the outgoing React Router outlet element so AnimatePresence mode="wait"
 * smoothly animates the exiting page out before mounting the incoming page.
 */
function FrozenOutlet() {
  const outlet = useOutlet();
  const [frozen] = useState(outlet);
  return frozen;
}

/**
 * Persistent top navigation shell with smooth route-level content transitions.
 * TopNavLayout never unmounts during internal route navigation.
 */
function AuthenticatedShell() {
  const location = useLocation();
  const { demoPersona } = useAuth();

  return (
    <ProtectedRoute>
      <TopNavLayout>
        <AnimatePresence mode="wait" initial={false}>
          <PageTransition key={`${location.pathname}:${demoPersona}`}>
            <FrozenOutlet />
          </PageTransition>
        </AnimatePresence>
      </TopNavLayout>
    </ProtectedRoute>
  );
}

function SystemStatusRouteWrapper() {
  const { isAuthenticated } = useAuth();
  if (isAuthenticated) {
    return (
      <TopNavLayout>
        <PageTransition key="/system-status">
          <SystemStatusPage />
        </PageTransition>
      </TopNavLayout>
    );
  }
  return (
    <PageTransition key="/system-status-public">
      <SystemStatusPage />
    </PageTransition>
  );
}

function AppRoutes() {
  const location = useLocation();
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  // Plays once on every full page reload (in-memory state), never on ordinary internal navigation.
  const [showIntro, setShowIntro] = useState(true);
  const [introRunId, setIntroRunId] = useState(1);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const handleIntroComplete = useCallback(() => {
    setShowIntro(false);
  }, []);

  const replayIntro = useCallback(() => {
    setIntroRunId((n) => n + 1);
    setShowIntro(true);
  }, []);

  const introValue = useMemo(
    () => ({
      isIntroVisible: showIntro,
      introCompleted: !showIntro,
      replayIntro,
    }),
    [showIntro, replayIntro]
  );

  return (
    <IntroContext.Provider value={introValue}>
      <AnimatePresence>
        {showIntro && (
          <OpeningSequence
            key={introRunId}
            onComplete={handleIntroComplete}
            reducedMotion={reducedMotion}
          />
        )}
      </AnimatePresence>

      <Routes location={location}>
        {/* Public authentication routes */}
        <Route
          path="/login"
          element={
            <PageTransition key="login">
              <LoginPage />
            </PageTransition>
          }
        />
        <Route
          path="/register"
          element={
            <PageTransition key="register">
              <RegisterPage />
            </PageTransition>
          }
        />

        {/* System Status reachable both signed-in (in TopNavLayout) and from Login */}
        <Route path="/system-status" element={<SystemStatusRouteWrapper />} />

        {/* Protected workspace routes inside persistent TopNavLayout with route-level transitions */}
        <Route element={<AuthenticatedShell />}>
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

          <Route path="/emergency-requests" element={<EmergencyRequestsPage />} />
          <Route path="/emergency-requests/new" element={<NewEmergencyRequestPage />} />
          <Route path="/emergency-requests/:id" element={<EmergencyRequestDetailPage />} />
          <Route path="/ai-identify" element={<AiIdentifyPage />} />
          <Route path="/supplier-network" element={<SupplierNetworkPage />} />

          <Route path="/inventory" element={<InventoryPage />} />
          <Route path="/inventory/import" element={<InventoryImportPage />} />

          <Route path="/reservations" element={<ReservationsPage />} />
          <Route path="/reservations/:id" element={<ReservationDetailPage />} />

          <Route path="/lending-agreements" element={<LendingAgreementsPage />} />
          <Route path="/lending-agreements/:id" element={<LendingAgreementDetailPage />} />

          <Route path="/notifications" element={<NotificationsPage />} />
        </Route>

        {/* Safe fallback to root */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </IntroContext.Provider>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </BrowserRouter>
    </MotionConfig>
  );
}
