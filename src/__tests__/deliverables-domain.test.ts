import { describe, expect, it } from 'vitest';
import {
  DELIVERABLES,
  DELIVERABLE_STATUS_LABELS,
  type DeliverableConfig,
  type DeliverableSubmission,
} from '../domain/models/deliverable.model';
import {
  buildTeamDeliverablesReport,
  computeDeliverableStatus,
  mergeSubmissions,
  normalizeTeamName,
  summarizeReport,
} from '../domain/services/deliverables-report.service';

function getDeliverable(id: string): DeliverableConfig {
  const found = DELIVERABLES.find((d) => d.id === id);
  if (!found) throw new Error(`Missing deliverable ${id}`);
  return found;
}

const lienzos = getDeliverable('lienzos');
const fichaTecnica = getDeliverable('ficha-tecnica');
const pitch = getDeliverable('pitch');
const lienzoIds = lienzos.items.map((i) => i.id);

function filesFor(ids: string[], tag = 'v1'): Record<string, string[]> {
  const files: Record<string, string[]> = {};
  for (const id of ids) files[id] = [`https://drive.google.com/${id}-${tag}`];
  return files;
}

function submission(team: string, submittedAt: string, files: Record<string, string[]>): DeliverableSubmission {
  return { team, submittedAt, files };
}

describe('Deliverables config', () => {
  it('defines lienzos (8 items), ficha tecnica and pitch (1 item each)', () => {
    expect(DELIVERABLES.map((d) => d.id)).toEqual(['lienzos', 'ficha-tecnica', 'pitch']);
    expect(lienzos.items).toHaveLength(8);
    expect(fichaTecnica.items).toHaveLength(1);
    expect(pitch.items).toHaveLength(1);
    expect(DELIVERABLE_STATUS_LABELS).toEqual({ sent: 'Enviado', partial: 'Parcial', not_sent: 'No enviado' });
  });
});

describe('computeDeliverableStatus', () => {
  it('is not_sent with zero uploads', () => {
    const items = mergeSubmissions(lienzos, []);
    expect(computeDeliverableStatus(lienzos, items)).toEqual({ status: 'not_sent', uploaded: 0, total: 8 });
  });

  it('is partial with 5 of 8 uploads', () => {
    const items = mergeSubmissions(lienzos, [submission('A', '2026-11-02T10:00:00Z', filesFor(lienzoIds.slice(0, 5)))]);
    expect(computeDeliverableStatus(lienzos, items)).toEqual({ status: 'partial', uploaded: 5, total: 8 });
  });

  it('is sent with 8 of 8 uploads', () => {
    const items = mergeSubmissions(lienzos, [submission('A', '2026-11-02T10:00:00Z', filesFor(lienzoIds))]);
    expect(computeDeliverableStatus(lienzos, items)).toEqual({ status: 'sent', uploaded: 8, total: 8 });
  });

  it('never reports partial for single-item deliverables', () => {
    for (const deliverable of [fichaTecnica, pitch]) {
      const empty = computeDeliverableStatus(deliverable, mergeSubmissions(deliverable, []));
      expect(empty.status).toBe('not_sent');
      const full = computeDeliverableStatus(
        deliverable,
        mergeSubmissions(deliverable, [submission('A', '2026-11-02T10:00:00Z', filesFor([deliverable.items[0].id]))]),
      );
      expect(full.status).toBe('sent');
    }
  });

  it('ignores merged items that do not belong to the deliverable', () => {
    const result = computeDeliverableStatus(pitch, [{ itemId: 'unknown', files: ['x'], submittedAt: null }]);
    expect(result).toEqual({ status: 'not_sent', uploaded: 0, total: 1 });
  });
});

describe('mergeSubmissions', () => {
  it('combines a Monday partial upload with the Tuesday remainder into sent', () => {
    const monday = submission('A', '2026-11-02T10:00:00Z', filesFor(lienzoIds.slice(0, 5)));
    const tuesday = submission('A', '2026-11-03T10:00:00Z', filesFor(lienzoIds.slice(5)));
    const items = mergeSubmissions(lienzos, [tuesday, monday]);
    expect(computeDeliverableStatus(lienzos, items).status).toBe('sent');
    expect(items[0].submittedAt).toBe('2026-11-02T10:00:00Z');
    expect(items[7].submittedAt).toBe('2026-11-03T10:00:00Z');
  });

  it('does not let a later empty resubmission erase an earlier file', () => {
    const first = submission('A', '2026-11-02T10:00:00Z', filesFor(['5-whys']));
    const laterEmpty = submission('A', '2026-11-04T10:00:00Z', { '5-whys': [], hmw: ['  '] });
    const items = mergeSubmissions(lienzos, [first, laterEmpty]);
    expect(items[0]).toEqual({
      itemId: '5-whys',
      files: ['https://drive.google.com/5-whys-v1'],
      submittedAt: '2026-11-02T10:00:00Z',
    });
    expect(items[1]).toEqual({ itemId: 'hmw', files: [], submittedAt: null });
  });

  it('lets a later non-empty resubmission override the earlier file', () => {
    const first = submission('A', '2026-11-02T10:00:00Z', filesFor(['5-whys'], 'v1'));
    const second = submission('A', '2026-11-03T10:00:00Z', filesFor(['5-whys'], 'v2'));
    const items = mergeSubmissions(lienzos, [second, first]);
    expect(items[0].files).toEqual(['https://drive.google.com/5-whys-v2']);
    expect(items[0].submittedAt).toBe('2026-11-03T10:00:00Z');
  });
});

describe('normalizeTeamName', () => {
  it('trims, collapses whitespace, lowercases and strips accents', () => {
    expect(normalizeTeamName('  Tech   Andes ')).toBe('tech andes');
    expect(normalizeTeamName('Innovación  Perú')).toBe('innovacion peru');
  });
});

