/**
 * Motor de Cálculo del Medallero General Oficial por Escuelas
 * Sistema de puntuación estándar escolar:
 * - Oro (1º lugar): 5 puntos
 * - Plata (2º lugar): 3 puntos
 * - Bronce (3º lugar): 1 punto
 */

import { OFFICIAL_EVENTS, isFieldEvent, isRelayEvent } from '../constants/events.js';
import { evaluateFieldAttempts, rankFieldEventCompetitors, rankTrackEventRunners } from './tieBreaker.js';

export const MEDAL_POINTS = {
  1: 5,
  2: 3,
  3: 1
};

function resolveAthleteSchoolCategory(athlete) {
  const gradeStr = String(athlete?.schoolGrade || '').trim();
  if (athlete?.categoryId === 'infantil_menor') return 'infantil_menor';
  if (gradeStr === '1' || gradeStr === '2' || gradeStr === '3' || gradeStr === '4') {
    return 'infantil_menor';
  }
  return 'infantil_mayor';
}

/**
 * Calcula el medallero oficial por escuela respetando la modalidad del torneo:
 * - 'unified': Evalúa cada prueba individual por rama (Varonil / Femenil) sin separar por grado.
 * - 'by_grades': Evalúa cada prueba individual por rama y categoría (Infantil Menor 3°-4° / Infantil Mayor 5°-6°).
 * - Relevos: Siempre cuentan los 3 equipos oficiales (Varonil, Femenil, Mixto).
 */
