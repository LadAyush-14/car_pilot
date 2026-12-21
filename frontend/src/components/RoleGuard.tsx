import { ReactNode } from 'react';
import { ShieldAlert } from 'lucide-react';
import { StaffRole } from '@motorledger/shared';
import { AuthUser } from '../types';

interface RoleGuardProps {
  user: AuthUser;
  allowedRoles: StaffRole[];
  children: ReactNode;
  fallback?: ReactNode;
}

export function RoleGuard({
  user,
  allowedRoles,
  children,
  fallback,
}: RoleGuardProps) {
  if (!allowedRoles.includes(user.role)) {
    if (fallback) return <>{fallback}</>;
    return (
      <div className="p-8 rounded-2xl bg-white border border-slate-200 text-center max-w-md mx-auto mt-12">
        <ShieldAlert className="w-10 h-10 text-amber-700 mx-auto mb-3" />
        <h3 className="text-base font-semibold text-slate-900">Access Restricted (403)</h3>
        <p className="text-xs text-slate-500 mt-1">
          Your role ({user.role}) does not have permission to view this module.
        </p>
      </div>
    );
  }

  return <>{children}</>;
}
