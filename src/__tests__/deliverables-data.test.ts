import { describe, expect, it, vi } from 'vitest';
import { AccessError, type AccessErrorCode } from '../domain/models/access-error.model';
import type { DeliverablesSnapshot } from '../domain/models/deliverable.model';
import type { DeliverablesRepository } from '../domain/repositories/deliverables.repository';
import {
  AppsScriptDeliverablesRepository,
  parseDeliverablesResponse,
} from '../infrastructure/repositories/apps-script-deliverables.repository';
import { GetDeliverablesReportUseCase } from '../application/use-cases/get-deliverables-report.use-case';
import { resolveDeliverablesError } from '../application/hooks/useDeliverablesReport';

const LIENZOS_ITEMS = [
  '5-whys',
  'hmw',
  'stakeholder-map',
  'jtbd',
  'empathy-map',
  'crazy-8',
  'how-now-wow',
  'value-proposition-canvas',
];

function lienzosFiles(uploadedCount: number): Record<string, string[]> {
  return Object.fromEntries(
    LIENZOS_ITEMS.map((id, i) => [id, i < uploadedCount ? [`https://drive.google.com/${id}`] : []])
  );
}

function validPayload(overrides: Record<string, unknown> = {}) {
  return {
    ok: true,
    generatedAt: '2026-11-20T10:00:00.000Z',
    teams: ['Equipo Alfa', ' Equipo Beta '],
    deliverables: {
      lienzos: [{ team: 'Equipo Alfa', submittedAt: '2026-11-19T09:00:00.000Z', files: lienzosFiles(8) }],
      'ficha-tecnica': [],
      pitch: [{ team: 'Equipo Beta', submittedAt: '2026-11-19T10:00:00.000Z', files: { pitch: ['https://drive/p'] } }],
    },
    warnings: [],
    ...overrides,
  };
}

function expectAccessError(fn: () => unknown, code: AccessErrorCode) {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(AccessError);
    expect((error as AccessError).code).toBe(code);
    return;
  }
  throw new Error(`Expected AccessError ${code}`);
}

