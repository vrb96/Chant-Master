import React, { useEffect, useRef, useState } from 'react';
import { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { supabase } from '../lib/supabase';
import { useTheme } from '../context/ThemeContext';
import { extractXmlFromBlob, parseMusicXML, type ParsedScore } from '../lib/musicxmlParser';
import { ChoirAudioEngine } from '../lib/audioEngine';
import { VocalPitchDetector } from '../lib/pitchDetector';
import {
  PianoRollView,
  type PitchPoint,
  type LivePitchFeedback,
  type PitchStatus,
} from '../components/PianoRollView';
import type { MembresiaCoro } from './ChoirsPage';
import type { Obra } from './RepertoirePage';
import {
  ArrowLeft,
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Users,
  User,
  Music,
  Sliders,
  CheckCircle2,
  Loader2,
  AlertTriangle,
  Radio,
  Repeat,
  Timer,
  Mic,
  MicOff,
  Headphones,
  Award,
  ArrowRight
} from 'lucide-react';

interface RehearsalRoomPageProps {
  membresia: MembresiaCoro;
  obra: Obra;
  onBack: () => void;
}

export const RehearsalRoomPage: React.FC<RehearsalRoomPageProps> = ({
  membresia,
  obra,
  onBack,
}) => {
  const { resolvedTheme } = useTheme();
  const [score, setScore] = useState<ParsedScore | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Controles de estudio
  const [viewMode, setViewMode] = useState<'pianoroll' | 'sheet'>('pianoroll');
  const [studyMode, setStudyMode] = useState<'individual' | 'ensamble'>('individual');
  const [activePartId, setActivePartId] = useState<string>('');
  const [volumes, setVolumes] = useState<Record<string, number>>({});
  const [speed, setSpeed] = useState<number>(1.0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentBeat, setCurrentBeat] = useState(0);
  const [aprendida, setAprendida] = useState(false);

  // Conteo previo y Bucle A-B
  const [countInEnabled, setCountInEnabled] = useState(true);
  const [countInDisplay, setCountInDisplay] = useState<number | null>(null);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [loopStartMeasure, setLoopStartMeasure] = useState(1);
  const [loopEndMeasure, setLoopEndMeasure] = useState(4);

  // Entrenador de Afinación ("Escucha y Repite")
  type CoachPhase = 'idle' | 'listening' | 'singing' | 'result';
  const [coachPhase, setCoachPhase] = useState<CoachPhase>('idle');
  const [micError, setMicError] = useState<string | null>(null);
  const [pitchTrail, setPitchTrail] = useState<PitchPoint[]>([]);
  const [livePitch, setLivePitch] = useState<LivePitchFeedback | null>(null);
  const [coachResult, setCoachResult] = useState<{
    accuracy: number;
    worstMeasure: number | null;
    totalSamples: number;
  } | null>(null);

  const [guideWithHeadphones, setGuideWithHeadphones] = useState(false);
  const [toleranceCents, setToleranceCents] = useState<55 | 40 | 25>(40);

  const pitchDetectorRef = useRef<VocalPitchDetector | null>(null);
  const pitchTimerRef = useRef<number | null>(null);
  const currentBeatRef = useRef<number>(0);
  const coachStatsRef = useRef<{ ok: number; total: number; measureErrors: Map<number, number> }>({
    ok: 0,
    total: 0,
    measureErrors: new Map(),
  });

  // Referencias
  const engineRef = useRef<ChoirAudioEngine | null>(null);
  const osmdContainerRef = useRef<HTMLDivElement | null>(null);
  const osmdInstanceRef = useRef<OpenSheetMusicDisplay | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const playStartTimeRef = useRef<number | null>(null);

  // 1. Descargar MusicXML del bucket privado y parsear
  useEffect(() => {
    let cancelled = false;
    const engine = new ChoirAudioEngine();
    engineRef.current = engine;

    const loadObra = async () => {
      try {
        setLoading(true);
        setErrorMsg(null);

        const { data: blob, error } = await supabase.storage
          .from('repertorio')
          .download(obra.ruta_musicxml);

        if (error || !blob) {
          throw new Error(error?.message || 'No se pudo descargar la partitura.');
        }

        const xmlString = await extractXmlFromBlob(blob, obra.ruta_musicxml);
        const parsed = parseMusicXML(xmlString);

        if (cancelled) return;

        setScore(parsed);
        engine.load(parsed.parts, parsed.tempoBpm, parsed.totalBeats);
        engine.onBeatUpdate = (beat) => {
          currentBeatRef.current = beat;
          setCurrentBeat(beat);
        };
        engine.onEnded = () => setIsPlaying(false);

        engine.onCountInTick = (beatNum) => setCountInDisplay(beatNum);
        setLoopStartMeasure(1);
        setLoopEndMeasure(Math.min(4, Math.max(1, parsed.totalMeasures)));

        // Elegir automáticamente la cuerda del usuario si existe en la obra
        const matched =
          parsed.parts.find((p) => p.cuerdaCodigo === membresia.cuerda.codigo) || parsed.parts[0];
        const initialPartId = matched?.id || '';
        setActivePartId(initialPartId);

        // Volúmenes iniciales (Modo 'Mi Voz Sola' por defecto)
        const initVols: Record<string, number> = {};
        parsed.parts.forEach((p) => {
          const vol = p.id === initialPartId ? 1.0 : 0.0;
          initVols[p.id] = vol;
          engine.setPartVolume(p.id, vol);
        });
        setVolumes(initVols);

        // Consultar si el usuario ya marcó esta obra como aprendida
        const { data: prog } = await supabase
          .from('progreso_usuario_obra')
          .select('linea_aprendida')
          .eq('miembro_id', membresia.id)
          .eq('obra_id', obra.id)
          .maybeSingle();

        if (prog) setAprendida(prog.linea_aprendida);
      } catch (err: unknown) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Error al procesar la partitura.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadObra();

    return () => {
      cancelled = true;
      engine.dispose();
      wakeLockRef.current?.release().catch(() => {});
      if (pitchTimerRef.current !== null) clearInterval(pitchTimerRef.current);
      pitchDetectorRef.current?.stop();
    };
  }, [obra.id, obra.ruta_musicxml, membresia.id, membresia.cuerda.codigo]);

  // 2. Renderizar partitura OSMD cuando el usuario abre la vista 'sheet'
  useEffect(() => {
    if (viewMode !== 'sheet' || !score || !osmdContainerRef.current) return;

    const renderSheet = async () => {
      try {
        if (!osmdInstanceRef.current) {
          osmdInstanceRef.current = new OpenSheetMusicDisplay(osmdContainerRef.current!, {
            autoResize: true,
            drawTitle: false,
            drawComposer: false,
          });
        }
        await osmdInstanceRef.current.load(score.xmlString);
        osmdInstanceRef.current.render();
      } catch (e) {
        console.error('Error renderizando partitura:', e);
      }
    };

    renderSheet();
  }, [viewMode, score]);

  // 3. Screen Wake Lock (evita que se apague la pantalla del celular en Play)
  useEffect(() => {
    const toggleWakeLock = async () => {
      if (isPlaying && 'wakeLock' in navigator) {
        try {
          wakeLockRef.current = await navigator.wakeLock.request('screen');
        } catch {
          // Navegador sin permiso o batería baja
        }
      } else if (!isPlaying && wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
    toggleWakeLock();
  }, [isPlaying]);

  // 4. Registrar segundos activos de ensayo al pausar
  const registrarTiempoEnsayo = async () => {
    if (!playStartTimeRef.current) return;
    const segundos = Math.round((Date.now() - playStartTimeRef.current) / 1000);
    playStartTimeRef.current = null;

    if (segundos < 3) return;

    const { data: progreso } = await supabase
      .from('progreso_usuario_obra')
      .upsert(
        { miembro_id: membresia.id, obra_id: obra.id, ultimo_acceso: new Date().toISOString() },
        { onConflict: 'miembro_id,obra_id' }
      )
      .select('id')
      .single();

    if (progreso) {
      await supabase.from('sesiones_ensayo').insert({
        progreso_id: progreso.id,
        modo: studyMode,
        segundos_activos: segundos,
        compas_inicio: loopEnabled ? loopStartMeasure : null,
        compas_fin: loopEnabled ? loopEndMeasure : null,
      });
    }
  };

  const registrarSesionAfinacion = async (
    accuracy: number,
    startMeasure: number,
    endMeasure: number,
    segundos: number
  ) => {
    const { data: progreso } = await supabase
      .from('progreso_usuario_obra')
      .upsert(
        { miembro_id: membresia.id, obra_id: obra.id, ultimo_acceso: new Date().toISOString() },
        { onConflict: 'miembro_id,obra_id' }
      )
      .select('id')
      .single();

    if (progreso) {
      await supabase.from('sesiones_ensayo').insert({
        progreso_id: progreso.id,
        modo: studyMode,
        segundos_activos: Math.max(1, Math.round(segundos)),
        compas_inicio: startMeasure,
        compas_fin: endMeasure,
        precision_afinacion: accuracy,
      });
    }
  };

  const handleTogglePlay = () => {
    if (!engineRef.current) return;
    if (isPlaying) {
      engineRef.current.pause();
      setIsPlaying(false);
      registrarTiempoEnsayo();
    } else {
      playStartTimeRef.current = Date.now();
      engineRef.current.play(countInEnabled);
      setIsPlaying(true);
    }
  };

  const handleRestart = () => {
    engineRef.current?.seek(0);
  };

  const handleChangeStudyMode = (newMode: 'individual' | 'ensamble') => {
    setStudyMode(newMode);
    if (!score || !engineRef.current) return;

    const updated: Record<string, number> = {};
    score.parts.forEach((p) => {
      const vol =
        newMode === 'individual'
          ? p.id === activePartId
            ? 1.0
            : 0.0
          : p.id === activePartId
          ? 1.0
          : 0.55;
      updated[p.id] = vol;
      engineRef.current!.setPartVolume(p.id, vol);
    });
    setVolumes(updated);
  };

  const handleSelectActivePart = (partId: string) => {
    setActivePartId(partId);
    if (!score || !engineRef.current) return;

    const updated: Record<string, number> = {};
    score.parts.forEach((p) => {
      const vol =
        studyMode === 'individual'
          ? p.id === partId
            ? 1.0
            : 0.0
          : p.id === partId
          ? 1.0
          : 0.55;
      updated[p.id] = vol;
      engineRef.current!.setPartVolume(p.id, vol);
    });
    setVolumes(updated);
  };

  const handlePartVolume = (partId: string, vol: number) => {
    setVolumes((prev) => ({ ...prev, [partId]: vol }));
    engineRef.current?.setPartVolume(partId, vol);
  };

  const handleSpeedChange = (newSpeed: number) => {
    setSpeed(newSpeed);
    engineRef.current?.setSpeed(newSpeed);
  };

  const handleDiapason = () => {
    if (!score || !engineRef.current) return;
    const part = score.parts.find((p) => p.id === activePartId);
    const nextNote = part?.notes.find((n) => n.startBeat >= currentBeat - 0.1) || part?.notes[0];
    if (nextNote) {
      engineRef.current.playReferencePitch(nextNote.midi);
    }
  };

  const handleToggleAprendida = async () => {
    const nuevoEstado = !aprendida;
    setAprendida(nuevoEstado);
    await supabase.from('progreso_usuario_obra').upsert(
      {
        miembro_id: membresia.id,
        obra_id: obra.id,
        linea_aprendida: nuevoEstado,
        fecha_completado: nuevoEstado ? new Date().toISOString() : null,
        ultimo_acceso: new Date().toISOString(),
      },
      { onConflict: 'miembro_id,obra_id' }
    );
  };

  const stopCoach = (restoreVols = true) => {
    if (pitchTimerRef.current !== null) {
      clearInterval(pitchTimerRef.current);
      pitchTimerRef.current = null;
    }
    pitchDetectorRef.current?.stop();
    pitchDetectorRef.current = null;
    engineRef.current?.setStopAtBeat(null);
    engineRef.current?.pause();
    setIsPlaying(false);
    setLivePitch(null);
    setCoachPhase('idle');

    if (restoreVols && score && engineRef.current) {
      score.parts.forEach((p) => {
        engineRef.current!.setPartVolume(p.id, volumes[p.id] ?? 0);
      });
    }
  };

  const iniciarEscuchaYRepite = async (startM = loopStartMeasure, endM = loopEndMeasure) => {
    if (!score || !engineRef.current) return;
    setMicError(null);
    setCoachResult(null);
    setPitchTrail([]);
    setLivePitch(null);
    setViewMode('pianoroll');

    const startBound = score.measureBounds[startM - 1];
    const endBound = score.measureBounds[endM - 1];
    if (!startBound || !endBound) return;

    try {
      const detector = new VocalPitchDetector();
      await detector.start();
      pitchDetectorRef.current = detector;
    } catch {
      setMicError('Necesitamos permiso de micrófono para escuchar tu afinación.');
      return;
    }

    setCoachPhase('listening');
    engineRef.current.pause();
    engineRef.current.setLoop(null, null);

    score.parts.forEach((p) => {
      engineRef.current!.setPartVolume(p.id, p.id === activePartId ? 1.0 : 0.0);
    });

    const useGuide = guideWithHeadphones;
    const currentTolerance = toleranceCents;

    engineRef.current.seek(startBound.startBeat);
    engineRef.current.setStopAtBeat(endBound.endBeat, () => {
      iniciarTurnoCanto(
        startBound.startBeat,
        endBound.endBeat,
        startM,
        endM,
        useGuide,
        currentTolerance
      );
    });

    setIsPlaying(true);
    engineRef.current.play(false);
  };

  const iniciarTurnoCanto = (
    startBeat: number,
    endBeat: number,
    startM: number,
    endM: number,
    useGuide: boolean,
    currentTolerance: number
  ) => {
    if (!score || !engineRef.current) return;
    setCoachPhase('singing');
    setPitchTrail([]);
    coachStatsRef.current = { ok: 0, total: 0, measureErrors: new Map() };
    const singingStartedAt = Date.now();

    // Si activó "Guía (audífonos)", deja un acompañamiento muy suave; si no, silencia todo
    score.parts.forEach((p) => {
      let vol = 0.0;
      if (useGuide) {
        if (p.id === activePartId) vol = 0.2;
        else if (studyMode === 'ensamble') vol = 0.3;
      }
      engineRef.current!.setPartVolume(p.id, vol);
    });

    const activePart = score.parts.find((p) => p.id === activePartId);

    engineRef.current.seek(startBeat);
    engineRef.current.setStopAtBeat(endBeat, () => {
      if (pitchTimerRef.current !== null) {
        clearInterval(pitchTimerRef.current);
        pitchTimerRef.current = null;
      }
      pitchDetectorRef.current?.stop();
      pitchDetectorRef.current = null;
      setIsPlaying(false);
      setLivePitch(null);

      // Restaurar volúmenes normales
      score.parts.forEach((p) => {
        engineRef.current!.setPartVolume(p.id, volumes[p.id] ?? 0);
      });

      const { ok, total, measureErrors } = coachStatsRef.current;
      const accuracy = total > 0 ? Math.round((ok / total) * 100) : 0;

      let worstMeasure: number | null = null;
      let maxErr = 0;
      measureErrors.forEach((count, m) => {
        if (count > maxErr) {
          maxErr = count;
          worstMeasure = m;
        }
      });

      setCoachResult({ accuracy, worstMeasure, totalSamples: total });
      setCoachPhase('result');

      // Guardar resultado en Supabase si hubo canto detectado
      if (total > 0) {
        const elapsedSec = (Date.now() - singingStartedAt) / 1000;
        registrarSesionAfinacion(accuracy, startM, endM, elapsedSec);
      }
    });

    setIsPlaying(true);
    engineRef.current.play(true);

    if (pitchTimerRef.current !== null) clearInterval(pitchTimerRef.current);
    pitchTimerRef.current = window.setInterval(() => {
      const sample = pitchDetectorRef.current?.getCurrentPitch();
      if (!sample || !activePart) {
        setLivePitch(null);
        return;
      }

      const beat = currentBeatRef.current;
      const targetNote = activePart.notes.find(
        (n) => beat >= n.startBeat - 0.05 && beat <= n.startBeat + n.durationBeats + 0.05
      );

      let status: PitchStatus = 'neutral';
      let centsDiff = 0;

      if (targetNote) {
        centsDiff = Math.round((sample.midi - targetNote.midi) * 100);
        if (Math.abs(centsDiff) <= currentTolerance) {
          status = 'ok';
          coachStatsRef.current.ok += 1;
        } else {
          status = centsDiff > 0 ? 'high' : 'low';
          const prevErr = coachStatsRef.current.measureErrors.get(targetNote.measure) || 0;
          coachStatsRef.current.measureErrors.set(targetNote.measure, prevErr + 1);
        }
        coachStatsRef.current.total += 1;
      }

      setLivePitch({ midi: sample.midi, status, centsDiff });
      setPitchTrail((prev) => [...prev.slice(-300), { beat, midi: sample.midi, status }]);
    }, 50);
  };

  const avanzarSiguienteFragmento = () => {
    if (!score) return;
    const span = Math.max(1, loopEndMeasure - loopStartMeasure + 1);
    const nextStart = Math.min(score.totalMeasures, loopEndMeasure + 1);
    const nextEnd = Math.min(score.totalMeasures, nextStart + span - 1);
    setLoopStartMeasure(nextStart);
    setLoopEndMeasure(nextEnd);
    iniciarEscuchaYRepite(nextStart, nextEnd);
  };

  const progressPct = score && score.totalBeats > 0 ? (currentBeat / score.totalBeats) * 100 : 0;

  // Sincronizar Bucle A-B con el motor de audio
  useEffect(() => {
    if (!score || !engineRef.current) return;
    if (!loopEnabled) {
      engineRef.current.setLoop(null, null);
      return;
    }
    const startBound = score.measureBounds[loopStartMeasure - 1];
    const endBound = score.measureBounds[loopEndMeasure - 1];
    if (startBound && endBound && endBound.endBeat > startBound.startBeat) {
      engineRef.current.setLoop(startBound.startBeat, endBound.endBeat);
    }
  }, [loopEnabled, loopStartMeasure, loopEndMeasure, score]);

  return (
    <div className="min-h-screen bg-canvas-light dark:bg-canvas-dark text-slate-900 dark:text-slate-100 pb-10">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-primary text-white px-4 py-3 shadow-md flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={() => {
              if (isPlaying) {
                engineRef.current?.pause();
                registrarTiempoEnsayo();
              }
              onBack();
            }}
            className="p-1.5 rounded-lg hover:bg-white/10 transition shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="font-bold text-sm sm:text-base truncate">{obra.titulo}</h1>
            <p className="text-xs text-slate-300 truncate">{obra.compositor || 'Sala de Ensayo'}</p>
          </div>
        </div>

        <button
          onClick={handleToggleAprendida}
          className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition shrink-0 ${
            aprendida
              ? 'bg-emerald-500 text-white'
              : 'bg-white/10 hover:bg-white/20 text-slate-200'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" />
          {aprendida ? 'Aprendida' : 'Marcar lista'}
        </button>
      </header>

      <main className="max-w-4xl mx-auto p-4 space-y-4">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-24 gap-3">
            <Loader2 className="w-9 h-9 animate-spin text-accent" />
            <p className="text-sm text-slate-500">Cargando partitura y preparando voces...</p>
          </div>
        ) : errorMsg || !score ? (
          <div className="p-6 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-center space-y-2">
            <AlertTriangle className="w-10 h-10 text-rose-500 mx-auto" />
            <h2 className="font-bold text-rose-600 dark:text-rose-400">No se pudo abrir la obra</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">{errorMsg}</p>
          </div>
        ) : (
          <>
            {/* Notas del Director (si existen) */}
            {obra.notas_director && (
              <div className="p-3.5 rounded-xl bg-accent/10 border border-accent/25 text-sm">
                <span className="font-semibold text-accent dark:text-accent-dark">Nota del director: </span>
                <span>{obra.notas_director}</span>
              </div>
            )}

            {/* Barra de Selector Dual: Guía Visual vs Partitura + Modo Voz Sola vs Ensamble */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              {/* Vista */}
              <div className="inline-flex p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800">
                <button
                  onClick={() => setViewMode('pianoroll')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                    viewMode === 'pianoroll'
                      ? 'bg-surface-light dark:bg-surface-dark text-accent shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5" /> Guía Visual
                </button>
                <button
                  onClick={() => setViewMode('sheet')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                    viewMode === 'sheet'
                      ? 'bg-surface-light dark:bg-surface-dark text-accent shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Music className="w-3.5 h-3.5" /> Partitura
                </button>
              </div>

              {/* Metodología 2 pasos: Mi Voz Sola vs Ensamble */}
              <div className="inline-flex p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800">
                <button
                  onClick={() => handleChangeStudyMode('individual')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                    studyMode === 'individual'
                      ? 'bg-accent text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <User className="w-3.5 h-3.5" /> Mi Voz Sola
                </button>
                <button
                  onClick={() => handleChangeStudyMode('ensamble')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                    studyMode === 'ensamble'
                      ? 'bg-accent text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" /> Ensamble
                </button>
              </div>
            </div>

            {/* VISOR PRINCIPAL */}
            {viewMode === 'pianoroll' ? (
              <PianoRollView
                parts={score.parts}
                activePartId={activePartId}
                mode={studyMode}
                currentBeat={currentBeat}
                isDark={resolvedTheme === 'dark'}
                pitchTrail={pitchTrail}
                livePitch={livePitch}
              />
            ) : (
              <div className="w-full max-h-[55vh] overflow-y-auto rounded-2xl bg-[#F8F7F4] text-slate-900 p-3 border border-slate-200 shadow-inner">
                <div ref={osmdContainerRef} />
              </div>
            )}

            {/* ENTRENADOR DE AFINACIÓN: ESCUCHA Y REPITE */}
            <div className="p-4 rounded-2xl bg-surface-light dark:bg-surface-dark border-2 border-accent/40 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-accent/15 text-accent flex items-center justify-center shrink-0">
                    {coachPhase === 'listening' ? (
                      <Headphones className="w-5 h-5 animate-pulse" />
                    ) : (
                      <Mic className={`w-5 h-5 ${coachPhase === 'singing' ? 'animate-pulse text-rose-500' : ''}`} />
                    )}
                  </div>
                  <div>
                    <h3 className="text-sm font-bold">
                      {coachPhase === 'listening'
                        ? `Paso 1: Escucha (Compases ${loopStartMeasure}–${loopEndMeasure})`
                        : coachPhase === 'singing'
                        ? countInDisplay
                          ? `Prepárate... ${countInDisplay}`
                          : 'Paso 2: ¡Tu turno! Canta ahora'
                        : 'Entrenador de Afinación'}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {coachPhase === 'idle' || coachPhase === 'result'
                        ? `Escucha los compases ${loopStartMeasure} a ${loopEndMeasure} y luego cántalos para medir tu afinación.`
                        : coachPhase === 'listening'
                        ? 'Pon atención a la melodía guía...'
                        : 'Sigue la línea verde sobre las barras de tu cuerda.'}
                    </p>
                  </div>
                </div>

                {coachPhase === 'listening' || coachPhase === 'singing' ? (
                  <button
                    onClick={() => stopCoach(true)}
                    className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold flex items-center gap-1.5 transition"
                  >
                    <MicOff className="w-4 h-4" /> Detener
                  </button>
                ) : (
                  <button
                    onClick={() => iniciarEscuchaYRepite()}
                    className="px-4 py-2 rounded-xl bg-accent hover:bg-amber-600 text-white text-xs font-bold shadow-sm flex items-center gap-1.5 transition"
                  >
                    <Mic className="w-4 h-4" /> Escucha y Repite
                  </button>
                )}
              </div>

              {/* Opciones del entrenador: Guía con audífonos + Nivel de exigencia */}
              <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  disabled={coachPhase === 'listening' || coachPhase === 'singing'}
                  onClick={() => setGuideWithHeadphones(!guideWithHeadphones)}
                  className={`px-2.5 py-1 rounded-lg border font-semibold flex items-center gap-1.5 transition disabled:opacity-50 ${
                    guideWithHeadphones
                      ? 'border-accent bg-accent/10 text-accent dark:text-accent-dark'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500'
                  }`}
                  title="Deja la voz guía muy bajita mientras cantas (recomendado solo con audífonos)"
                >
                  <Headphones className="w-3.5 h-3.5" />
                  Guía bajita (audífonos): {guideWithHeadphones ? 'ON' : 'OFF'}
                </button>

                <div className="flex items-center gap-1">
                  <span className="text-slate-500 mr-1">Exigencia:</span>
                  {[
                    { label: 'Relajado', val: 55 as const },
                    { label: 'Coral', val: 40 as const },
                    { label: 'Estricto', val: 25 as const },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      disabled={coachPhase === 'listening' || coachPhase === 'singing'}
                      onClick={() => setToleranceCents(opt.val)}
                      className={`px-2 py-1 rounded-md font-semibold transition disabled:opacity-50 ${
                        toleranceCents === opt.val
                          ? 'bg-primary text-white dark:bg-accent'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {micError && (
                <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-500/10 px-3 py-2 rounded-lg">
                  {micError}
                </p>
              )}

              {coachPhase === 'result' && coachResult && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`px-3 py-1.5 rounded-xl text-sm font-extrabold flex items-center gap-1.5 ${
                        coachResult.accuracy >= 80
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : coachResult.accuracy >= 55
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                          : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      <Award className="w-4 h-4" />
                      {coachResult.totalSamples > 0
                        ? `${coachResult.accuracy}% afinado`
                        : 'No detectamos tu voz'}
                    </div>
                    {coachResult.worstMeasure && coachResult.accuracy < 90 && (
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        Reforzar: <strong>Compás {coachResult.worstMeasure}</strong>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => iniciarEscuchaYRepite()}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:border-accent transition"
                    >
                      Repetir
                    </button>
                    {loopEndMeasure < score.totalMeasures && (
                      <button
                        onClick={avanzarSiguienteFragmento}
                        className="px-3 py-1.5 rounded-lg bg-primary text-white dark:bg-accent text-xs font-semibold flex items-center gap-1 transition"
                      >
                        Siguiente <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* CONSOLA DE REPRODUCCIÓN */}
            <div className="p-4 rounded-2xl bg-surface-light dark:bg-surface-dark border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              {/* Barra de progreso deslizable */}
              <div className="space-y-1">
                <input
                  type="range"
                  min={0}
                  max={score.totalBeats || 1}
                  step={0.25}
                  value={currentBeat}
                  onChange={(e) => engineRef.current?.seek(parseFloat(e.target.value))}
                  className="w-full accent-accent cursor-pointer"
                />
                <div className="flex justify-between text-xs text-slate-500">
                  <span>Tiempo {Math.floor(currentBeat)}</span>
                  <span>{Math.round(progressPct)}%</span>
                </div>
              </div>

              {/* Botones centrales */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleRestart}
                    className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-accent transition"
                    title="Volver al inicio"
                  >
                    <RotateCcw className="w-5 h-5" />
                  </button>

                  <button
                    onClick={handleTogglePlay}
                    className="px-6 py-2.5 rounded-xl bg-accent hover:bg-amber-600 text-white font-semibold shadow-md flex items-center gap-2 transition"
                  >
                    {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                    {isPlaying ? 'Pausar' : 'Ensayar'}
                  </button>

                  <button
                    onClick={handleDiapason}
                    className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-accent text-xs font-semibold flex items-center gap-1.5 transition"
                    title="Escuchar nota de entrada de mi voz"
                  >
                    <Radio className="w-4 h-4 text-accent" />
                    Nota guía
                  </button>
                </div>

                {/* Selector de velocidad sin cambiar afinación */}
                <div className="flex items-center gap-1.5">
                  {[0.7, 0.85, 1.0].map((spd) => (
                    <button
                      key={spd}
                      onClick={() => handleSpeedChange(spd)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition ${
                        speed === spd
                          ? 'bg-primary text-white dark:bg-accent'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>

                  {/* Conteo Previo y Bucle A-B por compás */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                {/* Toggle Conteo Previo */}
                <button
                  onClick={() => setCountInEnabled(!countInEnabled)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition ${
                    countInEnabled
                      ? 'border-accent bg-accent/10 text-accent dark:text-accent-dark'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500'
                  }`}
                >
                  <Timer className="w-3.5 h-3.5" />
                  Conteo 4t {countInDisplay ? `(${countInDisplay})` : countInEnabled ? 'ON' : 'OFF'}
                </button>

                {/* Controles de Bucle A-B */}
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    onClick={() => {
                      const next = !loopEnabled;
                      setLoopEnabled(next);
                      if (next && score.measureBounds[loopStartMeasure - 1]) {
                        engineRef.current?.seek(score.measureBounds[loopStartMeasure - 1].startBeat);
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition ${
                      loopEnabled
                        ? 'border-accent bg-accent text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Repeat className="w-3.5 h-3.5" />
                    Bucle A–B
                  </button>

                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-slate-500">Compás</span>
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, score.totalMeasures)}
                      value={loopStartMeasure}
                      onChange={(e) => {
                        const val = Math.max(1, Math.min(score.totalMeasures, Number(e.target.value) || 1));
                        setLoopStartMeasure(val);
                        if (val > loopEndMeasure) setLoopEndMeasure(val);
                      }}
                      className="w-14 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-center font-semibold"
                    />
                    <span className="text-slate-500">a</span>
                    <input
                      type="number"
                      min={loopStartMeasure}
                      max={Math.max(1, score.totalMeasures)}
                      value={loopEndMeasure}
                      onChange={(e) => {
                        const val = Math.max(loopStartMeasure, Math.min(score.totalMeasures, Number(e.target.value) || loopStartMeasure));
                        setLoopEndMeasure(val);
                      }}
                      className="w-14 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-center font-semibold"
                    />
                  </div>
                </div>
              </div>

              </div>
            </div>

            {/* MEZCLADOR DE CUERDAS (SATB) */}
            <div className="p-4 rounded-2xl bg-surface-light dark:bg-surface-dark border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <h3 className="text-sm font-bold">Cuerdas de la obra</h3>
              <div className="space-y-2.5">
                {score.parts.map((part) => {
                  const vol = volumes[part.id] ?? 0;
                  const isSelected = part.id === activePartId;

                  return (
                    <div
                      key={part.id}
                      className={`p-2.5 rounded-xl border transition flex items-center gap-3 ${
                        isSelected
                          ? 'border-accent bg-accent/5'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <button
                        onClick={() => handleSelectActivePart(part.id)}
                        className="px-2.5 py-1 rounded-lg text-xs font-bold text-white shrink-0"
                        style={{ backgroundColor: part.colorHex }}
                        title="Seleccionar como mi voz principal"
                      >
                        {part.name}
                      </button>

                      <button
                        onClick={() => handlePartVolume(part.id, vol > 0 ? 0 : 0.8)}
                        className="p-1 text-slate-500 hover:text-accent"
                        aria-label="Silenciar o activar cuerda"
                      >
                        {vol > 0 ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
                      </button>

                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={vol}
                        onChange={(e) => handlePartVolume(part.id, parseFloat(e.target.value))}
                        className="flex-1 accent-accent cursor-pointer"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
};