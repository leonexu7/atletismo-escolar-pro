import React, { useState, useMemo, useEffect } from 'react';
import {
  Ruler,
  CheckCircle2,
  AlertCircle,
  FileText,
  Send,
  Award,
  Sparkles,
  Info,
  XCircle,
  MinusCircle,
  Search,
  Lock,
  Unlock,
  X
} from 'lucide-react';
import { OFFICIAL_EVENTS, isFieldEvent } from '../constants/events';
import { formatFieldDistance, parseFieldDistance } from '../utils/timeFormatter';
import { evaluateFieldAttempts, rankFieldEventCompetitors } from '../utils/tieBreaker';
import { filterAthletesByCategory } from '../utils/athleticsEngine';
import { generateOfficialFieldSheetPDF } from '../utils/pdfGenerator';
import { useToast } from '../context/ToastContext';

const FIELD_PAGE_SIZE = 20;

export default function FieldJudgeView({
  tournament,
  athletes = [],
  schools = [],
  results = {},
  onSaveFieldResult,
  onOpenLiveResults,
  isAdmin = false,
  onOpenAdminLogin
}) {
  const { toast } = useToast();
  const fieldEvents = OFFICIAL_EVENTS.filter(e => isFieldEvent(e.id));
  const isByGrades = tournament?.categoryGroupingMode === 'by_grades';

  const [selectedEventId, setSelectedEventId] = useState('campo_longitud');
  const [selectedGender, setSelectedGender] = useState('M');
  const [selectedCategory, setSelectedCategory] = useState('infantil_mayor');
  const [statusFilter, setStatusFilter] = useState('all'); // all | pending | recorded
  const [currentPage, setCurrentPage] = useState(1);
  const [showAllAthletes, setShowAllAthletes] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Aviso temporal de Sesión Activa de Mesa de Control (Auto-ocultado a los 10 segundos)
  const [showAdminBanner, setShowAdminBanner] = useState(() => {
    if (!isAdmin) return false;
    try {
      const dismissed = sessionStorage.getItem('field_judge_banner_dismissed');
      return !dismissed;
    } catch (_) {
      return true;
    }
  });

  useEffect(() => {
    if (!isAdmin) {
      setShowAdminBanner(false);
      try {
        sessionStorage.removeItem('field_judge_banner_dismissed');
      } catch (_) {}
      return;
    }

    try {
      const dismissed = sessionStorage.getItem('field_judge_banner_dismissed');
      if (!dismissed) {
        setShowAdminBanner(true);
        const timer = setTimeout(() => {
          setShowAdminBanner(false);
          try {
            sessionStorage.setItem('field_judge_banner_dismissed', 'true');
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
      sessionStorage.setItem('field_judge_banner_dismissed', 'true');
    } catch (_) {}
  };

  const activeEvent = fieldEvents.find(e => e.id === selectedEventId) || fieldEvents[0];

  const eligibleAthletes = useMemo(() => {
    const byEventAndGender = athletes.filter(a => {
      const matchEvent = (a.eventIds || []).includes(activeEvent.id);
      const matchGender = a.gender === selectedGender;
      return matchEvent && matchGender;
    });
    const byCat = filterAthletesByCategory(byEventAndGender, tournament?.categoryGroupingMode, selectedCategory);
    return byCat.map((a, idx) => {
      const school = schools.find(s => s.id === a.schoolId);
      return {
        ...a,
        orderNumber: idx + 1,
        schoolName: school?.name || 'Escuela Primaria',
        schoolShort: school?.shortName || 'Escuela'
      };
    });
  }, [athletes, schools, activeEvent.id, selectedGender, tournament?.categoryGroupingMode, selectedCategory]);

  const eventResults = results[activeEvent.id] || {};
  const currentFieldEntries = eventResults.fieldEntries || [];

  const [localAttempts, setLocalAttempts] = useState({});
  const hasUnsavedChanges = Object.keys(localAttempts).length > 0;

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter, selectedEventId, selectedGender, selectedCategory]);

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
    return window.confirm('Tienes intentos en borrador sin guardar. ¿Deseas descartar los cambios?');
  };

  const getAthleteAttempts = (athleteId) => {
    if (localAttempts[athleteId]) return localAttempts[athleteId];

    const saved = currentFieldEntries.find(e => e.athleteId === athleteId);
    if (saved && Array.isArray(saved.attempts)) {
      return saved.attempts.map(a => ({
        attemptNum: a.attemptNum,
        valStr:
          a.status === 'foul'
            ? 'X'
            : a.status === 'pass'
            ? '-'
            : a.status === 'dns'
            ? 'DNS'
            : a.value !== null && a.value !== undefined
            ? String(a.value)
            : '',
        status: a.status || (a.value ? 'valid' : 'pending')
      }));
    }

    return [
      { attemptNum: 1, valStr: '', status: 'pending' },
      { attemptNum: 2, valStr: '', status: 'pending' },
      { attemptNum: 3, valStr: '', status: 'pending' }
    ];
  };

  // Filtrado de competidores por buscador y estado
  const displayedAthletes = useMemo(() => {
    let list = eligibleAthletes;
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase().trim();
      list = list.filter(ath =>
        ath.fullName.toLowerCase().includes(term) ||
        String(ath.bibNumber || '').includes(term) ||
        (ath.schoolName && ath.schoolName.toLowerCase().includes(term))
      );
    }
    if (statusFilter !== 'all') {
      list = list.filter(ath => {
        const atts = getAthleteAttempts(ath.id);
        const hasAny = atts.some(a => a && a.status && a.status !== 'pending');
        return statusFilter === 'recorded' ? hasAny : !hasAny;
      });
    }
    return list;
  }, [eligibleAthletes, searchTerm, statusFilter, localAttempts, currentFieldEntries]);

  const totalPages = Math.max(1, Math.ceil(displayedAthletes.length / FIELD_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedAthletes = showAllAthletes
    ? displayedAthletes
    : displayedAthletes.slice((safePage - 1) * FIELD_PAGE_SIZE, safePage * FIELD_PAGE_SIZE);

  const handleMarkAthleteDNS = (athleteId) => {
    if (!isAdmin) return;
    setLocalAttempts(prev => ({
      ...prev,
      [athleteId]: [
        { attemptNum: 1, valStr: 'DNS', status: 'dns' },
        { attemptNum: 2, valStr: 'DNS', status: 'dns' },
        { attemptNum: 3, valStr: 'DNS', status: 'dns' }
      ]
    }));
  };

  const handleAttemptChange = (athleteId, attemptIdx, rawValue) => {
    if (!isAdmin) return;
    const current = [...getAthleteAttempts(athleteId)];
    current[attemptIdx] = {
      ...current[attemptIdx],
      valStr: rawValue,
      status: rawValue ? 'valid' : 'pending'
    };

    setLocalAttempts(prev => ({
      ...prev,
      [athleteId]: current
    }));
  };

  const handleSetQuickStatus = (athleteId, attemptIdx, statusType) => {
    if (!isAdmin) return;
    const current = [...getAthleteAttempts(athleteId)];
    current[attemptIdx] = {
      ...current[attemptIdx],
      valStr: statusType === 'foul' ? 'X' : statusType === 'pass' ? '-' : '',
      status: statusType
    };

    setLocalAttempts(prev => ({
      ...prev,
      [athleteId]: current
    }));
  };

  const handleSaveAllMarks = () => {
    if (!isAdmin) {
      if (onOpenAdminLogin) onOpenAdminLogin();
      return;
    }

    const updatedCurrentGenderEntries = eligibleAthletes
      .map(athlete => {
        const attemptsState = getAthleteAttempts(athlete.id);
        const parsedAttempts = attemptsState.map(att => {
          let value = null;
          let status = att.status;

          if (att.status === 'valid') {
            value = parseFieldDistance(att.valStr);
            if (value === null) status = 'pending';
          } else if (att.status === 'foul') {
            value = null;
            status = 'foul';
          } else if (att.status === 'pass') {
            value = null;
            status = 'pass';
          } else if (att.status === 'dns') {
            value = null;
            status = 'dns';
          }

          return {
            attemptNum: att.attemptNum,
            value,
            status
          };
        });

        const hasAnyData =
          parsedAttempts.some(a => a.status !== 'pending') ||
          Boolean(localAttempts[athlete.id]) ||
          currentFieldEntries.some(e => e.athleteId === athlete.id);

        if (!hasAnyData) return null;

        return {
          athleteId: athlete.id,
          gender: athlete.gender || selectedGender,
          attempts: parsedAttempts
        };
      })
      .filter(Boolean);

    // Conservar intactas las marcas de la otra rama / categoría
    const eligibleIds = new Set(eligibleAthletes.map(a => a.id));
    const otherGenderEntries = currentFieldEntries.filter(e => !eligibleIds.has(e.athleteId));

    onSaveFieldResult(activeEvent.id, [...otherGenderEntries, ...updatedCurrentGenderEntries], {
      gender: selectedGender,
      category: isByGrades ? selectedCategory : null
    });
    setLocalAttempts({});
    toast.success('Marcas de los 3 intentos guardadas y sincronizadas con la Mesa de Control.');
  };

  const liveRankings = useMemo(() => {
    const evaluatedList = eligibleAthletes.map(athlete => {
      const attemptsState = getAthleteAttempts(athlete.id);

      const parsedForEval = attemptsState.map(att => {
        let value = null;
        if (att.status === 'valid') value = parseFieldDistance(att.valStr);
        return {
          attemptNum: att.attemptNum,
          value,
          status: att.status
        };
      });

      const technicalSummary = evaluateFieldAttempts(parsedForEval);

      return {
        ...athlete,
        ...technicalSummary
      };
    });

    return rankFieldEventCompetitors(evaluatedList);
  }, [eligibleAthletes, localAttempts, currentFieldEntries]);

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5 space-y-5">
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
                Cualquier persona puede ver las marcas, pero solo los jueces autorizados con contraseña de Mesa de Control pueden registrar o modificar intentos oficiales.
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
        <div className="bg-emerald-50/80 border border-emerald-200 text-emerald-900 px-4 py-2.5 rounded-2xl flex items-center justify-between text-xs shadow-2xs transition-all duration-300 animate-in fade-in">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-semibold">Mesa de Control activa — Modo Juez de Campo autorizado para captura y edición</span>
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

      {/* Selector de Prueba de Campo Pastel */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center flex-shrink-0">
              <Ruler className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Juez de Campo (Concursos de Saltos y Lanzamientos)
              </h2>
              <p className="text-xs text-slate-500">
                Reglamento: <strong>3 Intentos Oficiales</strong>. Gana la <strong>MEJOR MARCA VÁLIDA</strong> (no el promedio).
              </p>
            </div>
          </div>

          {/* Selector de Rama */}
          <div className="flex bg-slate-100 p-1 rounded-xl self-start sm:self-auto">
            <button
              onClick={() => {
                if (selectedGender === 'M') return;
                if (!confirmDiscardDraft()) return;
                setSelectedGender('M');
                setLocalAttempts({});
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
                setLocalAttempts({});
              }}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                selectedGender === 'F' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Femenil
            </button>
          </div>
        </div>

        {/* Selector de Categoría por Grados (Solo si el torneo opera en modalidad by_grades) */}
        {isByGrades && (
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Categoría:</span>
            <div className="flex bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  if (selectedCategory === 'infantil_menor') return;
                  if (!confirmDiscardDraft()) return;
                  setSelectedCategory('infantil_menor');
                  setLocalAttempts({});
                }}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                  selectedCategory === 'infantil_menor' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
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
                  setLocalAttempts({});
                }}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                  selectedCategory === 'infantil_mayor' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Infantil Mayor 5°-6°
              </button>
            </div>
          </div>
        )}

        {/* Las 4 Pruebas de Campo en Pastel Mint */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {fieldEvents.map(ev => {
            const isSelected = selectedEventId === ev.id;
            return (
              <button
                key={ev.id}
                onClick={() => {
                  if (selectedEventId === ev.id) return;
                  if (!confirmDiscardDraft()) return;
                  setSelectedEventId(ev.id);
                  setLocalAttempts({});
                }}
                className={`p-3 rounded-xl border text-center transition-all ${
                  isSelected
                    ? 'bg-emerald-500 border-emerald-600 text-white shadow-xs font-bold'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 font-semibold'
                }`}
              >
                <div className="text-xs">{ev.name}</div>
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
            <span>Tienes intentos sin guardar en {Object.keys(localAttempts).length} competidor(es).</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLocalAttempts({})}
              className="px-2.5 py-1.5 bg-white hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-xl text-xs font-semibold transition-colors"
            >
              Descartar
            </button>
            <button
              type="button"
              onClick={handleSaveAllMarks}
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-2xs transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Guardar ahora</span>
            </button>
          </div>
        </div>
      )}

      {/* Barra de Acciones */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white border border-slate-200/90 rounded-2xl p-3.5 shadow-xs">
        <div className="flex items-center space-x-2 text-xs text-slate-600">
          <Info className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span>
            Botones rápidos: <strong>NULO</strong> (X) | <strong>PASA</strong> (-) | <strong>DNS</strong> (No se presentó). Presiona <strong>Enter</strong> para saltar al siguiente intento.
          </span>
        </div>

        <button
          onClick={() => {
            const mergedEntriesForPDF = eligibleAthletes.map(athlete => {
              const attemptsState = getAthleteAttempts(athlete.id);
              const parsedAttempts = attemptsState.map(att => {
                let value = null;
                if (att.status === 'valid') value = parseFieldDistance(att.valStr);
                return {
                  attemptNum: att.attemptNum,
                  value,
                  status: att.status === 'valid' && value === null ? 'pending' : att.status
                };
              });
              const rankedMatch = liveRankings.find(r => r.id === athlete.id);
              return {
                athleteId: athlete.id,
                attempts: parsedAttempts,
                bestMark: rankedMatch?.bestMark ?? 0
              };
            });
            const catSuffix = isByGrades
              ? (selectedCategory === 'infantil_menor' ? ' • Infantil Menor' : ' • Infantil Mayor')
              : '';
            const genderLabel = `${selectedGender === 'F' ? 'Femenil' : 'Varonil'}${catSuffix}`;
            generateOfficialFieldSheetPDF(activeEvent, eligibleAthletes, tournament, mergedEntriesForPDF, liveRankings, genderLabel);
          }}
          className="px-3 py-1.5 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold flex items-center space-x-1.5 transition-colors self-end sm:self-auto"
          title="Descargar planilla PDF con marcas de los 3 intentos y lugares calculados"
        >
          <FileText className="w-3.5 h-3.5 text-emerald-600" />
          <span>Planilla Oficial PDF</span>
        </button>
      </div>

      {/* Planilla de Captura de los 3 Intentos */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
            <div>
              <h3 className="font-bold text-sm sm:text-base text-slate-900">
                {activeEvent.name} ({selectedGender === 'M' ? 'Varonil' : 'Femenil'})
              </h3>
              <p className="text-xs text-slate-500">Ingresa la distancia en metros (ej. 3.85)</p>
            </div>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 self-start sm:self-auto">
              {displayedAthletes.length !== eligibleAthletes.length
                ? `${displayedAthletes.length} de ${eligibleAthletes.length} Participantes`
                : `${eligibleAthletes.length} Participantes`}
            </span>
          </div>

          {/* Buscador y Filtros de Estado */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar competidor por nombre, número de dorsal o escuela..."
                className="w-full pl-9 pr-9 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:bg-white transition-all"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 p-0.5"
                  title="Limpiar búsqueda"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex bg-slate-100 p-1 rounded-xl shrink-0 self-start sm:self-auto">
              {[
                { key: 'all', label: 'Todos' },
                { key: 'pending', label: 'Pendientes' },
                { key: 'recorded', label: 'Con Marca' }
              ].map(f => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setStatusFilter(f.key)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all whitespace-nowrap ${
                    statusFilter === f.key
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {displayedAthletes.length === 0 ? (
            <div className="text-center py-10 text-slate-400 text-xs italic bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
              {searchTerm ? (
                <span>No se encontraron competidores que coincidan con &ldquo;<strong>{searchTerm}</strong>&rdquo;.</span>
              ) : statusFilter !== 'all' ? (
                <span>No hay competidores en el filtro &ldquo;{statusFilter === 'pending' ? 'Pendientes' : 'Con Marca'}&rdquo;.</span>
              ) : (
                <span>No hay atletas registrados en {activeEvent.name} para esta rama.</span>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {paginatedAthletes.map((athlete) => {
                const athleteAttempts = getAthleteAttempts(athlete.id);
                const parsedForDisplay = athleteAttempts.map(a => ({
                  value: a.status === 'valid' ? parseFieldDistance(a.valStr) : null,
                  status: a.status
                }));
                const technicalEval = evaluateFieldAttempts(parsedForDisplay);
                const isAllDns = athleteAttempts.every(a => a.status === 'dns') || technicalEval.isDns;

                return (
                  <div
                    key={athlete.id}
                    className={`p-3.5 rounded-xl border hover:bg-white hover:border-slate-300 transition-all space-y-2.5 ${
                      isAllDns ? 'bg-amber-50/40 border-amber-200/80' : 'bg-slate-50/70 border-slate-200/80'
                    }`}
                  >
                    {/* Encabezado del Competidor */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center space-x-2.5 min-w-0">
                        <span className="w-7 h-7 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-athletic text-base font-bold flex items-center justify-center shrink-0">
                          {athlete.orderNumber}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-sm text-slate-900">{athlete.fullName}</span>
                            <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-slate-200 text-slate-700">
                              #{athlete.bibNumber || 'S/N'}
                            </span>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => handleMarkAthleteDNS(athlete.id)}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition-colors ${
                                  isAllDns
                                    ? 'bg-amber-500 text-white border-amber-600'
                                    : 'bg-white hover:bg-amber-50 text-amber-800 border-amber-200'
                                }`}
                                title="Marcar que no se presentó (DNS) en los 3 intentos"
                              >
                                DNS
                              </button>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 truncate">{athlete.schoolName}</p>
                        </div>
                      </div>

                      {/* Display de la MEJOR MARCA VÁLIDA */}
                      <div className="text-right shrink-0">
                        <span className="text-[10px] text-slate-400 uppercase font-semibold block leading-none">Mejor:</span>
                        <span className={`font-athletic text-2xl font-black leading-none ${
                          isAllDns ? 'text-amber-700' : technicalEval.hasOnlyFouls ? 'text-rose-600' : 'text-emerald-700'
                        }`}>
                          {technicalEval.hasValidMark
                            ? formatFieldDistance(technicalEval.bestMark)
                            : isAllDns
                            ? 'DNS'
                            : technicalEval.hasOnlyFouls
                            ? 'NULO'
                            : '--.-- m'}
                        </span>
                      </div>
                    </div>

                    {/* Las 3 Casillas de Intentos */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {[0, 1, 2].map(attemptIdx => {
                        const att = athleteAttempts[attemptIdx];
                        const isFoul = att.status === 'foul';
                        const isPass = att.status === 'pass';
                        const isDns = att.status === 'dns';

                        return (
                          <div
                            key={attemptIdx}
                            className={`p-2 rounded-xl border flex flex-col justify-between ${
                              !isAdmin
                                ? 'bg-slate-100/70 border-slate-200'
                                : isFoul
                                ? 'bg-rose-50/60 border-rose-200'
                                : isDns
                                ? 'bg-amber-50/60 border-amber-200'
                                : isPass
                                ? 'bg-slate-100 border-slate-200'
                                : att.valStr
                                ? 'bg-emerald-50/50 border-emerald-200'
                                : 'bg-white border-slate-200'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-[11px] font-bold text-slate-500">
                                Intento {attemptIdx + 1}
                              </span>
                              <div className="flex space-x-1">
                                <button
                                  type="button"
                                  disabled={!isAdmin}
                                  onClick={() => handleSetQuickStatus(athlete.id, attemptIdx, 'foul')}
                                  className={`px-1.5 py-0.2 rounded text-[10px] font-bold transition-all ${
                                    !isAdmin
                                      ? 'opacity-40 cursor-not-allowed bg-slate-200 text-slate-400'
                                      : isFoul
                                      ? 'bg-rose-500 text-white'
                                      : 'bg-slate-100 text-slate-600 hover:text-rose-600'
                                  }`}
                                >
                                  NULO
                                </button>
                                <button
                                  type="button"
                                  disabled={!isAdmin}
                                  onClick={() => handleSetQuickStatus(athlete.id, attemptIdx, 'pass')}
                                  className={`px-1.5 py-0.2 rounded text-[10px] font-bold transition-all ${
                                    !isAdmin
                                      ? 'opacity-40 cursor-not-allowed bg-slate-200 text-slate-400'
                                      : isPass
                                      ? 'bg-slate-600 text-white'
                                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                  }`}
                                >
                                  PASA
                                </button>
                              </div>
                            </div>

                            <div className="relative">
                              <input
                                type="text"
                                data-attempt-key={`${athlete.id}-${attemptIdx}`}
                                value={att.valStr}
                                readOnly={!isAdmin}
                                onChange={(e) => handleAttemptChange(athlete.id, attemptIdx, e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    const nextIdx = attemptIdx + 1;
                                    if (nextIdx < 3) {
                                      const nextEl = document.querySelector(`[data-attempt-key="${athlete.id}-${nextIdx}"]`);
                                      nextEl?.focus();
                                    } else {
                                      const curPos = paginatedAthletes.findIndex(a => a.id === athlete.id);
                                      const nextAth = paginatedAthletes[curPos + 1];
                                      if (nextAth) {
                                        const nextEl = document.querySelector(`[data-attempt-key="${nextAth.id}-0"]`);
                                        nextEl?.focus();
                                      }
                                    }
                                  }
                                }}
                                placeholder="0.00"
                                className={`w-full border text-center font-athletic text-2xl font-bold rounded-lg py-1 px-2 focus:ring-2 focus:ring-emerald-400 outline-none transition-all ${
                                  !isAdmin
                                    ? 'bg-slate-100/90 border-slate-200 text-slate-700 cursor-not-allowed'
                                    : isFoul
                                    ? 'bg-white border-rose-300 text-rose-600 font-bold'
                                    : isDns
                                    ? 'bg-white border-amber-300 text-amber-700 font-bold'
                                    : isPass
                                    ? 'bg-white border-slate-300 text-slate-400 font-bold'
                                    : 'bg-white border-slate-200 text-slate-900'
                                }`}
                              />
                              <span className="absolute right-2 top-2 text-[10px] text-slate-400 font-bold">m</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {/* Controles de paginación */}
              {displayedAthletes.length > FIELD_PAGE_SIZE && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                  <span className="text-slate-500">
                    {showAllAthletes
                      ? `Mostrando todos (${displayedAthletes.length})`
                      : `Página ${safePage} de ${totalPages} (${paginatedAthletes.length} de ${displayedAthletes.length})`}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {!showAllAthletes && (
                      <>
                        <button
                          type="button"
                          disabled={safePage <= 1}
                          onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 font-semibold text-slate-700"
                        >
                          Anterior
                        </button>
                        <button
                          type="button"
                          disabled={safePage >= totalPages}
                          onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 font-semibold text-slate-700"
                        >
                          Siguiente
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowAllAthletes(prev => !prev)}
                      className="px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold"
                    >
                      {showAllAthletes ? `Paginar (${FIELD_PAGE_SIZE}/pág)` : 'Ver todos'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="pt-3 flex justify-end">
            {!isAdmin ? (
              <button
                type="button"
                onClick={onOpenAdminLogin}
                className="px-5 py-2.5 bg-slate-900 hover:bg-black text-white font-bold text-xs rounded-xl shadow-xs flex items-center space-x-2 transition-all"
              >
                <Lock className="w-3.5 h-3.5 text-amber-400" />
                <span>Iniciar Sesión para Modificar Marcas</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSaveAllMarks}
                className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs rounded-xl shadow-xs flex items-center space-x-2 transition-all"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Guardar Intentos y Notificar a Mesa</span>
              </button>
            )}
          </div>
        </div>

        {/* Clasificación en Vivo con Desempates World Athletics */}
        <div className="lg:col-span-4 bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
              <h3 className="font-bold text-sm text-slate-900 flex items-center space-x-1.5">
                <Award className="w-4 h-4 text-emerald-600" />
                <span>Posiciones y Desempates</span>
              </h3>
              <span className="text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full font-bold">
                Mejor Marca
              </span>
            </div>

            <div className="space-y-2 max-h-80 overflow-y-auto">
              {liveRankings.map((athlete, idx) => {
                const isPodium = idx < 3 && athlete.hasValidMark;
                return (
                  <div
                    key={athlete.id}
                    className={`p-2.5 rounded-xl border text-xs flex flex-col space-y-1 ${
                      idx === 0 && athlete.hasValidMark
                        ? 'bg-amber-50 border-amber-200 text-slate-900'
                        : isPodium
                        ? 'bg-slate-50 border-slate-200 text-slate-800'
                        : 'bg-white border-slate-100 text-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2 truncate">
                        <span className={`min-w-[26px] h-6 px-1.5 rounded-md font-bold flex items-center justify-center text-[11px] whitespace-nowrap shrink-0 ${
                          idx === 0 && athlete.hasValidMark ? 'bg-amber-400 text-amber-950 font-black' :
                          idx === 1 && athlete.hasValidMark ? 'bg-slate-300 text-slate-900 font-bold' :
                          idx === 2 && athlete.hasValidMark ? 'bg-amber-700 text-white font-bold' : 'bg-slate-200 text-slate-600'
                        }`}>
                          {athlete.rank}
                        </span>
                        <div className="truncate max-w-[130px]">
                          <p className="font-bold text-slate-900 truncate">{athlete.fullName}</p>
                          <p className="text-[10px] text-slate-400 truncate">{athlete.schoolShort}</p>
                        </div>
                      </div>

                      <span className="font-athletic text-base font-bold text-emerald-700">
                        {athlete.hasValidMark ? formatFieldDistance(athlete.bestMark) : athlete.rank}
                      </span>
                    </div>

                    {athlete.tieNote && (
                      <div className="text-[10px] font-medium text-amber-800 bg-amber-50/80 px-2 py-0.5 rounded border border-amber-200">
                        {athlete.tieNote}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100">
            <button
              onClick={() => onOpenLiveResults(activeEvent.id, selectedGender, isByGrades ? selectedCategory : null)}
              className="w-full py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold flex items-center justify-center space-x-1 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
              <span>Ver Podio y Medallistas</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
