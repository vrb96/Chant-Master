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
  X,
  Settings,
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
  onOpenProfile: () => void;
}

const CUERDAS = [
  { codigo: 'S', nombre: 'Soprano', hex: '#E11D48' },
  { codigo: 'A', nombre: 'Contralto', hex: '#EA580C' },
  { codigo: 'T', nombre: 'Tenor', hex: '#0D9488' },
  { codigo: 'B', nombre: 'Bajo', hex: '#4F46E5' },
];

export const ChoirsPage: React.FC<ChoirsPageProps> = ({
  userId,
  onSelectChoir,
  onOpenProfile,
}) => {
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

    if (!error && data) {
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
      {/* Barra superior translúcida */}
      <header className="sticky top-0 z-30 bg-surface-light/80 dark:bg-surface-dark/80 backdrop-blur-md border-b border-slate-200/80 dark:border-white/10">
        <div className="max-w-3xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-accent/15 ring-1 ring-accent/30 flex items-center justify-center">
              <img src="/pwa-192x192.png" alt="Chant Master" className="w-9 h-9 rounded-xl shadow-sm ring-1 ring-white/10"/>
            </div>
            <span className="font-extrabold text-base tracking-tight">Chant Master</span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
              className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 transition"
              aria-label="Cambiar tema"
              title="Cambiar tema"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="w-4 h-4 text-accent" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
            <button
              onClick={onOpenProfile}
              className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 transition"
              aria-label="Perfil y ajustes"
              title="Perfil y ajustes"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              onClick={() => supabase.auth.signOut()}
              className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-rose-500/10 hover:text-rose-500 transition"
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Contenido */}
      <main className="max-w-3xl mx-auto px-4 py-6 sm:py-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-accent mb-1">
              Espacios de ensayo
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Mis Coros</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Elige un coro para entrar al repertorio o únete con un código.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {/* Botón principal para coreutas */}
            <button
              onClick={() => {
                setModalMode('join');
                setErrorMsg(null);
              }}
              className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-accent hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-bold shadow-md shadow-amber-500/20 flex items-center justify-center gap-1.5 transition"
            >
              <KeyRound className="w-4 h-4" />
              Unirme con código
            </button>

            {/* Acción secundaria para directores */}
            <button
              onClick={() => {
                setModalMode('create');
                setErrorMsg(null);
              }}
              className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-surface-light dark:bg-surface-dark border border-slate-200 dark:border-white/10 hover:border-accent/60 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition"
            >
              <Plus className="w-4 h-4 text-accent" />
              Crear coro
            </button>
          </div>
        </div>

        {/* Lista de Coros */}
        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-accent" />
          </div>
        ) : membresias.length === 0 ? (
          <div className="text-center py-16 px-6 bg-surface-light dark:bg-surface-dark rounded-2xl border border-dashed border-slate-300 dark:border-white/15">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 dark:bg-white/5 flex items-center justify-center mb-4">
              <Users className="w-7 h-7 text-slate-400" />
            </div>
            <h2 className="font-bold text-lg">Aún no estás en ningún coro</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
              Pide el código de invitación a tu director para unirte, o crea tu propio espacio coral.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {membresias.map((m) => (
              <button
                key={m.id}
                onClick={() => onSelectChoir(m)}
                className="group w-full text-left p-4 sm:p-5 rounded-2xl bg-surface-light dark:bg-surface-dark border border-slate-200/80 dark:border-white/10 shadow-sm hover:border-accent/60 hover:shadow-md transition flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div
                    className="w-11 h-11 rounded-xl flex items-center justify-center font-extrabold text-white text-sm shrink-0 shadow-sm"
                    style={{ backgroundColor: m.cuerda.color_hex }}
                  >
                    {m.cuerda.codigo}
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-bold text-base sm:text-lg tracking-tight truncate group-hover:text-accent transition">
                        {m.coro.nombre}
                      </h3>
                      {m.rol === 'director' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/25">
                          <Crown className="w-3 h-3" /> Director
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5 mt-1 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {m.cuerda.nombre}
                      </span>
                      {m.rol === 'director' && (
                        <>
                          <span>•</span>
                          <span className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/5">
                            {m.coro.codigo_invitacion}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-accent group-hover:translate-x-0.5 transition shrink-0" />
              </button>
            ))}
          </div>
        )}
      </main>

      {/* Modal Crear / Unirse */}
      {modalMode !== 'none' && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-surface-light dark:bg-surface-dark rounded-2xl p-6 shadow-2xl border border-slate-200/80 dark:border-white/10">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="text-lg font-extrabold tracking-tight">
                  {modalMode === 'create' ? 'Crear nuevo coro' : 'Unirme a un coro'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {modalMode === 'create'
                    ? 'Serás el Director y podrás subir partituras y ver analíticas.'
                    : 'Ingresa el código que te compartió tu director y elige tu cuerda.'}
                </p>
              </div>
              <button
                onClick={() => setModalMode('none')}
                className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {errorMsg && (
              <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-medium">
                {errorMsg}
              </div>
            )}

            <form
              onSubmit={modalMode === 'create' ? handleCrearCoro : handleUnirseCoro}
              className="space-y-4"
            >
              {modalMode === 'create' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Nombre del Coro
                  </label>
                  <input
                    type="text"
                    value={nombreCoro}
                    onChange={(e) => setNombreCoro(e.target.value)}
                    placeholder="Ej. Coro Universitario"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-sm focus:ring-2 focus:ring-accent focus:border-accent focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  {modalMode === 'create'
                    ? 'Código de invitación (para tus cantores)'
                    : 'Código de invitación'}
                </label>
                <input
                  type="text"
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value.toUpperCase())}
                  placeholder="Ej. CORO-2026"
                  maxLength={12}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 font-mono text-sm uppercase tracking-wider focus:ring-2 focus:ring-accent focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                  Tu cuerda principal
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {CUERDAS.map((c) => {
                    const active = cuerdaCodigo === c.codigo;
                    return (
                      <button
                        key={c.codigo}
                        type="button"
                        onClick={() => setCuerdaCodigo(c.codigo)}
                        style={
                          active
                            ? {
                                borderColor: c.hex,
                                backgroundColor: `${c.hex}18`,
                                color: c.hex,
                              }
                            : undefined
                        }
                        className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition ${
                          active
                            ? ''
                            : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-white/20'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: c.hex }}
                        />
                        {c.nombre}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalMode('none')}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 font-semibold text-xs hover:bg-slate-100 dark:hover:bg-white/5 transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 rounded-xl bg-accent hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 shadow-sm disabled:opacity-60 transition"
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