describe('parseDeliverablesResponse', () => {
  it('parses a valid payload', () => {
    const snapshot = parseDeliverablesResponse(validPayload());
    expect(snapshot.generatedAt).toBe('2026-11-20T10:00:00.000Z');
    expect(snapshot.teams).toEqual([
      { code: 'Equipo Alfa', name: '', members: [] },
      { code: 'Equipo Beta', name: '', members: [] },
    ]);
    expect(snapshot.submissionsByDeliverable.lienzos).toHaveLength(1);
    expect(snapshot.submissionsByDeliverable.lienzos[0].files['5-whys']).toEqual(['https://drive.google.com/5-whys']);
    expect(snapshot.submissionsByDeliverable['ficha-tecnica']).toEqual([]);
    expect(snapshot.submissionsByDeliverable.pitch[0]).toEqual({
      team: 'Equipo Beta',
      submittedAt: '2026-11-19T10:00:00.000Z',
      files: { pitch: ['https://drive/p'] },
    });
    expect(snapshot.warnings).toEqual([]);
  });

  it('maps ok:false errors to AccessError codes', () => {
    expectAccessError(() => parseDeliverablesResponse({ ok: false, error: 'INVALID_TOKEN' }), 'INVALID_TOKEN');
    expectAccessError(() => parseDeliverablesResponse({ ok: false, error: 'FORBIDDEN' }), 'FORBIDDEN');
    for (const error of ['CONFIG_MISSING', 'SHEET_NOT_FOUND', 'INTERNAL_ERROR', 'UNKNOWN_ACTION', undefined]) {
      expectAccessError(() => parseDeliverablesResponse({ ok: false, error }), 'SERVER');
    }
  });

  it('rejects malformed top-level payloads as SERVER', () => {
    for (const payload of [null, 'text', [], 42, { ok: true }, validPayload({ teams: 'x' }), validPayload({ deliverables: [] })]) {
      expectAccessError(() => parseDeliverablesResponse(payload), 'SERVER');
    }
  });

  it('ignores unknown deliverable ids and fills missing known ids with []', () => {
    const snapshot = parseDeliverablesResponse(
      validPayload({ deliverables: { extra: [{ team: 'Equipo Alfa', submittedAt: '', files: {} }], pitch: 'nope' } })
    );
    expect(Object.keys(snapshot.submissionsByDeliverable).sort()).toEqual(['ficha-tecnica', 'lienzos', 'pitch']);
    expect(snapshot.submissionsByDeliverable.lienzos).toEqual([]);
    expect(snapshot.submissionsByDeliverable['ficha-tecnica']).toEqual([]);
    expect(snapshot.submissionsByDeliverable.pitch).toEqual([]);
  });

  it('sanitizes submissions, files and teams defensively', () => {
    const snapshot = parseDeliverablesResponse(
      validPayload({
        teams: ['  Alfa  ', 3, null, '', '   '],
        deliverables: {
          lienzos: [
            null,
            { team: 7, files: {} },
            { team: '   ', files: {} },
            {
              team: ' Alfa ',
              submittedAt: 123,
              files: { '5-whys': [' https://a ', 5, null, '', 'https://b'], unknownItem: ['https://x'], hmw: 'https://c' },
            },
          ],
        },
      })
    );
    expect(snapshot.teams).toEqual([{ code: 'Alfa', name: '', members: [] }]);
    const [submission] = snapshot.submissionsByDeliverable.lienzos;
    expect(snapshot.submissionsByDeliverable.lienzos).toHaveLength(1);
    expect(submission.team).toBe('Alfa');
    expect(submission.submittedAt).toBe('');
    expect(submission.files['5-whys']).toEqual(['https://a', 'https://b']);
    expect(submission.files.hmw).toEqual([]);
    expect(submission.files).not.toHaveProperty('unknownItem');
    expect(Object.keys(submission.files)).toEqual(LIENZOS_ITEMS);
  });

  it('parses structured teams with code, custom name and members', () => {
    const snapshot = parseDeliverablesResponse(
      validPayload({
        teams: [
          {
            code: ' Grupo 1 ',
            name: ' X ',
            members: [
              { name: ' Ana ', role: ' Líder ' },
              { name: '' },
            ],
          },
        ],
      })
    );
    expect(snapshot.teams).toEqual([
      {
        code: 'Grupo 1',
        name: 'X',
        members: [{ name: 'Ana', role: 'Líder' }],
      },
    ]);
  });

  it('keeps valid warnings and drops malformed or unknown ones', () => {
    const snapshot = parseDeliverablesResponse(
      validPayload({
        warnings: [
          { deliverableId: 'lienzos', missingHeader: '3. Skateholder Map' },
          { deliverableId: 'pitch', missingSheet: 'Form_Responses' },
          { deliverableId: 'other', missingHeader: 'X' },
          { deliverableId: 'lienzos' },
          'bad',
        ],
      })
    );
    expect(snapshot.warnings).toEqual([
      { deliverableId: 'lienzos', kind: 'missingHeader', name: '3. Skateholder Map' },
      { deliverableId: 'pitch', kind: 'missingSheet', name: 'Form_Responses' },
    ]);
    expect(parseDeliverablesResponse(validPayload({ warnings: undefined })).warnings).toEqual([]);
  });
});

describe('AppsScriptDeliverablesRepository', () => {
  it('requests deliverablesStatus with the encoded token', async () => {
    const fetcher = vi.fn().mockResolvedValue(validPayload());
    const repo = new AppsScriptDeliverablesRepository('https://script/exec', fetcher);
    await repo.getDeliverablesStatus('a.b+c');
    expect(fetcher).toHaveBeenCalledWith('https://script/exec?action=deliverablesStatus&idToken=a.b%2Bc');
  });

  it('maps transport failures to NETWORK and a missing token to INVALID_TOKEN', async () => {
    const failing = new AppsScriptDeliverablesRepository('https://script/exec', vi.fn().mockRejectedValue(new Error('x')));
    await expect(failing.getDeliverablesStatus('t')).rejects.toMatchObject({ code: 'NETWORK' });
    await expect(failing.getDeliverablesStatus('')).rejects.toMatchObject({ code: 'INVALID_TOKEN' });
  });
});