export function computeSchoolMedalTable({
  athletes = [],
  schools = [],
  relays = [],
  results = {},
  tournament = {}
} = {}) {
  const isByGrades = tournament?.categoryGroupingMode === 'by_grades';
  const schoolMap = new Map();

  const ensureSchoolEntry = (schoolId, fallbackName = 'Escuela Primaria') => {
    const key = schoolId || `nombre:${fallbackName}`;
    if (!schoolMap.has(key)) {
      const sch = schools.find(s => s.id === schoolId) || {};
      schoolMap.set(key, {
        schoolId: schoolId || key,
        schoolName: sch.name || fallbackName || 'Escuela Primaria',
        shortName: sch.shortName || sch.name || fallbackName || 'Escuela',
        cct: sch.cct || '',
        zone: sch.zone || '',
        gold: 0,
        silver: 0,
        bronze: 0,
        totalMedals: 0,
        points: 0,
        athletesCount: 0,
        medalsDetail: []
      });
    }
    return schoolMap.get(key);
  };

  // Inicializar todas las escuelas registradas y contar atletas
  schools.forEach(s => {
    ensureSchoolEntry(s.id, s.name);
  });

  athletes.forEach(ath => {
    const entry = ensureSchoolEntry(ath.schoolId, ath.schoolName || 'Escuela Primaria');
    entry.athletesCount++;
  });

  const awardMedalsFromRanked = (rankedList, isField, metaLabel, eventObj) => {
    rankedList.forEach(item => {
      const isValidResult = isField
        ? Boolean(item.hasValidMark && item.bestMark > 0)
        : Boolean(item.status === 'valid' && typeof item.timeSeconds === 'number' && item.timeSeconds > 0);

      if (!isValidResult) return;
      if (typeof item.rank !== 'number' || item.rank < 1 || item.rank > 3) return;

      const schoolEntry = ensureSchoolEntry(item.schoolId, item.schoolName || item.baseSchoolName || 'Escuela Primaria');
      const place = item.rank;
      if (place === 1) schoolEntry.gold++;
      else if (place === 2) schoolEntry.silver++;
      else if (place === 3) schoolEntry.bronze++;

      schoolEntry.totalMedals++;
      schoolEntry.points += MEDAL_POINTS[place] || 0;
      schoolEntry.medalsDetail.push({
        place,
        eventId: eventObj.id,
        eventName: eventObj.shortName || eventObj.name,
        categoryLabel: metaLabel,
        athleteName: item.fullName
      });
    });
  };

  OFFICIAL_EVENTS.forEach(ev => {
    const eventResults = results[ev.id] || {};

    if (isRelayEvent(ev.id)) {
      const enrolledRelays = (relays || []).filter(r => r.eventId === ev.id);
      if (enrolledRelays.length === 0) return;

      const trackData = eventResults.trackEntries || [];
      const evaluated = enrolledRelays.map(relay => {
        const sch = schools.find(s => s.id === relay.schoolId);
        const found = trackData.find(e => e.athleteId === relay.id);
        return {
          id: relay.id,
          schoolId: relay.schoolId,
          schoolName: relay.baseSchoolName || sch?.name || relay.schoolName || 'Escuela Primaria',
          fullName: `Equipo ${relay.schoolName || sch?.name || 'Relevo'}`,
          timeSeconds: found?.timeSeconds || null,
          status: found?.status || (found?.timeSeconds ? 'valid' : 'pending'),
          statusReason: found?.statusReason || ''
        };
      });

      const ranked = rankTrackEventRunners(evaluated);
      awardMedalsFromRanked(ranked, false, 'Relevo', ev);
      return;
    }

    const field = isFieldEvent(ev.id);
    const genders = ['M', 'F'];
    const categories = isByGrades ? ['infantil_menor', 'infantil_mayor'] : ['all'];

    genders.forEach(gender => {
      categories.forEach(cat => {
        const subset = athletes.filter(ath => {
          if (!(ath.eventIds || []).includes(ev.id)) return false;
          if (ath.gender !== gender) return false;
          if (isByGrades && resolveAthleteSchoolCategory(ath) !== cat) return false;
          return true;
        });

        if (subset.length === 0) return;

        const genderLabel = gender === 'F' ? 'Fem' : 'Var';
        const catSuffix = isByGrades ? (cat === 'infantil_menor' ? ' Menor' : ' Mayor') : '';
        const metaLabel = `${genderLabel}${catSuffix}`;

        if (field) {
          const fieldData = eventResults.fieldEntries || [];
          const evaluated = subset.map(ath => {
            const found = fieldData.find(e => e.athleteId === ath.id);
            const tech = evaluateFieldAttempts(found?.attempts || []);
            return { ...ath, ...tech };
          });
          const ranked = rankFieldEventCompetitors(evaluated);
          awardMedalsFromRanked(ranked, true, metaLabel, ev);
        } else {
          const trackData = eventResults.trackEntries || [];
          const evaluated = subset.map(ath => {
            const found = trackData.find(e => e.athleteId === ath.id);
            return {
              ...ath,
              timeSeconds: found?.timeSeconds || null,
              status: found?.status || (found?.timeSeconds ? 'valid' : 'pending'),
              statusReason: found?.statusReason || ''
            };
          });
          const ranked = rankTrackEventRunners(evaluated);
          awardMedalsFromRanked(ranked, false, metaLabel, ev);
        }
      });
    });
  });

  const sorted = Array.from(schoolMap.values()).sort((a, b) => {
    if (b.gold !== a.gold) return b.gold - a.gold;
    if (b.silver !== a.silver) return b.silver - a.silver;
    if (b.bronze !== a.bronze) return b.bronze - a.bronze;
    if (b.points !== a.points) return b.points - a.points;
    if (b.athletesCount !== a.athletesCount) return b.athletesCount - a.athletesCount;
    return a.schoolName.localeCompare(b.schoolName);
  });

  // Asignar posición compartiendo rango si empatan en O/P/B/puntos
  return sorted.map((item, idx) => {
    if (idx === 0) return { ...item, rank: 1 };
    const prev = sorted[idx - 1];
    const isTie =
      prev.gold === item.gold &&
      prev.silver === item.silver &&
      prev.bronze === item.bronze &&
      prev.points === item.points;
    return {
      ...item,
      rank: isTie ? undefined : idx + 1
    };
  }).reduce((acc, item, idx) => {
    const rank = item.rank !== undefined ? item.rank : (acc[idx - 1]?.rank || idx + 1);
    acc.push({ ...item, rank });
    return acc;
  }, []);
}
