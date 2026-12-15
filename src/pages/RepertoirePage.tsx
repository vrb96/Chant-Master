import React from 'react';
import { type MembresiaCoro } from './ChoirsPage';
import { ArrowLeft, Plus, Music2, Copy, Check } from 'lucide-react';
import { useState } from 'react';

interface RepertoirePageProps {
  membresia: MembresiaCoro;
  onBack: () => void;
}

export const RepertoirePage: React.FC<RepertoirePageProps> = ({ membresia, onBack }) => {
  const [copied, setCopied] = useState(false);

  const copiarCodigo = () => {
    navigator.clipboard.writeText(membresia.coro.codigo_invitacion);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen bg-canvas-light dark:bg-canvas-dark text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-10 bg-primary text-white px-4 py-3.5 shadow-md flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={onBack} className="p-1.5 rounded-lg hover:bg-white/10">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="font-bold leading-tight">{membresia.coro.nombre}</h1>
            <span className="text-xs text-slate-300">
              {membresia.cuerda.nombre} • {membresia.rol === 'director' ? 'Director' : 'Coreuta'}
            </span>
          </div>
        </div>

        {membresia.rol === 'director' && (
          <button
            onClick={copiarCodigo}
            className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-mono flex items-center gap-1.5 transition"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {membresia.coro.codigo_invitacion}
          </button>
        )}
      </header>

      <main className="max-w-2xl mx-auto p-4 sm:p-6">
        <div className="text-center py-16 px-6 bg-surface-light dark:bg-surface-dark rounded-2xl border border-dashed border-slate-300 dark:border-slate-700">
          <Music2 className="w-12 h-12 mx-auto text-accent mb-3" />
          <h2 className="font-bold text-lg">Repertorio vacío</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {membresia.rol === 'director'
              ? 'En el siguiente paso conectaremos el botón + para subir tus archivos MusicXML (.mxl) de MuseScore.'
              : 'Tu director aún no ha publicado obras en este espacio.'}
          </p>
        </div>
      </main>

      {membresia.rol === 'director' && (
        <button
          onClick={() => alert('En la Etapa 2 conectaremos aquí la subida de MusicXML')}
          className="fixed bottom-6 right-6 w-14 h-14 rounded-full bg-accent hover:bg-amber-600 text-white shadow-lg flex items-center justify-center transition"
          aria-label="Subir nueva obra"
        >
          <Plus className="w-7 h-7" />
        </button>
      )}
    </div>
  );
};