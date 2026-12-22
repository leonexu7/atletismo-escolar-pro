import React, { useState, useMemo, useEffect } from 'react';
import {
  Timer,
  Play,
  CheckCircle2,
  AlertCircle,
  FileText,
  Send,
  Users,
  Flag,
  Award,
  Clock,
  Sparkles,
  Search,
  Lock,
  Unlock,
  X,
  Flame,
  Radio,
  Layers,
  Zap
} from 'lucide-react';
import { OFFICIAL_EVENTS, isTrackEvent, isRelayEvent } from '../constants/events';
import { formatTrackTime, parseTrackTime } from '../utils/timeFormatter';
import { generateTrackHeats, filterAthletesByCategory } from '../utils/athleticsEngine';
import { rankTrackEventRunners } from '../utils/tieBreaker';
import { generateOfficialTrackSheetPDF } from '../utils/pdfGenerator';
import { useToast } from '../context/ToastContext';
import DigitalStopwatchModal from './DigitalStopwatchModal';
import StarterConsoleModal from './StarterConsoleModal';
import MultiLaneStopwatchModal from './MultiLaneStopwatchModal';

export default function TrackJudgeView({
  tournament,
  athletes = [],
  relays = [],
  schools = [],
  results = {},
  onSaveTrackResult,
  onOpenLiveResults,
  onUpdateLanesCount,
  isAdmin = false,
  onOpenAdminLogin,
  roomCode = 'ATLETISMO-2026',
  activeRaceSession = null,
  isCloudEnabled = true
}) {
  const { toast } = useToast();
  const trackEvents = OFFICIAL_EVENTS.filter(e => isTrackEvent(e.id));
  const isByGrades = tournament?.categoryGroupingMode === 'by_grades';

  const [selectedEventId, setSelectedEventId] = useState('pista_75m');
  const [selectedGender, setSelectedGender] = useState('M');
  const [selectedCategory, setSelectedCategory] = useState('infantil_mayor');
  const [selectedHeatIndex, setSelectedHeatIndex] = useState(0);
  const [isStopwatchOpen, setIsStopwatchOpen] = useState(false);
  const [isStarterOpen, setIsStarterOpen] = useState(false);
  const [isMultiLaneOpen, setIsMultiLaneOpen] = useState(false);
  const [currentLanesCount, setCurrentLanesCount] = useState(tournament?.lanesCount || 6);
  const [stopwatchTargetAthleteId, setStopwatchTargetAthleteId] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    if (tournament?.lanesCount && Number(tournament.lanesCount) >= 2 && Number(tournament.lanesCount) <= 8) {
      setCurrentLanesCount(Number(tournament.lanesCount));
    }
  }, [tournament?.lanesCount]);

  const handleLanesChange = (nextCount) => {
    const valid = Math.max(2, Math.min(8, Number(nextCount) || 6));
    setCurrentLanesCount(valid);
    if (onUpdateLanesCount) onUpdateLanesCount(valid);
  };

  // Aviso temporal de Sesión Activa de Mesa de Control (Auto-ocultado a los 10 segundos)
  const [showAdminBanner, setShowAdminBanner] = useState(() => {
    if (!isAdmin) return false;
    try {
      const dismissed = sessionStorage.getItem('track_judge_banner_dismissed');
      return !dismissed;
    } catch (_) {
      return true;
    }
  });

  useEffect(() => {
    if (!isAdmin) {
      setShowAdminBanner(false);
      try {
        sessionStorage.removeItem('track_judge_banner_dismissed');
      } catch (_) {}
      return;
    }

    try {
      const dismissed = sessionStorage.getItem('track_judge_banner_dismissed');
      if (!dismissed) {
        setShowAdminBanner(true);
        const timer = setTimeout(() => {
          setShowAdminBanner(false);
          try {
            sessionStorage.setItem('track_judge_banner_dismissed', 'true');
          } catch (_) {}
        }, 10000); // 10 segundos exactos requeridos por el usuario
        return () => clearTimeout(timer);
      } else {
        setShowAdminBanner(false);
      }
    } catch (_) {
      setShowAdminBanner(true);
      const timer = setTimeout(() => setShowAdminBanner(false), 10000);
      return () => clearTimeout(timer);
    }
  }, [isAdmin]);

  const handleDismissAdminBanner = () => {
    setShowAdminBanner(false);
    try {
      sessionStorage.setItem('track_judge_banner_dismissed', 'true');
    } catch (_) {}
  };

  const activeEvent = trackEvents.find(e => e.id === selectedEventId) || trackEvents[0];
  const isRelay = isRelayEvent(activeEvent.id);

  const currentGender = activeEvent.id === 'relevo_4x75m_mixto'
    ? 'MIXED'
    : activeEvent.id === 'relevo_4x75m_femenil'
    ? 'F'
    : activeEvent.id === 'relevo_4x75m_varonil'
    ? 'M'
    : selectedGender;

  useEffect(() => {
    setSelectedHeatIndex(0);
  }, [selectedEventId, currentGender, selectedCategory]);

  const eligibleAthletes = useMemo(() => {
    if (isRelay) {
      return (relays || [])
        .filter(r => r.eventId === activeEvent.id)
        .map(relay => {
          const school = schools.find(s => s.id === relay.schoolId);
          const memberList = (relay.members || [])
            .map(mId => athletes.find(a => a.id === mId))
            .filter(Boolean);
          const memberSummary = memberList
            .map(m => `#${m.bibNumber || 'S/N'} ${m.fullName.split(' ')[0]}`)
            .join(', ');
          const schoolTitle = relay.schoolName || school?.name || 'Escuela Primaria';
          return {
            id: relay.id,
            fullName: `Equipo ${schoolTitle}`,
            bibNumber: memberList.map(m => m.bibNumber).filter(Boolean).join('/') || 'EQ',
            schoolId: relay.schoolId,
            schoolName: memberSummary ? `Postas: ${memberSummary}` : schoolTitle,
            schoolShort: school?.shortName || relay.baseSchoolName || schoolTitle,
            gender: currentGender,
            isRelayTeam: true
          };
        });
    }

    const byEventAndGender = athletes.filter(a => {
      const matchEvent = (a.eventIds || []).includes(activeEvent.id);
      const matchGender = activeEvent.id.includes('mixto') ? true : a.gender === currentGender;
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
  }, [athletes, relays, schools, activeEvent.id, currentGender, isRelay, tournament?.categoryGroupingMode, selectedCategory]);

  const heats = useMemo(() => {
    return generateTrackHeats(eligibleAthletes, currentLanesCount || tournament?.lanesCount || 6);
  }, [eligibleAthletes, currentLanesCount, tournament?.lanesCount]);

  const safeHeatIndex = heats.length > 0 ? Math.min(selectedHeatIndex, heats.length - 1) : 0;
  const activeHeat = heats[safeHeatIndex] || heats[0] || { lanes: [] };

  // Filtrado por buscador en la serie actual
  const displayedLanes = useMemo(() => {
    const lanes = activeHeat.lanes || [];
    if (!searchTerm.trim()) return lanes;
    const term = searchTerm.toLowerCase().trim();
    return lanes.filter(ath =>
      ath.fullName.toLowerCase().includes(term) ||
      String(ath.bibNumber || '').includes(term) ||
      (ath.schoolName && ath.schoolName.toLowerCase().includes(term))
    );
  }, [activeHeat.lanes, searchTerm]);

  // Búsqueda inteligente en otras series para acceso inmediato
  const matchingOtherHeats = useMemo(() => {
    if (!searchTerm.trim()) return [];
    const term = searchTerm.toLowerCase().trim();
    const resultsInOtherHeats = [];
    heats.forEach((h, hIdx) => {
      if (hIdx === safeHeatIndex) return;
      (h.lanes || []).forEach(ath => {
        if (
          ath.fullName.toLowerCase().includes(term) ||
          String(ath.bibNumber || '').includes(term) ||
          (ath.schoolName && ath.schoolName.toLowerCase().includes(term))
        ) {
          resultsInOtherHeats.push({
            ...ath,
            heatIndex: hIdx,
            heatName: h.name
          });
        }
      });
    });
    return resultsInOtherHeats;
  }, [heats, safeHeatIndex, searchTerm]);

  const eventResults = results[activeEvent.id] || {};
  const currentTrackEntries = eventResults.trackEntries || [];

  const [localTimes, setLocalTimes] = useState({});
  const hasUnsavedChanges = Object.keys(localTimes).length > 0;

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const confirmDiscardDraft = () => {
    if (!hasUnsavedChanges) return true;
    return window.confirm('Tienes tiempos en borrador sin guardar. ¿Deseas descartar los cambios?');
  };

  const getRunnerTime = (athleteId) => {
    if (localTimes[athleteId] !== undefined) return localTimes[athleteId] ?? '';
    const found = currentTrackEntries.find(e => e.athleteId === athleteId);
    return found?.timeSeconds ?? '';
  };

  const getRunnerStatus = (athleteId) => {
    const found = currentTrackEntries.find(e => e.athleteId === athleteId);
    return found ? found.status : 'valid';
  };

  const handleTimeChange = (athleteId, val) => {
    if (!isAdmin) return;
    setLocalTimes(prev => ({
      ...prev,
      [athleteId]: val
    }));
  };

  const handleClearRunnerTime = (athleteId) => {
    if (!isAdmin) return;
    setLocalTimes(prev => ({
      ...prev,
      [athleteId]: ''
    }));
    const existing = currentTrackEntries.find(e => e.athleteId === athleteId);
    if (existing) {
      const updated = currentTrackEntries.map(e =>
        e.athleteId === athleteId
          ? { ...e, timeSeconds: null, status: 'pending', statusReason: '' }
          : e
      );
      onSaveTrackResult(activeEvent.id, updated, { gender: currentGender });
    }
  };

  const handleStatusChange = (athleteId, newStatus) => {
    if (!isAdmin) return;
    const runner = eligibleAthletes.find(a => a.id === athleteId);
    if (!runner) return;

    const existingEntries = currentTrackEntries.filter(e => e.athleteId !== athleteId);
    const updatedEntry = {
      athleteId,
      gender: runner.gender || currentGender,
      timeSeconds: newStatus === 'valid' ? (parseTrackTime(localTimes[athleteId]) || null) : null,
      status: newStatus,
      statusReason: newStatus === 'dq' ? 'Salida en falso / Invasión carril' : ''
    };

    onSaveTrackResult(activeEvent.id, [...existingEntries, updatedEntry], { gender: currentGender });
  };

  const handleSaveHeat = () => {
    if (!isAdmin) {
      if (onOpenAdminLogin) onOpenAdminLogin();
      return;
    }

    const updatedEntries = [...currentTrackEntries];

    (activeHeat.lanes || []).forEach(athlete => {
      const hasLocalEdit = Object.prototype.hasOwnProperty.call(localTimes, athlete.id);
      const rawVal = localTimes[athlete.id];
      const parsedTime = parseTrackTime(rawVal);
      const existingIdx = updatedEntries.findIndex(e => e.athleteId === athlete.id);

      if (parsedTime !== null) {
        const newRecord = {
          athleteId: athlete.id,
          gender: athlete.gender || currentGender,
          heatNumber: activeHeat.heatNumber,
          laneNumber: athlete.assignedLane,
          timeSeconds: parsedTime,
          status: 'valid'
        };

        if (existingIdx !== -1) {
          updatedEntries[existingIdx] = { ...updatedEntries[existingIdx], ...newRecord };
        } else {
          updatedEntries.push(newRecord);
        }
      } else if (hasLocalEdit && rawVal === '' && existingIdx !== -1) {
        updatedEntries[existingIdx] = {
          ...updatedEntries[existingIdx],
          timeSeconds: null,
          status: 'pending',
          statusReason: ''
        };
      }
    });

    onSaveTrackResult(activeEvent.id, updatedEntries, {
      gender: currentGender,
      category: isByGrades && !isRelay ? selectedCategory : null
    });
    setLocalTimes({});
    toast.success('Tiempos guardados y sincronizados con la Mesa de Control.');
  };

  const handleApplySingleStopwatchTime = ({ athleteId, timeSeconds }) => {
    if (!isAdmin) {
      if (onOpenAdminLogin) onOpenAdminLogin();
      return;
    }
    if (!athleteId || timeSeconds === undefined || timeSeconds === null) return;
    setLocalTimes(prev => ({
      ...prev,
      [athleteId]: timeSeconds
    }));
  };

  const handleApplyStopwatchSplits = (splits) => {
    if (!isAdmin) return;
    const newLocal = { ...localTimes };
    (activeHeat.lanes || []).forEach(athlete => {
      const laneNum = athlete.assignedLane;
      if (splits[laneNum] !== undefined) {
        newLocal[athlete.id] = splits[laneNum];
      }
    });
    setLocalTimes(newLocal);
  };

  // Volcado directo y guardado oficial de tiempos multi-carril a Mesa de Control
  const handleApplyMultiLaneTimes = (payload, maybeAssignments) => {
    if (!isAdmin) {
      if (onOpenAdminLogin) onOpenAdminLogin();
      return;
    }
    const newLocal = { ...localTimes };
    const updatedEntries = [...currentTrackEntries];

    const splits = payload?.splits || (typeof payload === 'object' && !Array.isArray(payload) ? payload : {});
    const assignments = payload?.assignments || maybeAssignments || {};

    let appliedCount = 0;

    Object.entries(splits).forEach(([laneStr, timeVal]) => {
      const laneNum = Number(laneStr);
      // Buscar atleta asignado manualmente o predeterminado por serie
      const assignedId = assignments[laneNum];
      let athlete = assignedId ? eligibleAthletes.find(a => a.id === assignedId) : null;
      if (!athlete) {
        athlete = (activeHeat.lanes || []).find(a => Number(a.assignedLane) === laneNum);
      }

      if (athlete && timeVal !== undefined && timeVal !== null) {
        newLocal[athlete.id] = timeVal;

        const existingIdx = updatedEntries.findIndex(e => e.athleteId === athlete.id);
        const newRecord = {
          athleteId: athlete.id,
          gender: athlete.gender || currentGender,
          heatNumber: activeHeat.heatNumber,
          laneNumber: laneNum,
          timeSeconds: timeVal,
          status: 'valid'
        };

        if (existingIdx !== -1) {
          updatedEntries[existingIdx] = { ...updatedEntries[existingIdx], ...newRecord };
        } else {
          updatedEntries.push(newRecord);
        }
        appliedCount++;
      }
    });

    if (appliedCount > 0) {
      setLocalTimes(newLocal);
      onSaveTrackResult(activeEvent.id, updatedEntries, { gender: currentGender });
    }
  };

  const liveRankings = useMemo(() => {
    const combined = eligibleAthletes.map(ath => {
      const recorded = currentTrackEntries.find(e => e.athleteId === ath.id);
      const hasLocal = Object.prototype.hasOwnProperty.call(localTimes, ath.id);
      const tempVal = localTimes[ath.id];
      const parsedTemp = parseTrackTime(tempVal);

      const timeSeconds = hasLocal && tempVal === ''
        ? null
        : (parsedTemp !== null ? parsedTemp : (recorded?.timeSeconds || null));
      const status = (hasLocal && tempVal === '')
        ? 'pending'
        : (parsedTemp !== null ? 'valid' : (recorded?.status || (timeSeconds ? 'valid' : 'pending')));

      return {
        ...ath,
        timeSeconds,
        status,
        statusReason: recorded?.statusReason || ''
      };
    });

    return rankTrackEventRunners(combined);
  }, [eligibleAthletes, currentTrackEntries, localTimes]);

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5 space-y-4">
      {/* Banner de Modo Solo Lectura / Control de Acceso Oficial */}
      {!isAdmin ? (
        <div className="bg-amber-50/80 border border-amber-200 text-amber-900 px-4 py-3 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center space-x-2.5">
            <Lock className="w-4 h-4 text-amber-700 shrink-0" />
            <div>
              <span className="text-xs font-bold block">
                Modo Consulta (Solo Lectura) — Modificación Bloqueada
              </span>
              <span className="text-[11px] text-amber-800">
                Cualquier persona puede ver los tiempos, pero solo los jueces autorizados con contraseña de Mesa de Control pueden capturar o modificar marcas oficiales.
              </span>
            </div>
          </div>
          {onOpenAdminLogin && (
            <button
              type="button"
              onClick={onOpenAdminLogin}
              className="px-3.5 py-1.5 bg-slate-900 hover:bg-black text-white text-xs font-bold rounded-xl shrink-0 flex items-center space-x-1.5 shadow-2xs transition-colors self-start sm:self-auto"
            >
              <Unlock className="w-3.5 h-3.5 text-amber-400" />
              <span>Desbloquear Captura</span>
            </button>
          )}
        </div>
      ) : showAdminBanner ? (
        <div className="bg-emerald-50/80 border border-emerald-200 text-emerald-800 px-4 py-2.5 rounded-2xl flex items-center justify-between text-xs shadow-2xs transition-all duration-300 animate-in fade-in">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-semibold">
              Sesión de Juez Oficial Activa: Tienes permisos para cronometrar, capturar y modificar marcas de pista.
            </span>
          </div>
          <button
            type="button"
            onClick={handleDismissAdminBanner}
            className="text-emerald-700 hover:text-emerald-950 p-1 rounded-lg hover:bg-emerald-100/60 transition-colors shrink-0 ml-2"
            title="Cerrar aviso ahora"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : null}

      {/* Barra de Acceso Rápido a Consola de Salida y Cronometraje Multi-Carril (Minimalista Pastel) */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 text-slate-800 shadow-2xs border border-slate-200/90 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center space-x-3.5">
          <div className="w-10 h-10 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
            <Flame className="w-5 h-5" />
          </div>
          <div className="flex items-center space-x-2">
            <span className="font-bold text-sm text-slate-900">Salida Oficial y Cronometraje Multi-Carril</span>
            <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider flex items-center space-x-1">
              <Radio className="w-3 h-3 text-emerald-600 animate-pulse" />
              <span>En Vivo</span>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          {/* Botón Juez de Salida (Starter) - Rosa Pastel */}
          <button
            type="button"
            onClick={() => setIsStarterOpen(true)}
            className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 text-xs font-bold rounded-xl shadow-2xs transition-all flex items-center space-x-1.5 active:scale-95"
          >
            <Flame className="w-4 h-4 text-rose-600" />
            <span>Pistola / Salida</span>
          </button>

          {/* Botón Cronometrista en Meta - Ámbar Pastel */}
          <button
            type="button"
            onClick={() => {
              if (!isAdmin) {
                if (onOpenAdminLogin) onOpenAdminLogin();
                return;
              }
              setIsMultiLaneOpen(true);
            }}
            className="px-3.5 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold rounded-xl shadow-2xs transition-all flex items-center space-x-1.5 active:scale-95"
          >
            <Clock className="w-4 h-4 text-amber-600" />
            <span>META / Cronometrista</span>
          </button>
        </div>
      </div>

      {/* Selector de Prueba de Pista Pastel */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center flex-shrink-0">
              <Timer className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Juez de Pista (Carreras y Velocidad)
              </h2>
              <p className="text-xs text-slate-500">
                Captura oficial de tiempos en segundos y centésimas
              </p>
            </div>
          </div>

          {/* Rama */}
          {!activeEvent.id.includes('mixto') && !activeEvent.id.includes('relevo') && (
            <div className="flex bg-slate-100 p-1 rounded-xl self-start sm:self-auto">
              <button
                onClick={() => {
                  if (selectedGender === 'M') return;
                  if (!confirmDiscardDraft()) return;
                  setSelectedGender('M');
                  setLocalTimes({});
                }}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                  selectedGender === 'M' ? 'bg-white text-sky-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Varonil
              </button>
              <button
                onClick={() => {
                  if (selectedGender === 'F') return;
                  if (!confirmDiscardDraft()) return;
                  setSelectedGender('F');
                  setLocalTimes({});
                }}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                  selectedGender === 'F' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Femenil
              </button>
            </div>
          )}
        </div>

        {/* Selector de Categoría por Grados */}
        {isByGrades && !isRelay && (
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Categoría:</span>
            <div className="flex bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  if (selectedCategory === 'infantil_menor') return;
                  if (!confirmDiscardDraft()) return;
                  setSelectedCategory('infantil_menor');
                  setLocalTimes({});
                }}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                  selectedCategory === 'infantil_menor' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Infantil Menor 3°-4°
              </button>
              <button
                type="button"
                onClick={() => {
                  if (selectedCategory === 'infantil_mayor') return;
                  if (!confirmDiscardDraft()) return;
                  setSelectedCategory('infantil_mayor');
                  setLocalTimes({});
                }}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                  selectedCategory === 'infantil_mayor' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Infantil Mayor 5°-6°
              </button>
            </div>
          </div>
        )}

        {/* Botones de Pruebas en Colores Pastel */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {trackEvents.map(ev => {
            const isSelected = selectedEventId === ev.id;
            return (
              <button
                key={ev.id}
                onClick={() => {
                  if (selectedEventId === ev.id) return;
                  if (!confirmDiscardDraft()) return;
                  setSelectedEventId(ev.id);
                  setSelectedHeatIndex(0);
                  setLocalTimes({});
                  setSearchTerm('');
                }}
                className={`p-2.5 rounded-xl border text-center transition-all ${
                  isSelected
                    ? 'bg-rose-500 border-rose-600 text-white shadow-xs font-bold'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <div className="text-xs font-bold">{ev.shortName}</div>
                <div className={`text-[10px] ${isSelected ? 'text-rose-100' : 'text-slate-400'}`}>
                  {ev.category}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Barra fija de cambios sin guardar */}
      {isAdmin && hasUnsavedChanges && (
        <div className="sticky top-16 z-20 bg-amber-50/95 backdrop-blur-xs border border-amber-300 text-amber-950 px-4 py-2.5 rounded-2xl shadow-sm flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-2 text-xs font-bold">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Tienes tiempos sin guardar en {Object.keys(localTimes).length} competidor(es).</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLocalTimes({})}
              className="px-2.5 py-1.5 bg-white hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-xl text-xs font-semibold transition-colors"
            >
              Descartar
            </button>
            <button
              type="button"
              onClick={handleSaveHeat}
              className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-2xs transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Guardar ahora</span>
            </button>
          </div>
        </div>
      )}

      {/* Buscador de Competidores en Pista */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-3 sm:p-4 shadow-2xs flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar competidor por nombre, escuela o número de dorsal..."
            className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-rose-400 outline-none transition-all"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 p-0.5 rounded-full"
              title="Limpiar búsqueda"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {searchTerm && (
          <div className="text-xs text-slate-500 whitespace-nowrap self-start sm:self-auto">
            <span>En serie activa: <strong className="text-slate-800">{displayedLanes.length}</strong></span>
          </div>
        )}
      </div>

      {/* Coincidencias en otras series para acceso inmediato */}
      {matchingOtherHeats.length > 0 && (
        <div className="bg-sky-50 border border-sky-200 rounded-xl p-3 text-xs flex flex-wrap items-center gap-2 animate-in fade-in">
          <span className="font-bold text-sky-800">
            Competidor encontrado en otra serie:
          </span>
          {matchingOtherHeats.map((ath) => (
            <button
              key={`${ath.id}-${ath.heatIndex}`}
              onClick={() => {
                setSelectedHeatIndex(ath.heatIndex);
              }}
              className="px-2.5 py-1 bg-white hover:bg-sky-100 border border-sky-300 rounded-lg text-sky-800 font-semibold text-[11px] flex items-center space-x-1 transition-colors shadow-2xs"
            >
              <span>{ath.fullName} (#{ath.bibNumber || 'S/N'})</span>
              <span className="text-sky-600 font-bold">→ Ir a {ath.heatName}</span>
            </button>
          ))}
        </div>
      )}

      {/* Selector de Serie y Acciones */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white border border-slate-200/90 rounded-2xl p-3.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-1.5 flex-1">
          <div className="flex items-center gap-1.5 mr-1.5 shrink-0">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Series</span>
            <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-1 rounded-lg border border-slate-200">
              <span>Carriles:</span>
              <select
                value={currentLanesCount}
                onChange={(e) => handleLanesChange(Number(e.target.value))}
                disabled={!isAdmin}
                aria-label="Cantidad de carriles por serie"
                className="bg-transparent font-bold text-slate-900 outline-none cursor-pointer disabled:cursor-not-allowed"
              >
                {[2, 3, 4, 5, 6, 7, 8].map(n => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
          </div>
          {heats.length === 0 ? (
            <span className="text-xs text-slate-400 italic">
              {isRelay ? 'Sin equipos de relevo inscritos' : 'Sin corredores inscritos'}
            </span>
          ) : (
            heats.map((heat, idx) => {
              const totalInHeat = (heat.lanes || []).length;
              const recordedInHeat = (heat.lanes || []).filter(laneAth => {
                const rec = currentTrackEntries.find(e => e.athleteId === laneAth.id);
                if (!rec) return false;
                const st = (rec.status || '').toLowerCase();
                return (st === 'valid' && rec.timeSeconds > 0) || st === 'dns' || st === 'dq' || st === 'dnf';
              }).length;
              const isHeatComplete = totalInHeat > 0 && recordedInHeat === totalInHeat;
              return (
                <button
                  key={heat.heatNumber}
                  onClick={() => setSelectedHeatIndex(idx)}
                  title={`${heat.name} (${recordedInHeat}/${totalInHeat} capturados)`}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all border ${
                    safeHeatIndex === idx
                      ? 'bg-rose-500 border-rose-600 text-white shadow-xs'
                      : isHeatComplete
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                      : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {`Serie ${heat.heatNumber} (${recordedInHeat}/${totalInHeat}${isHeatComplete ? ' ✓' : ''})`}
                </button>
              );
            })
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 justify-end">
          <button
            onClick={() => {
              if (!isAdmin) {
                if (onOpenAdminLogin) onOpenAdminLogin();
                return;
              }
              setStopwatchTargetAthleteId(null);
              setIsStopwatchOpen(true);
            }}
            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold flex items-center space-x-1.5 transition-colors"
          >
            <Timer className="w-3.5 h-3.5 text-slate-500" />
            <span>1 Corredor</span>
          </button>

          <button
            onClick={() => {
              // Combinar marcas guardadas con marcas capturadas en vivo en pantalla de todas las series
              const liveHeatEntries = (eligibleAthletes || []).map(ath => {
                const rec = currentTrackEntries.find(e => e.athleteId === ath.id);
                const hasLocal = Object.prototype.hasOwnProperty.call(localTimes, ath.id);
                const temp = parseTrackTime(localTimes[ath.id]);
                const clearedLocally = hasLocal && localTimes[ath.id] === '';
                const timeSec = clearedLocally ? null : (temp !== null ? temp : (rec?.timeSeconds || null));
                const laneMatch = heats.flatMap(h => h.lanes || []).find(l => l.id === ath.id);
                return {
                  athleteId: ath.id,
                  heatNumber: laneMatch?.heatNumber || activeHeat.heatNumber,
                  laneNumber: laneMatch?.assignedLane || null,
                  timeSeconds: timeSec,
                  status: clearedLocally ? 'pending' : (temp !== null ? 'valid' : (rec?.status || (timeSec ? 'valid' : 'pending'))),
                  statusReason: rec?.statusReason || ''
                };
              });
              const catSuffix = isByGrades && !isRelay
                ? (selectedCategory === 'infantil_menor' ? ' • Infantil Menor' : ' • Infantil Mayor')
                : '';
              const genderLabel = `${currentGender === 'MIXED' ? 'Combinado Mixto' : currentGender === 'F' ? 'Femenil' : 'Varonil'}${catSuffix}`;

              generateOfficialTrackSheetPDF(activeEvent, heats, tournament, liveHeatEntries, liveRankings, genderLabel);
            }}
            className="px-3 py-1.5 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold flex items-center space-x-1.5 transition-colors"
            title="Descargar planilla PDF con los tiempos y lugares oficiales de los corredores"
          >
            <FileText className="w-3.5 h-3.5 text-sky-600" />
            <span>Planilla PDF</span>
          </button>
        </div>
      </div>

      {/* Planilla de Captura por Carril */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h3 className="font-bold text-sm sm:text-base text-slate-900 flex items-center space-x-2">
                <Flag className="w-4 h-4 text-rose-500" />
                <span>{activeHeat.name || 'Serie 1'}</span>
              </h3>
              <p className="text-xs text-slate-500">
                {isAdmin ? 'Ingresa el tiempo oficial en segundos (ej. 10.52 o 1:15.30)' : 'Modo consulta de tiempos'}
              </p>
            </div>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
              {displayedLanes.length} {displayedLanes.length === 1 ? (isRelay ? 'Equipo' : 'Corredor') : (isRelay ? 'Equipos' : 'Corredores')} {searchTerm && '(Filtrados)'}
            </span>
          </div>

          {displayedLanes.length === 0 ? (
            <div className="text-center py-10 text-slate-400 text-xs italic">
              {searchTerm
                ? `No se encontraron corredores con "${searchTerm}" en esta serie.`
                : `No hay atletas registrados en esta serie para ${activeEvent.name}.`}
            </div>
          ) : (
            <div className="space-y-2.5">
              {displayedLanes.map((athlete) => {
                const currentTime = getRunnerTime(athlete.id);
                const currentStatus = getRunnerStatus(athlete.id);

                return (
                  <div
                    key={athlete.id}
                    className="p-3 bg-slate-50/70 rounded-xl border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white hover:border-slate-300 transition-all"
                  >
                    <div className="flex items-center space-x-3">
                      <div className="w-8 h-8 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-athletic text-lg font-bold flex items-center justify-center flex-shrink-0">
                        {athlete.assignedLane}
                      </div>
                      <div>
                        <div className="flex items-center space-x-1.5">
                          <span className="font-bold text-sm text-slate-900">{athlete.fullName}</span>
                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-slate-200 text-slate-700">
                            #{athlete.bibNumber || 'S/N'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">{athlete.schoolName}</p>
                      </div>
                    </div>

                    <div className="flex items-center space-x-2 self-end sm:self-auto">
                      {/* Botón para cronometrar a este corredor específico */}
                      <button
                        type="button"
                        onClick={() => {
                          if (!isAdmin) {
                            if (onOpenAdminLogin) onOpenAdminLogin();
                            return;
                          }
                          setStopwatchTargetAthleteId(athlete.id);
                          setIsStopwatchOpen(true);
                        }}
                        className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-xs font-bold flex items-center space-x-1 transition-colors shadow-2xs cursor-pointer"
                        title={`Abrir cronómetro individual para ${athlete.fullName}`}
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Cronometrar</span>
                      </button>

                      <div className={`flex items-center border rounded-xl overflow-hidden ${
                        !isAdmin
                          ? 'bg-slate-100 border-slate-200'
                          : currentStatus === 'valid'
                          ? 'bg-white border-slate-300 focus-within:ring-2 focus-within:ring-rose-400'
                          : 'bg-slate-100 border-slate-200'
                      }`}>
                        <input
                          type="text"
                          value={currentTime}
                          onChange={(e) => handleTimeChange(athlete.id, e.target.value)}
                          placeholder="00.00"
                          readOnly={!isAdmin || currentStatus !== 'valid'}
                          className={`w-24 bg-transparent text-center font-athletic text-xl sm:text-2xl font-bold py-1 pl-2 pr-1 outline-none ${
                            !isAdmin
                              ? 'text-slate-700 cursor-not-allowed'
                              : currentStatus === 'valid'
                              ? 'text-slate-900'
                              : 'text-slate-400 line-through'
                          }`}
                        />
                        <span className="text-[10px] text-slate-400 font-bold pr-2 select-none">seg</span>
                      </div>

                      {/* Botón para borrar tiempo por error / equivocación */}
                      {isAdmin && currentTime !== '' && (
                        <button
                          type="button"
                          onClick={() => handleClearRunnerTime(athlete.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 rounded-xl transition-colors cursor-pointer"
                          title="Borrar tiempo de este competidor (en caso de equivocación)"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <div className="flex space-x-1">
                        <button
                          onClick={() => handleStatusChange(athlete.id, 'valid')}
                          disabled={!isAdmin}
                          title={isAdmin ? "Marcar Válido" : "Requiere iniciar sesión"}
                          className={`px-2 py-1 rounded-lg text-xs font-bold transition-all ${
                            !isAdmin
                              ? 'opacity-60 cursor-not-allowed bg-slate-100 text-slate-500'
                              : currentStatus === 'valid'
                              ? 'bg-emerald-500 text-white shadow-xs'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          OK
                        </button>
                        <button
                          onClick={() => handleStatusChange(athlete.id, 'dns')}
                          disabled={!isAdmin}
                          title={isAdmin ? "No se presentó (DNS)" : "Requiere iniciar sesión"}
                          className={`px-2 py-1 rounded-lg text-xs font-bold transition-all ${
                            !isAdmin
                              ? 'opacity-60 cursor-not-allowed bg-slate-100 text-slate-500'
                              : currentStatus === 'dns'
                              ? 'bg-amber-500 text-white shadow-xs'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          DNS
                        </button>
                        <button
                          onClick={() => handleStatusChange(athlete.id, 'dq')}
                          disabled={!isAdmin}
                          title={isAdmin ? "Descalificado (DQ)" : "Requiere iniciar sesión"}
                          className={`px-2 py-1 rounded-lg text-xs font-bold transition-all ${
                            !isAdmin
                              ? 'opacity-60 cursor-not-allowed bg-slate-100 text-slate-500'
                              : currentStatus === 'dq'
                              ? 'bg-rose-500 text-white shadow-xs'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          DQ
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="pt-3 flex justify-end">
            {isAdmin ? (
              <button
                onClick={handleSaveHeat}
                className="px-5 py-2.5 bg-rose-500 hover:bg-rose-600 text-white font-bold text-xs rounded-xl shadow-xs flex items-center space-x-2 transition-all"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Guardar Tiempos y Notificar a Mesa</span>
              </button>
            ) : (
              <button
                onClick={onOpenAdminLogin}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl border border-slate-300 flex items-center space-x-1.5 transition-colors shadow-2xs"
                title="Desbloquear captura de tiempos oficiales"
              >
                <Lock className="w-3.5 h-3.5 text-amber-600" />
                <span>Iniciar Sesión para Modificar Tiempos</span>
              </button>
            )}
          </div>
        </div>

        {/* Clasificación en Vivo */}
        <div className="lg:col-span-4 bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
              <h3 className="font-bold text-sm text-slate-900 flex items-center space-x-1.5">
                <Award className="w-4 h-4 text-amber-500" />
                <span>Posiciones de la Prueba</span>
              </h3>
              <span className="text-[11px] text-slate-400">Menor tiempo</span>
            </div>

            <div className="space-y-2 max-h-80 overflow-y-auto">
              {liveRankings.map((athlete, idx) => {
                const isPodium = idx < 3 && athlete.status === 'valid' && athlete.timeSeconds;
                return (
                  <div
                    key={athlete.id}
                    className={`p-2.5 rounded-xl border flex items-center justify-between text-xs ${
                      idx === 0 && athlete.timeSeconds
                        ? 'bg-amber-50 border-amber-200 text-slate-900'
                        : isPodium
                        ? 'bg-slate-50 border-slate-200 text-slate-800'
                        : 'bg-white border-slate-100 text-slate-600'
                    }`}
                  >
                    <div className="flex items-center space-x-2 truncate">
                      <span className={`min-w-[26px] h-6 px-1.5 rounded-md font-bold flex items-center justify-center text-[11px] whitespace-nowrap shrink-0 ${
                        idx === 0 && athlete.timeSeconds ? 'bg-amber-400 text-amber-950 font-black' :
                        idx === 1 && athlete.timeSeconds ? 'bg-slate-300 text-slate-900 font-bold' :
                        idx === 2 && athlete.timeSeconds ? 'bg-amber-700 text-white font-bold' : 'bg-slate-200 text-slate-600'
                      }`}>
                        {athlete.rank || idx + 1}
                      </span>
                      <div className="truncate max-w-[130px]">
                        <p className="font-bold text-slate-900 truncate">{athlete.fullName}</p>
                        <p className="text-[10px] text-slate-400 truncate">{athlete.schoolShort}</p>
                      </div>
                    </div>

                    <span className="font-athletic text-base font-bold text-slate-900 whitespace-nowrap">
                      {athlete.status === 'valid'
                        ? formatTrackTime(athlete.timeSeconds)
                        : athlete.status === 'pending'
                        ? 'Pendiente'
                        : athlete.status?.toUpperCase()}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100">
            <button
              onClick={() => onOpenLiveResults(activeEvent.id, currentGender, isByGrades && !isRelay ? selectedCategory : null)}
              className="w-full py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold flex items-center justify-center space-x-1 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>Ver Podio y Medallistas</span>
            </button>
          </div>
        </div>
      </div>

      <DigitalStopwatchModal
        isOpen={isStopwatchOpen}
        onClose={() => {
          setIsStopwatchOpen(false);
          setStopwatchTargetAthleteId(null);
        }}
        lanes={activeHeat.lanes || []}
        allAthletes={eligibleAthletes}
        initialAthleteId={stopwatchTargetAthleteId}
        onApplySingleTime={handleApplySingleStopwatchTime}
        onApplyTimes={handleApplyStopwatchSplits}
        isAdmin={isAdmin}
        onOpenAdminLogin={onOpenAdminLogin}
        activeHeatName={activeHeat.name || 'Serie 1'}
      />

      {/* Consola Oficial del Juez de Salida (Starter) */}
      <StarterConsoleModal
        isOpen={isStarterOpen}
        onClose={() => setIsStarterOpen(false)}
        activeEvent={activeEvent}
        heats={heats}
        selectedHeatIndex={safeHeatIndex}
        onSelectHeatIndex={setSelectedHeatIndex}
        lanesCount={currentLanesCount}
        onUpdateLanesCount={handleLanesChange}
        roomCode={roomCode}
        activeRaceSession={activeRaceSession}
      />

      {/* Consola de Cronometraje Multi-Carril Sincronizado en Meta */}
      <MultiLaneStopwatchModal
        isOpen={isMultiLaneOpen}
        onClose={() => setIsMultiLaneOpen(false)}
        activeEvent={activeEvent}
        heats={heats}
        selectedHeatIndex={safeHeatIndex}
        onSelectHeatIndex={setSelectedHeatIndex}
        lanesCount={currentLanesCount}
        onUpdateLanesCount={handleLanesChange}
        onApplyTimes={handleApplyMultiLaneTimes}
        isAdmin={isAdmin}
        onOpenAdminLogin={onOpenAdminLogin}
        roomCode={roomCode}
        activeRaceSession={activeRaceSession}
        allAthletes={eligibleAthletes}
        isCloudEnabled={isCloudEnabled}
      />
    </div>
  );
}
