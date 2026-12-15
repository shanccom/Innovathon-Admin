/**
 * Deliverables configuration and types (pure domain).
 *
 * The array order of DELIVERABLES is display order only; deliverables have no
 * semantic sequence and can be submitted in any order.
 */

export type DeliverableId = 'lienzos' | 'ficha-tecnica' | 'pitch';

export interface DeliverableItemConfig {
  id: string;
  label: string;
  /**
   * Exact header (row 1) of the response sheet column holding the uploaded
   * file(s). Must mirror the Google Form question title; compare normalized.
   */
  responseHeader: string;
}

export interface DeliverableConfig {
  id: DeliverableId;
  label: string;
  items: DeliverableItemConfig[];
}

/**
 * Shared layout of every deliverable response spreadsheet. Each deliverable
 * has its own spreadsheet (separate file); its ID is configured server-side.
 */
export const RESPONSE_SHEET_LAYOUT = {
  sheetName: 'Form_Responses',
  timestampHeader: 'Marca temporal',
  teamHeader: 'Equipo',
} as const;

function item(id: string, label: string, responseHeader: string): DeliverableItemConfig {
  return { id, label, responseHeader };
}

export const DELIVERABLES: DeliverableConfig[] = [
  {
    id: 'lienzos',
    label: 'Lienzos',
    items: [
      item('5-whys', '5 Whys', '1. 5 WHYS'),
      item('hmw', 'HMW — ¿Cómo podríamos...?', '2. HMW (¿Como podríamos?)'),
      // Header keeps the form's current spelling ("Skateholder").
      item('stakeholder-map', 'Stakeholder Map', '3. Skateholder Map'),
      item('jtbd', 'JTBD — Jobs to Be Done', '4. JTBD (Jobs To Be Done)'),
      item('empathy-map', 'Mapa de Empatía', '5. Empathy Map'),
      item('crazy-8', 'Crazy 8', '6. Crazy 8'),
      item('how-now-wow', 'How-Now-Wow Matrix', '7. How-Now-Wow Matrix'),
      item('value-proposition-canvas', 'Value Proposition Canvas', '8. Value Proposition Canvas'),
    ],
  },
  {
    id: 'ficha-tecnica',
    label: 'Ficha Técnica',
    items: [item('ficha-tecnica', 'Ficha Técnica', 'Ficha técnica - Banco de soluciones')],
  },
  {
    id: 'pitch',
    label: 'Pitch Final',
    items: [item('pitch', 'Pitch Final', 'Presentación del pitch final')],
  },
];

export type DeliverableStatus = 'sent' | 'partial' | 'not_sent';

export const DELIVERABLE_STATUS_LABELS: Record<DeliverableStatus, string> = {
  sent: 'Enviado',
  partial: 'Parcial',
  not_sent: 'No enviado',
};

export type TeamOverallStatus = 'complete' | 'incomplete';

/** One form response for a deliverable. files maps itemId -> Drive URLs. */
export interface DeliverableSubmission {
  team: string;
  submittedAt: string; // ISO 8601
  files: Record<string, string[]>;
}

export interface MergedDeliverableItem {
  itemId: string;
  files: string[];
  submittedAt: string | null;
}

export interface DeliverableStatusResult {
  status: DeliverableStatus;
  uploaded: number;
  total: number;
}

export interface TeamDeliverableResult extends DeliverableStatusResult {
  deliverableId: DeliverableId;
  items: MergedDeliverableItem[];
}

export interface TeamMember {
  name: string;
  role: string;
}

export interface TeamInfo {
  /** Immutable group code (e.g. "Grupo 1"). */
  code: string;
  /** Optional custom team name chosen by members (e.g. "X"). */
  name: string;
  members: TeamMember[];
}

export interface TeamDeliverablesRow {
  /** Immutable group code (e.g. "Grupo 1"). */
  code: string;
  /** Optional custom team name (e.g. "X"). Empty when not set. */
  name: string;
  /** Primary display label: custom name when set, otherwise code. */
  team: string;
  /** Normalized join key (derived from code). */
  teamKey: string;
  members: TeamMember[];
  overall: TeamOverallStatus;
  deliverables: Record<DeliverableId, TeamDeliverableResult>;
}

export interface UnmatchedSubmission {
  deliverableId: DeliverableId;
  submission: DeliverableSubmission;
}

export interface TeamDeliverablesReport {
  teams: TeamDeliverablesRow[];
  unmatched: UnmatchedSubmission[];
}

export interface DeliverableStatusCounts {
  sent: number;
  partial: number;
  not_sent: number;
  sentPercent: number;
}

export interface TeamDeliverablesSummary {
  totalTeams: number;
  completeTeams: number;
  teamsWithPartial: number;
  teamsWithNothingSent: number;
  completePercent: number;
  partialPercent: number;
  nothingSentPercent: number;
  byDeliverable: Record<DeliverableId, DeliverableStatusCounts>;
}

/**
 * Backend-reported problem reading a deliverable's response sheet. The
 * affected column or sheet is treated as empty, so statuses may undercount.
 */
export type DeliverablesWarning =
  | { deliverableId: DeliverableId; kind: 'missingHeader'; name: string }
  | { deliverableId: DeliverableId; kind: 'missingSheet'; name: string };

/** Raw deliverables data as served by the backend (no status computed). */
export interface DeliverablesSnapshot {
  generatedAt: string; // ISO 8601
  teams: TeamInfo[];
  submissionsByDeliverable: Record<DeliverableId, DeliverableSubmission[]>;
  warnings: DeliverablesWarning[];
}
