import React, { useEffect } from 'react';

export const DeliverablesPage: React.FC = () => {
  useEffect(() => {
    document.title = 'Entregables - Innovathon Manager';
  }, []);

  return (
    <div className="page-header-row">
      <div>
        <h1 className="page-title">Entregables</h1>
        <p className="page-subtitle">Panel en construcción</p>
      </div>
    </div>
  );
};
