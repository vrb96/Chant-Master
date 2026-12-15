import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { type MembresiaCoro } from './ChoirsPage';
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
import { DirectorAnalyticsModal } from '../components/DirectorAnalyticsModal';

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
  const [analyticsObra, setAnalyticsObra] = useState<Obra | null>(null);
  const [obras, setObras] = useState<Obra[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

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
    // Autocompletar título si está vacío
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
      // 1. Limpiar nombre del archivo y armar ruta segura: {coro_id}/{timestamp}_{nombre}
      const cleanName = archivo.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const filePath = `${membresia.coro.id}/${Date.now()}_${cleanName}`;

      // 2. Subir archivo al bucket privado 'repertorio'
      const { error: uploadError } = await supabase.storage
        .from('repertorio')
        .upload(filePath, archivo, {
          cacheControl: '3600',
          upsert: false,
        });

      if (uploadError) throw uploadError;

      // 3. Registrar metadatos en la tabla 'obras'
      const { error: insertError } = await supabase.from('obras').insert({
        coro_id: membresia.coro.id,
        titulo: titulo.trim(),
        compositor: compositor.trim() || null,
        ruta_musicxml: filePath,
        notas_director: notasDirector.trim() || null,
        fecha_objetivo: fechaObjetivo || null,
      });

      if (insertError) throw insertError;

      // 4. Limpiar y recargar lista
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
      {/* Barra superior */}
      <header className="sticky top-0 z-10 bg-primary text-white px-4 py-3.5 shadow-md flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={onBack} className="p-1.5 rounded-lg hover:bg-white/10 transition">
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
            title="Copiar código de invitación"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {membresia.coro.codigo_invitacion}
          </button>
        )}
      </header>

      {/* Lista de Repertorio */}
      <main className="max-w-2xl mx-auto p-4 sm:p-6">
        <div className="mb-5">
          <h2 className="text-xl font-bold">Repertorio</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Toca una obra para abrir la Sala de Ensayo
          </p>
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-accent" />
          </div>
        ) : obras.length === 0 ? (
          <div className="text-center py-16 px-6 bg-surface-light dark:bg-surface-dark rounded-2xl border border-dashed border-slate-300 dark:border-slate-700">
            <Music2 className="w-12 h-12 mx-auto text-accent mb-3" />
            <h3 className="font-bold text-lg">Repertorio vacío</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {membresia.rol === 'director'
                ? 'Presiona el botón + para subir tu primera partitura (.mxl o .xml) desde MuseScore.'
                : 'Tu director aún no ha publicado obras en este espacio.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {obras.map((obra) => (
              <div
                key={obra.id}
                className="w-full p-4 rounded-2xl bg-surface-light dark:bg-surface-dark border border-slate-200 dark:border-slate-800 shadow-sm hover:border-accent transition flex items-center justify-between gap-3"
              >
                <button
                  onClick={() => onSelectObra?.(obra)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-base sm:text-lg truncate">{obra.titulo}</h3>
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-accent/15 text-accent dark:text-accent-dark">
                      {obra.estado?.etiqueta || 'En estudio'}
                    </span>
                  </div>

                  {obra.compositor && (
                    <p className="text-sm text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {obra.compositor}
                    </p>
                  )}

                  <div className="flex items-center gap-3 mt-2 text-xs text-slate-500 dark:text-slate-400">
                    {obra.fecha_objetivo && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-accent" />
                        Meta: {obra.fecha_objetivo}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <FileMusic className="w-3.5 h-3.5" />
                      v{obra.version}
                    </span>
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  {membresia.rol === 'director' && (
                    <button
                      onClick={() => setAnalyticsObra(obra)}
                      className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-accent/15 hover:text-accent transition"
                      title="Ver tiempos y progreso del coro"
                    >
                      <BarChart3 className="w-5 h-5" />
                    </button>
                  )}
                  <button
                    onClick={() => onSelectObra?.(obra)}
                    className="p-1.5 text-slate-400 hover:text-accent transition"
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

      {/* Botón flotante + (Solo Director) */}
      {membresia.rol === 'director' && (
        <button
          onClick={() => { setShowModal(true); setErrorMsg(null); }}
          className="fixed bottom-6 right-6 w-14 h-14 rounded-full bg-accent hover:bg-amber-600 text-white shadow-lg flex items-center justify-center transition"
          aria-label="Subir nueva obra"
        >
          <Plus className="w-7 h-7" />
        </button>
      )}

      {/* Modal de Subida de Obra */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-md bg-surface-light dark:bg-surface-dark rounded-2xl p-6 shadow-xl border border-slate-200 dark:border-slate-800 my-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold">Nueva Obra</h2>
              <button
                onClick={() => setShowModal(false)}
                className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-sm">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubirObra} className="space-y-4">
              {/* Archivo MusicXML */}
              <div>
                <label className="block text-sm font-medium mb-1">
                  Partitura de MuseScore (.mxl o .xml) *
                </label>
                <label className="flex flex-col items-center justify-center w-full p-4 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl cursor-pointer hover:border-accent transition text-center">
                  <Upload className="w-6 h-6 text-accent mb-1.5" />
                  <span className="text-sm font-medium">
                    {archivo ? archivo.name : 'Seleccionar archivo .mxl / .xml'}
                  </span>
                  <span className="text-xs text-slate-500 mt-0.5">Máximo 5 MB</span>
                  <input
                    type="file"
                    accept=".mxl,.xml,.musicxml"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Título de la obra *</label>
                <input
                  type="text"
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  placeholder="Ej. Ave Verum Corpus"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent focus:ring-2 focus:ring-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Compositor / Arreglista</label>
                <input
                  type="text"
                  value={compositor}
                  onChange={(e) => setCompositor(e.target.value)}
                  placeholder="Ej. W. A. Mozart"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent focus:ring-2 focus:ring-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Fecha objetivo de ensayo</label>
                <input
                  type="date"
                  value={fechaObjetivo}
                  onChange={(e) => setFechaObjetivo(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent focus:ring-2 focus:ring-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Indicaciones del Director</label>
                <textarea
                  rows={3}
                  value={notasDirector}
                  onChange={(e) => setNotasDirector(e.target.value)}
                  placeholder="Ej. Repasar del compás 1 al 24. Cuidar respiración antes del Amen."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent focus:ring-2 focus:ring-accent focus:outline-none text-sm"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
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