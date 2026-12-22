/**
 * Generador Oficial de Documentos y Diplomas en PDF para Atletismo Escolar
 * - Planillas de Jueces de Pista (Series y Carriles)
 * - Planillas de Jueces de Campo (3 Intentos y Mejor Marca)
 * - Diplomas de Premiación personalizados en 1 Clic
 * - Memoria Técnica Oficial del Evento
 */

import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatTrackTime, formatFieldDistance } from './timeFormatter';
import { OFFICIAL_EVENTS, isFieldEvent, isRelayEvent } from '../constants/events';
import { evaluateFieldAttempts, rankFieldEventCompetitors, rankTrackEventRunners } from './tieBreaker';
import { computeSchoolMedalTable } from './medalTable';

/**
 * Normaliza cadenas para compatibilidad estricta con fuentes estándar WinAnsi de jsPDF.
 */
function safePdfText(value, fallback = '') {
  if (value === null || value === undefined) return fallback;
  return String(value)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2026]/g, '...')
    .replace(/[\u2713\u2714]/g, 'OK')
    .replace(/[^\x20-\x7E\xA0-\xFF\u2013\u2014\u2022]/g, '')
    .trim();
}

/**
 * Genera la Planilla Oficial de Jueces de Pista en orientación Horizontal
 */
export function generateOfficialTrackSheetPDF(
  event,
  heats = [],
  tournamentInfo = {},
  trackEntries = [],
  rankedAthletes = [],
  genderLabel = ''
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Encabezado institucional deportivo
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 24, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(String(tournamentInfo.name || 'JUEGOS DEPORTIVOS ESCOLARES DE ATLETISMO').toUpperCase(), 14, 10);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(226, 232, 240);
  const ramaText = genderLabel ? `  |  RAMA: ${String(genderLabel).toUpperCase()}` : '';
  doc.text(`PLANILLA TÉCNICA OFICIAL DE PISTA  |  PRUEBA: ${String(event.name || '').toUpperCase()}${ramaText}`, 14, 18);

  // Metadatos del evento
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(9);
  doc.text(`Sede: ${tournamentInfo.venue || 'Estadio Escolar'}`, 14, 30, { maxWidth: 100 });
  doc.text(`Fecha: ${tournamentInfo.date || ''}`, 120, 30);
  doc.text(`Organizador: ${tournamentInfo.organizer || 'Comité Organizador'}`, 175, 30, { maxWidth: 90 });

  let currentY = 34;

  if (heats.length === 0) {
    doc.setFontSize(11);
    doc.setTextColor(100, 116, 139);
    doc.text('No hay series configuradas para esta prueba.', 14, 45);
  } else {
    heats.forEach((heat, heatIdx) => {
      const lanesCountInHeat = (heat.lanes || []).length || 1;
      const estimatedHeatHeight = 16 + Math.min(lanesCountInHeat, 4) * 8;
      if (heatIdx > 0 && currentY + estimatedHeatHeight > 192) {
        doc.addPage();
        currentY = 20;
      }

      // Subtítulo de Serie
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(185, 28, 28); // red-700
      doc.text(`SERIE ${heat.heatNumber || heatIdx + 1}`, 14, currentY + 4);

      const tableBody = (heat.lanes || []).map(lane => {
        const entry = (trackEntries || []).find(e => e.athleteId === lane.id);
        const ranked = (rankedAthletes || []).find(r => r.id === lane.id);

        let timeDisplay = '';
        let placeDisplay = '';
        let notesDisplay = '';

        if (entry) {
          if (entry.status === 'valid' && entry.timeSeconds !== null && entry.timeSeconds !== undefined) {
            timeDisplay = formatTrackTime(entry.timeSeconds);
          } else if (entry.status && entry.status !== 'pending' && entry.status !== 'valid') {
            timeDisplay = entry.status.toUpperCase();
          }

          if (entry.statusReason) {
            notesDisplay = entry.statusReason;
          } else if (entry.status && entry.status !== 'valid' && entry.status !== 'pending') {
            notesDisplay = entry.status.toUpperCase();
          }
        }

        if (ranked && ranked.rank !== undefined && ranked.rank !== null) {
          if (typeof ranked.rank === 'number') {
            placeDisplay = `${ranked.rank}º`;
          } else if (ranked.rank !== 'Pendiente' && ranked.rank !== 'PENDING') {
            placeDisplay = String(ranked.rank);
          }
        }

        return [
          lane.assignedLane || '-',
          lane.bibNumber || lane.dorsal || 'S/N',
          lane.fullName || 'Competidor',
          lane.schoolName || 'Escuela',
          timeDisplay,   // Tiempo oficial si ya corrió, o espacio en blanco si está pendiente
          placeDisplay,  // Lugar oficial calculado o en blanco
          notesDisplay   // Observaciones / DNS / DNF / Descalificado
        ];
      });

      autoTable(doc, {
        startY: currentY + 6,
        head: [['Carril', 'Dorsal', 'Nombre del Alumno / Corredor', 'Escuela de Procedencia', 'Tiempo Oficial', 'Lugar', 'Notas / Faltas']],
        body: tableBody,
        theme: 'grid',
        rowPageBreak: 'avoid',
        styles: { fontSize: 8.5, cellPadding: 2, overflow: 'linebreak' },
        headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
        columnStyles: {
          0: { cellWidth: 14, halign: 'center' },
          1: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
          2: { cellWidth: 66 },
          3: { cellWidth: 58 },
          4: { cellWidth: 28, halign: 'center', fontStyle: 'bold' },
          5: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
          6: { cellWidth: 46 }
        },
        margin: { left: 14, right: 14 }
      });

      currentY = doc.lastAutoTable.finalY + 8;
      if (currentY > 175 && heatIdx < heats.length - 1) {
        doc.addPage();
        currentY = 20;
      }
    });
  }

  // Cuadro de firmas reglamentarias con protección contra desbordamiento en hojas múltiples
  const lastTableY = doc.lastAutoTable ? doc.lastAutoTable.finalY : currentY;
  let footY = Math.max(lastTableY + 12, 182);
  if (footY > 192) {
    doc.addPage();
    footY = 175;
  }
  const signWidth = 65;
  const leftSignCenter = 65;
  const rightSignCenter = pageWidth - 65;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.3);
  doc.line(leftSignCenter - signWidth / 2, footY, leftSignCenter + signWidth / 2, footY);
  doc.line(rightSignCenter - signWidth / 2, footY, rightSignCenter + signWidth / 2, footY);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Juez de Salida / Cronometrador', leftSignCenter, footY + 4, { align: 'center' });
  doc.text('Juez Árbitro de Pista', rightSignCenter, footY + 4, { align: 'center' });

  doc.save(`Planilla_Pista_${event.shortName || 'carrera'}.pdf`);
}

/**
 * Genera la Planilla Oficial de Jueces de Campo (Saltos y Lanzamientos con 3 Intentos)
 */
