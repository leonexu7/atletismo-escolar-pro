/**
 * Gestor de Importación y Exportación de Excel / CSV para Maestros y Entrenadores
 * Compatible con la biblioteca xlsx (SheetJS).
 */

import * as XLSX from 'xlsx';
import { OFFICIAL_EVENTS } from '../constants/events';
import { formatBirthDateWithAge } from './timeFormatter';

export function downloadExcelRegistrationTemplate() {
  const wb = XLSX.utils.book_new();

  // Hoja 1: Instrucciones y Catálogo de Pruebas
  const instructionsData = [
    ['JUEGOS DEPORTIVOS ESCOLARES DE ATLETISMO - PLANTILLA OFICIAL DE INSCRIPCIÓN'],
    [''],
    ['INSTRUCCIONES PARA EL MAESTRO / ENTRENADOR:'],
    ['1. Capture los datos de sus alumnos en la hoja "Atletas".'],
    ['2. En la columna "Sexo", use "M" para Varonil o "F" para Femenil.'],
    ['3. En las columnas de pruebas, marque con una "X" o "SI" las pruebas en las que participará el alumno.'],
    ['4. Máximo 2 pruebas individuales y máximo 2 pruebas de equipo / relevos por alumno.'],
    [''],
    ['CATÁLOGO DE PRUEBAS DISPONIBLES:'],
    ['Código', 'Nombre Oficial de la Prueba', 'Tipo', 'Reglas'],
    ['75m', '75 Metros Planos', 'Pista', 'Velocidad'],
    ['150m', '150 Metros Planos', 'Pista', 'Velocidad Curva'],
    ['300m', '300 Metros Planos', 'Pista', 'Velocidad Prolongada'],
    ['600m', '600 Metros Planos', 'Pista', 'Medio Fondo'],
    ['longitud', 'Salto de Longitud', 'Campo', '3 Intentos (Mejor marca)'],
    ['bala', 'Impulso de Bala (6 lbs)', 'Campo', '3 Intentos (Mejor marca)'],
    ['disco', 'Lanzamiento de Disco (600g)', 'Campo', '3 Intentos (Mejor marca)'],
    ['pelota', 'Lanzamiento de Pelota (#5)', 'Campo', '3 Intentos (Mejor marca)']
  ];

  const wsInstructions = XLSX.utils.aoa_to_sheet(instructionsData);

  // Hoja 2: Atletas con columnas estructuradas
  const athletesHeader = [
    ['DATOS DE LA ESCUELA:', 'Nombre de la Escuela:', '', 'Zona Escolar:', '', 'Profesor(a):', ''],
    [''],
    [
      'Dorsal (Opcional)',
      'Nombre Completo del Alumno',
      'Sexo (M/F)',
      'Grado (1-6)',
      'Fecha Nacimiento (AAAA-MM-DD)',
      '75m',
      '150m',
      '300m',
      '600m',
      'Salto Longitud',
      'Impulso Bala',
      'Lanz. Disco',
      'Lanz. Pelota'
    ],
    // Ejemplos de llenado
    ['101', 'Juan Carlos Pérez Gómez', 'M', '5', '2014-05-12', 'X', '', '', '', 'X', '', '', ''],
    ['102', 'María Fernanda Ruiz López', 'F', '6', '2013-09-24', '', '', '', 'X', '', '', '', 'X']
  ];

  const wsAthletes = XLSX.utils.aoa_to_sheet(athletesHeader);

  // Anchos de columna sugeridos
  wsAthletes['!cols'] = [
    { wch: 16 }, // Dorsal
    { wch: 32 }, // Nombre
    { wch: 12 }, // Sexo
    { wch: 12 }, // Grado
    { wch: 22 }, // Fecha Nac
    { wch: 8 },  // 75m
    { wch: 8 },  // 150m
    { wch: 8 },  // 300m
    { wch: 8 },  // 600m
    { wch: 14 }, // Longitud
    { wch: 14 }, // Bala
    { wch: 14 }, // Disco
    { wch: 14 }  // Pelota
  ];

  XLSX.utils.book_append_sheet(wb, wsAthletes, 'Atletas');
  XLSX.utils.book_append_sheet(wb, wsInstructions, 'Instructivo');

  XLSX.writeFile(wb, 'Plantilla_Inscripcion_Atletismo_Primaria.xlsx');
}

