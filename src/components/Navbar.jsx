import React from 'react';
import {
  Timer,
  Ruler,
  LayoutDashboard,
  Trophy,
  Users,
  Settings,
  Wifi,
  Lock,
  Unlock,
  LogOut,
  Calendar,
  MapPin,
  BookOpen
} from 'lucide-react';
import runnerSilhouette from '../assets/runner_silhouette.png';
import defaultBannerLogo from '../assets/puebla_sep_banner.jpg';

export default function Navbar({
  activeTab,
  onSelectTab,
  tournament,
  isAdmin = false,
  onOpenAdminLogin,
  onLogoutAdmin,
  onOpenSettings,
  onOpenCloudModal,
  cloudSession,
  cloudStatus = null,
  readyAwardsCount = 0,
  athletesCount = 0
}) {
  const shouldShowInstitutionalHeader =
    activeTab === 'registration' ||
    ((activeTab === 'control_desk' || activeTab === 'athletes_roster') && tournament?.showLogoInControlDesk);

  const activeLogo = tournament?.customLogo || defaultBannerLogo;

  const tabs = [
    { id: 'registration', label: 'Inscripciones (Maestros)', shortLabel: 'Maestros', icon: Users, requiresAdmin: false },
    { id: 'track_judge', label: 'Juez de Pista', shortLabel: 'Pista', icon: Timer, requiresAdmin: false },
    { id: 'field_judge', label: 'Juez de Campo', shortLabel: 'Campo', icon: Ruler, requiresAdmin: false },
    { id: 'live_results', label: 'Podio y Resultados', shortLabel: 'Podio', icon: Trophy, requiresAdmin: false },
    {
      id: 'athletes_roster',
      label: 'Padrón General',
      shortLabel: 'Padrón',
      icon: BookOpen,
      onlyAdmin: true,
      badge: athletesCount > 0 ? `${athletesCount}` : null
    },
    {
      id: 'control_desk',
      label: 'Mesa de Control',
      shortLabel: 'Control',
      icon: LayoutDashboard,
      requiresAdmin: true,
      badge: readyAwardsCount > 0 ? `${readyAwardsCount} listos` : null
    }
  ];

  const visibleTabs = tabs.filter(tab => !tab.onlyAdmin || isAdmin);

  const handleTabClick = (tab) => {
    if (tab.requiresAdmin && !isAdmin) {
      onOpenAdminLogin();
      return;
    }
    onSelectTab(tab.id);
  };

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-40 shadow-xs">
      {/* 1. Logotipo Institucional Oficial centrado sin repetición ni recortes */}
      {shouldShowInstitutionalHeader && (
        <div
          className="w-full h-11 sm:h-14 md:h-16 bg-white border-b border-slate-200/90 shadow-2xs overflow-hidden px-3"
          style={{
            backgroundImage: `url(${activeLogo})`,
            backgroundRepeat: 'no-repeat',
            backgroundPosition: 'center',
            backgroundSize: 'contain'
          }}
          title="Gobierno del Estado de Puebla - Secretaría de Educación Pública"
          role="banner"
        />
      )}

      {/* 2. Barra con el título oficial de los Juegos Escolares Deportivos */}
      <div className="bg-slate-900 text-white px-3 sm:px-6 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center space-x-2 truncate">
          <span className="font-semibold text-white tracking-wide truncate">
            {tournament?.name || 'Juegos Deportivos Escolares de Atletismo 2026'}
          </span>
          <span className="text-[10px] bg-rose-950/80 text-rose-300 border border-rose-800/60 px-1.5 py-0.2 rounded font-bold uppercase hidden md:inline">
            Primaria CONDEBA
          </span>
          <span className="text-slate-400 text-[11px] hidden lg:inline">
            • {tournament?.venue || 'Estadio Escolar'}
          </span>
        </div>

        {/* Acceso de Administrador / Estado de Sesión */}
        <div className="flex items-center space-x-3 text-xs">
          {isAdmin ? (
            <div className="flex items-center space-x-2">
              <span className="bg-amber-500/20 text-amber-300 border border-amber-400/40 text-[11px] font-bold px-2 py-0.5 rounded-full flex items-center space-x-1">
                <Unlock className="w-3 h-3 text-amber-400" />
                <span>Mesa de Control Activa</span>
              </span>
              <button
                onClick={onLogoutAdmin}
                className="text-slate-400 hover:text-white flex items-center space-x-1 text-[11px] bg-slate-800 px-2 py-0.5 rounded transition-colors"
                title="Cerrar Sesión Administrador"
              >
                <LogOut className="w-3 h-3" />
                <span className="hidden sm:inline">Salir</span>
              </button>
            </div>
          ) : (
            <button
              onClick={onOpenAdminLogin}
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold px-2.5 py-1 rounded-lg flex items-center space-x-1.5 transition-colors"
            >
              <Lock className="w-3 h-3 text-rose-400" />
              <span>Acceso Mesa de Control</span>
            </button>
          )}

          {/* Estado de Nube */}
          {(() => {
            const isOnlineEnabled = Boolean(cloudSession?.enabled);
            const isNetOffline = cloudStatus?.isBrowserOnline === false;
            const isErr = cloudStatus?.status === 'error';
            const badgeStyle = !isOnlineEnabled || isNetOffline
              ? 'bg-amber-950/80 border-amber-600/60 text-amber-300'
              : isErr
              ? 'bg-rose-950/80 border-rose-600/60 text-rose-300'
              : 'bg-emerald-950/80 border-emerald-600/60 text-emerald-300';
            const dotStyle = !isOnlineEnabled || isNetOffline
              ? 'text-amber-400'
              : isErr
              ? 'text-rose-400 animate-pulse'
              : 'text-emerald-400 animate-pulse';
            const tooltip = !isOnlineEnabled
              ? 'Modo local offline'
              : isNetOffline
              ? 'Sin señal de internet — guardando en caché local'
              : isErr
              ? 'Reconectando con la nube...'
              : `Sincronizado en vivo (${cloudSession.roomCode})`;
            const textLabel = !isOnlineEnabled || isNetOffline
              ? 'Offline / Local'
              : isErr
              ? 'Reconectando'
              : cloudSession.roomCode;

            return (
              <button
                onClick={onOpenCloudModal}
                title={tooltip}
                className={`flex items-center space-x-1 text-[11px] px-2 py-0.5 rounded border transition-colors ${badgeStyle}`}
              >
                <Wifi className={`w-3 h-3 ${dotStyle}`} />
                <span className="hidden sm:inline">{textLabel}</span>
              </button>
            );
          })()}

          {isAdmin && (
            <button
              onClick={onOpenSettings}
              className="text-slate-400 hover:text-white p-1 rounded transition-colors"
              title="Ajustes del Torneo"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Barra de Navegación Principal en Blanco y Pastel */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-2 h-14">
          {/* Logotipo Oficial con Silueta de Corredor Formal (Esquinas redondeadas sin huecos) */}
          <div
            className="flex items-center space-x-2 cursor-pointer flex-shrink-0"
            onClick={() => onSelectTab('registration')}
          >
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl overflow-hidden border border-slate-200/90 bg-white flex items-center justify-center shadow-2xs hover:border-slate-300 transition-all flex-shrink-0">
              <img
                src={runnerSilhouette}
                alt="Silueta de Corredor Oficial"
                className="w-full h-full object-cover rounded-xl"
              />
            </div>
            <div>
              <span className="font-extrabold text-xs sm:text-sm xl:text-base tracking-tight text-slate-900 block leading-tight whitespace-nowrap">
                ATLETISMO ESCOLAR
              </span>
              <span className="text-[10px] text-slate-500 hidden lg:block leading-none font-medium whitespace-nowrap">
                Gestión Oficial de Juegos Deportivos
              </span>
            </div>
          </div>

          {/* Pestañas de Navegación Adaptables sin recorte en laptops ni tablets */}
          <nav className="flex items-center space-x-1 overflow-x-auto no-scrollbar py-1 min-w-0">
            {visibleTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              const isLocked = tab.requiresAdmin && !isAdmin;

              return (
                <button
                  key={tab.id}
                  onClick={() => handleTabClick(tab)}
                  title={tab.label}
                  className={`relative flex items-center space-x-1 xl:space-x-1.5 px-2 lg:px-2.5 xl:px-3 py-1.5 rounded-xl text-[11px] xl:text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                    isActive
                      ? 'bg-rose-50 text-rose-700 border border-rose-200 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-rose-600' : 'text-slate-500'}`} />
                  <span className="hidden xl:inline">{tab.label}</span>
                  <span className="xl:hidden">{tab.shortLabel}</span>

                  {isLocked && <Lock className="w-3 h-3 text-slate-400 ml-0.5 shrink-0" />}

                  {tab.badge && (
                    <span className="ml-0.5 text-[10px] px-1.5 py-0.2 bg-emerald-500 text-white font-bold rounded-full animate-pulse">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </div>
    </header>
  );
}