export function generateOfficialFieldSheetPDF(
  event,
  flight = [],
  tournamentInfo = {},
  fieldEntries = [],
  rankedAthletes = [],
  genderLabel = ''
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Encabezado institucional
  doc.setFillColor(4, 120, 87); // emerald-700
  doc.rect(0, 0, pageWidth, 24, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(String(tournamentInfo.name || 'JUEGOS DEPORTIVOS ESCOLARES DE ATLETISMO').toUpperCase(), 14, 10);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(209, 250, 229);
  const ramaText = genderLabel ? `  |  RAMA: ${String(genderLabel).toUpperCase()}` : '';
  doc.text(`PLANILLA OFICIAL DE CONCURSO DE CAMPO  |  PRUEBA: ${String(event.name || '').toUpperCase()}${ramaText}`, 14, 18);

  // Metadatos
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(9);
  doc.text(`Sede: ${tournamentInfo.venue || 'Campo Escolar'}`, 14, 30, { maxWidth: 92 });
  doc.text(`Reglamento: 3 Intentos oficiales. Gana la MEJOR marca válida.`, 110, 30);
  doc.text(`Fecha: ${tournamentInfo.date || ''}`, 220, 30);

  const tableBody = (flight || []).map((athlete, idx) => {
    const entry = (fieldEntries || []).find(e => e.athleteId === athlete.id);
    const ranked = (rankedAthletes || []).find(r => r.id === athlete.id);

    const attempts = entry?.attempts?.length
      ? entry.attempts
      : (ranked?.attemptsDetails?.length ? ranked.attemptsDetails : (ranked?.attempts || []));
    const getAttemptStr = (att) => {
      if (!att) return '';
      if (att.status === 'foul') return 'X';
      if (att.status === 'pass') return '-';
      if (att.status === 'dns') return 'DNS';
      if (att.value !== null && att.value !== undefined && att.value !== '' && Number(att.value) > 0) {
        return formatFieldDistance(att.value);
      }
      return '';
    };

    const att1 = getAttemptStr(attempts[0]);
    const att2 = getAttemptStr(attempts[1]);
    const att3 = getAttemptStr(attempts[2]);

    const bestMarkStr = ranked?.hasValidMark && ranked?.bestMark > 0
      ? formatFieldDistance(ranked.bestMark)
      : (entry?.bestMark > 0 ? formatFieldDistance(entry.bestMark) : '');

    const secondBestStr = ranked?.hasValidMark && ranked?.secondBestMark > 0
      ? formatFieldDistance(ranked.secondBestMark)
      : '';

    let placeStr = '';
    if (ranked?.rank !== undefined && ranked?.rank !== null) {
      if (typeof ranked.rank === 'number') {
        placeStr = `${ranked.rank}º`;
      } else if (ranked.rank !== 'Pendiente' && ranked.rank !== 'PENDING') {
        placeStr = String(ranked.rank);
      }
    }

    return [
      idx + 1,
      athlete.bibNumber || athlete.dorsal || 'S/N',
      athlete.fullName || 'Competidor',
      athlete.schoolName || 'Escuela',
      att1,
      att2,
      att3,
      bestMarkStr,
      secondBestStr,
      placeStr
    ];
  });

  autoTable(doc, {
    startY: 34,
    head: [[
      'Orden',
      'Dorsal',
      'Nombre del Alumno / Lanzador / Saltador',
      'Escuela',
      'Intento 1',
      'Intento 2',
      'Intento 3',
      'MEJOR MARCA',
      '2ª Marca',
      'Lugar'
    ]],
    body: tableBody,
    theme: 'grid',
    rowPageBreak: 'avoid',
    styles: { fontSize: 8, cellPadding: 2, overflow: 'linebreak' },
    headStyles: { fillColor: [4, 120, 87], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
      1: { cellWidth: 14, halign: 'center', fontStyle: 'bold' },
      2: { cellWidth: 58 },
      3: { cellWidth: 50 },
      4: { cellWidth: 18, halign: 'center' },
      5: { cellWidth: 18, halign: 'center' },
      6: { cellWidth: 18, halign: 'center' },
      7: { cellWidth: 23, halign: 'center', fontStyle: 'bold' },
      8: { cellWidth: 19, halign: 'center' },
      9: { cellWidth: 16, halign: 'center', fontStyle: 'bold' }
    },
    margin: { left: 14, right: 14 }
  });

  // Firmas con protección contra desbordamiento en hojas múltiples
  const lastFieldTableY = doc.lastAutoTable ? doc.lastAutoTable.finalY : 34;
  let footY = Math.max(lastFieldTableY + 12, 182);
  if (footY > 192) {
    doc.addPage();
    footY = 175;
  }
  const signWidth = 65;
  const leftSignCenter = 65;
  const rightSignCenter = pageWidth - 65;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.3);
  doc.line(leftSignCenter - signWidth / 2, footY, leftSignCenter + signWidth / 2, footY);
  doc.line(rightSignCenter - signWidth / 2, footY, rightSignCenter + signWidth / 2, footY);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Juez Jefe de Prueba de Campo', leftSignCenter, footY + 4, { align: 'center' });
  doc.text('Juez Árbitro General', rightSignCenter, footY + 4, { align: 'center' });

  doc.save(`Planilla_Campo_${event.shortName || 'concurso'}.pdf`);
}

/**
 * Genera la Hoja Oficial de Presentación y Premiación de Lugares (Podio) en PDF
 * Diseño minimalista con protagonismo exclusivo para el podio de ganadores (1º Oro, 2º Plata, 3º Bronce),
 * micro-detalles geométricos, tipográficos y vectoriales de alta precisión (sin imágenes).
 */
