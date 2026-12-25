import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../application/context/AuthContext';
import { Icon } from '../../components/common/Icon';
import { requestCertificates, type Recipient } from '../../../infrastructure/repositories/certificates-2026.repository';
import { CertificateStatusCards } from './components/CertificateStatusCards';
import './certificates-2026.css';

export const groups = [
  { name: 'Participantes y puestos', shortLabel: 'participantes', icon: 'award' as const, labels: ['participante', 'primer_puesto', 'segundo_puesto', 'tercer_puesto'] },
  { name: 'Organización', shortLabel: 'organización', icon: 'users' as const, labels: ['organizador', 'director', 'coordinador', 'voluntario'] },
  { name: 'Mentores, jurados y ponentes', shortLabel: 'invitados', icon: 'mic' as const, labels: ['mentor', 'jurado', 'ponente'] },
];

const BATCH_SIZE = 5;

function title(label: string) {
  return (label.charAt(0).toUpperCase() + label.slice(1)).replace(/_/g, ' ');
}

function belongs(row: Recipient, group: typeof groups[number]) {
  return row.label !== null && group.labels.includes(row.label);
}

interface PanelProps {
  group: typeof groups[number];
  rows: Recipient[];
  busy: boolean;
  onGenerate: (ids: string[]) => void;
  onRefresh?: () => void;
}

