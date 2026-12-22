import React, { useState, useEffect, useMemo, useRef } from 'react';
import Navbar from './components/Navbar';
import TeacherRegistrationView from './components/TeacherRegistrationView';
import TrackJudgeView from './components/TrackJudgeView';
import FieldJudgeView from './components/FieldJudgeView';
import ControlDeskView from './components/ControlDeskView';
import LiveResultsView from './components/LiveResultsView';
import AthletesRosterView from './components/AthletesRosterView';
import AdminLoginModal from './components/AdminLoginModal';
import TournamentSettingsModal from './components/TournamentSettingsModal';
import CloudSyncModal from './components/CloudSyncModal';

import {
  loadTournamentState,
  saveTournamentState,
  purgeAllTournamentData,
  clearSavedTeacherSchool,
  getRoomCodeFromUrl,
  DEFAULT_TOURNAMENT_INFO,
  STORAGE_KEY
} from './utils/storage';
import { DEMO_ATHLETES, DEMO_SCHOOLS, DEMO_INITIAL_RESULTS, generateLargeStressTournamentData } from './constants/mockData';
import { OFFICIAL_EVENTS } from './constants/events';
import { computeTournamentEventStatus } from './utils/athleticsEngine';
import {
  subscribeToLiveTournament,
  syncFullTournamentToCloud,
  syncEventEntriesToCloud,
  syncSchoolMutationToCloud,
  syncAthletesMutationToCloud,
  syncRelayMutationToCloud,
  syncTournamentSettingsToCloud,
  purgeCloudTournamentData
} from './services/cloudSync';
import { useToast } from './context/ToastContext';

const ADMIN_SESSION_KEY = 'atletismo_admin_session_v1';

