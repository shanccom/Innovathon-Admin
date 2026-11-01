import React from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from '../application/context/AuthContext';
import { ProtectedRoute } from '../presentation/components/auth/ProtectedRoute';
import { LoginPage } from '../presentation/pages/login/LoginPage';
import { UnauthorizedPage } from '../presentation/pages/unauthorized/UnauthorizedPage';
import { Layout } from '../presentation/components/layout/Layout';
import { DashboardPage } from '../presentation/pages/dashboard/DashboardPage';
import { AttendancePage } from '../presentation/pages/attendance/AttendancePage';
import { CertificatesPage } from '../presentation/pages/certificates/CertificatesPage';
import { AnnouncementsPage } from '../presentation/pages/announcements/AnnouncementsPage';

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <HashRouter>
        <Routes>
          {/* Rutas públicas de autenticación */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/unauthorized" element={<UnauthorizedPage />} />

          {/* Rutas administrativas protegidas */}
          <Route element={<ProtectedRoute />}>
            <Route path="/" element={<Layout />}>
              <Route index element={<DashboardPage />} />
              <Route path="asistencias" element={<AttendancePage />} />
              <Route path="certificados" element={<CertificatesPage />} />
              <Route path="comunicados" element={<AnnouncementsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Route>
        </Routes>
      </HashRouter>
    </AuthProvider>
  );
};

export default App;