export function generateAwardPresentationSheetPDF(rankedList = [], event = {}, tournamentInfo = {}, genderLabel = 'Varonil') {
  if (!rankedList || rankedList.length === 0) return;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Marco perimetral fino institucional con acento dorado
  doc.setDrawColor(217, 119, 6); // amber-600
  doc.setLineWidth(0.8);
  doc.rect(10, 10, pageWidth - 20, pageHeight - 20);

  doc.setDrawColor(226, 232, 240); // slate-200
  doc.setLineWidth(0.25);
  doc.rect(12, 12, pageWidth - 24, pageHeight - 24);

  // Micro-detalle 1: Escuadras arquitectónicas ornamentales en las 4 esquinas (vector puro)
  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(0.6);
  // Top-Left
  doc.line(14, 14, 20, 14); doc.line(14, 14, 14, 20);
  // Top-Right
  doc.line(pageWidth - 20, 14, pageWidth - 14, 14); doc.line(pageWidth - 14, 14, pageWidth - 14, 20);
  // Bottom-Left
  doc.line(14, pageHeight - 14, 20, pageHeight - 14); doc.line(14, pageHeight - 14, 14, pageHeight - 20);
  // Bottom-Right
  doc.line(pageWidth - 20, pageHeight - 14, pageWidth - 14, pageHeight - 14); doc.line(pageWidth - 14, pageHeight - 14, pageWidth - 14, pageHeight - 20);

  // Micro-detalle 2: Folio de Certificación y Estatus Oficial
  doc.setFont('courier', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`FOLIO: JDE-${(event.shortName || 'ATLE').toUpperCase()}-2026`, 18, 16.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(4, 120, 87); // emerald-700
  doc.text('CÉDULA CERTIFICADA  •  VALIDEZ OFICIAL', pageWidth - 18, 16.5, { align: 'right' });

  // Encabezado institucional elegante (solo caracteres WinAnsi seguros)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(180, 83, 9); // amber-700
  doc.text('CÉDULA OFICIAL DE PREMIACIÓN Y PODIO DE HONOR', pageWidth / 2, 21, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15.5);
  doc.setTextColor(15, 23, 42); // slate-900
  doc.text(String(tournamentInfo.name || 'JUEGOS DEPORTIVOS ESCOLARES DE ATLETISMO').toUpperCase(), pageWidth / 2, 28, { align: 'center' });

  // Micro-detalle 3: Divisor clásico con rombo central vectorial puro (sin Unicode corrupto)
  const divCenterY = 31.5;
  const cx = pageWidth / 2;
  doc.setDrawColor(245, 158, 11);
  doc.setLineWidth(0.25);
  doc.line(cx - 32, divCenterY, cx - 4.5, divCenterY);
  doc.setFillColor(217, 119, 6);
  doc.triangle(cx, divCenterY - 1.6, cx - 1.6, divCenterY, cx + 1.6, divCenterY, 'F');
  doc.triangle(cx, divCenterY + 1.6, cx - 1.6, divCenterY, cx + 1.6, divCenterY, 'F');
  doc.line(cx + 4.5, divCenterY, cx + 32, divCenterY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105); // slate-600
  doc.text(String(tournamentInfo.organizer || 'Comité Organizador y Supervisión General de Educación Física'), pageWidth / 2, 36, { align: 'center' });

  // Cinta de metadatos de la prueba con fondo pastel suave (ajustada dentro de márgenes)
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(18, 39, pageWidth - 36, 11, 2, 2, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(18, 39, pageWidth - 36, 11, 2, 2, 'S');

  const eventName = (event.name || 'Prueba Oficial').toUpperCase();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(185, 28, 28); // rose-700
  doc.text(`PRUEBA: ${eventName}`, 22, 45.8, { maxWidth: 82 });

  doc.setTextColor(3, 105, 161); // sky-700
  doc.text(`RAMA: ${String(genderLabel || 'OFICIAL').toUpperCase()}`, 106, 45.8, { maxWidth: 42 });

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(180, 83, 9); // amber-700
  doc.text(`FECHA: ${tournamentInfo.date || '2026'}`, 150, 45.8, { maxWidth: 38 });

  doc.setTextColor(4, 120, 87); // emerald-700
  doc.text(`SEDE: ${String(tournamentInfo.venue || 'Estadio Escolar')}`, pageWidth - 22, 45.8, { align: 'right', maxWidth: 68 });

  // Cuadro de Honor: 3 Cajas de Podio Exclusivas (Plata - Oro - Bronce)
  const goldWinner = rankedList[0];
  const silverWinner = rankedList[1];
  const bronzeWinner = rankedList[2];

  const getMarkText = (w) => {
    if (!w) return '--';
    if (w.markFormatted) return w.markFormatted;
    if (w.bestMark !== null && w.bestMark !== undefined) return formatFieldDistance(w.bestMark);
    if (w.timeSeconds !== null && w.timeSeconds !== undefined) return formatTrackTime(w.timeSeconds);
    return w.status ? w.status.toUpperCase() : '--';
  };

  // 2º LUGAR (PLATA) - Columna Izquierda
  {
    const x = 18;
    const y = 56;
    const w = 76;
    const h = 105;

    // Fondo pastel plateado suave
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(x, y, w, h, 3, 3, 'F');
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.8);
    doc.roundedRect(x, y, w, h, 3, 3, 'S');

    // Micro-detalle: Marcadores de esquina en números romanos
    doc.setFont('times', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('II', x + 4, y + 6);
    doc.text('II', x + w - 4, y + 6, { align: 'right' });

    // Cinta superior plateada
    doc.setFillColor(100, 116, 139);
    doc.roundedRect(x + (w / 2) - 27, y - 3.5, 54, 7, 2, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text('2º LUGAR • PLATA', x + (w / 2), y + 1.2, { align: 'center' });

    // Medallón plateado
    doc.setFillColor(226, 232, 240);
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.6);
    doc.circle(x + (w / 2), y + 17, 8, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(51, 65, 85);
    doc.text('2º', x + (w / 2), y + 21, { align: 'center' });

    if (silverWinner) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(15, 23, 42);
      const name = String(silverWinner.fullName || 'Atleta').toUpperCase();
      doc.text(name, x + (w / 2), y + 36, { align: 'center', maxWidth: w - 8 });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      const school = silverWinner.schoolName || 'Escuela Primaria';
      doc.text(school, x + (w / 2), y + 43.5, { align: 'center', maxWidth: w - 8 });

      if (silverWinner.bibNumber) {
        doc.setFont('courier', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(71, 85, 105);
        doc.text(`• DORSAL #${silverWinner.bibNumber} •`, x + (w / 2), y + 50.5, { align: 'center' });
      }

      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      doc.line(x + 10, y + 57, x + w - 10, y + 57);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text('MARCA OFICIAL', x + (w / 2), y + 67, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(20);
      doc.setTextColor(15, 23, 42);
      doc.text(getMarkText(silverWinner), x + (w / 2), y + 80, { align: 'center' });

      if (silverWinner.tieNote) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7);
        doc.setTextColor(100, 116, 139);
        doc.text(silverWinner.tieNote, x + (w / 2), y + 89, { align: 'center' });
      }
    } else {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9);
      doc.setTextColor(148, 163, 184);
      doc.text('Pendiente por definir', x + (w / 2), y + 50, { align: 'center' });
    }
  }

  // 1º LUGAR (ORO) - Columna Centro Protagonista
  {
    const x = 98;
    const y = 53;
    const w = 84;
    const h = 110;

    // Fondo dorado cálido suave
    doc.setFillColor(255, 251, 235);
    doc.roundedRect(x, y, w, h, 3, 3, 'F');
    doc.setDrawColor(245, 158, 11);
    doc.setLineWidth(1.2);
    doc.roundedRect(x, y, w, h, 3, 3, 'S');

    // Micro-detalle: Marcadores de esquina dorados (WinAnsi)
    doc.setFont('times', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(217, 119, 6);
    doc.text('I', x + 5, y + 6.5);
    doc.text('I', x + w - 5, y + 6.5, { align: 'right' });

    // Cinta superior dorada ensanchada para evitar desbordamiento
    doc.setFillColor(217, 119, 6);
    doc.roundedRect(x + (w / 2) - 36, y - 4, 72, 8, 2, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    const isFemaleTitle = String(genderLabel || '').toLowerCase().includes('fem') && !event?.id?.includes('relevo');
    doc.text(isFemaleTitle ? '1º LUGAR • CAMPEONA (ORO)' : '1º LUGAR • CAMPEÓN (ORO)', x + (w / 2), y + 1.5, { align: 'center' });

    // Medallón dorado
    doc.setFillColor(251, 191, 36);
    doc.setDrawColor(217, 119, 6);
    doc.setLineWidth(0.8);
    doc.circle(x + (w / 2), y + 19, 9, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(120, 53, 15);
    doc.text('1º', x + (w / 2), y + 23.5, { align: 'center' });

    if (goldWinner) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13.5);
      doc.setTextColor(15, 23, 42);
      const name = String(goldWinner.fullName || 'Atleta').toUpperCase();
      doc.text(name, x + (w / 2), y + 38, { align: 'center', maxWidth: w - 8 });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(71, 85, 105);
      const school = goldWinner.schoolName || 'Escuela Primaria';
      doc.text(school, x + (w / 2), y + 45.5, { align: 'center', maxWidth: w - 8 });

      if (goldWinner.bibNumber) {
        doc.setFont('courier', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(146, 64, 14);
        doc.text(`• DORSAL #${goldWinner.bibNumber} •`, x + (w / 2), y + 52.5, { align: 'center' });
      }

      doc.setDrawColor(251, 191, 36);
      doc.setLineWidth(0.35);
      doc.line(x + 10, y + 59, x + w - 10, y + 59);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(180, 83, 9);
      doc.text('MARCA OFICIAL RATIFICADA', x + (w / 2), y + 68, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(23);
      doc.setTextColor(120, 53, 15);
      doc.text(getMarkText(goldWinner), x + (w / 2), y + 82, { align: 'center' });

      if (goldWinner.tieNote) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7.5);
        doc.setTextColor(180, 83, 9);
        doc.text(goldWinner.tieNote, x + (w / 2), y + 92, { align: 'center' });
      }
    } else {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9);
      doc.setTextColor(148, 163, 184);
      doc.text('Pendiente por definir', x + (w / 2), y + 50, { align: 'center' });
    }
  }

  // 3º LUGAR (BRONCE) - Columna Derecha
  {
    const x = 186;
    const y = 56;
    const w = 76;
    const h = 105;

    // Fondo pastel cálido bronce
    doc.setFillColor(255, 247, 237);
    doc.roundedRect(x, y, w, h, 3, 3, 'F');
    doc.setDrawColor(180, 83, 9);
    doc.setLineWidth(0.8);
    doc.roundedRect(x, y, w, h, 3, 3, 'S');

    // Micro-detalle: Marcadores de esquina en números romanos
    doc.setFont('times', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(180, 83, 9);
    doc.text('III', x + 4, y + 6);
    doc.text('III', x + w - 4, y + 6, { align: 'right' });

    // Cinta superior bronce
    doc.setFillColor(180, 83, 9);
    doc.roundedRect(x + (w / 2) - 27, y - 3.5, 54, 7, 2, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text('3º LUGAR • BRONCE', x + (w / 2), y + 1.2, { align: 'center' });

    // Medallón bronce
    doc.setFillColor(254, 215, 170);
    doc.setDrawColor(180, 83, 9);
    doc.setLineWidth(0.6);
    doc.circle(x + (w / 2), y + 17, 8, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(124, 45, 18);
    doc.text('3º', x + (w / 2), y + 21, { align: 'center' });

    if (bronzeWinner) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(15, 23, 42);
      const name = String(bronzeWinner.fullName || 'Atleta').toUpperCase();
      doc.text(name, x + (w / 2), y + 36, { align: 'center', maxWidth: w - 8 });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      const school = bronzeWinner.schoolName || 'Escuela Primaria';
      doc.text(school, x + (w / 2), y + 43.5, { align: 'center', maxWidth: w - 8 });

      if (bronzeWinner.bibNumber) {
        doc.setFont('courier', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(180, 83, 9);
        doc.text(`• DORSAL #${bronzeWinner.bibNumber} •`, x + (w / 2), y + 50.5, { align: 'center' });
      }

      doc.setDrawColor(254, 215, 170);
      doc.setLineWidth(0.25);
      doc.line(x + 10, y + 57, x + w - 10, y + 57);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(180, 83, 9);
      doc.text('MARCA OFICIAL', x + (w / 2), y + 67, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(20);
      doc.setTextColor(124, 45, 18);
      doc.text(getMarkText(bronzeWinner), x + (w / 2), y + 80, { align: 'center' });

      if (bronzeWinner.tieNote) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7);
        doc.setTextColor(180, 83, 9);
        doc.text(bronzeWinner.tieNote, x + (w / 2), y + 89, { align: 'center' });
      }
    } else {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9);
      doc.setTextColor(148, 163, 184);
      doc.text('Pendiente por definir', x + (w / 2), y + 50, { align: 'center' });
    }
  }

  // Firmas reglamentarias simétricas
  const footY = 183;
  const signLineWidth = 75;
  const leftCenter = 60;
  const rightCenter = pageWidth - 60;

  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);
  doc.line(leftCenter - (signLineWidth / 2), footY, leftCenter + (signLineWidth / 2), footY);
  doc.line(rightCenter - (signLineWidth / 2), footY, rightCenter + (signLineWidth / 2), footY);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 41, 59);
  doc.text('Coordinador General de Educación Física', leftCenter, footY + 4.5, { align: 'center' });
  doc.text('Juez Árbitro Oficial de Atletismo', rightCenter, footY + 4.5, { align: 'center' });

  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text('Supervisión Escolar Oficial', leftCenter, footY + 8.5, { align: 'center' });
  doc.text('Colegio de Jueces y Cronometraje', rightCenter, footY + 8.5, { align: 'center' });

  // Micro-detalle 5: Nota reglamentaria al pie en tipografía monospace
  doc.setFont('courier', 'normal');
  doc.setFontSize(5.5);
  doc.setTextColor(148, 163, 184);
  doc.text('LINEAMIENTOS TÉCNICOS OFICIALES CONDEBA / FMAA  •  REGISTRO Y CRONOMETRAJE ELECTRÓNICO OFICIAL', pageWidth / 2, 201, { align: 'center' });

  doc.save(`Hoja_Premiacion_${event.shortName || 'Oficial'}.pdf`);
}