export function CertificatePanel({ group, rows, busy, onGenerate, onRefresh }: PanelProps) {
  const [label, setLabel] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ready' | 'done' | 'omitted'>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);

  const section = useMemo(() => rows.filter(row => belongs(row, group)), [rows, group]);
  const generatedCount = section.filter(row => row.generated).length;
  const pendingCount = section.filter(row => row.marked && !row.generated).length;
  const omittedCount = section.filter(row => !row.marked && !row.generated).length;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return section.filter(row => {
      if (label && label !== row.label) return false;
      if (statusFilter === 'done' && !row.generated) return false;
      if (statusFilter === 'ready' && (!row.marked || row.generated)) return false;
      if (statusFilter === 'omitted' && (row.marked || row.generated)) return false;
      if (!q) return true;
      return `${row.id} ${row.name} ${row.area} ${row.role}`.toLowerCase().includes(q);
    });
  }, [section, label, statusFilter, query]);

  const eligible = visible.filter(row => row.marked && !row.generated).map(row => row.id);
  const ids = eligible.filter(id => selected.includes(id));
  const selectedRows = visible.filter(row => ids.includes(row.id));
  const all = eligible.length > 0 && ids.length === eligible.length;
  const hasFilters = Boolean(label || statusFilter !== 'all' || query.trim());

  const clearFilters = () => {
    setLabel('');
    setStatusFilter('all');
    setQuery('');
    setSelected([]);
  };

  return (
    <div aria-label={group.name}>
      <CertificateStatusCards
        totalCount={section.length}
        pendingCount={pendingCount}
        generatedCount={generatedCount}
        omittedCount={omittedCount}
        populationLabel={group.shortLabel}
      />

      <div className="filter-panel">
        <div className="filter-top-row">
          <div className="filter-input" style={{ flex: 1, maxWidth: '420px' }}>
            <Icon name="search" />
            <input
              type="search"
              aria-label="Buscar por nombre, ID o área"
              placeholder="Buscar por nombre, ID o área..."
              disabled={busy || confirm}
              value={query}
              onChange={event => { setQuery(event.target.value); setSelected([]); }}
            />
          </div>

          <div style={{ display: 'flex', gap: '8px', marginLeft: 'auto', alignItems: 'center', flexWrap: 'wrap' }}>
            {onRefresh && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onRefresh}
                disabled={busy || confirm}
                title="Recargar padrón desde Google Sheets"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <span className={busy ? 'spinning' : ''} style={{ display: 'inline-flex' }}>
                  <Icon name="refresh" />
                </span>
                <span>Actualizar padrón</span>
              </button>
            )}
            <button
              type="button"
              className={`btn ${ids.length > 0 && !busy && !confirm ? 'btn-primary' : 'btn-secondary btn-disabled'}`}
              disabled={busy || confirm || !ids.length}
              onClick={() => setConfirm(true)}
            >
              <Icon name="award" />
              <span>Generar PDF ({ids.length})</span>
            </button>
          </div>
        </div>

        <div className="filter-select-row">
          <div className="filter-select-field">
            <span className="filter-chip-label">Diseño</span>
            <div className="filter-seg cert-2026-designs" role="group" aria-label="Filtrar por diseño">
              {['', ...group.labels].map(value => (
                <button
                  key={value}
                  type="button"
                  disabled={busy || confirm}
                  className={`filter-seg-btn${label === value ? ' active' : ''}`}
                  aria-pressed={label === value}
                  onClick={() => { setLabel(value); setSelected([]); }}
                >
                  {value ? title(value) : 'Todos'} ({section.filter(row => !value || row.label === value).length})
                </button>
              ))}
            </div>
          </div>

          <div className="filter-select-field">
            <span className="filter-chip-label">Estado</span>
            <div className="filter-seg" role="group" aria-label="Filtrar por estado">
              {([
                ['all', 'Todos'],
                ['ready', 'Pendientes'],
                ['done', 'Generados'],
                ['omitted', 'Sin marcar'],
              ] as const).map(([value, text]) => (
                <button
                  key={value}
                  type="button"
                  disabled={busy || confirm}
                  className={`filter-seg-btn${statusFilter === value ? ' active' : ''}`}
                  onClick={() => { setStatusFilter(value); setSelected([]); }}
                >
                  {text}
                </button>
              ))}
            </div>
          </div>

          {hasFilters && (
            <button
              type="button"
              className="filter-chip"
              disabled={busy || confirm}
              style={{
                marginLeft: 'auto',
                borderColor: 'var(--status-danger-border)',
                color: 'var(--status-danger-text)',
                backgroundColor: 'var(--status-danger-bg)',
              }}
              onClick={clearFilters}
            >
              Limpiar filtros
            </button>
          )}
        </div>
      </div>

      <div className="content-box">
        <div className="table-container certificate-table-container">
          <div className="table-bulk-toolbar">
            <span className="table-bulk-info">
              Seleccionados para generar: <strong>{ids.length} de {eligible.length} habilitados</strong> (solo filas con <strong>GENERAR PDF</strong> marcado en la hoja)
            </span>
            <div className="table-bulk-actions">
              <button
                type="button"
                className="btn-link-action"
                disabled={busy || confirm || !eligible.length || all}
                onClick={() => setSelected(eligible)}
              >
                <Icon name="check" size={14} />
                <span>Seleccionar habilitados ({eligible.length})</span>
              </button>
              <button
                type="button"
                className="btn-link-action"
                disabled={busy || confirm || !ids.length}
                onClick={() => setSelected([])}
              >
                <Icon name="x" size={14} />
                <span>Limpiar selección ({ids.length})</span>
              </button>
            </div>
          </div>

          <div className="cert-2026-scroll">
            <table className="table-mock certificate-table">
              <thead>
                <tr>
                  <th style={{ width: '44px', textAlign: 'center' }}>
                    <input
                      type="checkbox"
                      aria-label="Seleccionar filas habilitadas visibles"
                      checked={all}
                      disabled={busy || confirm || !eligible.length}
                      onChange={() => setSelected(all ? [] : eligible)}
                    />
                  </th>
                  <th style={{ width: '150px' }}>ID</th>
                  <th>Nombre completo</th>
                  <th style={{ width: '160px' }}>Certificado</th>
                  <th style={{ width: '180px' }}>Área o puesto</th>
                  <th style={{ width: '190px' }}>Estado Drive</th>
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 && (
                  <tr>
                    <td colSpan={6} className="certificate-table-empty">
                      No hay registros que coincidan con esta selección.
                    </td>
                  </tr>
                )}
                {visible.map(row => {
                  const isEligible = eligible.includes(row.id);
                  const isChecked = ids.includes(row.id);
                  return (
                    <tr key={row.id} className={isChecked ? 'row-selected' : ''}>
                      <td style={{ textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          aria-label={`Seleccionar ${row.name} (${row.id})`}
                          disabled={busy || confirm || !isEligible}
                          checked={isChecked}
                          onChange={event => setSelected(event.target.checked ? [...ids, row.id] : ids.filter(id => id !== row.id))}
                        />
                      </td>
                      <td>
                        <span className="cell-monospace">{row.id}</span>
                      </td>
                      <td style={{ fontWeight: 600 }}>{row.name}</td>
                      <td>{row.label ? title(row.label) : '—'}</td>
                      <td>{row.area || '—'}</td>
                      <td>
                        <div className="certificate-generation-cell">
                          {row.generated ? (
                            <span className="badge badge-success" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <Icon name="checkCircle" size={12} />
                              <span>Generado</span>
                            </span>
                          ) : row.marked ? (
                            <span className="badge" style={{ backgroundColor: '#fef3c7', color: '#b45309', border: '1px solid #fde68a', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <Icon name="clock" size={12} />
                              <span>Pendiente</span>
                            </span>
                          ) : (
                            <span className="status-badge status-excluded">
                              <span className="status-dot gray" />
                              Sin marcar
                            </span>
                          )}
                          {row.url && (
                            <div className="certificate-generation-actions">
                              <a
                                href={row.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn-secondary-link certificate-pdf-link"
                                title="Abrir PDF generado en Google Drive"
                              >
                                <span>Ver PDF</span>
                                <Icon name="externalLink" size={12} />
                              </a>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {confirm && (
        <div
          className="modal-backdrop"
          onClick={() => setConfirm(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="batch-modal-title"
        >
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-header-icon">
                <Icon name="award" size={24} />
              </div>
              <div>
                <h2 id="batch-modal-title" className="modal-title">
                  Generar certificados en Google Drive
                </h2>
                <p className="modal-subtitle">
                  Se crearán en PDF en las carpetas definitivas de <strong>{group.name}</strong>.
                </p>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setConfirm(false)}
                aria-label="Cerrar modal"
              >
                <Icon name="x" size={18} />
              </button>
            </div>

            <div className="modal-body">
              <div className="batch-stats-grid">
                <div className="batch-stat-card">
                  <span className="batch-stat-number">{ids.length}</span>
                  <span className="batch-stat-label">PDF a generar</span>
                </div>
              </div>

              <div className="batch-preview-list-header">
                <span>{group.name} seleccionados ({ids.length})</span>
              </div>

              <div className="batch-preview-list">
                {selectedRows.map(row => (
                  <div key={row.id} className="batch-preview-item">
                    <div className="batch-item-info">
                      <span className="batch-item-name">{row.name}</span>
                      <span className="batch-item-meta">
                        {row.id} • {row.label ? title(row.label) : row.role} {row.area ? `• ${row.area}` : ''}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="batch-notice-box">
                <Icon name="info" size={18} />
                <div>
                  Los lotes se procesan de {BATCH_SIZE} en {BATCH_SIZE} para evitar esperas largas y actualizar el progreso en vivo. Al confirmar se escribirán <strong>ESTADO PDF</strong> y <strong>URL PDF</strong> en la hoja.
                </div>
              </div>
            </div>

            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setConfirm(false)}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => {
                  setConfirm(false);
                  setSelected([]);
                  onGenerate(ids);
                }}
              >
                <Icon name="checkCircle" size={16} />
                <span>Confirmar y generar ({ids.length})</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Roster({ token }: { token: string }) {
  const [rows, setRows] = useState<Recipient[]>([]);
  const [group, setGroup] = useState(groups[0]);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [progress, setProgress] = useState('');
  const [notice, setNotice] = useState('');
  const [noticeIsError, setNoticeIsError] = useState(false);
  const [error, setError] = useState('');
  const running = useRef<AbortController | null>(null);
  const cancelRef = useRef(false);

  useEffect(() => {
    document.title = 'Gestión de certificados - Innovathon Manager';
    const load = new AbortController();
    setLoading(true);
    setRows([]);
    setError('');
    requestCertificates(token, undefined, load.signal)
      .then(data => { if (!load.signal.aborted) setRows(data); })
      .catch(reason => { if (!load.signal.aborted) setError(reason.message); })
      .finally(() => { if (!load.signal.aborted) setLoading(false); });
    return () => load.abort();
  }, [token, revision]);

  useEffect(() => () => running.current?.abort(), []);

  function handleCancel() {
    cancelRef.current = true;
    running.current?.abort();
  }

  async function generate(ids: string[]) {
    if (running.current || !ids.length) return;
    const controller = new AbortController();
    running.current = controller;
    cancelRef.current = false;
    setNotice('');
    setNoticeIsError(false);
    let completed = 0;
    let warnings = 0;
    const labelById = new Map(rows.map(row => [row.id, row.label || '']));
    // Group by design label so each batch reuses a single temporary Slides copy per design.
    const orderedIds = [...ids].sort((a, b) => (labelById.get(a) || '').localeCompare(labelById.get(b) || ''));
    const totalBatches = Math.ceil(orderedIds.length / BATCH_SIZE);
    try {
      for (let i = 0; i < orderedIds.length; i += BATCH_SIZE) {
        if (controller.signal.aborted || cancelRef.current) break;
        const batchNumber = Math.floor(i / BATCH_SIZE) + 1;
        const slice = orderedIds.slice(i, i + BATCH_SIZE);
        setProgress(`Generando lote ${batchNumber} de ${totalBatches} (${i + 1}–${Math.min(orderedIds.length, i + BATCH_SIZE)} de ${orderedIds.length})…`);
        const report = await requestCertificates(token, slice, controller.signal);
        completed += report.generated + report.recovered + report.skipped;
        warnings += report.warnings;
        if (report.failed) {
          throw new Error('Hubo errores de generación. Revisa las filas pendientes en la hoja.');
        }
      }
      if (cancelRef.current) {
        setNoticeIsError(false);
        setNotice(`Generación detenida. PDF confirmados: ${completed} de ${ids.length}.`);
      } else {
        setNoticeIsError(false);
        setNotice(`¡Proceso completado! PDF confirmados: ${completed} de ${ids.length}.${warnings ? ' Revisa las copias temporales.' : ''}`);
      }
    } catch (reason) {
      setNoticeIsError(true);
      setNotice(`PDF confirmados: ${completed} de ${ids.length}. ${reason instanceof Error ? reason.message : 'Operación interrumpida.'}`);
    } finally {
      running.current = null;
      setProgress('');
      if (completed > 0) {
        setLoading(true);
        setRevision(value => value + 1);
      }
    }
  }

  const invalid = rows.filter(row => !groups.some(item => belongs(row, item)));
  const busy = loading || Boolean(progress);

  return (
    <>
      <div className="page-header-row">
        <div>
          <h1 className="page-title">Gestión de certificados</h1>
          <p className="page-subtitle">
            Supervisa el padrón y genera certificados en PDF guardados en Google Drive.
          </p>
        </div>
        <div className="page-actions" style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy}
            onClick={() => { setNotice(''); setNoticeIsError(false); setRevision(value => value + 1); }}
          >
            <span className={loading ? 'spinning' : ''} style={{ display: 'inline-flex' }}>
              <Icon name="refresh" />
            </span>
            <span>{loading ? 'Cargando…' : 'Actualizar padrón'}</span>
          </button>
          <Link to="/" className="btn btn-secondary">
            <Icon name="arrowLeft" />
            <span>Volver al panel</span>
          </Link>
        </div>
      </div>

      {progress ? (
        <div className="notice-banner certificate-batch-progress" role="status">
          <div className="certificate-batch-progress-message">
            <span className="spinning certificate-batch-progress-icon">
              <Icon name="refresh" size={18} />
            </span>
            <span style={{ fontWeight: 600 }}>{progress}</span>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm certificate-batch-cancel"
            onClick={handleCancel}
          >
            Cancelar emisión
          </button>
        </div>
      ) : notice ? (
        <div
          className={`notice-banner ${noticeIsError ? 'certificate-notice-error' : 'notice-success'}`}
          role={noticeIsError ? 'alert' : 'status'}
        >
          <Icon name={noticeIsError ? 'alertCircle' : 'checkCircle'} />
          <span>{notice}</span>
        </div>
      ) : null}

      {error && (
        <div className="notice-banner certificate-notice-error" role="alert">
          <Icon name="alertCircle" />
          <span>{error}</span>
        </div>
      )}

      {invalid.length > 0 && (
        <div className="notice-banner certificate-notice-error" role="alert">
          <Icon name="alertCircle" />
          <span>Revisa el rol o puesto en la hoja: {invalid.map(row => row.id).join(', ')}.</span>
        </div>
      )}

      <div className="cert-population-tabs" role="tablist" aria-label="Secciones de certificados">
        {groups.map(item => (
          <button
            key={item.name}
            type="button"
            role="tab"
            disabled={busy}
            aria-selected={group === item}
            className={`cert-tab-btn${group === item ? ' active' : ''}`}
            onClick={() => setGroup(item)}
          >
            <Icon name={item.icon} size={18} />
            <span>{item.name}</span>
            <span className="cert-tab-badge">{rows.filter(row => belongs(row, item)).length}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="content-box" role="status">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '24px', color: 'var(--text-secondary)' }}>
            <span className="spinning" style={{ display: 'inline-flex' }}>
              <Icon name="refresh" size={18} />
            </span>
            <span>Cargando padrón…</span>
          </div>
        </div>
      ) : !error ? (
        <CertificatePanel
          key={group.name}
          group={group}
          rows={rows}
          busy={busy}
          onGenerate={generate}
          onRefresh={() => { setNotice(''); setNoticeIsError(false); setRevision(value => value + 1); }}
        />
      ) : null}
    </>
  );
}

export function CertificatesPage() {
  const { user } = useAuth();
  return user?.idToken ? (
    <Roster key={user.idToken} token={user.idToken} />
  ) : (
    <div className="notice-banner certificate-notice-error" role="alert">
      <Icon name="alertCircle" />
      <span>Inicia sesión para ver certificados.</span>
    </div>
  );
}
