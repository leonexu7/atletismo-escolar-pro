import React from 'react';
import { AlertTriangle, RotateCcw, Download, RefreshCw } from 'lucide-react';
import { STORAGE_KEY } from '../utils/storage';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Error capturado por ErrorBoundary:', error, errorInfo);
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  handleDownloadBackup = () => {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
      const content = raw || JSON.stringify({ note: 'Sin datos guardados localmente' }, null, 2);
      const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `respaldo_emergencia_atletismo_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('No se pudo exportar el respaldo local:', err);
    }
  };

  render() {
    if (this.state.hasError) {
      const errorMessage = this.state.error?.message || 'Ocurrió un error inesperado al mostrar la pantalla.';

      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white border border-rose-200 rounded-3xl shadow-xl p-6 sm:p-8 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center">
              <AlertTriangle className="w-7 h-7" />
            </div>

            <div className="space-y-1.5">
              <h1 className="text-lg font-extrabold text-slate-900">
                Se presentó un problema en la vista
              </h1>
              <p className="text-xs text-slate-500 leading-relaxed">
                Tus datos permanecen guardados de forma segura en este dispositivo y en la nube. Puedes intentar restaurar la vista o descargar un respaldo inmediato.
              </p>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-left text-[11px] font-mono text-rose-700 break-words max-h-24 overflow-y-auto">
              {errorMessage}
            </div>

            <div className="space-y-2 pt-2">
              <button
                type="button"
                onClick={this.handleRetry}
                className="w-full py-2.5 bg-rose-500 hover:bg-rose-600 text-white font-bold text-xs rounded-xl shadow-xs flex items-center justify-center space-x-1.5 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reintentar vista</span>
              </button>

              <button
                type="button"
                onClick={this.handleDownloadBackup}
                className="w-full py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs rounded-xl flex items-center justify-center space-x-1.5 transition-colors"
              >
                <Download className="w-4 h-4 text-emerald-600" />
                <span>Descargar Respaldo Local (JSON)</span>
              </button>

              <button
                type="button"
                onClick={this.handleReload}
                className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl flex items-center justify-center space-x-1.5 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Recargar página</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
