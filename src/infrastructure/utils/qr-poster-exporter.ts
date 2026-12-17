/**
 * Utilidad para exportar códigos QR de asistencia como afiches PNG de alta resolución
 * (1200x1600 px, listos para imprimir en A4/A5) e imprimirlos limpiamente.
 */

export interface QrPosterMetadata {
  sessionId: string;
  sessionName: string;
  schedule: string;
  description: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function loadSvgAsImage(svgElement: SVGSVGElement): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const serializer = new XMLSerializer();
    let svgString = serializer.serializeToString(svgElement);
    if (!svgString.includes('xmlns="http://www.w3.org/2000/svg"')) {
      svgString = svgString.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

export async function renderQrPosterDataUrl(
  svgElement: SVGSVGElement,
  meta: QrPosterMetadata
): Promise<string> {
  const width = 1200;
  const height = 1600;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el contexto 2D para generar el afiche QR.');
  }

  // Fondo blanco nítido
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Banda superior de marca
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, width, 175);

  ctx.fillStyle = '#CBFB45';
  ctx.fillRect(0, 175, width, 12);

  // Encabezado del evento
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 44px Inter, system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('INNOVATHON MOLLENDO 2026', width / 2, 86);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '600 24px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('CONTROL DE ASISTENCIA OFICIAL', width / 2, 134);

  // Badge de horario
  const pillText = meta.schedule.toUpperCase();
  ctx.font = '700 26px Inter, system-ui, -apple-system, sans-serif';
  const pillWidth = Math.max(360, ctx.measureText(pillText).width + 72);
  const pillX = (width - pillWidth) / 2;
  const pillY = 235;
  drawRoundedRect(ctx, pillX, pillY, pillWidth, 56, 28);
  ctx.fillStyle = '#EEF2FF';
  ctx.fill();
  ctx.strokeStyle = '#C7D2FE';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#4338CA';
  ctx.fillText(pillText, width / 2, pillY + 37);

  // Título de la sesión
  ctx.fillStyle = '#0F172A';
  ctx.font = '800 64px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText(meta.sessionName, width / 2, 375);

  // Descripción
  ctx.fillStyle = '#475569';
  ctx.font = '500 26px Inter, system-ui, -apple-system, sans-serif';
  const descLines = wrapText(ctx, meta.description, 940);
  descLines.slice(0, 2).forEach((line, idx) => {
    ctx.fillText(line, width / 2, 428 + idx * 36);
  });

  // Marco del QR
  const frameSize = 780;
  const frameX = (width - frameSize) / 2;
  const frameY = 495;
  drawRoundedRect(ctx, frameX, frameY, frameSize, frameSize, 32);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 5;
  ctx.stroke();

  // Dibujar QR
  const qrImg = await loadSvgAsImage(svgElement);
  const qrPadding = 36;
  ctx.drawImage(
    qrImg,
    frameX + qrPadding,
    frameY + qrPadding,
    frameSize - qrPadding * 2,
    frameSize - qrPadding * 2
  );

  // Caja de instrucciones
  const infoX = 120;
  const infoY = 1320;
  const infoW = width - 240;
  const infoH = 155;
  drawRoundedRect(ctx, infoX, infoY, infoW, infoH, 22);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 28px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('Escanea el código QR con la cámara de tu celular', width / 2, infoY + 56);

  ctx.fillStyle = '#334155';
  ctx.font = '500 25px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('Ingresa tu número de DNI (8 dígitos) para registrar tu asistencia.', width / 2, infoY + 106);

  // Pie de página
  ctx.fillStyle = '#64748B';
  ctx.font = '600 21px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText(`Innovathon Mollendo 2026  ·  Sesión: ${meta.sessionName}`, width / 2, 1545);

  return canvas.toDataURL('image/png');
}

export function buildQrFilename(sessionId: string): string {
  const safe = sessionId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `QR_Innovathon_${safe}.png`;
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function printPosterDataUrl(dataUrl: string, title: string): void {
  const printWin = window.open('', '_blank', 'width=900,height=1100');
  if (!printWin) {
    window.print();
    return;
  }
  printWin.document.write(`<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Afiche QR - ${title}</title>
    <style>
      @page { size: A4 portrait; margin: 10mm; }
      html, body { margin: 0; padding: 0; background: #ffffff; height: 100%; }
      body { display: flex; align-items: center; justify-content: center; }
      img { max-width: 100%; max-height: 98vh; object-fit: contain; display: block; }
    </style>
  </head>
  <body>
    <img src="${dataUrl}" alt="QR ${title}" onload="window.focus(); window.print();" />
  </body>
</html>`);
  printWin.document.close();
}