/**
 * Genera Diplomas Oficiales de Premiación (1º, 2º y 3º lugar) listos para entregar
 */
export function generateAwardsDiplomasPDF(winners = [], event = {}, tournamentInfo = {}) {
  if (!winners || winners.length === 0) return;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  const medalConfig = {
    1: { name: 'PRIMER LUGAR (MEDALLA DE ORO)', color: [217, 119, 6], ribbon: 'CAMPEÓN' },
    2: { name: 'SEGUNDO LUGAR (MEDALLA DE PLATA)', color: [100, 116, 139], ribbon: 'SUB-CAMPEÓN' },
    3: { name: 'TERCER LUGAR (MEDALLA DE BRONCE)', color: [180, 83, 9], ribbon: 'TERCER LUGAR' }
  };

  winners.slice(0, 3).forEach((winner, idx) => {
    if (idx > 0) doc.addPage();

    const place = (typeof winner.rank === 'number' && winner.rank >= 1 && winner.rank <= 3) ? winner.rank : (idx + 1);
    const config = medalConfig[place] || medalConfig[idx + 1] || medalConfig[1];

    // Marco exterior ceremonial
    doc.setDrawColor(config.color[0], config.color[1], config.color[2]);
    doc.setLineWidth(3);
    doc.rect(10, 10, pageWidth - 20, pageHeight - 20);

    doc.setLineWidth(0.8);
    doc.rect(13, 13, pageWidth - 26, pageHeight - 26);

    // Encabezado
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(15, 23, 42);
    doc.text(String(tournamentInfo.name || 'JUEGOS DEPORTIVOS ESCOLARES DE ATLETISMO').toUpperCase(), pageWidth / 2, 30, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.setTextColor(71, 85, 105);
    doc.text('EL COMITÉ ORGANIZADOR Y LA SUPERVISIÓN DE EDUCACIÓN FÍSICA OTORGAN EL PRESENTE', pageWidth / 2, 40, { align: 'center' });

    // Título DIPLOMA DE RECONOCIMIENTO
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(28);
    doc.setTextColor(config.color[0], config.color[1], config.color[2]);
    doc.text('DIPLOMA DE PREMIACIÓN', pageWidth / 2, 54, { align: 'center' });

    // Distinción de lugar
    doc.setFontSize(14);
    doc.setTextColor(30, 41, 59);
    doc.text(`POR HABER OBTENIDO EL ${config.name}`, pageWidth / 2, 66, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(12);
    doc.text('A:', pageWidth / 2, 78, { align: 'center' });

    // Nombre del alumno premiado
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(24);
    doc.setTextColor(185, 28, 28); // red-700
    doc.text(String(winner.fullName || 'Alumno Competidor').toUpperCase(), pageWidth / 2, 92, { align: 'center' });

    // Escuela
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(13);
    doc.setTextColor(51, 65, 85);
    doc.text(`Representando a: ${winner.schoolName || 'Escuela Primaria'}`, pageWidth / 2, 104, { align: 'center' });

    // Detalles de la prueba y marca oficial
    const markLabel = winner.markFormatted || (winner.bestMark ? formatFieldDistance(winner.bestMark) : formatTrackTime(winner.timeSeconds));
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(`En la prueba: ${event.name || 'Prueba Oficial'}`, pageWidth / 2, 118, { align: 'center' });
    doc.text(`Con una marca / tiempo oficial de: ${markLabel}`, pageWidth / 2, 126, { align: 'center' });

    if (winner.tieNote) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text(`* ${winner.tieNote}`, pageWidth / 2, 134, { align: 'center' });
    }

    // Fecha y firmas
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    doc.text(`${tournamentInfo.venue || 'Ciudad'}, a ${tournamentInfo.date || '2026'}`, pageWidth / 2, 146, { align: 'center' });

    const signY = 175;
    doc.setLineWidth(0.4);
    doc.setDrawColor(100, 116, 139);
    doc.line(40, signY, 110, signY);
    doc.line(pageWidth - 110, signY, pageWidth - 40, signY);

    doc.setFontSize(9);
    doc.text('Coordinador General de Educación Física', 75, signY + 5, { align: 'center' });
    doc.text('Juez Árbitro Oficial del Torneo', pageWidth - 75, signY + 5, { align: 'center' });
  });

  doc.save(`Diplomas_${event.shortName || 'Premiacion'}.pdf`);
}

/**
 * Genera la Planilla Oficial del Padrón General de Atletas en PDF
 */
export function generateMasterAthletesRosterPDF(athletes = [], schools = [], tournamentInfo = {}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Encabezado institucional
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 24, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(String(tournamentInfo.name || 'JUEGOS DEPORTIVOS ESCOLARES DE ATLETISMO').toUpperCase(), 14, 10);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(226, 232, 240);
  doc.text(`PADRÓN GENERAL OFICIAL DE COMPETIDORES INSCRITOS  |  TOTAL: ${athletes.length} ATLETAS`, 14, 18);

  // Metadatos
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(8.5);
  doc.text(`Sede: ${tournamentInfo.venue || 'Estadio Escolar'}`, 14, 30);
  doc.text(`Fecha: ${tournamentInfo.date || new Date().toLocaleDateString('es-MX')}`, 120, 30);
  doc.text(`Organizador: ${tournamentInfo.organizer || 'Comité Organizador'}`, 200, 30);

  const tableBody = athletes.map((ath, idx) => {
    const school = schools.find(s => s.id === ath.schoolId);
    const eventNames = (ath.eventIds || []).map(eId => {
      const ev = OFFICIAL_EVENTS.find(e => e.id === eId);
      return ev ? ev.name : eId;
    }).join(' • ');

    return [
      idx + 1,
      ath.bibNumber ? `#${ath.bibNumber}` : 'S/N',
      ath.fullName,
      ath.gender === 'F' ? 'Fem' : 'Var',
      ath.schoolGrade ? `${ath.schoolGrade}°` : '-',
      school?.shortName || school?.name || ath.schoolName || 'Sin Escuela',
      eventNames || 'Sin pruebas',
      '' // Cotejo / Firma
    ];
  });

  autoTable(doc, {
    startY: 34,
    head: [['#', 'Dorsal', 'Nombre Completo del Atleta', 'Rama', 'Grado', 'Escuela Primaria', 'Pruebas Inscritas', 'Cotejo']],
    body: tableBody,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42], overflow: 'linebreak' },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 15, halign: 'center', fontStyle: 'bold' },
      2: { cellWidth: 55, fontStyle: 'bold' },
      3: { cellWidth: 14, halign: 'center' },
      4: { cellWidth: 14, halign: 'center' },
      5: { cellWidth: 46 },
      6: { cellWidth: 68 },
      7: { cellWidth: 20, halign: 'center' }
    },
    margin: { left: 14, right: 14 }
  });

  doc.save(`Padron_Oficial_Atletas_${Date.now()}.pdf`);
}

