import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { type MembresiaCoro } from './ChoirsPage';
import { DirectorAnalyticsModal } from '../components/DirectorAnalyticsModal';
import { extractXmlFromBlob } from '../lib/musicxmlParser';
import {
  deleteCachedScore,
  getAllCachedScoreVersions,
  saveCachedScore,
} from '../lib/offlineStorage';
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
  Pencil,
  Trash2,
  Archive,
  AlertTriangle,
  Download,
  HardDriveDownload,
  WifiOff,
} from 'lucide-react';

export interface EstadoObra {
  id: number;
  codigo: string;
  etiqueta: string;
}

export interface Obra {
  id: string;
  titulo: string;
  compositor: string | null;
  ruta_musicxml: string;
  notas_director: string | null;
  fecha_objetivo: string | null;
  version: number;
  estado_id: number;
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

type FilterTab = 'activas' | 'estudio' | 'ensamble' | 'archivada';

function getEstadoBadgeClass(codigo?: string): string {
  if (codigo === 'ensamble') {
    return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/25';
  }
  if (codigo === 'archivada') {
    return 'bg-slate-500/15 text-slate-600 dark:text-slate-400 ring-1 ring-slate-500/20';
  }
  return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/20';
}

export const RepertoirePage: React.FC<RepertoirePageProps> = ({
  membresia,
  onBack,
  onSelectObra,
}) => {
  const [obras, setObras] = useState<Obra[]>([]);
  const [estados, setEstados] = useState<EstadoObra[]>([]);
  const [filterTab, setFilterTab] = useState<FilterTab>('activas');
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  // Estado Offline y descargas locales
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [cachedVersions, setCachedVersions] = useState<Record<string, number>>({});
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  // Modales del Director
  const [analyticsObra, setAnalyticsObra] = useState<Obra | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editingObra, setEditingObra] = useState<Obra | null>(null);
  const [deletingObra, setDeletingObra] = useState<Obra | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Campos del formulario (Crear / Editar)
  const [titulo, setTitulo] = useState('');
  const [compositor, setCompositor] = useState('');
  const [notasDirector, setNotasDirector] = useState('');
  const [fechaObjetivo, setFechaObjetivo] = useState('');
  const [estadoId, setEstadoId] = useState<number>(1);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const repertoireCacheKey = `chant-master-repertoire-${membresia.coro.id}`;

