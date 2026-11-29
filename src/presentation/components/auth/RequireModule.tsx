import React, { ReactNode } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../../application/context/AuthContext';
import { AppModuleId } from '../../../domain/models/module-access.model';
import { DashboardPage } from '../../pages/dashboard/DashboardPage';
import { canSeeDashboard, firstAllowedPath, resolveModuleRedirect } from './module-routing';

interface RequireModuleProps {
  module: AppModuleId;
  children?: ReactNode;
}

/** Renders the route only if the user has the module; otherwise redirects. */
export const RequireModule: React.FC<RequireModuleProps> = ({ module, children }) => {
  const { user } = useAuth();
  const redirect = resolveModuleRedirect(user, module);

  if (redirect) {
    return <Navigate to={redirect} replace />;
  }

  return children ? <>{children}</> : <Outlet />;
};

/**
 * Index route: full admins (every module granted) see the dashboard; everyone
 * else is sent to their first granted module.
 */
export const ModuleHomeRedirect: React.FC = () => {
  const { user } = useAuth();
  if (canSeeDashboard(user)) return <DashboardPage />;
  return <Navigate to={firstAllowedPath(user)} replace />;
};
