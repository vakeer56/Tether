import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from '../../context/AuthContext';
import { TetherLogo } from '../brand/TetherLogo';

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, organization, demoMode, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F7F7F2] flex flex-col items-center justify-center gap-4 px-6">
        <TetherLogo size="md" />
        <p className="text-sm text-[#64748B]">Verifying workspace session…</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  const isAdmin = String(user?.role || '').toLowerCase() === 'admin';
  const hasOrganization = Boolean(organization?._id || organization?.id || user?.organizationId);
  const onboardingAllowedPaths = ['/onboarding/organization', '/system-status'];

  if (
    !demoMode &&
    !isAdmin &&
    !hasOrganization &&
    !onboardingAllowedPaths.includes(location.pathname)
  ) {
    return <Navigate to="/onboarding/organization" replace />;
  }

  return <>{children}</>;
}

export function RoleRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: string[];
  children: ReactNode;
}) {
  const { user, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F7F7F2] flex flex-col items-center justify-center gap-4 px-6">
        <TetherLogo size="md" />
        <p className="text-sm text-[#64748B]">Checking access permissions…</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  const userRole = String(user?.role || '').toLowerCase();
  const allowed = allowedRoles.map((r) => r.toLowerCase());

  if (!allowed.includes(userRole)) {
    return (
      <div className="max-w-xl mx-auto my-16 bg-white border border-[#E2E8F0] rounded-xl p-8 text-center shadow-xs">
        <h1 className="font-display text-xl font-bold text-[#172B3A]">
          Restricted Administrative Area
        </h1>
        <p className="mt-2 text-sm text-[#64748B] leading-relaxed">
          Your current account does not have administrative permissions to manage network
          organization verifications.
        </p>
        <a
          href="/"
          className="mt-6 inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg transition-colors"
        >
          Return to Overview
        </a>
      </div>
    );
  }

  return <>{children}</>;
}