/**
 * Convierte fechas de Excel (número serial, DD/MM/YYYY, DD-MM-YYYY o YYYY-MM-DD)
 * a formato ISO estándar YYYY-MM-DD.
 */
export function normalizeExcelBirthDate(rawVal) {
  if (rawVal === null || rawVal === undefined || rawVal === '') return '';

  if (typeof rawVal === 'number' && !isNaN(rawVal) && rawVal > 15000 && rawVal < 80000) {
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.round(rawVal) * 86400000);
    if (!isNaN(dt.getTime())) {
      const y = dt.getUTCFullYear();
      const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
      const d = String(dt.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }

  const str = String(rawVal).trim();
  if (!str) return '';

  // Número serial guardado como texto (ej. "41771")
  if (/^\d{5}$/.test(str)) {
    const num = Number(str);
    if (num > 15000 && num < 80000) {
      return normalizeExcelBirthDate(num);
    }
  }

  // DD/MM/YYYY o DD-MM-YYYY
  const dmyMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    const d = dmyMatch[1].padStart(2, '0');
    const m = dmyMatch[2].padStart(2, '0');
    const y = dmyMatch[3];
    return `${y}-${m}-${d}`;
  }

  // YYYY/MM/DD o YYYY-MM-DD
  const ymdMatch = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (ymdMatch) {
    const y = ymdMatch[1];
    const m = ymdMatch[2].padStart(2, '0');
    const d = ymdMatch[3].padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  return str;
}

/**
 * Exporta el Padrón General Maestro de Atletas a Excel con 3 hojas:
 * 1. Padrón General
 * 2. Escuelas
 * 3. Relevos 4x75m
 */
export function exportMasterAthletesRosterToExcel(athletes = [], schools = [], tournament = {}, relays = []) {
  const wb = XLSX.utils.book_new();

  const titleRows = [
    [String(tournament?.name || 'JUEGOS DEPORTIVOS ESCOLARES DE ATLETISMO').toUpperCase()],
    [`PADRÓN GENERAL OFICIAL DE ATLETAS INSCRITOS - SEDE: ${tournament?.venue || 'Sede Oficial'}`],
    [`Fecha de Generación: ${new Date().toLocaleDateString('es-MX')} | Total de Atletas: ${athletes.length} | Escuelas: ${schools.length} | Relevos: ${relays.length}`],
    ['']
  ];

  const headers = [
    '#',
    'Dorsal',
    'Nombre Completo del Alumno',
    'Rama',
    'Grado Escolar',
    'Fecha de Nacimiento',
    'Escuela Primaria',
    'Zona Escolar',
    'Profesor / Entrenador',
    'Pruebas Asignadas',
    'Total Pruebas'
  ];

  const dataRows = athletes.map((ath, idx) => {
    const school = schools.find(s => s.id === ath.schoolId);
    const eventNames = (ath.eventIds || []).map(eId => {
      const ev = OFFICIAL_EVENTS.find(e => e.id === eId);
      return ev ? ev.name : eId;
    }).join(', ');

    return [
      idx + 1,
      ath.bibNumber || 'S/N',
      ath.fullName,
      ath.gender === 'F' ? 'Femenil' : 'Varonil',
      ath.schoolGrade ? `${ath.schoolGrade}°` : '-',
      formatBirthDateWithAge(ath.birthDate) || '-',
      school?.name || ath.schoolName || 'Sin Escuela',
      school?.zone || '-',
      school?.coachName || '-',
      eventNames || 'Sin pruebas',
      (ath.eventIds || []).length
    ];
  });

  const ws = XLSX.utils.aoa_to_sheet([...titleRows, headers, ...dataRows]);

  ws['!cols'] = [
    { wch: 6 },  // #
    { wch: 10 }, // Dorsal
    { wch: 32 }, // Nombre
    { wch: 10 }, // Rama
    { wch: 14 }, // Grado
    { wch: 22 }, // Fecha Nac
    { wch: 30 }, // Escuela
    { wch: 16 }, // Zona
    { wch: 24 }, // Entrenador
    { wch: 45 }, // Pruebas
    { wch: 14 }  // Total
  ];

  XLSX.utils.book_append_sheet(wb, ws, 'Padrón General');

  // Hoja 2: Resumen por Escuelas
  const schoolHeaders = ['#', 'Escuela Primaria', 'CCT', 'Zona Escolar', 'Inspección', 'Profesor(a)', 'Total Atletas', 'Varonil', 'Femenil', 'Relevos'];
  const schoolRows = schools.map((sch, idx) => {
    const schAthletes = athletes.filter(a => a.schoolId === sch.id);
    const boys = schAthletes.filter(a => a.gender === 'M').length;
    const girls = schAthletes.filter(a => a.gender === 'F').length;
    const schRelays = relays.filter(r => r.schoolId === sch.id).length;
    return [
      idx + 1,
      sch.name || 'Sin nombre',
      sch.cct || '-',
      sch.zone || '-',
      sch.inspection || '-',
      sch.coachName || '-',
      schAthletes.length,
      boys,
      girls,
      schRelays
    ];
  });
  const wsSchools = XLSX.utils.aoa_to_sheet([
    ['RESUMEN OFICIAL DE ESCUELAS PARTICIPANTES'],
    [''],
    schoolHeaders,
    ...schoolRows
  ]);
  wsSchools['!cols'] = [
    { wch: 5 }, { wch: 34 }, { wch: 15 }, { wch: 16 }, { wch: 16 },
    { wch: 26 }, { wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 10 }
  ];
  XLSX.utils.book_append_sheet(wb, wsSchools, 'Escuelas');

  // Hoja 3: Equipos de Relevos 4x75m
  const relayHeaders = ['#', 'Prueba de Relevo', 'Escuela', 'Posta 1', 'Posta 2', 'Posta 3', 'Posta 4', 'Suplente'];
  const formatMember = (mId) => {
    if (!mId) return '-';
    const found = athletes.find(a => a.id === mId);
    return found ? `#${found.bibNumber || 'S/N'} ${found.fullName}` : mId;
  };
  const relayRows = relays.map((rel, idx) => {
    const members = rel.members || [];
    return [
      idx + 1,
      rel.eventName || OFFICIAL_EVENTS.find(e => e.id === rel.eventId)?.name || rel.eventId,
      rel.schoolName || rel.baseSchoolName || 'Escuela',
      formatMember(members[0]),
      formatMember(members[1]),
      formatMember(members[2]),
      formatMember(members[3]),
      formatMember(rel.alternate)
    ];
  });
  const wsRelays = XLSX.utils.aoa_to_sheet([
    ['EQUIPOS OFICIALES DE RELEVOS 4x75m'],
    [''],
    relayHeaders,
    ...relayRows
  ]);
  wsRelays['!cols'] = [
    { wch: 5 }, { wch: 28 }, { wch: 30 },
    { wch: 28 }, { wch: 28 }, { wch: 28 }, { wch: 28 }, { wch: 28 }
  ];
  XLSX.utils.book_append_sheet(wb, wsRelays, 'Relevos 4x75m');

  const safeName = tournament?.name ? String(tournament.name).replace(/[^\w\-]+/g, '_') : 'Atletismo';
  XLSX.writeFile(wb, `Padron_General_Atletas_${safeName}.xlsx`);
}

export function parseExcelAthletesFile(file, categoryGroupingMode = 'unified') {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array' });

        const sheetName = workbook.SheetNames.includes('Atletas')
          ? 'Atletas'
          : workbook.SheetNames[0];

        const worksheet = workbook.Sheets[sheetName];
        const rawJson = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

        if (!rawJson || rawJson.length < 3) {
          throw new Error('La hoja seleccionada está vacía o no tiene el formato oficial.');
        }

        // Buscar fila de encabezados
        let headerRowIndex = -1;
        for (let i = 0; i < Math.min(rawJson.length, 10); i++) {
          const rowStr = JSON.stringify(rawJson[i] || []).toLowerCase();
          if (rowStr.includes('nombre') && (rowStr.includes('sexo') || rowStr.includes('grado'))) {
            headerRowIndex = i;
            break;
          }
        }

        if (headerRowIndex === -1) {
          throw new Error('No se encontró la fila de encabezados con "Nombre Completo" y "Sexo".');
        }

        const headers = rawJson[headerRowIndex].map(h => String(h || '').trim().toLowerCase());
        const dataRows = rawJson.slice(headerRowIndex + 1);

        const parsedAthletes = [];
        const warnings = [];
        const seenNames = new Set();

        const nameColIdx = headers.findIndex(h => h.includes('nombre'));
        const genderColIdx = headers.findIndex(h => h.includes('sexo') || h.includes('género') || h.includes('genero') || h.includes('rama'));
        const gradeColIdx = headers.findIndex(h => h.includes('grado'));
        const bibColIdx = headers.findIndex(h => h.includes('dorsal') || h.includes('número') || h.includes('numero'));
        const birthColIdx = headers.findIndex(h => h.includes('nacimiento') || h.includes('fecha'));

        dataRows.forEach((row, idx) => {
          if (!row || row.length === 0) return;

          const fullName = nameColIdx !== -1 ? String(row[nameColIdx] || '').trim() : '';
          if (!fullName) return; // Fila vacía

          const normName = fullName.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
          if (seenNames.has(normName)) {
            warnings.push(`Fila ${headerRowIndex + idx + 2}: Nombre duplicado en archivo ("${fullName}").`);
          } else {
            seenNames.add(normName);
          }

          let gender = genderColIdx !== -1 ? String(row[genderColIdx] || '').trim().toUpperCase() : 'M';
          if (gender.startsWith('F') || gender === 'FEMENIL' || gender === 'MUJER') gender = 'F';
          else gender = 'M';

          const grade = gradeColIdx !== -1 && row[gradeColIdx] !== undefined && row[gradeColIdx] !== ''
            ? String(row[gradeColIdx]).replace(/[^\d]/g, '') || '5'
            : '5';
          const rawBib = bibColIdx !== -1 && row[bibColIdx] !== undefined && row[bibColIdx] !== '' ? parseInt(row[bibColIdx], 10) : null;
          const bib = rawBib && !isNaN(rawBib) && rawBib > 0 ? rawBib : null;
          const birthDate = birthColIdx !== -1 ? normalizeExcelBirthDate(row[birthColIdx]) : '';

          // Detectar pruebas seleccionadas con "X", "SI", "1" o similar (evitando colisión con relevos 4x75m)
          const eventIds = [];

          headers.forEach((h, colIdx) => {
            const cellVal = String(row[colIdx] || '').trim().toLowerCase();
            const isMarked = cellVal === 'x' || cellVal === 'si' || cellVal === 'sí' || cellVal === '1' || cellVal === 'true';
            const isRelayHeader = h.includes('relevo') || h.includes('4x');

            if (isMarked && !isRelayHeader) {
              if (h.includes('75m') || h.includes('75 m') || /\b75\b/.test(h)) eventIds.push('pista_75m');
              else if (h.includes('150m') || h.includes('150 m') || /\b150\b/.test(h)) eventIds.push('pista_150m');
              else if (h.includes('300m') || h.includes('300 m') || /\b300\b/.test(h)) eventIds.push('pista_300m');
              else if (h.includes('600m') || h.includes('600 m') || /\b600\b/.test(h)) eventIds.push('pista_600m');
              else if (h.includes('longitud') || h.includes('salto')) eventIds.push('campo_longitud');
              else if (h.includes('bala') || h.includes('impulso')) eventIds.push('campo_bala');
              else if (h.includes('disco')) eventIds.push('campo_disco');
              else if (h.includes('pelota')) eventIds.push('campo_pelota');
            }
          });

          const uniqueEvents = Array.from(new Set(eventIds));
          let finalEvents = uniqueEvents;
          if (uniqueEvents.length > 2) {
            finalEvents = uniqueEvents.slice(0, 2);
            warnings.push(`"${fullName}" tenía ${uniqueEvents.length} pruebas individuales marcadas; se conservaron las primeras 2.`);
          }

          parsedAthletes.push({
            id: `excel-${Date.now()}-${idx}`,
            bibNumber: bib,
            fullName,
            gender,
            schoolGrade: grade,
            birthDate,
            categoryId: categoryGroupingMode === 'unified'
              ? 'primaria_abierta'
              : ((grade === '1' || grade === '2' || grade === '3' || grade === '4') ? 'infantil_menor' : 'infantil_mayor'),
            eventIds: finalEvents
          });
        });

        resolve({ athletes: parsedAthletes, warnings });
      } catch (err) {
        reject(err);
      }
    };

    reader.onerror = () => reject(new Error('Fallo al abrir el archivo Excel.'));
    reader.readAsArrayBuffer(file);
  });
}
