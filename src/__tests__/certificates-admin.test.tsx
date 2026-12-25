import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CertificatePanel, groups } from '../presentation/pages/certificates/CertificatesPage';
import { requestCertificates, type Recipient } from '../infrastructure/repositories/certificates-2026.repository';

const rows: Recipient[] = ['primer_puesto', 'voluntario', 'mentor'].map((label, i) => ({
  id: `id-${i}`, name: `Persona ${i}`, role: i ? label : 'ganador', area: i ? '' : 'Primer puesto',
  label, marked: true, generated: false, url: '',
}));

describe('Certificates 2026 Admin', () => {
  it('offers exactly eleven designs and scopes each table to its own section', () => {
    expect(new Set(groups.flatMap(group => group.labels)).size).toBe(11);
    groups.forEach((group, index) => {
      const html = renderToStaticMarkup(<CertificatePanel group={group} rows={rows} busy={false} onGenerate={vi.fn()} />);
      expect(html).toContain(`Persona ${index}`);
      expect(html).not.toContain(`Persona ${(index + 1) % 3}`);
      expect(html).not.toMatch(/correo|enviar certificado|tipo de emisión/i);
    });
  });

  it('uses the same-origin authenticated API with only selected IDs', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ ok: true,
      data: { generated: 1, recovered: 0, skipped: 0, failed: 0, warnings: 0 } })));
    await requestCertificates('a.b.c', ['id-0'], undefined, fetcher);
    expect(fetcher).toHaveBeenCalledExactlyOnceWith('/api/certificates', expect.objectContaining({
      method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer a.b.c' }),
      body: JSON.stringify({ action: 'generate', ids: ['id-0'] }),
    }));
  });

  it('does not retry against a legacy endpoint when the new deployment is missing', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ ok: false, error: 'NOT_CONFIGURED' }), { status: 503 }));
    await expect(requestCertificates('a.b.c', undefined, undefined, fetcher)).rejects.toThrow('/exec');
    expect(fetcher).toHaveBeenCalledOnce();
  });
});
