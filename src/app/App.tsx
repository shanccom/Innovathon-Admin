import React from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from '../application/context/AuthContext';
import { ProtectedRoute } from '../presentation/components/auth/ProtectedRoute';
import { ModuleHomeRedirect, RequireModule } from '../presentation/components/auth/RequireModule';
import { LoginPage } from '../presentation/pages/login/LoginPage';
import { UnauthorizedPage } from '../presentation/pages/unauthorized/UnauthorizedPage';
import { Layout } from '../presentation/components/layout/Layout';
import { AttendancePage } from '../presentation/pages/attendance/AttendancePage';
import { CertificatesPage } from '../presentation/pages/certificates/CertificatesPage';
import { AnnouncementsPage } from '../presentation/pages/announcements/AnnouncementsPage';
import { DeliverablesPage } from '../presentation/pages/deliverables/DeliverablesPage';

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <HashRouter>
        <Routes>
          {/* Rutas públicas de autenticación */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/unauthorized" element={<UnauthorizedPage />} />

          {/* Rutas administrativas protegidas: cada módulo exige su permiso */}
          <Route element={<ProtectedRoute />}>
            <Route path="/" element={<Layout />}>
              <Route index element={<ModuleHomeRedirect />} />
              <Route
                path="asistencias"
                element={<RequireModule module="asistencias"><AttendancePage /></RequireModule>}
              />
              <Route
                path="certificados"
                element={<RequireModule module="certificados"><CertificatesPage /></RequireModule>}
              />
              <Route
                path="comunicados"
                element={<RequireModule module="comunicados"><AnnouncementsPage /></RequireModule>}
              />
              <Route
                path="entregables"
                element={<RequireModule module="entregables"><DeliverablesPage /></RequireModule>}
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Route>
        </Routes>
      </HashRouter>
    </AuthProvider>
  );
};

export default App;
