import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { type MembresiaCoro } from './ChoirsPage';
import { DirectorAnalyticsModal } from '../components/DirectorAnalyticsModal';
import {
  ArrowLeft,
  Plus,
  Music2,
  Copy,
  Check,
  Calendar,
  FileMusic,
  Loader2,
  Upload,
  X,
  ChevronRight,
  BarChart3,
} from 'lucide-react';

export interface Obra {
  id: string;
  titulo: string;
  compositor: string | null;
  ruta_musicxml: string;
  notas_director: string | null;
  fecha_objetivo: string | null;
  version: number;
  estado: {
    codigo: string;
    etiqueta: string;
  };
}

interface RepertoirePageProps {
  membresia: MembresiaCoro;
  onBack: () => void;
  onSelectObra?: (obra: Obra) => void;
}

export const RepertoirePage: React.FC<RepertoirePageProps> = ({
  membresia,
  onBack,
  onSelectObra,
}) => {
  const [obras, setObras] = useState<Obra[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [analyticsObra, setAnalyticsObra] = useState<Obra | null>(null);

  // Estados del modal de nueva obra (Solo Director)
  const [showModal, setShowModal] = useState(false);
  const [titulo, setTitulo] = useState('');
  const [compositor, setCompositor] = useState('');
  const [notasDirector, setNotasDirector] = useState('');
  const [fechaObjetivo, setFechaObjetivo] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const cargarObras = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('obras')
      .select(`
        id,
        titulo,
        compositor,
        ruta_musicxml,
        notas_director,
        fecha_objetivo,
        version,
        estado:estados_obra_catalogo ( codigo, etiqueta )
      `)
      .eq('coro_id', membresia.coro.id)
      .order('creado_en', { ascending: false });

    if (error) {
      console.error('Error cargando obras:', error);
    } else if (data) {
      setObras(data as unknown as Obra[]);
    }
    setLoading(false);
  };

  useEffect(() => {
    cargarObras();
  }, [membresia.coro.id]);

  const copiarCodigo = () => {
    navigator.clipboard.writeText(membresia.coro.codigo_invitacion);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (!file) return;

    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'mxl' && ext !== 'xml' && ext !== 'musicxml') {
      setErrorMsg('Solo se permiten archivos MusicXML (.mxl, .xml, .musicxml) exportados desde MuseScore.');
      setArchivo(null);
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg('El archivo supera el límite de 5 MB.');
      setArchivo(null);
      return;
    }

    setErrorMsg(null);
    setArchivo(file);
    if (!titulo) {
      setTitulo(file.name.replace(/\.(mxl|xml|musicxml)$/i, '').replace(/[_-]/g, ' '));
    }
  };

  const handleSubirObra = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!titulo.trim()) {
      setErrorMsg('Escribe el título de la obra.');
      return;
    }
    if (!archivo) {
      setErrorMsg('Selecciona el archivo MusicXML (.mxl o .xml).');
      return;
    }

    setSubmitting(true);

    try {
      const cleanName = archivo.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const filePath = `${membresia.coro.id}/${Date.now()}_${cleanName}`;

      const { error: uploadError } = await supabase.storage
        .from('repertorio')
        .upload(filePath, archivo, {
          cacheControl: '3600',
          upsert: false,
        });

      if (uploadError) throw uploadError;

      const { error: insertError } = await supabase.from('obras').insert({
        coro_id: membresia.coro.id,
        titulo: titulo.trim(),
        compositor: compositor.trim() || null,
        ruta_musicxml: filePath,
        notas_director: notasDirector.trim() || null,
        fecha_objetivo: fechaObjetivo || null,
      });

      if (insertError) throw insertError;

      setShowModal(false);
      setTitulo('');
      setCompositor('');
      setNotasDirector('');
      setFechaObjetivo('');
      setArchivo(null);
      cargarObras();
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || 'Error al subir la obra.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas-light dark:bg-canvas-dark text-slate-900 dark:text-slate-100 pb-24">
      {/* Barra superior translúcida */}
      <header className="sticky top-0 z-30 bg-surface-light/80 dark:bg-surface-dark/80 backdrop-blur-md border-b border-slate-200/80 dark:border-white/10">
        <div className="max-w-3xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={onBack}
              className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 transition shrink-0"
              aria-label="Volver a mis coros"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-bold text-sm sm:text-base tracking-tight truncate">
                {membresia.coro.nombre}
              </h1>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: membresia.cuerda.color_hex }}
                />
                <span className="truncate">
                  {membresia.cuerda.nombre} · {membresia.rol === 'director' ? 'Director' : 'Coreuta'}
                </span>
              </div>
            </div>
          </div>

          {membresia.rol === 'director' && (
            <button
              onClick={copiarCodigo}
              className="px-3 py-1.5 rounded-full bg-slate-100 dark:bg-white/5 hover:bg-slate-200/70 dark:hover:bg-white/10 border border-slate-200/80 dark:border-white/10 text-xs font-mono font-semibold flex items-center gap-1.5 transition shrink-0"
              title="Copiar código de invitación"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-accent" />
              )}
              {membresia.coro.codigo_invitacion}
            </button>
          )}
        </div>
      </header>

      {/* Lista de Repertorio */}
      <main className="max-w-3xl mx-auto px-4 py-6 sm:py-8">
        <div className="flex items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-accent mb-1">
              Obras activas
            </p>
            <h2 className="text-2xl font-extrabold tracking-tight">Repertorio</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Toca cualquier obra para abrir la Sala de Ensayo
            </p>
          </div>

          {membresia.rol === 'director' && (
            <button
              onClick={() => {
                setShowModal(true);
                setErrorMsg(null);
              }}
              className="hidden sm:inline-flex px-4 py-2.5 rounded-xl bg-accent hover:bg-amber-400 text-slate-950 text-xs font-bold shadow-md shadow-amber-500/20 items-center gap-1.5 transition"
            >
              <Plus className="w-4 h-4" /> Subir obra
            </button>
          )}
        </div>

        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-accent" />
          </div>
        ) : obras.length === 0 ? (
          <div className="text-center py-16 px-6 bg-surface-light dark:bg-surface-dark rounded-2xl border border-dashed border-slate-300 dark:border-white/15">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/10 flex items-center justify-center mb-4">
              <Music2 className="w-7 h-7 text-accent" />
            </div>
            <h3 className="font-bold text-lg">Repertorio vacío</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
              {membresia.rol === 'director'
                ? 'Sube tu primera partitura (.mxl o .xml) exportada desde MuseScore.'
                : 'Tu director aún no ha publicado obras en este espacio.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {obras.map((obra) => (
              <div
                key={obra.id}
                className="group w-full p-4 sm:p-5 rounded-2xl bg-surface-light dark:bg-surface-dark border border-slate-200/80 dark:border-white/10 shadow-sm hover:border-accent/60 hover:shadow-md transition flex items-center justify-between gap-3"
              >
                <button
                  onClick={() => onSelectObra?.(obra)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-base sm:text-lg tracking-tight truncate group-hover:text-accent transition">
                      {obra.titulo}
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/20">
                      {obra.estado?.etiqueta || 'En estudio'}
                    </span>
                  </div>

                  {obra.compositor && (
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {obra.compositor}
                    </p>
                  )}

                  <div className="flex items-center gap-3 mt-2.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {obra.fecha_objetivo && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-accent" />
                        {obra.fecha_objetivo}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <FileMusic className="w-3.5 h-3.5" />v{obra.version}
                    </span>
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  {membresia.rol === 'director' && (
                    <button
                      onClick={() => setAnalyticsObra(obra)}
                      className="p-2.5 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-accent/15 hover:text-accent transition"
                      title="Ver tiempos y afinación del coro"
                    >
                      <BarChart3 className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    onClick={() => onSelectObra?.(obra)}
                    className="p-1.5 text-slate-400 group-hover:text-accent group-hover:translate-x-0.5 transition"
                    aria-label="Abrir obra"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Botón flotante + en móvil (Solo Director) */}
      {membresia.rol === 'director' && (
        <button
          onClick={() => {
            setShowModal(true);
            setErrorMsg(null);
          }}
          className="sm:hidden fixed bottom-6 right-6 w-14 h-14 rounded-2xl bg-accent hover:bg-amber-400 text-slate-950 shadow-xl shadow-amber-500/30 flex items-center justify-center transition"
          aria-label="Subir nueva obra"
        >
          <Plus className="w-6 h-6" />
        </button>
      )}

      {/* Modal de Subida de Obra */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-md bg-surface-light dark:bg-surface-dark rounded-2xl p-6 shadow-2xl border border-slate-200/80 dark:border-white/10 my-8">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-extrabold tracking-tight">Nueva Obra</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Exporta desde MuseScore en formato MusicXML
                </p>
              </div>
              <button
                onClick={() => setShowModal(false)}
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

            <form onSubmit={handleSubirObra} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Partitura de MuseScore (.mxl o .xml) *
                </label>
                <label className="flex flex-col items-center justify-center w-full p-5 border-2 border-dashed border-slate-200 dark:border-white/15 rounded-2xl cursor-pointer hover:border-accent/60 hover:bg-amber-500/[0.03] transition text-center">
                  <Upload className="w-6 h-6 text-accent mb-2" />
                  <span className="text-xs font-bold">
                    {archivo ? archivo.name : 'Seleccionar archivo .mxl / .xml'}
                  </span>
                  <span className="text-[11px] text-slate-500 mt-0.5">Máximo 5 MB</span>
                  <input
                    type="file"
                    accept=".mxl,.xml,.musicxml"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Título de la obra *
                </label>
                <input
                  type="text"
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  placeholder="Ej. Ave Verum Corpus"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-sm focus:ring-2 focus:ring-accent focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Compositor / Arreglista
                </label>
                <input
                  type="text"
                  value={compositor}
                  onChange={(e) => setCompositor(e.target.value)}
                  placeholder="Ej. W. A. Mozart"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-sm focus:ring-2 focus:ring-accent focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Fecha objetivo de ensayo
                </label>
                <input
                  type="date"
                  value={fechaObjetivo}
                  onChange={(e) => setFechaObjetivo(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-sm font-mono focus:ring-2 focus:ring-accent focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Indicaciones del Director
                </label>
                <textarea
                  rows={3}
                  value={notasDirector}
                  onChange={(e) => setNotasDirector(e.target.value)}
                  placeholder="Ej. Repasar del compás 1 al 24. Cuidar respiración antes del Amen."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-sm focus:ring-2 focus:ring-accent focus:border-accent focus:outline-none"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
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
                  Publicar Obra
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {analyticsObra && (
        <DirectorAnalyticsModal
          coroId={membresia.coro.id}
          obra={analyticsObra}
          onClose={() => setAnalyticsObra(null)}
        />
      )}
    </div>
  );
};