/**
 * Genera el Medallero General Oficial por Escuelas en PDF (Horizontal Carta)
 */
export function generateSchoolMedalTablePDF(medalTable = [], tournamentInfo = {}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Encabezado institucional
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 24, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13.5);
  doc.setFont('helvetica', 'bold');
  doc.text(safePdfText(tournamentInfo.name, 'JUEGOS DEPORTIVOS ESCOLARES DE ATLETISMO').toUpperCase(), 14, 10);

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(251, 191, 36); // amber-400
  doc.text('MEDALLERO GENERAL OFICIAL POR ESCUELAS', 14, 18);

  // Metadatos
  const modeLabel = tournamentInfo.categoryGroupingMode === 'by_grades'
    ? 'Por Categorías (Menor 3°-4° / Mayor 5°-6°)'
    : 'Categoría Única (Primaria)';

  doc.setTextColor(30, 41, 59);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Sede: ${safePdfText(tournamentInfo.venue, 'Estadio Escolar')}`, 14, 30);
  doc.text(`Fecha: ${safePdfText(tournamentInfo.date, new Date().toLocaleDateString('es-MX'))}`, 110, 30);
  doc.text(`Modalidad: ${modeLabel}`, 175, 30);

  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Sistema de puntuación escolar: Oro = 5 pts  •  Plata = 3 pts  •  Bronce = 1 pt  •  Criterio de desempate: Oro, Plata, Bronce, Puntos.', 14, 36);

  const tableBody = (medalTable || []).map((row, idx) => [
    row.rank ? `${row.rank}º` : `${idx + 1}º`,
    safePdfText(row.schoolName, 'Escuela Primaria'),
    [safePdfText(row.cct), safePdfText(row.zone)].filter(Boolean).join(' • ') || '-',
    row.gold ?? 0,
    row.silver ?? 0,
    row.bronze ?? 0,
    row.totalMedals ?? 0,
    row.points ?? 0
  ]);

  autoTable(doc, {
    startY: 40,
    head: [['Pos', 'Escuela Primaria', 'CCT / Zona', 'Oro', 'Plata', 'Bronce', 'Total', 'Puntos']],
    body: tableBody.length > 0 ? tableBody : [['-', 'Sin escuelas registradas', '-', 0, 0, 0, 0, 0]],
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [15, 23, 42], overflow: 'linebreak' },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 96, fontStyle: 'bold' },
      2: { cellWidth: 55, halign: 'center' },
      3: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
      4: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
      5: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
      6: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
      7: { cellWidth: 18, halign: 'center', fontStyle: 'bold' }
    },
    didParseCell: (data) => {
      if (data.section === 'body' && medalTable[data.row.index]) {
        const rankNum = medalTable[data.row.index].rank;
        const hasMedals = (medalTable[data.row.index].totalMedals || 0) > 0;
        if (hasMedals && rankNum === 1) {
          data.cell.styles.fillColor = [254, 243, 199]; // amber-100
        } else if (hasMedals && rankNum === 2) {
          data.cell.styles.fillColor = [241, 245, 249]; // slate-100
        } else if (hasMedals && rankNum === 3) {
          data.cell.styles.fillColor = [255, 237, 213]; // orange-100
        }
      }
    },
    margin: { left: 14, right: 14, bottom: 28 }
  });

  // Bloque de firmas oficiales al pie
  const finalY = Math.min(Math.max((doc.lastAutoTable?.finalY || 120) + 18, 165), pageHeight - 24);
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.35);
  doc.line(28, finalY, 102, finalY);
  doc.line(pageWidth - 102, finalY, pageWidth - 28, finalY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('Coordinador General del Evento', 65, finalY + 4.5, { align: 'center' });
  doc.text('Juez Árbitro Oficial / Mesa de Control', pageWidth - 65, finalY + 4.5, { align: 'center' });

  doc.setFontSize(7);
  doc.setTextColor(148, 163, 184);
  doc.text('Atletismo Escolar Pro  •  Documento Oficial de Resultados', pageWidth / 2, pageHeight - 7, { align: 'center' });

  doc.save(`Medallero_Oficial_Escuelas_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/**
 * Genera la Memoria Técnica Completa del Torneo en PDF multi-página (Horizontal Carta)
 * Incluye portada/KPIs, Medallero General y resultados oficiales por cada prueba con registros.
 */