  useEffect(() => {
    const goOnline = () => setIsOffline(false);
    const goOffline = () => setIsOffline(true);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  const cargarDatos = async () => {
    setLoading(true);
    const cachedMap = await getAllCachedScoreVersions();
    setCachedVersions(cachedMap);

    if (!navigator.onLine) {
      try {
        const saved = localStorage.getItem(repertoireCacheKey);
        if (saved) setObras(JSON.parse(saved) as Obra[]);
      } catch {
        // Ignorar si no hay copia previa
      }
      setLoading(false);
      return;
    }

    const [obrasRes, estadosRes] = await Promise.all([
      supabase
        .from('obras')
        .select(`
          id,
          titulo,
          compositor,
          ruta_musicxml,
          notas_director,
          fecha_objetivo,
          version,
          estado_id,
          estado:estados_obra_catalogo ( codigo, etiqueta )
        `)
        .eq('coro_id', membresia.coro.id)
        .order('creado_en', { ascending: false }),
      supabase
        .from('estados_obra_catalogo')
        .select('id, codigo, etiqueta')
        .order('id', { ascending: true }),
    ]);

    if (obrasRes.error) {
      console.error('Error cargando obras:', obrasRes.error);
      try {
        const saved = localStorage.getItem(repertoireCacheKey);
        if (saved) setObras(JSON.parse(saved) as Obra[]);
      } catch {
        // Ignorar
      }
    } else if (obrasRes.data) {
      const list = obrasRes.data as unknown as Obra[];
      setObras(list);
      try {
        localStorage.setItem(repertoireCacheKey, JSON.stringify(list));
      } catch {
        // Ignorar
      }
    }

    if (!estadosRes.error && estadosRes.data) {
      setEstados(estadosRes.data as EstadoObra[]);
    }
    setLoading(false);
  };

  useEffect(() => {
    cargarDatos();
  }, [membresia.coro.id]);

  const handleToggleOfflineDownload = async (obra: Obra) => {
    const isUpToDate = cachedVersions[obra.id] === obra.version;

    // Si ya está descargada en la versión actual, permitir quitarla del dispositivo
    if (isUpToDate) {
      await deleteCachedScore(obra.id);
      setCachedVersions((prev) => {
        const next = { ...prev };
        delete next[obra.id];
        return next;
      });
      return;
    }

    if (!navigator.onLine) {
      alert('Necesitas conexión a internet para descargar esta obra por primera vez.');
      return;
    }

    setDownloadingId(obra.id);
    try {
      const { data: blob, error } = await supabase.storage
        .from('repertorio')
        .download(obra.ruta_musicxml);

      if (error || !blob) {
        throw new Error(error?.message || 'No se pudo descargar el archivo.');
      }

      const xmlString = await extractXmlFromBlob(blob, obra.ruta_musicxml);
      await saveCachedScore({
        obraId: obra.id,
        version: obra.version,
        xmlString,
        cachedAt: Date.now(),
      });

      setCachedVersions((prev) => ({ ...prev, [obra.id]: obra.version }));
    } catch (err) {
      console.error('Error guardando offline:', err);
      alert('No se pudo guardar la obra para ensayo offline.');
    } finally {
      setDownloadingId(null);
    }
  };

  const copiarCodigo = () => {
    navigator.clipboard.writeText(membresia.coro.codigo_invitacion);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const openCreateModal = () => {
    setEditingObra(null);
    setTitulo('');
    setCompositor('');
    setNotasDirector('');
    setFechaObjetivo('');
    setEstadoId(estados[0]?.id || 1);
    setArchivo(null);
    setErrorMsg(null);
    setShowModal(true);
  };

  const openEditModal = (obra: Obra) => {
    setEditingObra(obra);
    setTitulo(obra.titulo);
    setCompositor(obra.compositor || '');
    setNotasDirector(obra.notas_director || '');
    setFechaObjetivo(obra.fecha_objetivo || '');
    setEstadoId(obra.estado_id || 1);
    setArchivo(null);
    setErrorMsg(null);
    setShowModal(true);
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
    if (!titulo && !editingObra) {
      setTitulo(file.name.replace(/\.(mxl|xml|musicxml)$/i, '').replace(/[_-]/g, ' '));
    }
  };

  const handleGuardarObra = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!titulo.trim()) {
      setErrorMsg('Escribe el título de la obra.');
      return;
    }
    if (!editingObra && !archivo) {
      setErrorMsg('Selecciona el archivo MusicXML (.mxl o .xml).');
      return;
    }

    setSubmitting(true);

    try {
      let newFilePath: string | null = null;

      if (archivo) {
        const cleanName = archivo.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        newFilePath = `${membresia.coro.id}/${Date.now()}_${cleanName}`;

        const { error: uploadError } = await supabase.storage
          .from('repertorio')
          .upload(newFilePath, archivo, {
            cacheControl: '3600',
            upsert: false,
          });

        if (uploadError) throw uploadError;
      }

      if (editingObra) {
        const payload: Record<string, unknown> = {
          titulo: titulo.trim(),
          compositor: compositor.trim() || null,
          notas_director: notasDirector.trim() || null,
          fecha_objetivo: fechaObjetivo || null,
          estado_id: estadoId,
        };

        if (newFilePath) {
          payload.ruta_musicxml = newFilePath;
          payload.version = editingObra.version + 1;
        }

        const { error: updateError } = await supabase
          .from('obras')
          .update(payload)
          .eq('id', editingObra.id);

        if (updateError) {
          if (newFilePath) {
            await supabase.storage.from('repertorio').remove([newFilePath]);
          }
          throw updateError;
        }

        if (newFilePath && editingObra.ruta_musicxml) {
          await supabase.storage.from('repertorio').remove([editingObra.ruta_musicxml]);
        }
      } else {
        const { error: insertError } = await supabase.from('obras').insert({
          coro_id: membresia.coro.id,
          titulo: titulo.trim(),
          compositor: compositor.trim() || null,
          ruta_musicxml: newFilePath!,
          notas_director: notasDirector.trim() || null,
          fecha_objetivo: fechaObjetivo || null,
          estado_id: estadoId,
        });

        if (insertError) {
          if (newFilePath) {
            await supabase.storage.from('repertorio').remove([newFilePath]);
          }
          throw insertError;
        }
      }

      setShowModal(false);
      setEditingObra(null);
      setArchivo(null);
      cargarDatos();
    } catch (err: unknown) {
      console.error(err);
      setErrorMsg(err instanceof Error ? err.message : 'Error al guardar la obra.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingObra) return;
    setIsDeleting(true);

    try {
      const { error: deleteError } = await supabase
        .from('obras')
        .delete()
        .eq('id', deletingObra.id);

      if (deleteError) throw deleteError;

      if (deletingObra.ruta_musicxml) {
        await supabase.storage.from('repertorio').remove([deletingObra.ruta_musicxml]);
      }

      await deleteCachedScore(deletingObra.id);
      setDeletingObra(null);
      cargarDatos();
    } catch (err) {
      console.error('Error eliminando obra:', err);
      alert('No se pudo eliminar la obra. Intenta nuevamente.');
    } finally {
      setIsDeleting(false);
    }
  };

  const obrasFiltradas = obras.filter((o) => {
    const cod = o.estado?.codigo || 'estudio';
    if (filterTab === 'activas') return cod !== 'archivada';
    return cod === filterTab;
  });

  const countArchivadas = obras.filter((o) => o.estado?.codigo === 'archivada').length;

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
                {isOffline && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-bold shrink-0">
                    <WifiOff className="w-3 h-3" /> Offline
                  </span>
                )}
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
        <div className="flex items-end justify-between gap-4 mb-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-accent mb-1">
              Obras del coro
            </p>
            <h2 className="text-2xl font-extrabold tracking-tight">Repertorio</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Toca una obra para ensayar o descárgala para usarla sin internet
            </p>
          </div>

          {membresia.rol === 'director' && (
            <button
              onClick={openCreateModal}
              disabled={isOffline}
              className="hidden sm:inline-flex px-4 py-2.5 rounded-xl bg-accent hover:bg-amber-400 text-slate-950 text-xs font-bold shadow-md shadow-amber-500/20 items-center gap-1.5 transition disabled:opacity-40"
            >
              <Plus className="w-4 h-4" /> Subir obra
            </button>
          )}
        </div>

        {/* Filtros por estado */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-4">
          {[
            { id: 'activas' as const, label: 'Activas' },
            { id: 'estudio' as const, label: 'En estudio' },
            { id: 'ensamble' as const, label: 'Ensamble' },
            {
              id: 'archivada' as const,
              label: countArchivadas > 0 ? `Archivo (${countArchivadas})` : 'Archivo',
            },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilterTab(tab.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition flex items-center gap-1.5 ${
                filterTab === tab.id
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 shadow-xs'
                  : 'bg-surface-light dark:bg-surface-dark border border-slate-200/80 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:border-accent/50'
              }`}
            >
              {tab.id === 'archivada' && <Archive className="w-3.5 h-3.5" />}
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-accent" />
          </div>
        ) : obrasFiltradas.length === 0 ? (
          <div className="text-center py-16 px-6 bg-surface-light dark:bg-surface-dark rounded-2xl border border-dashed border-slate-300 dark:border-white/15">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/10 flex items-center justify-center mb-4">
              {filterTab === 'archivada' ? (
                <Archive className="w-7 h-7 text-slate-400" />
              ) : (
                <Music2 className="w-7 h-7 text-accent" />
              )}
            </div>
            <h3 className="font-bold text-lg">
              {filterTab === 'archivada' ? 'Sin obras archivadas' : 'Sin obras en esta vista'}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
              {filterTab === 'archivada'
                ? 'Cuando termines un concierto, puedes archivar obras desde el botón Editar.'
                : membresia.rol === 'director'
                ? 'Sube una partitura (.mxl o .xml) exportada desde MuseScore para empezar.'
                : 'Tu director aún no ha publicado obras aquí.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {obrasFiltradas.map((obra) => {
              const cachedVer = cachedVersions[obra.id];
              const isDownloaded = cachedVer === obra.version;
              const needsUpdate = typeof cachedVer === 'number' && cachedVer !== obra.version;
              const isDownloading = downloadingId === obra.id;

              return (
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
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${getEstadoBadgeClass(
                          obra.estado?.codigo
                        )}`}
                      >
                        {obra.estado?.etiqueta || 'En estudio'}
                      </span>
                    </div>

                    {obra.compositor && (
                      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {obra.compositor}
                      </p>
                    )}

                    <div className="flex items-center gap-3 mt-2.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 flex-wrap">
                      {obra.fecha_objetivo && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-accent" />
                          {obra.fecha_objetivo}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <FileMusic className="w-3.5 h-3.5" />v{obra.version}
                      </span>
                      {isDownloaded && (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-sans font-semibold">
                          <HardDriveDownload className="w-3.5 h-3.5" /> Offline
                        </span>
                      )}
                      {needsUpdate && (
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-sans font-semibold">
                          Nueva versión
                        </span>
                      )}
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    {/* Botón de descarga offline (para todos) */}
                    <button
                      onClick={() => handleToggleOfflineDownload(obra)}
                      disabled={isDownloading}
                      className={`p-2 rounded-xl transition ${
                        isDownloaded
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25'
                          : needsUpdate
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500/25'
                          : 'bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-slate-300 hover:bg-accent/15 hover:text-accent'
                      }`}
                      title={
                        isDownloaded
                          ? 'Guardada para ensayo offline (clic para quitar del dispositivo)'
                          : needsUpdate
                          ? 'Actualizar copia offline a la última versión'
                          : 'Descargar para ensayar sin internet'
                      }
                    >
                      {isDownloading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : isDownloaded ? (
                        <HardDriveDownload className="w-4 h-4" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                    </button>

                    {membresia.rol === 'director' && (
                      <>
                        <button
                          onClick={() => setAnalyticsObra(obra)}
                          disabled={isOffline}
                          className="p-2 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-accent/15 hover:text-accent transition disabled:opacity-40"
                          title="Ver tiempos y afinación del coro"
                        >
                          <BarChart3 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => openEditModal(obra)}
                          disabled={isOffline}
                          className="p-2 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-accent/15 hover:text-accent transition disabled:opacity-40"
                          title="Editar obra, estado o subir nueva versión"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setDeletingObra(obra)}
                          disabled={isOffline}
                          className="p-2 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-rose-500/15 hover:text-rose-500 transition disabled:opacity-40"
                          title="Eliminar obra"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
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
              );
            })}
          </div>
        )}
      </main>

      {/* Botón flotante + en móvil (Solo Director) */}
      {membresia.rol === 'director' && !isOffline && (
        <button
          onClick={openCreateModal}
          className="sm:hidden fixed bottom-6 right-6 w-14 h-14 rounded-2xl bg-accent hover:bg-amber-400 text-slate-950 shadow-xl shadow-amber-500/30 flex items-center justify-center transition"
          aria-label="Subir nueva obra"
        >
          <Plus className="w-6 h-6" />
        </button>
      )}

      {/* Modal Crear / Editar Obra */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-md bg-surface-light dark:bg-surface-dark rounded-2xl p-6 shadow-2xl border border-slate-200/80 dark:border-white/10 my-8">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-extrabold tracking-tight">
                  {editingObra ? 'Editar Obra' : 'Nueva Obra'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {editingObra
                    ? `Versión actual: v${editingObra.version}`
                    : 'Exporta desde MuseScore en formato MusicXML'}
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

            <form onSubmit={handleGuardarObra} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  {editingObra
                    ? 'Reemplazar partitura (.mxl / .xml) — Opcional'
                    : 'Partitura de MuseScore (.mxl o .xml) *'}
                </label>
                <label className="flex flex-col items-center justify-center w-full p-4 border-2 border-dashed border-slate-200 dark:border-white/15 rounded-2xl cursor-pointer hover:border-accent/60 hover:bg-amber-500/[0.03] transition text-center">
                  <Upload className="w-5 h-5 text-accent mb-1.5" />
                  <span className="text-xs font-bold">
                    {archivo
                      ? archivo.name
                      : editingObra
                      ? 'Subir nueva versión (incrementará a v' + (editingObra.version + 1) + ')'
                      : 'Seleccionar archivo .mxl / .xml'}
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Compositor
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
                    Estado
                  </label>
                  <select
                    value={estadoId}
                    onChange={(e) => setEstadoId(Number(e.target.value))}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-surface-dark text-sm focus:ring-2 focus:ring-accent focus:border-accent focus:outline-none"
                  >
                    {estados.map((est) => (
                      <option key={est.id} value={est.id}>
                        {est.etiqueta}
                      </option>
                    ))}
                  </select>
                </div>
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
                  {editingObra ? 'Guardar cambios' : 'Publicar Obra'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Confirmación de Eliminación */}
      {deletingObra && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-surface-light dark:bg-surface-dark rounded-2xl p-6 shadow-2xl border border-slate-200/80 dark:border-white/10 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-base">Eliminar obra</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  ¿Seguro que deseas eliminar <strong>{deletingObra.titulo}</strong>? Se borrará la
                  partitura y el historial de ensayo de esta pieza.
                </p>
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeletingObra(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 font-semibold text-xs hover:bg-slate-100 dark:hover:bg-white/5 transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="flex-1 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-60 transition"
              >
                {isDeleting && <Loader2 className="w-4 h-4 animate-spin" />}
                Sí, eliminar
              </button>
            </div>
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