export default function App() {
  const [state, setState] = useState(() => {
    const urlRoom = getRoomCodeFromUrl();
    // Si ya existe registro persistido en localStorage (incluso si está en ceros tras vaciar) o viene ?room= en URL
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (raw || urlRoom) {
      return loadTournamentState();
    }
    // Solo en la primera apertura sin datos previos se cargan los datos de demostración
    return {
      tournament: DEFAULT_TOURNAMENT_INFO,
      schools: DEMO_SCHOOLS,
      athletes: DEMO_ATHLETES,
      relays: [],
      results: DEMO_INITIAL_RESULTS,
      cloudSession: { enabled: true, userExplicitlyChoseOffline: false, roomCode: 'ATLETISMO-2026' }
    };
  });

  const stateRef = useRef(state);
  stateRef.current = state;

  const { toast } = useToast();

  // Pestaña inicial: Portal de Maestros (Inscripciones)
  const [activeTab, setActiveTab] = useState('registration');
  const [selectedPodiumEventId, setSelectedPodiumEventId] = useState('campo_longitud');
  const [selectedPodiumGender, setSelectedPodiumGender] = useState(null);
  const [selectedPodiumCategory, setSelectedPodiumCategory] = useState(null);
  const [selectedPodiumViewMode, setSelectedPodiumViewMode] = useState('podium');

  // Estado de Administrador (persistido en sessionStorage durante la sesión de pestaña)
  const [isAdmin, setIsAdmin] = useState(() => {
    try {
      return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(ADMIN_SESSION_KEY) === 'true';
    } catch (_) {
      return false;
    }
  });
  const [isAdminLoginOpen, setIsAdminLoginOpen] = useState(false);

  // Estado de red y sincronización en vivo con Firestore
  const [cloudStatus, setCloudStatus] = useState(() => ({
    status: 'connecting',
    lastSyncAt: null,
    isBrowserOnline: typeof navigator !== 'undefined' ? navigator.onLine : true
  }));

  useEffect(() => {
    const handleOnline = () => setCloudStatus(prev => ({ ...prev, isBrowserOnline: true }));
    const handleOffline = () => setCloudStatus(prev => ({ ...prev, isBrowserOnline: false, status: 'offline' }));
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Modales
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isCloudModalOpen, setIsCloudModalOpen] = useState(false);

  // Guardar en localStorage
  useEffect(() => {
    saveTournamentState(state);
  }, [state]);

  // Suscripción Nube en Vivo
  useEffect(() => {
    if (!state.cloudSession?.enabled) {
      setCloudStatus(prev => ({ ...prev, status: 'offline' }));
      return;
    }

    const unsubscribe = subscribeToLiveTournament(
      state.cloudSession.roomCode,
      (cloudData) => {
        if (cloudData && typeof cloudData === 'object') {
          setState(prev => {
            // Si en Firebase se ordenó vaciar el torneo a ceros (isPurged)
            if (cloudData.isPurged) {
              clearSavedTeacherSchool();
              return {
                ...prev,
                athletes: [],
                schools: [],
                relays: [],
                results: {},
                activeRaceSession: null,
                tournament: cloudData.tournament ? { ...prev.tournament, ...cloudData.tournament } : prev.tournament
              };
            }

            return {
              ...prev,
              results: { ...(prev.results || {}), ...(cloudData.results || {}) },
              athletes: Array.isArray(cloudData.athletes) ? cloudData.athletes : prev.athletes,
              schools: Array.isArray(cloudData.schools) ? cloudData.schools : prev.schools,
              relays: Array.isArray(cloudData.relays) ? cloudData.relays : prev.relays,
              tournament: cloudData.tournament ? { ...prev.tournament, ...cloudData.tournament } : prev.tournament,
              activeRaceSession: cloudData.activeRaceSession !== undefined ? cloudData.activeRaceSession : prev.activeRaceSession
            };
          });
        }
      },
      (nextStatus) => {
        setCloudStatus(prev => ({
          ...prev,
          ...nextStatus,
          isBrowserOnline: typeof navigator !== 'undefined' ? navigator.onLine : prev.isBrowserOnline
        }));
      }
    );

    return () => unsubscribe();
  }, [state.cloudSession?.enabled, state.cloudSession?.roomCode]);

  const readyAwardsCount = useMemo(() => {
    const statusList = computeTournamentEventStatus(OFFICIAL_EVENTS, state);
    return statusList.reduce((acc, s) => {
      if (s.isRelay) return acc + (s.isReadyForAwards ? 1 : 0);
      const maleReady = s.byGender?.M?.isReadyForAwards ? 1 : 0;
      const femaleReady = s.byGender?.F?.isReadyForAwards ? 1 : 0;
      return acc + maleReady + femaleReady;
    }, 0);
  }, [state]);

  // Sincronización automática de respaldo completo cuando se reemplaza todo el torneo
  const pushStateToCloudIfOnline = (partialOrUpdatedState) => {
    const curr = stateRef.current;
    if (curr.cloudSession?.enabled) {
      syncFullTournamentToCloud(curr.cloudSession.roomCode, {
        ...curr,
        ...partialOrUpdatedState
      });
    }
  };

  // Handlers de Resultados (fusión atómica por athleteId/teamId para evitar sobreescrituras entre estaciones)
  const mergeEntriesById = (existingList = [], incomingList = []) => {
    const map = new Map();
    existingList.forEach(item => {
      const key = item?.athleteId || item?.id;
      if (key) map.set(key, item);
    });
    incomingList.forEach(item => {
      const key = item?.athleteId || item?.id;
      if (key) map.set(key, item);
    });
    return Array.from(map.values());
  };

  const handleSaveTrackResult = (eventId, trackEntries, meta = {}) => {
    const curr = stateRef.current;
    const prevEvent = curr.results?.[eventId] || {};
    const mergedTrack = mergeEntriesById(prevEvent.trackEntries || [], trackEntries || []);

    setState(prev => {
      const evPrev = prev.results?.[eventId] || {};
      const nextTrack = mergeEntriesById(evPrev.trackEntries || [], trackEntries || []);
      const nextAwardedByGender = meta.gender
        ? { ...(evPrev.awardedByGender || {}), [meta.gender]: false }
        : evPrev.awardedByGender;
      return {
        ...prev,
        results: {
          ...prev.results,
          [eventId]: {
            ...evPrev,
            trackEntries: nextTrack,
            ...(nextAwardedByGender ? { awardedByGender: nextAwardedByGender } : {}),
            isAwarded: false,
            lastUpdated: new Date().toISOString()
          }
        }
      };
    });

    if (curr.cloudSession?.enabled) {
      syncEventEntriesToCloud(curr.cloudSession.roomCode, eventId, {
        type: 'track',
        entries: trackEntries || mergedTrack,
        resetAwarded: true,
        awardedGender: meta.gender || null,
        fallbackResults: curr.results
      });
    }
  };

  const handleSaveFieldResult = (eventId, fieldEntries, meta = {}) => {
    const curr = stateRef.current;
    const prevEvent = curr.results?.[eventId] || {};
    const mergedField = mergeEntriesById(prevEvent.fieldEntries || [], fieldEntries || []);

    setState(prev => {
      const evPrev = prev.results?.[eventId] || {};
      const nextField = mergeEntriesById(evPrev.fieldEntries || [], fieldEntries || []);
      const nextAwardedByGender = meta.gender
        ? { ...(evPrev.awardedByGender || {}), [meta.gender]: false }
        : evPrev.awardedByGender;
      return {
        ...prev,
        results: {
          ...prev.results,
          [eventId]: {
            ...evPrev,
            fieldEntries: nextField,
            ...(nextAwardedByGender ? { awardedByGender: nextAwardedByGender } : {}),
            isAwarded: false,
            lastUpdated: new Date().toISOString()
          }
        }
      };
    });

    if (curr.cloudSession?.enabled) {
      syncEventEntriesToCloud(curr.cloudSession.roomCode, eventId, {
        type: 'field',
        entries: fieldEntries || mergedField,
        resetAwarded: true,
        awardedGender: meta.gender || null,
        fallbackResults: curr.results
      });
    }
  };

  const handleMarkEventAwarded = (eventId, gender = null) => {
    const curr = stateRef.current;

    setState(prev => {
      const evPrev = prev.results?.[eventId] || {};
      const nextAwardedByGender = gender
        ? { ...(evPrev.awardedByGender || {}), [gender]: true }
        : evPrev.awardedByGender;
      return {
        ...prev,
        results: {
          ...prev.results,
          [eventId]: {
            ...evPrev,
            ...(nextAwardedByGender ? { awardedByGender: nextAwardedByGender } : {}),
            isAwarded: gender ? evPrev.isAwarded : true
          }
        }
      };
    });

    if (curr.cloudSession?.enabled) {
      syncEventEntriesToCloud(curr.cloudSession.roomCode, eventId, {
        type: 'track',
        entries: null,
        resetAwarded: false,
        awardedGender: gender,
        isAwarded: true,
        fallbackResults: curr.results
      });
    }
  };

  // Handlers de Alumnos con Transacciones Atómicas en Nube (sin efectos dentro de setState)
  const handleRegisterAthlete = (athlete) => {
    const curr = stateRef.current;
    setState(prev => ({
      ...prev,
      athletes: [...prev.athletes.filter(a => a.id !== athlete.id), athlete]
    }));

    if (curr.cloudSession?.enabled) {
      syncAthletesMutationToCloud(curr.cloudSession.roomCode, {
        upsert: [athlete],
        fallbackAthletes: curr.athletes
      }).then(res => {
        if (res?.success && res.reassignedCount > 0 && Array.isArray(res.athletes)) {
          setState(prev => ({ ...prev, athletes: res.athletes }));
        }
      });
    }
  };

  const handleRegisterBatchAthletes = (batchList) => {
    if (!Array.isArray(batchList) || batchList.length === 0) return;
    const curr = stateRef.current;
    const batchIds = new Set(batchList.map(b => b.id));

    setState(prev => ({
      ...prev,
      athletes: [...prev.athletes.filter(a => !batchIds.has(a.id)), ...batchList]
    }));

    if (curr.cloudSession?.enabled) {
      syncAthletesMutationToCloud(curr.cloudSession.roomCode, {
        upsert: batchList,
        fallbackAthletes: curr.athletes
      }).then(res => {
        if (res?.success && res.reassignedCount > 0 && Array.isArray(res.athletes)) {
          setState(prev => ({ ...prev, athletes: res.athletes }));
        }
      });
    }
  };

  const handleUpdateAthlete = (updatedAthlete) => {
    const curr = stateRef.current;
    setState(prev => ({
      ...prev,
      athletes: prev.athletes.map(a => a.id === updatedAthlete.id ? updatedAthlete : a)
    }));

    if (curr.cloudSession?.enabled) {
      syncAthletesMutationToCloud(curr.cloudSession.roomCode, {
        upsert: [updatedAthlete],
        fallbackAthletes: curr.athletes
      });
    }
  };

  const handleDeleteAthlete = (athleteId) => {
    const curr = stateRef.current;
    setState(prev => ({
      ...prev,
      athletes: prev.athletes.filter(a => a.id !== athleteId)
    }));

    if (curr.cloudSession?.enabled) {
      syncAthletesMutationToCloud(curr.cloudSession.roomCode, {
        deleteIds: [athleteId],
        fallbackAthletes: curr.athletes
      });
    }
  };

  const handleSaveRelay = (relayTeam) => {
    const curr = stateRef.current;
    setState(prev => ({
      ...prev,
      relays: [...(prev.relays || []).filter(r => r.id !== relayTeam.id), relayTeam]
    }));

    if (curr.cloudSession?.enabled) {
      syncRelayMutationToCloud(curr.cloudSession.roomCode, {
        upsertRelay: relayTeam,
        fallbackRelays: curr.relays
      });
    }
  };

  const handleDeleteRelay = (relayId) => {
    const curr = stateRef.current;
    setState(prev => ({
      ...prev,
      relays: (prev.relays || []).filter(r => r.id !== relayId)
    }));

    if (curr.cloudSession?.enabled) {
      syncRelayMutationToCloud(curr.cloudSession.roomCode, {
        deleteRelayId: relayId,
        fallbackRelays: curr.relays
      });
    }
  };

  const handleSaveSchool = (schoolData) => {
    const curr = stateRef.current;
    setState(prev => {
      const existingIdx = (prev.schools || []).findIndex(s => s.id === schoolData.id);
      let updatedSchools;
      if (existingIdx !== -1) {
        updatedSchools = [...prev.schools];
        updatedSchools[existingIdx] = { ...updatedSchools[existingIdx], ...schoolData };
      } else {
        updatedSchools = [...prev.schools, schoolData];
      }
      return { ...prev, schools: updatedSchools };
    });

    if (curr.cloudSession?.enabled) {
      syncSchoolMutationToCloud(curr.cloudSession.roomCode, schoolData, curr.schools);
    }
  };

  const handleSaveTournament = (updatedTournament, fullReplacement = null) => {
    const curr = stateRef.current;
    if (fullReplacement) {
      setState(fullReplacement);
      pushStateToCloudIfOnline(fullReplacement);
    } else {
      setState(prev => ({ ...prev, tournament: updatedTournament }));
      if (curr.cloudSession?.enabled) {
        syncTournamentSettingsToCloud(curr.cloudSession.roomCode, updatedTournament);
      }
    }
  };

  const handleLoadDemoData = () => {
    const preservedCloud = stateRef.current.cloudSession || {
      enabled: true,
      userExplicitlyChoseOffline: false,
      roomCode: 'ATLETISMO-2026'
    };
    const demo = {
      tournament: DEFAULT_TOURNAMENT_INFO,
      schools: DEMO_SCHOOLS,
      athletes: DEMO_ATHLETES,
      relays: [],
      results: DEMO_INITIAL_RESULTS,
      cloudSession: preservedCloud
    };
    setState(demo);
    pushStateToCloudIfOnline(demo);
    toast.success(`Datos de demostración (12 atletas) cargados en la sala "${preservedCloud.roomCode}".`);
  };

  const handleLoadLargeSimulation = () => {
    const preservedCloud = stateRef.current.cloudSession || {
      enabled: true,
      userExplicitlyChoseOffline: false,
      roomCode: 'ATLETISMO-2026'
    };
    const sim = generateLargeStressTournamentData();
    const fullSimState = {
      tournament: DEFAULT_TOURNAMENT_INFO,
      schools: sim.schools,
      athletes: sim.athletes,
      relays: [],
      results: sim.results,
      cloudSession: preservedCloud
    };
    setState(fullSimState);
    pushStateToCloudIfOnline(fullSimState);
    toast.success(`Simulación masiva (160 atletas) cargada en la sala "${preservedCloud.roomCode}".`);
  };

  const handleResetToZero = async () => {
    const currentRoom = stateRef.current.cloudSession?.roomCode || 'ATLETISMO-2026';

    // 1. Limpiar estado local manteniendo la sala y la nube conectada
    const clean = purgeAllTournamentData(stateRef.current.cloudSession);
    setState(clean);

    // 2. Vaciar de forma definitiva en Firebase para que no queden competidores residuales
    try {
      await purgeCloudTournamentData(currentRoom, clean.tournament);
      toast.success(`Torneo vaciado a cero en este equipo y en Firebase (sala "${currentRoom}").`);
    } catch (err) {
      console.warn('Detalle al sincronizar vaciado con Firebase:', err);
      toast.warning(`Datos locales vaciados a cero. Detalle de red con Firebase: ${err.message || 'Error de conexión'}`);
    }
  };

  const handleSelectEventForPodium = (eventId, gender = null, category = null, viewMode = 'podium') => {
    if (eventId) setSelectedPodiumEventId(eventId);
    if (gender !== undefined) setSelectedPodiumGender(gender);
    if (category !== undefined) setSelectedPodiumCategory(category);
    setSelectedPodiumViewMode(viewMode || 'podium');
    setActiveTab('live_results');
  };

  const handleUpdateCloudSession = (updated) => {
    const prevRoom = (stateRef.current.cloudSession?.roomCode || '').trim().toUpperCase();
    const nextRoom = (updated?.roomCode || 'ATLETISMO-2026').trim().toUpperCase();
    const normalizedUpdated = { ...updated, roomCode: nextRoom };

    if (prevRoom && nextRoom && prevRoom !== nextRoom) {
      clearSavedTeacherSchool();
      setState(prev => ({
        ...prev,
        schools: [],
        athletes: [],
        relays: [],
        results: {},
        activeRaceSession: null,
        cloudSession: normalizedUpdated
      }));
      try {
        window.history.replaceState(null, '', `${window.location.pathname}?room=${encodeURIComponent(nextRoom)}`);
      } catch (_) {}
      return;
    }

    setState(prev => ({ ...prev, cloudSession: normalizedUpdated }));
  };

  const handleUpdateLanesCount = (nextLanesCount) => {
    const cleanLanes = Math.max(2, Math.min(8, Number(nextLanesCount) || 6));
    const curr = stateRef.current;
    const nextTournament = { ...curr.tournament, lanesCount: cleanLanes };
    setState(prev => ({ ...prev, tournament: { ...prev.tournament, lanesCount: cleanLanes } }));
    if (curr.cloudSession?.enabled) {
      syncTournamentSettingsToCloud(curr.cloudSession.roomCode, nextTournament);
    }
  };

  // Autenticación de Administrador exitosa
  const handleAdminLoginSuccess = () => {
    setIsAdmin(true);
    try {
      sessionStorage.setItem(ADMIN_SESSION_KEY, 'true');
    } catch (_) {}
    toast.success('Mesa de Control desbloqueada para esta sesión.');
    setActiveTab('control_desk');
  };

  const handleAdminLogout = () => {
    setIsAdmin(false);
    try {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch (_) {}
    toast.info('Sesión de Mesa de Control cerrada.');
    if (activeTab === 'control_desk' || activeTab === 'athletes_roster') {
      setActiveTab('registration');
    }
  };

  useEffect(() => {
    if (activeTab === 'athletes_roster' && !isAdmin) {
      setActiveTab('registration');
    }
  }, [activeTab, isAdmin]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col antialiased selection:bg-rose-500 selection:text-white">
      {/* Barra de Navegación Minimalista Pastel */}
      <Navbar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        tournament={state.tournament}
        isAdmin={isAdmin}
        onOpenAdminLogin={() => setIsAdminLoginOpen(true)}
        onLogoutAdmin={handleAdminLogout}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenCloudModal={() => setIsCloudModalOpen(true)}
        cloudSession={state.cloudSession}
        cloudStatus={cloudStatus}
        readyAwardsCount={readyAwardsCount}
        athletesCount={state.athletes.length}
      />

      {/* Contenido Principal */}
      <main className="flex-1 pb-10">
        {activeTab === 'registration' && (
          <TeacherRegistrationView
            tournament={state.tournament}
            schools={state.schools}
            athletes={state.athletes}
            relays={state.relays}
            onSaveSchool={handleSaveSchool}
            onRegisterAthlete={handleRegisterAthlete}
            onRegisterBatchAthletes={handleRegisterBatchAthletes}
            onUpdateAthlete={handleUpdateAthlete}
            onDeleteAthlete={handleDeleteAthlete}
            onSaveRelay={handleSaveRelay}
            onDeleteRelay={handleDeleteRelay}
            isAdmin={isAdmin}
            onOpenAdminLogin={() => setIsAdminLoginOpen(true)}
            onOpenControlDesk={() => setActiveTab('control_desk')}
          />
        )}

        {activeTab === 'track_judge' && (
          <TrackJudgeView
            tournament={state.tournament}
            athletes={state.athletes}
            relays={state.relays || []}
            schools={state.schools}
            results={state.results}
            onSaveTrackResult={handleSaveTrackResult}
            onOpenLiveResults={handleSelectEventForPodium}
            onUpdateLanesCount={handleUpdateLanesCount}
            isAdmin={isAdmin}
            onOpenAdminLogin={() => setIsAdminLoginOpen(true)}
            roomCode={state.cloudSession?.roomCode || 'ATLETISMO-2026'}
            activeRaceSession={state.activeRaceSession}
            isCloudEnabled={state.cloudSession?.enabled ?? true}
          />
        )}

        {activeTab === 'field_judge' && (
          <FieldJudgeView
            tournament={state.tournament}
            athletes={state.athletes}
            schools={state.schools}
            results={state.results}
            onSaveFieldResult={handleSaveFieldResult}
            onOpenLiveResults={handleSelectEventForPodium}
            isAdmin={isAdmin}
            onOpenAdminLogin={() => setIsAdminLoginOpen(true)}
          />
        )}

        {activeTab === 'athletes_roster' && (
          <AthletesRosterView
            tournament={state.tournament}
            athletes={state.athletes}
            relays={state.relays || []}
            schools={state.schools}
            onUpdateAthlete={handleUpdateAthlete}
            onDeleteAthlete={handleDeleteAthlete}
            onDeleteRelay={handleDeleteRelay}
            isAdmin={isAdmin}
            onOpenAdminLogin={() => setIsAdminLoginOpen(true)}
          />
        )}

        {activeTab === 'control_desk' && (
          <ControlDeskView
            tournament={state.tournament}
            athletes={state.athletes}
            relays={state.relays || []}
            schools={state.schools}
            results={state.results}
            onSelectEventForPodium={handleSelectEventForPodium}
            onMarkEventAwarded={handleMarkEventAwarded}
            onReturnToRegistration={() => setActiveTab('registration')}
          />
        )}

        {activeTab === 'live_results' && (
          <LiveResultsView
            tournament={state.tournament}
            athletes={state.athletes}
            relays={state.relays || []}
            schools={state.schools}
            results={state.results}
            initialEventId={selectedPodiumEventId}
            initialGender={selectedPodiumGender}
            initialCategory={selectedPodiumCategory}
            initialViewMode={selectedPodiumViewMode}
          />
        )}
      </main>

      {/* Pie de Página Minimalista */}
      <footer className="border-t border-slate-200 bg-white py-3.5 px-4 text-center text-xs text-slate-500">
        <p>
          <strong>Atletismo Escolar Pro</strong> — Sistema Oficial de Gestión Deportiva de Primarias (CONDEBA).
        </p>
      </footer>

      {/* Modal de Acceso Administrador (Contraseña Mesa de Control) */}
      <AdminLoginModal
        isOpen={isAdminLoginOpen}
        onClose={() => setIsAdminLoginOpen(false)}
        onLoginSuccess={handleAdminLoginSuccess}
        actualAdminPin={state.tournament?.adminPin || 'atletismo2026'}
      />

      {/* Modal de Ajustes */}
      <TournamentSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        tournament={state.tournament}
        onSaveTournament={handleSaveTournament}
        onLoadDemoData={handleLoadDemoData}
        onLoadLargeSimulation={handleLoadLargeSimulation}
        onResetToZero={handleResetToZero}
        fullState={state}
        isAdmin={isAdmin}
      />

      {/* Modal de Nube y Código Compartible */}
      <CloudSyncModal
        isOpen={isCloudModalOpen}
        onClose={() => setIsCloudModalOpen(false)}
        cloudSession={state.cloudSession}
        onUpdateCloudSession={handleUpdateCloudSession}
        adminPin={state.tournament?.adminPin || 'atletismo2026'}
        fullState={state}
        cloudStatus={cloudStatus}
      />
    </div>
  );
}