describe('GetDeliverablesReportUseCase', () => {
  function fakeRepository(snapshot: DeliverablesSnapshot): DeliverablesRepository {
    return { getDeliverablesStatus: vi.fn().mockResolvedValue(snapshot) };
  }

  it('builds the report and summary from the snapshot', async () => {
    const snapshot: DeliverablesSnapshot = {
      generatedAt: '2026-11-20T10:00:00.000Z',
      teams: [
        { code: 'Equipo Alfa', name: '', members: [] },
        { code: 'Equipo Beta', name: '', members: [] },
      ],
      submissionsByDeliverable: {
        lienzos: [
          { team: 'equipo alfa', submittedAt: '2026-11-19T09:00:00.000Z', files: lienzosFiles(5) },
          { team: 'Equipo Fantasma', submittedAt: '2026-11-19T09:30:00.000Z', files: lienzosFiles(8) },
        ],
        'ficha-tecnica': [],
        pitch: [],
      },
      warnings: [{ deliverableId: 'lienzos', kind: 'missingHeader', name: '8. Value Proposition Canvas' }],
    };
    const repository = fakeRepository(snapshot);

    const result = await new GetDeliverablesReportUseCase(repository).execute('token-1');

    expect(repository.getDeliverablesStatus).toHaveBeenCalledWith('token-1');
    const alfa = result.report.teams.find((row) => row.team === 'Equipo Alfa');
    expect(alfa?.deliverables.lienzos).toMatchObject({ status: 'partial', uploaded: 5, total: 8 });
    expect(alfa?.overall).toBe('incomplete');
    expect(result.report.unmatched).toHaveLength(1);
    expect(result.report.unmatched[0]).toMatchObject({
      deliverableId: 'lienzos',
      submission: { team: 'Equipo Fantasma' },
    });
    expect(result.summary).toMatchObject({ totalTeams: 2, teamsWithPartial: 1, teamsWithNothingSent: 1 });
    expect(result.summary.byDeliverable.lienzos).toMatchObject({ sent: 0, partial: 1, not_sent: 1 });
    expect(result.generatedAt).toBe(snapshot.generatedAt);
    expect(result.warnings).toEqual(snapshot.warnings);
  });

  it('propagates repository errors unchanged', async () => {
    const repository: DeliverablesRepository = {
      getDeliverablesStatus: vi.fn().mockRejectedValue(new AccessError('FORBIDDEN')),
    };
    await expect(new GetDeliverablesReportUseCase(repository).execute('t')).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('resolveDeliverablesError', () => {
  it('logs out on an invalid token', () => {
    expect(resolveDeliverablesError(new AccessError('INVALID_TOKEN'))).toMatchObject({
      code: 'INVALID_TOKEN',
      action: 'logout',
    });
  });

  it('shows a permission message on FORBIDDEN without retry', () => {
    expect(resolveDeliverablesError(new AccessError('FORBIDDEN'))).toEqual({
      code: 'FORBIDDEN',
      message: 'No tienes permiso para ver los entregables.',
      action: 'none',
    });
  });

  it('marks NETWORK and SERVER as retryable with distinct messages', () => {
    const network = resolveDeliverablesError(new AccessError('NETWORK'));
    const server = resolveDeliverablesError(new AccessError('SERVER'));
    expect(network.action).toBe('retry');
    expect(server.action).toBe('retry');
    expect(network.message).not.toBe(server.message);
  });

  it('surfaces the backend diagnostic code in the SERVER message', () => {
    let caught: unknown;
    try {
      parseDeliverablesResponse({ ok: false, error: 'CONFIG_MISSING', key: 'LIENZOS_SPREADSHEET_ID' });
    } catch (error) {
      caught = error;
    }
    const decision = resolveDeliverablesError(caught);
    expect(decision.code).toBe('SERVER');
    expect(decision.message).toContain('(Código: CONFIG_MISSING: LIENZOS_SPREADSHEET_ID)');
  });

  it('treats unknown errors as SERVER', () => {
    expect(resolveDeliverablesError(new Error('boom'))).toMatchObject({ code: 'SERVER', action: 'retry' });
    expect(resolveDeliverablesError('oops').code).toBe('SERVER');
  });
});
