import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useTheme } from '../context/ThemeContext';
import {
  ArrowLeft,
  User,
  Sun,
  Moon,
  Monitor,
  Check,
  Loader2,
  Trash2,
  AlertTriangle,
  Crown,
  Music2,
  LogOut,
} from 'lucide-react';

interface ProfilePageProps {
  userId: string;
  userEmail: string;
  onBack: () => void;
}

interface MembresiaPerfil {
  id: string;
  rol: 'director' | 'coreuta';
  coro: {
    id: string;
    nombre: string;
  };
  cuerda: {
    codigo: string;
    nombre: string;
    color_hex: string;
  };
}

const CUERDAS = [
  { codigo: 'S', nombre: 'Soprano', hex: '#E11D48' },
  { codigo: 'A', nombre: 'Contralto', hex: '#EA580C' },
  { codigo: 'T', nombre: 'Tenor', hex: '#0D9488' },
  { codigo: 'B', nombre: 'Bajo', hex: '#4F46E5' },
  { codigo: 'SOL', nombre: 'Solista', hex: '#D97706' },
];

export const ProfilePage: React.FC<ProfilePageProps> = ({ userId, userEmail, onBack }) => {
  const { theme, setTheme } = useTheme();
  const [loading, setLoading] = useState(true);
  const [nombre, setNombre] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [membresias, setMembresias] = useState<MembresiaPerfil[]>([]);
  const [updatingCuerdaId, setUpdatingCuerdaId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Modal de eliminación de cuenta
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  const cargarPerfil = async () => {
    setLoading(true);
    const [perfilRes, membresiasRes] = await Promise.all([
      supabase
        .from('perfiles')
        .select('nombre_completo, tema_preferido')
        .eq('user_id', userId)
        .maybeSingle(),
      supabase
        .from('miembros_coro')
        .select(`
          id,
          rol,
          coro:coros ( id, nombre ),
          cuerda:cuerdas_catalogo ( codigo, nombre, color_hex )
        `)
        .eq('user_id', userId),
    ]);

    if (perfilRes.data) {
      setNombre(perfilRes.data.nombre_completo || '');
    }
    if (membresiasRes.data) {
      setMembresias(membresiasRes.data as unknown as MembresiaPerfil[]);
    }
    setLoading(false);
  };

  useEffect(() => {
    cargarPerfil();
  }, [userId]);

  const handleGuardarNombre = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim()) {
      setErrorMsg('Tu nombre no puede estar vacío.');
      return;
    }

    setErrorMsg(null);
    setSavingProfile(true);
    const { error } = await supabase
      .from('perfiles')
      .update({ nombre_completo: nombre.trim() })
      .eq('user_id', userId);

    setSavingProfile(false);
    if (error) {
      setErrorMsg(error.message);
    } else {
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2200);
    }
  };

  const handleCambiarTema = async (nuevoTema: 'light' | 'dark' | 'system') => {
    setTheme(nuevoTema);
    await supabase
      .from('perfiles')
      .update({ tema_preferido: nuevoTema })
      .eq('user_id', userId);
  };

  const handleCambiarCuerda = async (miembroId: string, cuerdaCodigo: string) => {
    setUpdatingCuerdaId(miembroId);
    setErrorMsg(null);

    const { error } = await supabase.rpc('actualizar_mi_cuerda', {
      p_miembro_id: miembroId,
      p_cuerda_codigo: cuerdaCodigo,
    });

    if (error) {
      setErrorMsg(error.message);
    } else {
      await cargarPerfil();
    }
    setUpdatingCuerdaId(null);
  };

  const handleEliminarCuenta = async () => {
    if (confirmText.trim().toUpperCase() !== 'ELIMINAR') return;
    setDeletingAccount(true);
    setErrorMsg(null);

    const { error } = await supabase.rpc('eliminar_mi_cuenta');
    if (error) {
      setErrorMsg(error.message);
      setDeletingAccount(false);
      return;
    }

    await supabase.auth.signOut();
  };

  return (
    <div className="min-h-screen bg-canvas-light dark:bg-canvas-dark text-slate-900 dark:text-slate-100 pb-12">
      {/* Barra superior translúcida */}
      <header className="sticky top-0 z-30 bg-surface-light/80 dark:bg-surface-dark/80 backdrop-blur-md border-b border-slate-200/80 dark:border-white/10">
        <div className="max-w-2xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 transition"
              aria-label="Volver a mis coros"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="font-bold text-base tracking-tight">Perfil y Ajustes</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{userEmail}</p>
            </div>
          </div>

          <button
            onClick={() => supabase.auth.signOut()}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-rose-500/10 hover:text-rose-500 flex items-center gap-1.5 transition"
          >
            <LogOut className="w-3.5 h-3.5" /> Salir
          </button>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 pt-6 space-y-5">
        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-accent" />
          </div>
        ) : (
          <>
            {errorMsg && (
              <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-medium">
                {errorMsg}
              </div>
            )}

            {/* 1. Datos Personales */}
            <section className="p-5 rounded-2xl bg-surface-light dark:bg-surface-dark border border-slate-200/80 dark:border-white/10 shadow-sm space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-accent/15 text-accent flex items-center justify-center">
                  <User className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold tracking-tight">Datos de tu cuenta</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Así te verán tu director y compañeros de coro
                  </p>
                </div>
              </div>

              <form onSubmit={handleGuardarNombre} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Nombre completo
                  </label>
                  <input
                    type="text"
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    placeholder="Tu nombre"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-sm focus:ring-2 focus:ring-accent focus:border-accent focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Correo electrónico
                  </label>
                  <input
                    type="email"
                    value={userEmail}
                    disabled
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200/70 dark:border-white/5 bg-slate-100/80 dark:bg-white/[0.03] text-sm text-slate-500 font-mono cursor-not-allowed"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-1">
                  {savedNotice && (
                    <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" /> Guardado
                    </span>
                  )}
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="px-4 py-2 rounded-xl bg-accent hover:bg-amber-400 text-slate-950 text-xs font-bold shadow-sm flex items-center gap-1.5 disabled:opacity-60 transition"
                  >
                    {savingProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Guardar cambios
                  </button>
                </div>
              </form>
            </section>

            {/* 2. Apariencia */}
            <section className="p-5 rounded-2xl bg-surface-light dark:bg-surface-dark border border-slate-200/80 dark:border-white/10 shadow-sm space-y-3.5">
              <div>
                <h2 className="text-sm font-bold tracking-tight">Apariencia</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Elige el tema visual de Chant Master
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'light' as const, label: 'Claro', icon: Sun },
                  { id: 'dark' as const, label: 'Oscuro', icon: Moon },
                  { id: 'system' as const, label: 'Sistema', icon: Monitor },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = theme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleCambiarTema(opt.id)}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition ${
                        active
                          ? 'border-accent bg-accent/10 text-amber-700 dark:text-amber-300'
                          : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-white/20'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 3. Mis Cuerdas por Coro */}
            <section className="p-5 rounded-2xl bg-surface-light dark:bg-surface-dark border border-slate-200/80 dark:border-white/10 shadow-sm space-y-3.5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-accent/15 text-accent flex items-center justify-center">
                  <Music2 className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold tracking-tight">Mis cuerdas vocales</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Cambia tu cuerda asignada en cada coro sin perder tu historial
                  </p>
                </div>
              </div>

              {membresias.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                  Todavía no perteneces a ningún coro.
                </p>
              ) : (
                <div className="space-y-3">
                  {membresias.map((m) => (
                    <div
                      key={m.id}
                      className="p-3.5 rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-bold text-sm truncate">{m.coro.nombre}</span>
                          {m.rol === 'director' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300">
                              <Crown className="w-3 h-3" /> Director
                            </span>
                          )}
                        </div>
                        {updatingCuerdaId === m.id && (
                          <Loader2 className="w-4 h-4 animate-spin text-accent shrink-0" />
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {CUERDAS.map((c) => {
                          const isCurrent = m.cuerda.codigo === c.codigo;
                          return (
                            <button
                              key={c.codigo}
                              type="button"
                              disabled={updatingCuerdaId === m.id}
                              onClick={() => handleCambiarCuerda(m.id, c.codigo)}
                              style={
                                isCurrent
                                  ? {
                                      backgroundColor: c.hex,
                                      borderColor: c.hex,
                                      color: '#FFFFFF',
                                    }
                                  : undefined
                              }
                              className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition disabled:opacity-50 ${
                                isCurrent
                                  ? 'shadow-xs'
                                  : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/20'
                              }`}
                            >
                              {c.nombre}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 4. Zona de Peligro */}
            <section className="p-5 rounded-2xl bg-rose-500/[0.04] border border-rose-500/20 space-y-3">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                  <h2 className="text-sm font-bold text-rose-600 dark:text-rose-400">
                    Eliminar cuenta
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 max-w-md">
                    Se borrarán permanentemente tu perfil, tus sesiones de ensayo y los coros que
                    hayas creado como director. Esta acción no se puede deshacer.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setConfirmText('');
                    setShowDeleteModal(true);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500 text-rose-600 dark:text-rose-400 hover:text-white border border-rose-500/25 text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Eliminar mi cuenta
                </button>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Modal de Confirmación de Eliminación */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-surface-light dark:bg-surface-dark rounded-2xl p-6 shadow-2xl border border-slate-200/80 dark:border-white/10 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-base">¿Eliminar tu cuenta?</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Escribe <strong className="font-mono text-rose-500">ELIMINAR</strong> para
                  confirmar el borrado permanente de tu cuenta.
                </p>
              </div>
            </div>

            <input
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="ELIMINAR"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 font-mono text-sm uppercase focus:ring-2 focus:ring-rose-500 focus:outline-none"
            />

            <div className="flex gap-2">
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => setShowDeleteModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 font-semibold text-xs hover:bg-slate-100 dark:hover:bg-white/5 transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingAccount || confirmText.trim().toUpperCase() !== 'ELIMINAR'}
                onClick={handleEliminarCuenta}
                className="flex-1 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-40 transition"
              >
                {deletingAccount && <Loader2 className="w-4 h-4 animate-spin" />}
                Confirmar borrado
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};