export function generateCompleteTournamentReportPDF({
  tournament = {},
  schools = [],
  athletes = [],
  relays = [],
  results = {}
} = {}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const isByGrades = tournament?.categoryGroupingMode === 'by_grades';
  const medalTable = computeSchoolMedalTable({ athletes, schools, relays, results, tournament });

  const drawTopHeader = (subtitle) => {
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pageWidth, 22, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.text(safePdfText(tournament.name, 'JUEGOS DEPORTIVOS ESCOLARES DE ATLETISMO').toUpperCase(), 14, 9.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(226, 232, 240);
    doc.text(safePdfText(subtitle), 14, 16.5);
  };

  // --- PÁGINA 1: PORTADA Y RESUMEN EJECUTIVO ---
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 42, 'F');
  doc.setFillColor(244, 63, 94); // rose-500 accent bar
  doc.rect(0, 42, pageWidth, 2.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text('MEMORIA TÉCNICA OFICIAL DEL TORNEO', pageWidth / 2, 19, { align: 'center' });
  doc.setFontSize(12);
  doc.setTextColor(251, 191, 36);
  doc.text(safePdfText(tournament.name, 'JUEGOS DEPORTIVOS ESCOLARES DE ATLETISMO').toUpperCase(), pageWidth / 2, 29, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(226, 232, 240);
  doc.text(
    `Sede: ${safePdfText(tournament.venue, 'Estadio Escolar')}   •   Fecha: ${safePdfText(tournament.date, new Date().toLocaleDateString('es-MX'))}   •   Organizador: ${safePdfText(tournament.organizer, 'Comité Organizador')}`,
    pageWidth / 2,
    36.5,
    { align: 'center' }
  );

  // KPIs
  const totalRecordedEvents = OFFICIAL_EVENTS.filter(ev => {
    const res = results[ev.id] || {};
    return (res.trackEntries || []).some(e => e.status === 'valid' || e.status === 'dns' || e.status === 'dq') ||
      (res.fieldEntries || []).some(e => (e.attempts || []).some(a => a && a.status && a.status !== 'pending'));
  }).length;

  const kpis = [
    { label: 'ESCUELAS', value: String(schools.length), color: [16, 185, 129] },
    { label: 'ATLETAS INSCRITOS', value: String(athletes.length), color: [14, 165, 233] },
    { label: 'RELEVOS 4x75m', value: String((relays || []).length), color: [99, 102, 241] },
    { label: 'PRUEBAS C/ RESULTADOS', value: `${totalRecordedEvents} / 11`, color: [245, 158, 11] }
  ];

  const cardW = 58;
  const gap = 6;
  const startX = (pageWidth - (cardW * 4 + gap * 3)) / 2;
  kpis.forEach((kpi, idx) => {
    const x = startX + idx * (cardW + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.4);
    doc.roundedRect(x, 58, cardW, 28, 3, 3, 'FD');
    doc.setFillColor(kpi.color[0], kpi.color[1], kpi.color[2]);
    doc.rect(x, 58, cardW, 2.2, 'F');
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(kpi.label, x + cardW / 2, 67, { align: 'center' });
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(18);
    doc.text(kpi.value, x + cardW / 2, 79, { align: 'center' });
  });

  // Medallero resumen en portada
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('MEDALLERO GENERAL OFICIAL POR ESCUELAS', 14, 100);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Modalidad: ${isByGrades ? 'Por Categorías (Infantil Menor 3°-4° / Infantil Mayor 5°-6°)' : 'Categoría Única (Primaria)'}  •  Oro: 5 pts  •  Plata: 3 pts  •  Bronce: 1 pt`,
    14,
    105.5
  );

  autoTable(doc, {
    startY: 109,
    head: [['Pos', 'Escuela Primaria', 'CCT / Zona', 'Atletas', 'Oro', 'Plata', 'Bronce', 'Total', 'Puntos']],
    body: medalTable.length > 0
      ? medalTable.map((r, i) => [
          `${r.rank || i + 1}º`,
          safePdfText(r.schoolName, 'Escuela Primaria'),
          [safePdfText(r.cct), safePdfText(r.zone)].filter(Boolean).join(' • ') || '-',
          r.athletesCount ?? 0,
          r.gold ?? 0,
          r.silver ?? 0,
          r.bronze ?? 0,
          r.totalMedals ?? 0,
          r.points ?? 0
        ])
      : [['-', 'Sin escuelas registradas', '-', 0, 0, 0, 0, 0, 0]],
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42] },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 14, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 88, fontStyle: 'bold' },
      2: { cellWidth: 50, halign: 'center' },
      3: { cellWidth: 16, halign: 'center' },
      4: { cellWidth: 15, halign: 'center', fontStyle: 'bold' },
      5: { cellWidth: 15, halign: 'center', fontStyle: 'bold' },
      6: { cellWidth: 17, halign: 'center', fontStyle: 'bold' },
      7: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
      8: { cellWidth: 18, halign: 'center', fontStyle: 'bold' }
    },
    margin: { left: 14, right: 14, bottom: 20 }
  });

  // --- PÁGINAS SIGUIENTES: RESULTADOS POR PRUEBA ---
  let addedAnyEventSection = false;
  let sectionsOnCurrentPage = 0;

  OFFICIAL_EVENTS.forEach(ev => {
    const eventResults = results[ev.id] || {};
    const field = isFieldEvent(ev.id);
    const relay = isRelayEvent(ev.id);

    const groups = relay
      ? [{ label: 'Única', gender: null, category: null }]
      : ['M', 'F'].flatMap(g =>
          isByGrades
            ? [
                { label: `${g === 'F' ? 'Femenil' : 'Varonil'} • Infantil Menor 3°-4°`, gender: g, category: 'infantil_menor' },
                { label: `${g === 'F' ? 'Femenil' : 'Varonil'} • Infantil Mayor 5°-6°`, gender: g, category: 'infantil_mayor' }
              ]
            : [{ label: g === 'F' ? 'Femenil' : 'Varonil', gender: g, category: null }]
        );

    groups.forEach(grp => {
      let ranked = [];
      if (relay) {
        const enrolledRelays = (relays || []).filter(r => r.eventId === ev.id);
        const trackData = eventResults.trackEntries || [];
        const evaluated = enrolledRelays.map(r => {
          const sch = schools.find(s => s.id === r.schoolId);
          const found = trackData.find(e => e.athleteId === r.id);
          const memberObjs = (r.members || []).map(id => athletes.find(a => a.id === id)).filter(Boolean);
          return {
            id: r.id,
            bibNumber: memberObjs.map(m => m.bibNumber).filter(Boolean).join('/') || 'EQ',
            fullName: safePdfText(`Equipo ${r.schoolName || sch?.name || 'Escuela'}`),
            schoolName: safePdfText(memberObjs.map(m => m.fullName.split(' ')[0]).join(', ') || sch?.name || 'Escuela Primaria'),
            timeSeconds: found?.timeSeconds || null,
            status: found?.status || (found?.timeSeconds ? 'valid' : 'pending'),
            statusReason: found?.statusReason || ''
          };
        });
        const hasAny = evaluated.some(e => e.status !== 'pending' || e.timeSeconds > 0);
        if (!hasAny) return;
        ranked = rankTrackEventRunners(evaluated);
      } else {
        const subset = athletes.filter(ath => {
          if (!(ath.eventIds || []).includes(ev.id)) return false;
          if (ath.gender !== grp.gender) return false;
          if (grp.category) {
            const gradeStr = String(ath.schoolGrade || '').trim();
            const athCat = ath.categoryId === 'infantil_menor' || ['1', '2', '3', '4'].includes(gradeStr)
              ? 'infantil_menor'
              : 'infantil_mayor';
            if (athCat !== grp.category) return false;
          }
          return true;
        });
        if (subset.length === 0) return;

        if (field) {
          const fieldData = eventResults.fieldEntries || [];
          const evaluated = subset.map(ath => {
            const sch = schools.find(s => s.id === ath.schoolId);
            const found = fieldData.find(e => e.athleteId === ath.id);
            const tech = evaluateFieldAttempts(found?.attempts || []);
            return {
              ...ath,
              ...tech,
              schoolName: safePdfText(sch?.name || ath.schoolName || 'Escuela Primaria')
            };
          });
          const hasAny = evaluated.some(e => !e.isPending);
          if (!hasAny) return;
          ranked = rankFieldEventCompetitors(evaluated);
        } else {
          const trackData = eventResults.trackEntries || [];
          const evaluated = subset.map(ath => {
            const sch = schools.find(s => s.id === ath.schoolId);
            const found = trackData.find(e => e.athleteId === ath.id);
            return {
              ...ath,
              schoolName: safePdfText(sch?.name || ath.schoolName || 'Escuela Primaria'),
              timeSeconds: found?.timeSeconds || null,
              status: found?.status || (found?.timeSeconds ? 'valid' : 'pending'),
              statusReason: found?.statusReason || ''
            };
          });
          const hasAny = evaluated.some(e => (e.status && e.status !== 'pending') || e.timeSeconds > 0);
          if (!hasAny) return;
          ranked = rankTrackEventRunners(evaluated);
        }
      }

      if (!addedAnyEventSection || sectionsOnCurrentPage >= 1) {
        doc.addPage();
        drawTopHeader(`RESULTADOS OFICIALES POR PRUEBA  •  ${safePdfText(ev.name).toUpperCase()} (${grp.label})`);
        sectionsOnCurrentPage = 0;
        addedAnyEventSection = true;
      }

      const startY = 30;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text(`${safePdfText(ev.name)} — ${grp.label}`, 14, startY);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        field
          ? 'Prueba de Campo (3 intentos oficiales, clasifica mejor marca válida)'
          : 'Prueba de Pista (clasificación por menor tiempo oficial)',
        14,
        startY + 4.5
      );

      const body = ranked.map(item => {
        const markStr = field
          ? (item.hasValidMark
              ? formatFieldDistance(item.bestMark)
              : item.isPending
              ? 'Pendiente'
              : item.hasOnlyFouls
              ? 'SM'
              : item.hasOnlyPasses
              ? 'PASA'
              : 'DNS')
          : (item.status === 'valid' && item.timeSeconds
              ? formatTrackTime(item.timeSeconds)
              : item.status === 'pending'
              ? 'Pendiente'
              : safePdfText((item.status || 'DNS').toUpperCase()));

        return [
          typeof item.rank === 'number' ? `${item.rank}º` : safePdfText(item.rank, '-'),
          item.bibNumber ? `#${safePdfText(item.bibNumber)}` : 'S/N',
          safePdfText(item.fullName, 'Competidor'),
          safePdfText(item.schoolName, 'Escuela Primaria'),
          markStr,
          safePdfText(item.tieNote, '-')
        ];
      });

      autoTable(doc, {
        startY: startY + 7,
        head: [['Lugar', 'Dorsal', 'Competidor / Equipo', 'Escuela / Postas', 'Marca Oficial', 'Observación / Desempate']],
        body,
        theme: 'grid',
        styles: { fontSize: 7.5, cellPadding: 1.8, textColor: [15, 23, 42], overflow: 'linebreak' },
        headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: {
          0: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
          1: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
          2: { cellWidth: 66, fontStyle: 'bold' },
          3: { cellWidth: 68 },
          4: { cellWidth: 26, halign: 'center', fontStyle: 'bold' },
          5: { cellWidth: 55 }
        },
        margin: { left: 14, right: 14, bottom: 20 }
      });

      sectionsOnCurrentPage++;
    });
  });

  // Página final de validación y firmas reglamentarias
  doc.addPage();
  drawTopHeader('VALIDACIÓN OFICIAL Y FIRMAS DEL COMITÉ TÉCNICO');
  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    'Los suscritos certifican que las marcas, tiempos y clasificaciones contenidos en esta Memoria Técnica fueron registrados y verificados conforme al Reglamento Oficial CONDEBA / World Athletics adaptado a nivel Primaria.',
    pageWidth / 2,
    56,
    { align: 'center', maxWidth: pageWidth - 60 }
  );

  const signY = 120;
  const sigCols = [50, pageWidth / 2, pageWidth - 50];
  const sigTitles = [
    'Coordinador General\nde Educación Física',
    'Juez Árbitro Oficial\nMesa de Control',
    'Representante de\nSupervisión Escolar'
  ];

  sigCols.forEach((cx, idx) => {
    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.4);
    doc.line(cx - 32, signY, cx + 32, signY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(sigTitles[idx], cx, signY + 6, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Nombre y Firma', cx, signY + 16, { align: 'center' });
  });

  // Numeración de páginas
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Atletismo Escolar Pro  •  Memoria Técnica Oficial  •  Página ${p} de ${totalPages}`,
      pageWidth / 2,
      pageHeight - 6,
      { align: 'center' }
    );
  }

  doc.save(`Memoria_Tecnica_Oficial_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/**
 * Genera Dorsales Recortables en cuadrícula 2x2 (4 dorsales por página Carta Vertical)
 */
export function generateAthleteBibsPDF(athletes = [], schools = [], tournamentInfo = {}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth(); // 215.9
  const pageHeight = doc.internal.pageSize.getHeight(); // 279.4

  const marginX = 8;
  const marginY = 8;
  const gapX = 4;
  const gapY = 4;
  const cardW = (pageWidth - marginX * 2 - gapX) / 2;
  const cardH = (pageHeight - marginY * 2 - gapY) / 2;

  const list = Array.isArray(athletes) ? athletes : [];
  if (list.length === 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('No hay atletas para generar dorsales.', pageWidth / 2, 40, { align: 'center' });
    doc.save('Dorsales_Atletas.pdf');
    return;
  }

  const tournamentTitle = safePdfText(tournamentInfo.name, 'ATLETISMO ESCOLAR PRO').toUpperCase();

  list.forEach((ath, idx) => {
    const posInPage = idx % 4;
    if (idx > 0 && posInPage === 0) doc.addPage();

    const col = posInPage % 2;
    const row = Math.floor(posInPage / 2);
    const x = marginX + col * (cardW + gapX);
    const y = marginY + row * (cardH + gapY);
    const centerX = x + cardW / 2;

    const school = schools.find(s => s.id === ath.schoolId);
    const schoolLabel = safePdfText(school?.shortName || school?.name || ath.schoolName, 'Escuela Primaria');
    const genderLabel = ath.gender === 'F' ? 'FEMENIL' : 'VARONIL';
    const gradeLabel = ath.schoolGrade ? `${ath.schoolGrade}° GRADO` : '';
    const bibText = ath.bibNumber ? String(ath.bibNumber) : 'S/N';
    const eventShorts = (ath.eventIds || [])
      .map(id => {
        const ev = OFFICIAL_EVENTS.find(e => e.id === id);
        return ev ? safePdfText(ev.shortName || ev.name) : safePdfText(id);
      })
      .filter(Boolean)
      .join('  •  ');

    // Marco exterior punteado de recorte
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.35);
    doc.setLineDashPattern([2, 1.5], 0);
    doc.rect(x, y, cardW, cardH);
    doc.setLineDashPattern([], 0);

    // Guías de perforación (esquinas del dorsal)
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.3);
    [
      [x + 6, y + 6],
      [x + cardW - 6, y + 6],
      [x + 6, y + cardH - 6],
      [x + cardW - 6, y + cardH - 6]
    ].forEach(([cx, cy]) => doc.circle(cx, cy, 1.6, 'S'));

    // Banda superior institucional (azul para varonil, rosa para femenil)
    const isFemale = ath.gender === 'F';
    doc.setFillColor(isFemale ? 225 : 15, isFemale ? 29 : 23, isFemale ? 72 : 42);
    doc.rect(x + 3, y + 3, cardW - 6, 16, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(tournamentTitle, centerX, y + 10, { align: 'center', maxWidth: cardW - 14 });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(241, 245, 249);
    doc.text('DORSAL OFICIAL DE COMPETENCIA', centerX, y + 15.5, { align: 'center' });

    // Badge Rama / Grado
    const badgeText = [genderLabel, gradeLabel].filter(Boolean).join('  •  ');
    doc.setFillColor(isFemale ? 255 : 240, isFemale ? 241 : 249, isFemale ? 242 : 255);
    doc.setDrawColor(isFemale ? 253 : 186, isFemale ? 164 : 230, isFemale ? 175 : 253);
    doc.roundedRect(centerX - 30, y + 24, 60, 8, 2, 2, 'FD');
    doc.setTextColor(isFemale ? 190 : 3, isFemale ? 18 : 105, isFemale ? 60 : 161);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(badgeText, centerX, y + 29.3, { align: 'center' });

    // Número de dorsal gigante (56pt)
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(56);
    doc.text(bibText, centerX, y + 66, { align: 'center' });

    // Línea divisoria sutil
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.35);
    doc.line(x + 12, y + 76, x + cardW - 12, y + 76);

    // Nombre completo del competidor
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(safePdfText(ath.fullName, 'Atleta').toUpperCase(), centerX, y + 86, {
      align: 'center',
      maxWidth: cardW - 16
    });

    // Escuela
    doc.setTextColor(71, 85, 105);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(schoolLabel, centerX, y + 98, { align: 'center', maxWidth: cardW - 16 });

    // Pruebas inscritas al pie
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x + 8, y + cardH - 22, cardW - 16, 14, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text('PRUEBAS INSCRITAS', centerX, y + cardH - 17, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(30, 41, 59);
    doc.text(eventShorts || 'Sin pruebas asignadas', centerX, y + cardH - 11.5, {
      align: 'center',
      maxWidth: cardW - 22
    });
  });

  doc.save(`Dorsales_Atletas_${list.length}_${new Date().toISOString().slice(0, 10)}.pdf`);
}