describe('buildTeamDeliverablesReport', () => {
  it('joins submissions by normalized team name and keeps the display name', () => {
    const report = buildTeamDeliverablesReport(['Tech Andes '], {
      pitch: [submission('tech andes', '2026-11-05T10:00:00Z', filesFor(['pitch']))],
    });
    expect(report.unmatched).toEqual([]);
    expect(report.teams).toHaveLength(1);
    expect(report.teams[0].team).toBe('Tech Andes');
    expect(report.teams[0].teamKey).toBe('tech andes');
    expect(report.teams[0].deliverables.pitch.status).toBe('sent');
    expect(report.teams[0].deliverables.lienzos.status).toBe('not_sent');
    expect(report.teams[0].overall).toBe('incomplete');
  });

  it('marks a team complete only when every deliverable is sent', () => {
    const report = buildTeamDeliverablesReport(['Alpha'], {
      lienzos: [submission('Alpha', '2026-11-02T10:00:00Z', filesFor(lienzoIds))],
      'ficha-tecnica': [submission('Alpha', '2026-11-03T10:00:00Z', filesFor(['ficha-tecnica']))],
      pitch: [submission('Alpha', '2026-11-04T10:00:00Z', filesFor(['pitch']))],
    });
    expect(report.teams[0].overall).toBe('complete');
  });

  it('returns submissions of unknown teams as unmatched instead of dropping them', () => {
    const stray = submission('Ghost Team', '2026-11-02T10:00:00Z', filesFor(['pitch']));
    const report = buildTeamDeliverablesReport(['Alpha'], { pitch: [stray] });
    expect(report.unmatched).toEqual([{ deliverableId: 'pitch', submission: stray }]);
    expect(report.teams[0].deliverables.pitch.status).toBe('not_sent');
  });

  it('deduplicates teams that normalize to the same key, keeping the first display name', () => {
    const report = buildTeamDeliverablesReport(['Tech Andes', 'tech  andes'], {});
    expect(report.teams.map((t) => t.team)).toEqual(['Tech Andes']);
  });
});

describe('summarizeReport', () => {
  it('returns zeros and 0% for an empty team list', () => {
    const summary = summarizeReport(buildTeamDeliverablesReport([], {}));
    expect(summary).toMatchObject({
      totalTeams: 0,
      completeTeams: 0,
      teamsWithPartial: 0,
      teamsWithNothingSent: 0,
      completePercent: 0,
      partialPercent: 0,
      nothingSentPercent: 0,
    });
    expect(summary.byDeliverable.lienzos).toEqual({ sent: 0, partial: 0, not_sent: 0, sentPercent: 0 });
  });

  it('aggregates team totals and per-deliverable counts', () => {
    const report = buildTeamDeliverablesReport(['Alpha', 'Beta', 'Gamma', 'Delta'], {
      lienzos: [
        submission('Alpha', '2026-11-02T10:00:00Z', filesFor(lienzoIds)),
        submission('Beta', '2026-11-02T10:00:00Z', filesFor(lienzoIds.slice(0, 3))),
        submission('Gamma', '2026-11-02T10:00:00Z', filesFor(lienzoIds)),
      ],
      'ficha-tecnica': [
        submission('Alpha', '2026-11-03T10:00:00Z', filesFor(['ficha-tecnica'])),
        submission('Gamma', '2026-11-03T10:00:00Z', filesFor(['ficha-tecnica'])),
      ],
      pitch: [submission('Alpha', '2026-11-04T10:00:00Z', filesFor(['pitch']))],
    });

    const summary = summarizeReport(report);
    expect(summary.totalTeams).toBe(4);
    expect(summary.completeTeams).toBe(1);
    expect(summary.completePercent).toBe(25);
    expect(summary.teamsWithPartial).toBe(1);
    expect(summary.teamsWithNothingSent).toBe(1);
    expect(summary.nothingSentPercent).toBe(25);
    expect(summary.byDeliverable.lienzos).toEqual({ sent: 2, partial: 1, not_sent: 1, sentPercent: 50 });
    expect(summary.byDeliverable['ficha-tecnica']).toEqual({ sent: 2, partial: 0, not_sent: 2, sentPercent: 50 });
    expect(summary.byDeliverable.pitch).toEqual({ sent: 1, partial: 0, not_sent: 3, sentPercent: 25 });
  });

  it('joins submissions by immutable code across composite form labels and prior renames', () => {
    const report = buildTeamDeliverablesReport(
      [
        {
          code: 'Grupo 1',
          name: 'X',
          members: [{ name: 'Ana Pérez', role: 'Líder' }],
        },
        { code: 'Grupo 2', name: '', members: [] },
      ],
      {
        // Submitted before custom name was chosen
        lienzos: [submission('Grupo 1', '2026-11-01T10:00:00Z', filesFor(['5-whys']))],
        // Submitted with composite dropdown label
        'ficha-tecnica': [submission('Grupo 1 — X', '2026-11-02T10:00:00Z', filesFor(['ficha-tecnica']))],
        // Submitted with custom name only
        pitch: [submission('x', '2026-11-03T10:00:00Z', filesFor(['pitch']))],
      },
    );

    expect(report.unmatched).toEqual([]);
    const g1 = report.teams[0];
    expect(g1.code).toBe('Grupo 1');
    expect(g1.name).toBe('X');
    expect(g1.team).toBe('X');
    expect(g1.members).toHaveLength(1);
    expect(g1.deliverables.lienzos.uploaded).toBe(1);
    expect(g1.deliverables['ficha-tecnica'].status).toBe('sent');
    expect(g1.deliverables.pitch.status).toBe('sent');
  });
});
