import React, { useState, useMemo, useEffect } from 'react';
import confetti from 'canvas-confetti';
import {
  Trophy,
  Award,
  Sparkles,
  Printer,
  Medal,
  Users,
  ChevronRight,
  Flame,
  CheckCircle,
  Download,
  Eye,
  FileText
} from 'lucide-react';
import { OFFICIAL_EVENTS, isFieldEvent, isRelayEvent } from '../constants/events';
import { formatTrackTime, formatFieldDistance } from '../utils/timeFormatter';
import { evaluateFieldAttempts, rankFieldEventCompetitors, rankTrackEventRunners } from '../utils/tieBreaker';
import { filterAthletesByCategory } from '../utils/athleticsEngine';
import { computeSchoolMedalTable } from '../utils/medalTable';
import {
  generateAwardsDiplomasPDF,
  generateAwardPresentationSheetPDF,
  generateSchoolMedalTablePDF
} from '../utils/pdfGenerator';
import { useToast } from '../context/ToastContext';
import AwardPresentationSheetModal from './AwardPresentationSheetModal';

export default function LiveResultsView({
  tournament,
  athletes = [],
  relays = [],
  schools = [],
  results = {},
  initialEventId = 'campo_longitud',
  initialGender = null,
  initialCategory = null,
  initialViewMode = 'podium'
}) {
  const { toast } = useToast();
  const isByGrades = tournament?.categoryGroupingMode === 'by_grades';

  const [viewMode, setViewMode] = useState(initialViewMode === 'medals' ? 'medals' : 'podium');
  const [selectedEventId, setSelectedEventId] = useState(initialEventId);
  const [selectedGender, setSelectedGender] = useState(
    initialGender === 'F' || initialGender === 'M' ? initialGender : 'M'
  );
  const [selectedCategory, setSelectedCategory] = useState(
    initialCategory === 'infantil_menor' || initialCategory === 'infantil_mayor'
      ? initialCategory
      : 'infantil_mayor'
  );
  const [isAwardSheetOpen, setIsAwardSheetOpen] = useState(false);

  useEffect(() => {
    if (initialEventId) setSelectedEventId(initialEventId);
  }, [initialEventId]);

  useEffect(() => {
    if (initialGender === 'M' || initialGender === 'F') {
      setSelectedGender(initialGender);
    }
  }, [initialGender]);

  useEffect(() => {
    if (initialCategory === 'infantil_menor' || initialCategory === 'infantil_mayor') {
      setSelectedCategory(initialCategory);
    }
  }, [initialCategory]);

  useEffect(() => {
    if (initialViewMode === 'medals' || initialViewMode === 'podium') {
      setViewMode(initialViewMode);
    }
  }, [initialViewMode]);

  const activeEvent = OFFICIAL_EVENTS.find(e => e.id === selectedEventId) || OFFICIAL_EVENTS[0];
  const isField = isFieldEvent(activeEvent.id);
  const isRelay = isRelayEvent(activeEvent.id);
  const activeCategoryLabel = isByGrades && !isRelay
    ? (selectedCategory === 'infantil_menor' ? 'Infantil Menor 3°-4°' : 'Infantil Mayor 5°-6°')
    : '';

  const medalTable = useMemo(() => {
    return computeSchoolMedalTable({ athletes, schools, relays, results, tournament });
  }, [athletes, schools, relays, results, tournament]);

  const eventAthletes = useMemo(() => {
    if (isRelay) {
      return (relays || [])
        .filter(r => r.eventId === activeEvent.id)
        .map(relay => {
          const school = schools.find(s => s.id === relay.schoolId);
          const memberObjs = (relay.members || []).map(id => athletes.find(a => a.id === id)).filter(Boolean);
          const bibSummary = memberObjs.map(m => m.bibNumber).filter(Boolean).join('/');
          return {
            id: relay.id,
            fullName: `Equipo ${relay.schoolName || school?.name || 'Escuela'}`,
            bibNumber: bibSummary || 'EQ',
            schoolId: relay.schoolId,
            schoolName: memberObjs.map(m => `${m.fullName.split(' ')[0]} (#${m.bibNumber || '-'})`).join(', ') || (school?.name || 'Escuela Primaria'),
            schoolShort: school?.shortName || relay.baseSchoolName || 'Escuela',
            isRelayTeam: true
          };
        });
    }

    const byEventAndGender = athletes.filter(a => {
      const matchEvent = (a.eventIds || []).includes(activeEvent.id);
      const matchGender = activeEvent.id.includes('mixto') ? true : a.gender === selectedGender;
      return matchEvent && matchGender;
    });
    const byCat = filterAthletesByCategory(byEventAndGender, tournament?.categoryGroupingMode, selectedCategory);
    return byCat.map(a => {
      const school = schools.find(s => s.id === a.schoolId);
      return {
        ...a,
        schoolName: school?.name || 'Escuela Primaria',
        schoolShort: school?.shortName || 'Escuela'
      };
    });
  }, [athletes, relays, schools, activeEvent.id, selectedGender, isRelay, tournament?.categoryGroupingMode, selectedCategory]);

  const eventResults = results[activeEvent.id] || {};

  const rankedList = useMemo(() => {
    if (isField) {
      const fieldData = eventResults.fieldEntries || [];
      const evaluated = eventAthletes.map(ath => {
        const found = fieldData.find(e => e.athleteId === ath.id);
        const attempts = found?.attempts || [];
        const tech = evaluateFieldAttempts(attempts);
        const markFormatted = tech.hasValidMark
          ? formatFieldDistance(tech.bestMark)
          : tech.isPending
          ? 'Pendiente'
          : tech.hasOnlyFouls
          ? 'SM'
          : tech.hasOnlyPasses
          ? 'PASA'
          : 'DNS';
        return {
          ...ath,
          ...tech,
          markFormatted
        };
      });
      return rankFieldEventCompetitors(evaluated);
    } else {
      const trackData = eventResults.trackEntries || [];
      const evaluated = eventAthletes.map(ath => {
        const found = trackData.find(e => e.athleteId === ath.id);
        const timeSeconds = found?.timeSeconds || null;
        const st = (found?.status || (timeSeconds ? 'valid' : 'pending')).toLowerCase();
        const markFormatted = timeSeconds && st === 'valid'
          ? formatTrackTime(timeSeconds)
          : st !== 'valid' && st !== 'pending'
          ? st.toUpperCase()
          : 'Pendiente';
        return {
          ...ath,
          timeSeconds,
          status: st,
          statusReason: found?.statusReason || '',
          markFormatted
        };
      });
      return rankTrackEventRunners(evaluated);
    }
  }, [isField, eventAthletes, eventResults]);

  const goldWinner = rankedList[0];
  const silverWinner = rankedList[1];
  const bronzeWinner = rankedList[2];

  const handleLaunchConfetti = () => {
    confetti({
      particleCount: 100,
      spread: 70,
      origin: { y: 0.6 }
    });
  };

  const effectiveGender = activeEvent.id.includes('mixto')
    ? 'MIXED'
    : activeEvent.id.includes('femenil')
    ? 'F'
    : activeEvent.id.includes('varonil')
    ? 'M'
    : selectedGender;

  const handleDownloadAwardSheetPDF = () => {
    const hasAnyResult = rankedList.some(w => isField ? w.hasValidMark : (w.status === 'valid' && w.timeSeconds));
    if (!hasAnyResult) {
      toast.warning('Aún no hay atletas premiados con marcas oficiales registradas en esta prueba.');
      return;
    }
    const baseGender = effectiveGender === 'MIXED' ? 'Mixto' : effectiveGender === 'F' ? 'Femenil' : 'Varonil';
    const genderLabel = activeCategoryLabel ? `${baseGender} • ${activeCategoryLabel}` : baseGender;
    generateAwardPresentationSheetPDF(rankedList, activeEvent, tournament, genderLabel);
  };

  const handleDownloadDiplomasPDF = () => {
    const validTop3 = rankedList
      .filter(w => isField ? (w.hasValidMark && w.bestMark > 0) : (w.status === 'valid' && w.timeSeconds > 0))
      .slice(0, 3);
    if (validTop3.length === 0) {
      toast.warning('No hay ganadores con marca oficial registrada para emitir diplomas.');
      return;
    }
    generateAwardsDiplomasPDF(validTop3, activeEvent, tournament);
    toast.success(`Diplomas generados para ${validTop3.length} medallista(s).`);
  };

  const handleDownloadMedalTablePDF = () => {
    generateSchoolMedalTablePDF(medalTable, tournament);
    toast.success('Medallero General en PDF descargado.');
  };

  const top3Schools = medalTable.slice(0, 3);

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5 space-y-5">
      {/* Selector de Vista: Podio por Prueba vs Medallero por Escuelas */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-2 shadow-2xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex bg-slate-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setViewMode('podium')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center space-x-1.5 transition-all ${
              viewMode === 'podium'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Trophy className="w-3.5 h-3.5 text-amber-500" />
            <span>Podio por Prueba</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('medals')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center space-x-1.5 transition-all ${
              viewMode === 'medals'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Medal className="w-3.5 h-3.5 text-rose-500" />
            <span>Medallero por Escuelas</span>
          </button>
        </div>

        <div className="flex items-center gap-2 pr-1">
          {viewMode === 'medals' && (
            <button
              type="button"
              onClick={handleDownloadMedalTablePDF}
              className="px-3 py-1.5 bg-slate-900 hover:bg-black text-white rounded-xl font-bold text-xs flex items-center space-x-1.5 transition-colors shadow-2xs"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" />
              <span>Descargar Medallero PDF</span>
            </button>
          )}
          <button
            onClick={handleLaunchConfetti}
            className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl font-bold text-xs flex items-center space-x-1.5 transition-colors shadow-2xs"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            <span>Celebrar</span>
          </button>
        </div>
      </div>

      {viewMode === 'medals' ? (
        <div className="space-y-5">
          {/* Top 3 Escuelas */}
          <div className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-8 shadow-xs">
            <div className="text-center mb-6">
              <span className="text-[11px] font-bold text-rose-600 uppercase tracking-widest block mb-0.5">
                Clasificación General del Torneo
              </span>
              <h3 className="text-xl sm:text-2xl font-black text-slate-900 uppercase">
                Medallero Oficial por Escuelas
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Sistema de puntuación escolar: <strong>Oro = 5 pts</strong> • <strong>Plata = 3 pts</strong> • <strong>Bronce = 1 pt</strong>
                {isByGrades ? ' (Modalidad por categorías)' : ' (Categoría única primaria)'}
              </p>
            </div>

            {top3Schools.length === 0 ? (
              <div className="text-center py-10 text-slate-400 text-xs italic bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                Aún no hay escuelas registradas en este torneo.
              </div>
            ) : (
              <div className={`grid grid-cols-1 gap-4 mx-auto ${
                top3Schools.length === 1
                  ? 'max-w-sm'
                  : top3Schools.length === 2
                  ? 'sm:grid-cols-2 max-w-2xl'
                  : 'sm:grid-cols-3 max-w-4xl'
              }`}>
                {top3Schools.map((sch, idx) => {
                  const styleCfg = idx === 0
                    ? { bg: 'bg-amber-50/70 border-amber-300', badge: 'bg-amber-400 text-amber-950', label: '1º Lugar General' }
                    : idx === 1
                    ? { bg: 'bg-slate-50 border-slate-300', badge: 'bg-slate-300 text-slate-900', label: '2º Lugar General' }
                    : { bg: 'bg-orange-50/60 border-orange-200', badge: 'bg-amber-700 text-white', label: '3º Lugar General' };

                  return (
                    <div
                      key={sch.schoolId}
                      className={`rounded-2xl border p-4 text-center flex flex-col items-center justify-between shadow-2xs ${styleCfg.bg}`}
                    >
                      <div className={`w-11 h-11 rounded-full font-athletic text-xl font-black flex items-center justify-center mb-2 shadow-xs ${styleCfg.badge}`}>
                        {sch.rank}º
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{styleCfg.label}</span>
                      <h4 className="font-black text-sm text-slate-900 mt-0.5 line-clamp-2">{sch.schoolName}</h4>
                      <div className="flex items-center gap-2 mt-3 text-xs font-bold">
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200">O: {sch.gold}</span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-800 border border-slate-300">P: {sch.silver}</span>
                        <span className="px-2 py-0.5 rounded-full bg-orange-100 text-amber-900 border border-orange-200">B: {sch.bronze}</span>
                      </div>
                      <div className="mt-2.5 text-xs text-slate-600">
                        <strong className="text-slate-900 font-athletic text-lg">{sch.points}</strong> pts • {sch.totalMedals} medalla(s)
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Tabla Completa del Medallero */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-6 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h4 className="font-bold text-sm sm:text-base text-slate-900">
                Tabla General de Posiciones ({medalTable.length} escuelas)
              </h4>
              <button
                type="button"
                onClick={handleDownloadMedalTablePDF}
                className="px-3 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center space-x-1.5"
              >
                <FileText className="w-3.5 h-3.5 text-rose-600" />
                <span>Medallero PDF</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Pos</th>
                    <th className="py-2.5 px-3">Escuela Primaria</th>
                    <th className="py-2.5 px-3 text-center">Atletas</th>
                    <th className="py-2.5 px-3 text-center text-amber-700">Oro</th>
                    <th className="py-2.5 px-3 text-center text-slate-600">Plata</th>
                    <th className="py-2.5 px-3 text-center text-amber-800">Bronce</th>
                    <th className="py-2.5 px-3 text-center">Total</th>
                    <th className="py-2.5 px-3 text-center">Puntos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {medalTable.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-slate-400 italic">
                        Sin datos de escuelas para mostrar.
                      </td>
                    </tr>
                  ) : (
                    medalTable.map((row, idx) => (
                      <tr key={row.schoolId} className={idx < 3 && row.totalMedals > 0 ? 'bg-amber-50/20' : 'hover:bg-slate-50/60'}>
                        <td className="py-2.5 px-3 font-bold">
                          <span className={`inline-flex items-center justify-center min-w-[26px] h-6 px-1.5 rounded-md text-[11px] font-bold ${
                            row.totalMedals > 0 && row.rank === 1 ? 'bg-amber-400 text-amber-950' :
                            row.totalMedals > 0 && row.rank === 2 ? 'bg-slate-300 text-slate-900' :
                            row.totalMedals > 0 && row.rank === 3 ? 'bg-amber-700 text-white' : 'bg-slate-100 text-slate-600'
                          }`}>
                            {row.rank}º
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="font-bold text-slate-900">{row.schoolName}</p>
                          {(row.cct || row.zone) && (
                            <p className="text-[10px] text-slate-400">{[row.cct, row.zone].filter(Boolean).join(' • ')}</p>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center text-slate-500">{row.athletesCount}</td>
                        <td className="py-2.5 px-3 text-center font-black text-amber-700">{row.gold}</td>
                        <td className="py-2.5 px-3 text-center font-bold text-slate-700">{row.silver}</td>
                        <td className="py-2.5 px-3 text-center font-bold text-amber-800">{row.bronze}</td>
                        <td className="py-2.5 px-3 text-center font-bold text-slate-900">{row.totalMedals}</td>
                        <td className="py-2.5 px-3 text-center font-athletic text-base font-black text-slate-900">{row.points}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <>
      {/* Selector de Prueba */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center flex-shrink-0">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Podio y Resultados Oficiales en Vivo
              </h2>
              <p className="text-xs text-slate-500">
                Consulta pública para maestros, alumnos y padres de familia
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!activeEvent.id.includes('mixto') && !activeEvent.id.includes('relevo') && (
              <div className="flex bg-slate-100 p-1 rounded-xl">
                <button
                  onClick={() => setSelectedGender('M')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                    selectedGender === 'M' ? 'bg-white text-sky-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Varonil
                </button>
                <button
                  onClick={() => setSelectedGender('F')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                    selectedGender === 'F' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Femenil
                </button>
              </div>
            )}

            {isByGrades && !isRelay && (
              <div className="flex bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('infantil_menor')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                    selectedCategory === 'infantil_menor' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Infantil Menor 3°-4°
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCategory('infantil_mayor')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                    selectedCategory === 'infantil_mayor' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Infantil Mayor 5°-6°
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Carrusel de Pruebas con ajuste limpio en múltiples líneas sin recorte */}
        <div className="flex flex-wrap gap-1.5 pb-1">
          {OFFICIAL_EVENTS.map(ev => {
            const isSelected = selectedEventId === ev.id;
            return (
              <button
                key={ev.id}
                onClick={() => setSelectedEventId(ev.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all border ${
                  isSelected
                    ? 'bg-rose-500 border-rose-600 text-white shadow-xs font-bold'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {ev.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Podio Olímpico Pastel */}
      <div className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-8 shadow-xs">
        <div className="text-center mb-6">
          <span className="text-[11px] font-bold text-rose-600 uppercase tracking-widest block mb-0.5">
            Podio de Premiación
          </span>
          <h3 className="text-xl sm:text-2xl font-black text-slate-900 uppercase">
            {isRelay
              ? activeEvent.name
              : `${activeEvent.name} (${selectedGender === 'M' ? 'Varonil' : 'Femenil'}${activeCategoryLabel ? ` • ${activeCategoryLabel}` : ''})`}
          </h3>
          <p className="text-xs text-slate-500">
            {isField ? 'Clasificación por MEJOR MARCA VÁLIDA (Reglamento World Athletics)' : 'Clasificación por menor tiempo de carrera'}
          </p>
        </div>

        {/* Las 3 Plataformas del Podio en Tonos Pastel */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end max-w-3xl mx-auto pt-4">
          {/* SEGUNDO LUGAR (PLATA) */}
          <div className="order-2 sm:order-1 flex flex-col items-center">
            {silverWinner && (silverWinner.hasValidMark || silverWinner.timeSeconds) ? (
              <div className="w-full bg-slate-50/80 border border-slate-200 rounded-2xl p-3.5 text-center shadow-xs flex flex-col items-center">
                <div className="w-12 h-12 rounded-full bg-slate-200 border-2 border-slate-300 font-athletic font-black text-xl text-slate-800 flex items-center justify-center mb-1.5 shadow-xs">
                  2º
                </div>
                <h4 className="font-bold text-sm text-slate-900 truncate max-w-full">{silverWinner.fullName}</h4>
                <p className="text-xs text-slate-500 truncate max-w-full">{silverWinner.schoolName}</p>
                <div className="mt-2 py-0.5 px-2.5 bg-white border border-slate-200 rounded-lg">
                  <span className="font-athletic text-xl font-black text-slate-800">
                    {silverWinner.markFormatted}
                  </span>
                </div>
                {silverWinner.tieNote && (
                  <span className="text-[10px] text-slate-500 mt-1 italic">{silverWinner.tieNote}</span>
                )}
              </div>
            ) : (
              <div className="w-full bg-slate-50 border border-dashed border-slate-200 rounded-2xl p-5 text-center text-slate-400 text-xs">
                Plata Pendiente
              </div>
            )}
            <div className="w-full h-16 bg-slate-200/80 rounded-b-xl flex items-center justify-center text-slate-600 font-athletic text-2xl font-black mt-1.5">
              PLATA
            </div>
          </div>

          {/* PRIMER LUGAR (ORO) */}
          <div className="order-1 sm:order-2 flex flex-col items-center -mt-3">
            <Trophy className="w-7 h-7 text-amber-500 mb-1" />

            {goldWinner && (goldWinner.hasValidMark || goldWinner.timeSeconds) ? (
              <div className="w-full bg-amber-50/60 border-2 border-amber-300 rounded-2xl p-4 text-center shadow-xs flex flex-col items-center">
                <div className="w-14 h-14 rounded-full bg-amber-400 border-2 border-amber-300 font-athletic font-black text-2xl text-amber-950 flex items-center justify-center mb-1.5 shadow-xs">
                  1º
                </div>
                <span className="text-[10px] font-black uppercase text-amber-800 tracking-wider">
                  {isRelay ? 'EQUIPO CAMPEÓN DE ORO' : selectedGender === 'F' ? 'CAMPEONA DE ORO' : 'CAMPEÓN DE ORO'}
                </span>
                <h4 className="font-black text-base text-slate-900 truncate max-w-full">{goldWinner.fullName}</h4>
                <p className="text-xs text-slate-600 truncate max-w-full">{goldWinner.schoolName}</p>
                <div className="mt-2 py-0.5 px-3 bg-white border border-amber-300 rounded-lg">
                  <span className="font-athletic text-2xl font-black text-amber-800">
                    {goldWinner.markFormatted}
                  </span>
                </div>
                {goldWinner.tieNote && (
                  <span className="text-[10px] text-amber-700 mt-1 italic">{goldWinner.tieNote}</span>
                )}
              </div>
            ) : (
              <div className="w-full bg-slate-50 border border-dashed border-slate-200 rounded-2xl p-6 text-center text-slate-400 text-xs">
                Oro Pendiente
              </div>
            )}
            <div className="w-full h-24 bg-amber-400/90 rounded-b-xl flex items-center justify-center text-amber-950 font-athletic text-3xl font-black mt-1.5">
              ORO
            </div>
          </div>

          {/* TERCER LUGAR (BRONCE) */}
          <div className="order-3 sm:order-3 flex flex-col items-center">
            {bronzeWinner && (bronzeWinner.hasValidMark || bronzeWinner.timeSeconds) ? (
              <div className="w-full bg-slate-50/80 border border-slate-200 rounded-2xl p-3.5 text-center shadow-xs flex flex-col items-center">
                <div className="w-12 h-12 rounded-full bg-amber-700 border-2 border-amber-600 font-athletic font-black text-xl text-amber-100 flex items-center justify-center mb-1.5 shadow-xs">
                  3º
                </div>
                <h4 className="font-bold text-sm text-slate-900 truncate max-w-full">{bronzeWinner.fullName}</h4>
                <p className="text-xs text-slate-500 truncate max-w-full">{bronzeWinner.schoolName}</p>
                <div className="mt-2 py-0.5 px-2.5 bg-white border border-slate-200 rounded-lg">
                  <span className="font-athletic text-xl font-black text-slate-800">
                    {bronzeWinner.markFormatted}
                  </span>
                </div>
                {bronzeWinner.tieNote && (
                  <span className="text-[10px] text-slate-500 mt-1 italic">{bronzeWinner.tieNote}</span>
                )}
              </div>
            ) : (
              <div className="w-full bg-slate-50 border border-dashed border-slate-200 rounded-2xl p-5 text-center text-slate-400 text-xs">
                Bronce Pendiente
              </div>
            )}
            <div className="w-full h-14 bg-amber-700/80 rounded-b-xl flex items-center justify-center text-white font-athletic text-xl font-black mt-1.5">
              BRONCE
            </div>
          </div>
        </div>

        {/* Acciones Oficiales de Hoja de Premiación de Lugares */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => setIsAwardSheetOpen(true)}
            className="px-4 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-xs rounded-xl shadow-2xs flex items-center space-x-2 transition-all active:scale-95"
            title="Ver la hoja estética de presentación oficial de premiación con el podio"
          >
            <Trophy className="w-4 h-4 text-amber-600" />
            <span>Ver Hoja de Premiación Oficial</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadAwardSheetPDF}
            className="px-4 py-2.5 bg-rose-500 hover:bg-rose-600 text-white font-bold text-xs rounded-xl shadow-2xs flex items-center space-x-2 transition-all active:scale-95"
            title="Descargar la cédula técnica y hoja de premiación en PDF listo para firmar"
          >
            <Download className="w-4 h-4" />
            <span>Descargar Hoja en PDF</span>
          </button>

          {tournament?.enableDiplomas && (
            <button
              type="button"
              onClick={handleDownloadDiplomasPDF}
              className="px-4 py-2.5 bg-slate-900 hover:bg-black text-white font-bold text-xs rounded-xl shadow-2xs flex items-center space-x-2 transition-all active:scale-95"
              title="Generar diplomas oficiales personalizados para 1º, 2º y 3º lugar"
            >
              <Award className="w-4 h-4 text-amber-400" />
              <span>Descargar Diplomas (1º–3º)</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabla Completa de Posiciones */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-6 shadow-xs">
        <h4 className="font-bold text-sm sm:text-base text-slate-900 mb-3">
          Clasificación Completa de la Categoría
        </h4>

        {/* En móvil: tarjetas claras */}
        <div className="block sm:hidden divide-y divide-slate-100">
          {rankedList.map((competitor, idx) => (
            <div key={competitor.id} className="py-2.5 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <span className={`w-6 h-6 rounded-lg font-bold flex items-center justify-center text-xs ${
                  idx === 0 ? 'bg-amber-400 text-amber-950' :
                  idx === 1 ? 'bg-slate-300 text-slate-900' :
                  idx === 2 ? 'bg-amber-700 text-white' : 'bg-slate-100 text-slate-700'
                }`}>
                  {competitor.rank}
                </span>
                <div>
                  <p className="font-bold text-xs text-slate-900">{competitor.fullName}</p>
                  <p className="text-[10px] text-slate-500">{competitor.schoolName}</p>
                </div>
              </div>
              <div className="text-right">
                <span className="font-athletic text-base font-bold text-slate-900">
                  {competitor.markFormatted}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* En desktop: tabla minimalista */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Lugar</th>
                <th className="py-2.5 px-3">Dorsal</th>
                <th className="py-2.5 px-3">Alumno Competidor</th>
                <th className="py-2.5 px-3">Escuela</th>
                <th className="py-2.5 px-3 text-center">Marca Oficial</th>
                <th className="py-2.5 px-3">Criterio / Desempate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rankedList.map((competitor, idx) => {
                const isTop3 = idx < 3 && (isField ? competitor.hasValidMark : competitor.timeSeconds);
                return (
                  <tr key={competitor.id} className={isTop3 ? 'bg-amber-50/20' : 'hover:bg-slate-50/60'}>
                    <td className="py-2.5 px-3">
                      <span className={`inline-flex items-center justify-center min-w-[26px] h-6 px-1.5 rounded-md font-bold text-[11px] whitespace-nowrap ${
                        idx === 0 && isTop3 ? 'bg-amber-400 text-amber-950 font-black' :
                        idx === 1 && isTop3 ? 'bg-slate-300 text-slate-900 font-bold' :
                        idx === 2 && isTop3 ? 'bg-amber-700 text-white font-bold' : 'bg-slate-100 text-slate-600'
                      }`}>
                        {competitor.rank}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-800">
                      #{competitor.bibNumber || 'S/N'}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900">
                      {competitor.fullName}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">
                      {competitor.schoolName}
                    </td>
                    <td className="py-2.5 px-3 text-center font-athletic text-lg font-bold text-slate-900">
                      {competitor.markFormatted}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 italic">
                      {competitor.tieNote || (isTop3 ? 'Marca reglamentaria válida' : '-')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal de Hoja de Presentación Oficial de Premiación */}
      <AwardPresentationSheetModal
        isOpen={isAwardSheetOpen}
        onClose={() => setIsAwardSheetOpen(false)}
        event={activeEvent}
        gender={effectiveGender}
        categoryLabel={activeCategoryLabel}
        tournament={tournament}
        rankedList={rankedList}
      />
        </>
      )}
    </div>
  );
}
