import React from 'react';
import { Icon } from '../../../components/common/Icon';
import { DELIVERABLES, type TeamDeliverablesSummary } from '../../../../domain/models/deliverable.model';

type KpiTone = 'neutral' | 'sent' | 'partial' | 'not-sent';

interface KpiCardProps {
  title: string;
  value: number;
  meta: string;
  icon: string;
  tone: KpiTone;
}

const KpiCard: React.FC<KpiCardProps> = ({ title, value, meta, icon, tone }) => (
  <div className={`stat-card deliverables-kpi deliverables-kpi--${tone}`}>
    <div className="stat-card-header">
      <span className="stat-card-title">{title}</span>
      <div className="stat-card-icon deliverables-kpi-icon" aria-hidden="true">
        <Icon name={icon} />
      </div>
    </div>
    <div className="stat-card-value deliverables-num">{value}</div>
    <div className="stat-card-meta">{meta}</div>
  </div>
);

/** The only deliverable that can be half done: the one with several items (the lienzos). */
const MULTI_ITEM = DELIVERABLES.find((d) => d.items.length > 1);

export const DeliverablesKpiCards: React.FC<{ summary: TeamDeliverablesSummary }> = ({ summary }) => (
  <section className="stats-grid deliverables-kpis" aria-label="Indicadores de entregables">
    <KpiCard
      title="Equipos registrados"
      value={summary.totalTeams}
      meta="En la hoja Equipos"
      icon="users"
      tone="neutral"
    />
    <KpiCard
      title="Equipos completos"
      value={summary.completeTeams}
      meta={`${summary.completePercent}% del total · todos los entregables`}
      icon="checkCircle"
      tone="sent"
    />
    <KpiCard
      title={`${MULTI_ITEM?.label ?? 'Entregables'} a medias`}
      value={summary.teamsWithPartial}
      meta={`${summary.partialPercent}% del total · subieron algunos de los ${MULTI_ITEM?.items.length ?? ''} lienzos`}
      icon="clock"
      tone="partial"
    />
    <KpiCard
      title="Sin entregables"
      value={summary.teamsWithNothingSent}
      meta={`${summary.nothingSentPercent}% del total · ningún envío`}
      icon="alertCircle"
      tone="not-sent"
    />
  </section>
);
