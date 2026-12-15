import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useTheme } from '../context/ThemeContext';
import {
  Music,
  Plus,
  KeyRound,
  LogOut,
  Sun,
  Moon,
  Users,
  Crown,
  Loader2,
  ChevronRight,
} from 'lucide-react';

export interface MembresiaCoro {
  id: string;
  rol: 'director' | 'coreuta';
  coro: {
    id: string;
    nombre: string;
    codigo_invitacion: string;
  };
  cuerda: {
    id: number;
    codigo: string;
    nombre: string;
    color_hex: string;
  };
}

interface ChoirsPageProps {
  userId: string;
  onSelectChoir: (membresia: MembresiaCoro) => void;
}

const CUERDAS = [
  { codigo: 'S', nombre: 'Soprano', color: 'border-soprano text-soprano bg-soprano/10' },
  { codigo: 'A', nombre: 'Contralto', color: 'border-contralto text-contralto bg-contralto/10' },
  { codigo: 'T', nombre: 'Tenor', color: 'border-tenor text-tenor bg-tenor/10' },
  { codigo: 'B', nombre: 'Bajo', color: 'border-bajo text-bajo bg-bajo/10' },
];

export const ChoirsPage: React.FC<ChoirsPageProps> = ({ userId, onSelectChoir }) => {
  const { resolvedTheme, setTheme } = useTheme();
  const [membresias, setMembresias] = useState<MembresiaCoro[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalMode, setModalMode] = useState<'none' | 'join' | 'create'>('none');

  // Estados de formularios
  const [nombreCoro, setNombreCoro] = useState('');
  const [codigo, setCodigo] = useState('');
  const [cuerdaCodigo, setCuerdaCodigo] = useState('T');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const cargarCoros = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('miembros_coro')
      .select(`
        id,
        rol,
        coro:coros ( id, nombre, codigo_invitacion ),
        cuerda:cuerdas_catalogo ( id, codigo, nombre, color_hex )
      `)
      .eq('user_id', userId);

    if (error) {
      console.error('Error cargando coros:', error);
      setErrorMsg(error.message);
    } else if (data) {
      setMembresias(data as unknown as MembresiaCoro[]);
    }
    setLoading(false);
  };

  useEffect(() => {
    cargarCoros();
  }, [userId]);

  const handleCrearCoro = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!nombreCoro.trim() || !codigo.trim()) {
      setErrorMsg('Completa el nombre del coro y un código de invitación.');
      return;
    }

    setSubmitting(true);
    const { error } = await supabase.rpc('crear_coro_director', {
      p_nombre: nombreCoro.trim(),
      p_codigo_invitacion: codigo.trim().toUpperCase(),
      p_cuerda_codigo: cuerdaCodigo,
    });

    setSubmitting(false);
    if (error) {
      setErrorMsg(error.message);
    } else {
      setModalMode('none');
      setNombreCoro('');
      setCodigo('');
      cargarCoros();
    }
  };

  const handleUnirseCoro = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!codigo.trim()) {
      setErrorMsg('Ingresa el código de invitación que te dio tu director.');
      return;
    }

    setSubmitting(true);
    const { error } = await supabase.rpc('unirse_a_coro', {
      p_codigo_invitacion: codigo.trim().toUpperCase(),
      p_cuerda_codigo: cuerdaCodigo,
    });

    setSubmitting(false);
    if (error) {
      setErrorMsg(error.message);
    } else {
      setModalMode('none');
      setCodigo('');
      cargarCoros();
    }
  };

  return (
    <div className="min-h-screen bg-canvas-light dark:bg-canvas-dark text-slate-900 dark:text-slate-100 transition-colors">
      {/* Barra superior */}
      <header className="sticky top-0 z-10 bg-primary text-white px-4 py-3.5 shadow-md flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Music className="w-6 h-6 text-accent-dark" />
          <span className="font-bold text-lg tracking-tight">Chant Master</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
            className="p-2 rounded-lg hover:bg-white/10 transition"
            aria-label="Cambiar tema"
          >
            {resolvedTheme === 'dark' ? <Sun className="w-5 h-5 text-accent-dark" /> : <Moon className="w-5 h-5" />}
          </button>
          <button
            onClick={() => supabase.auth.signOut()}
            className="p-2 rounded-lg hover:bg-white/10 transition"
            aria-label="Cerrar sesión"
          >
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Contenido */}
      <main className="max-w-2xl mx-auto p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div>
            <h1 className="text-2xl font-bold">Mis Coros</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Selecciona un espacio para ensayar o crea uno nuevo
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => { setModalMode('join'); setErrorMsg(null); }}
              className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-surface-light dark:bg-surface-dark text-sm font-semibold flex items-center justify-center gap-1.5 hover:border-accent transition"
            >
              <KeyRound className="w-4 h-4 text-accent" />
              Unirme
            </button>
            <button
              onClick={() => { setModalMode('create'); setErrorMsg(null); }}
              className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl bg-accent hover:bg-amber-600 text-white text-sm font-semibold flex items-center justify-center gap-1.5 shadow-sm transition"
            >
              <Plus className="w-4 h-4" />
              Crear Coro
            </button>
          </div>
        </div>

        {/* Lista de Coros */}
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-accent" />
          </div>
        ) : membresias.length === 0 ? (
          <div className="text-center py-14 px-6 bg-surface-light dark:bg-surface-dark rounded-2xl border border-dashed border-slate-300 dark:border-slate-700">
            <Users className="w-12 h-12 mx-auto text-slate-400 mb-3" />
            <h2 className="font-semibold text-lg">Aún no estás en ningún coro</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 mb-5">
              Únete con el código de tu director o crea tu propio espacio coral.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {membresias.map((m) => (
              <button
                key={m.id}
                onClick={() => onSelectChoir(m)}
                className="w-full text-left p-4 rounded-2xl bg-surface-light dark:bg-surface-dark border border-slate-200 dark:border-slate-800 shadow-sm hover:border-accent transition flex items-center justify-between gap-4"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-lg">{m.coro.nombre}</h3>
                    {m.rol === 'director' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-accent/15 text-accent dark:text-accent-dark">
                        <Crown className="w-3 h-3" /> Director
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-1.5">
                    <span
                      className="px-2.5 py-0.5 rounded-full text-xs font-semibold text-white"
                      style={{ backgroundColor: m.cuerda.color_hex }}
                    >
                      {m.cuerda.nombre}
                    </span>
                    {m.rol === 'director' && (
                      <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                        Código: {m.coro.codigo_invitacion}
                      </span>
                    )}
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
              </button>
            ))}
          </div>
        )}
      </main>

      {/* Modal Crear / Unirse */}
      {modalMode !== 'none' && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-surface-light dark:bg-surface-dark rounded-2xl p-6 shadow-xl border border-slate-200 dark:border-slate-800">
            <h2 className="text-xl font-bold mb-1">
              {modalMode === 'create' ? 'Crear nuevo coro' : 'Unirme a un coro'}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
              {modalMode === 'create'
                ? 'Serás el Director de este espacio y podrás subir partituras.'
                : 'Ingresa el código que te compartió tu director y elige tu cuerda.'}
            </p>

            {errorMsg && (
              <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-sm">
                {errorMsg}
              </div>
            )}

            <form onSubmit={modalMode === 'create' ? handleCrearCoro : handleUnirseCoro} className="space-y-4">
              {modalMode === 'create' && (
                <div>
                  <label className="block text-sm font-medium mb-1">Nombre del Coro</label>
                  <input
                    type="text"
                    value={nombreCoro}
                    onChange={(e) => setNombreCoro(e.target.value)}
                    placeholder="Ej. Coro Universitario"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent focus:ring-2 focus:ring-accent focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-sm font-medium mb-1">
                  {modalMode === 'create' ? 'Código de invitación (para tus cantores)' : 'Código de invitación'}
                </label>
                <input
                  type="text"
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value.toUpperCase())}
                  placeholder="Ej. CORO-2026"
                  maxLength={12}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent font-mono uppercase focus:ring-2 focus:ring-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Tu cuerda principal</label>
                <div className="grid grid-cols-2 gap-2">
                  {CUERDAS.map((c) => (
                    <button
                      key={c.codigo}
                      type="button"
                      onClick={() => setCuerdaCodigo(c.codigo)}
                      className={`py-2.5 px-3 rounded-xl border-2 text-sm font-semibold transition ${
                        cuerdaCodigo === c.codigo
                          ? c.color
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {c.nombre}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalMode('none')}
                  className="flex-1 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 font-semibold text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 rounded-xl bg-accent hover:bg-amber-600 text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {modalMode === 'create' ? 'Crear Espacio' : 'Entrar al Coro'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};