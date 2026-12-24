import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../../application/context/AuthContext';
import { requestCertificates, type Recipient } from '../../../infrastructure/repositories/certificates-2026.repository';
import './certificates-2026.css';

export const groups = [
  { name: 'Participantes y puestos', labels: ['participante', 'primer_puesto', 'segundo_puesto', 'tercer_puesto'] },
  { name: 'Organización', labels: ['organizador', 'director', 'coordinador', 'voluntario'] },
  { name: 'Mentores, jurados y ponentes', labels: ['mentor', 'jurado', 'ponente'] },
];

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
}

export function CertificatePanel({ group, rows, busy, onGenerate }: PanelProps) {
  const [label, setLabel] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);
  const section = rows.filter(row => belongs(row, group));
  const visible = section.filter(row => (!label || label === row.label) &&
    `${row.id} ${row.name} ${row.area}`.toLowerCase().includes(query.trim().toLowerCase()));
  const eligible = visible.filter(row => row.marked && !row.generated).map(row => row.id);
  const ids = eligible.filter(id => selected.includes(id));
  const all = eligible.length > 0 && ids.length === eligible.length;
  const done = section.filter(row => row.generated).length;

  return <section className="cert-panel" aria-label={group.name}>
    <div className="cert-toolbar">
      <strong>{done} de {section.length} PDF generados</strong>
      <input type="search" aria-label="Buscar por nombre, ID o área" placeholder="Buscar nombre, ID o área"
        disabled={busy || confirm} value={query} onChange={event => { setQuery(event.target.value); setSelected([]); }} />
    </div>
    <div className="cert-labels" role="group" aria-label="Filtrar por diseño">
      {['', ...group.labels].map(value => <button key={value} disabled={busy || confirm}
        aria-pressed={label === value} onClick={() => { setLabel(value); setSelected([]); }}>
        {value ? title(value) : 'Todos'} · {section.filter(row => !value || row.label === value).length}
      </button>)}
    </div>
    <div className="cert-toolbar">
      <span>Solo se habilitan filas con <strong>GENERAR PDF</strong> marcado en la hoja.</span>
      <button className="cert-primary" disabled={busy || confirm || !ids.length}
        onClick={() => setConfirm(true)}>Generar PDF ({ids.length})</button>
    </div>
    {confirm && <div className="cert-toolbar cert-confirm" role="group" aria-label="Confirmar generación">
      <strong>Se guardarán {ids.length} PDF en las carpetas definitivas de {group.name}. No se enviarán correos.</strong>
      <button onClick={() => setConfirm(false)}>Cancelar</button>
      <button className="cert-primary" disabled={busy} onClick={() => {
        setConfirm(false);
        setSelected([]);
        onGenerate(ids);
      }}>Confirmar y generar</button>
    </div>}
    <div className="cert-scroll">
      <table>
        <thead><tr>
          <th><input type="checkbox" aria-label="Seleccionar filas habilitadas visibles" checked={all}
            disabled={busy || confirm || !eligible.length} onChange={() => setSelected(all ? [] : eligible)} /></th>
          <th>Nombre e ID</th><th>Certificado</th><th>Área o puesto</th><th>Estado</th><th>Archivo</th>
        </tr></thead>
        <tbody>{visible.map(row => <tr key={row.id}>
          <td><input type="checkbox" aria-label={`Seleccionar ${row.name} (${row.id})`}
            disabled={busy || confirm || !eligible.includes(row.id)} checked={ids.includes(row.id)}
            onChange={event => setSelected(event.target.checked ? [...ids, row.id] : ids.filter(id => id !== row.id))} /></td>
          <td><strong>{row.name}</strong><small>{row.id}</small></td>
          <td>{title(row.label!)}</td><td>{row.area || '—'}</td>
          <td><span className={`cert-state ${row.generated ? 'done' : row.marked ? 'ready' : ''}`}>
            {row.generated ? 'Generado' : row.marked ? 'Pendiente' : 'Sin marcar'}
          </span></td>
          <td>{row.url ? <a href={row.url} target="_blank" rel="noopener noreferrer">Abrir PDF ↗</a> : '—'}</td>
        </tr>)}</tbody>
      </table>
      {!visible.length && <p>No hay registros para esta selección.</p>}
    </div>
  </section>;
}

function Roster({ token }: { token: string }) {
  const [rows, setRows] = useState<Recipient[]>([]);
  const [group, setGroup] = useState(groups[0]);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [progress, setProgress] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const running = useRef<AbortController | null>(null);

  useEffect(() => {
    document.title = 'Certificados 2026 - Innovathon Manager';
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

  async function generate(ids: string[]) {
    if (running.current || !ids.length) return;
    const controller = new AbortController();
    running.current = controller;
    setNotice('');
    let completed = 0;
    let warnings = 0;
    try {
      for (let i = 0; i < ids.length; i += 5) {
        if (controller.signal.aborted) return;
        setProgress(`Procesando ${i + 1}–${Math.min(ids.length, i + 5)} de ${ids.length}…`);
        const report = await requestCertificates(token, ids.slice(i, i + 5), controller.signal);
        completed += report.generated + report.recovered + report.skipped;
        warnings += report.warnings;
        if (report.failed) throw new Error('Hubo errores de generación. Revisa las filas pendientes en la hoja.');
      }
      setNotice(`PDF confirmados: ${completed} de ${ids.length}.${warnings ? ' Revisa las copias temporales.' : ''}`);
    } catch (reason) {
      setNotice(`PDF confirmados: ${completed} de ${ids.length}. ${reason instanceof Error ? reason.message : 'Operación interrumpida.'}`);
    } finally {
      running.current = null;
      if (!controller.signal.aborted) {
        setProgress('');
        setLoading(true);
        setRevision(value => value + 1);
      }
    }
  }

  const invalid = rows.filter(row => !groups.some(item => belongs(row, item)));
  const busy = loading || Boolean(progress);
  return <section className="cert-2026" aria-label="Certificados 2026">
    <div className="cert-toolbar">
      <div><h1>Certificados 2026</h1><p>Generación de PDF · Innovathon Mollendo</p></div>
      <button disabled={busy} onClick={() => { setNotice(''); setRevision(value => value + 1); }}>Actualizar padrón</button>
    </div>
    <nav aria-label="Secciones de certificados">
      {groups.map(item => <button key={item.name} disabled={busy} aria-pressed={group === item}
        onClick={() => setGroup(item)}>{item.name} <b>{rows.filter(row => belongs(row, item)).length}</b></button>)}
    </nav>
    {error && <p role="alert">{error}</p>}
    {invalid.length > 0 && <p role="alert">Revisa el rol o puesto en la hoja: {invalid.map(row => row.id).join(', ')}.</p>}
    <div role="status">{progress || (loading ? 'Cargando padrón…' : notice)}</div>
    {!loading && !error && <CertificatePanel key={group.name} group={group} rows={rows} busy={busy} onGenerate={generate} />}
  </section>;
}

export function CertificatesPage() {
  const { user } = useAuth();
  return user?.idToken ? <Roster key={user.idToken} token={user.idToken} /> : <p role="alert">Inicia sesión para ver certificados.</p>;
}
