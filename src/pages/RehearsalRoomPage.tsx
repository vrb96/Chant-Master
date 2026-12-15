import React, { useEffect, useRef, useState } from 'react';
import { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { supabase } from '../lib/supabase';
import { useTheme } from '../context/ThemeContext';
import { extractXmlFromBlob, parseMusicXML, type ParsedScore } from '../lib/musicxmlParser';
import { ChoirAudioEngine } from '../lib/audioEngine';
import { VocalPitchDetector } from '../lib/pitchDetector';
import {
  getCachedScore,
  saveCachedScore,
  saveOrQueueSession,
} from '../lib/offlineStorage';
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
  SkipBack,
  SkipForward,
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
  ArrowRight,
  Sparkles,
  WifiOff,
  HardDriveDownload,
} from 'lucide-react';

interface RehearsalRoomPageProps {
  membresia: MembresiaCoro;
  obra: Obra;
  onBack: () => void;
}

type CoachPhase = 'idle' | 'listening' | 'singing' | 'result';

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

  // Estado offline / caché local
  const [loadedFromCache, setLoadedFromCache] = useState(false);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);

  // Conteo previo y Bucle A-B
  const [countInEnabled, setCountInEnabled] = useState(true);
  const [countInDisplay, setCountInDisplay] = useState<number | null>(null);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [loopStartMeasure, setLoopStartMeasure] = useState(1);
  const [loopEndMeasure, setLoopEndMeasure] = useState(4);

  // Entrenador de Afinación ("Escucha y Repite")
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

  // Referencias
  const engineRef = useRef<ChoirAudioEngine | null>(null);
  const osmdContainerRef = useRef<HTMLDivElement | null>(null);
  const osmdInstanceRef = useRef<OpenSheetMusicDisplay | null>(null);
  const osmdReadyRef = useRef<boolean>(false);
  const osmdCursorBeatsRef = useRef<number[]>([]);
  const osmdCursorIndexRef = useRef<number>(0);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const playStartTimeRef = useRef<number | null>(null);
  const pitchDetectorRef = useRef<VocalPitchDetector | null>(null);
  const pitchTimerRef = useRef<number | null>(null);
  const currentBeatRef = useRef<number>(0);
  const coachStatsRef = useRef<{ ok: number; total: number; measureErrors: Map<number, number> }>({
    ok: 0,
    total: 0,
    measureErrors: new Map(),
  });

  // Escuchar cambios de conexión en vivo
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

  // 1. Cargar MusicXML (primero desde caché local si coincide versión, sino desde Supabase)
  useEffect(() => {
    let cancelled = false;
    const engine = new ChoirAudioEngine();
    engineRef.current = engine;

    const loadObra = async () => {
      try {
        setLoading(true);
        setErrorMsg(null);

        let xmlString: string | null = null;
        const cached = await getCachedScore(obra.id);

        if (cached && cached.version === obra.version) {
          xmlString = cached.xmlString;
          setLoadedFromCache(true);
        } else {
          try {
            const { data: blob, error } = await supabase.storage
              .from('repertorio')
              .download(obra.ruta_musicxml);

            if (error || !blob) {
              throw new Error(error?.message || 'No se pudo descargar la partitura.');
            }

            xmlString = await extractXmlFromBlob(blob, obra.ruta_musicxml);
            await saveCachedScore({
              obraId: obra.id,
              version: obra.version,
              xmlString,
              cachedAt: Date.now(),
            });
            setLoadedFromCache(false);
          } catch (downloadErr) {
            // Si estamos sin señal pero había una versión anterior en caché, usarla
            if (cached) {
              xmlString = cached.xmlString;
              setLoadedFromCache(true);
            } else {
              throw downloadErr;
            }
          }
        }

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

        const matched =
          parsed.parts.find((p) => p.cuerdaCodigo === membresia.cuerda.codigo) || parsed.parts[0];
        const initialPartId = matched?.id || '';
        setActivePartId(initialPartId);

        const initVols: Record<string, number> = {};
        parsed.parts.forEach((p) => {
          const vol = p.id === initialPartId ? 1.0 : 0.0;
          initVols[p.id] = vol;
          engine.setPartVolume(p.id, vol);
        });
        setVolumes(initVols);

        if (navigator.onLine) {
          const { data: prog } = await supabase
            .from('progreso_usuario_obra')
            .select('linea_aprendida')
            .eq('miembro_id', membresia.id)
            .eq('obra_id', obra.id)
            .maybeSingle();

          if (prog && !cancelled) setAprendida(prog.linea_aprendida);
        }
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
      if (pitchTimerRef.current !== null) clearInterval(pitchTimerRef.current);
      pitchDetectorRef.current?.stop();
      engine.dispose();
      wakeLockRef.current?.release().catch(() => {});
    };
  }, [obra.id, obra.ruta_musicxml, obra.version, membresia.id, membresia.cuerda.codigo]);

  // Sincronizar el cursor de OSMD usando el mapa exacto de pasos
  const syncOsmdCursorToBeat = (targetBeat: number) => {
    const osmd = osmdInstanceRef.current;
    const beats = osmdCursorBeatsRef.current;
    if (!osmd || !osmdReadyRef.current || !osmd.cursor || beats.length === 0) return;

    try {
      let desiredIndex = 0;
      for (let i = 0; i < beats.length; i++) {
        if (beats[i] <= targetBeat + 0.03) {
          desiredIndex = i;
        } else {
          break;
        }
      }

      if (desiredIndex === osmdCursorIndexRef.current) return;

      const cursor = osmd.cursor;
      let currentIdx = osmdCursorIndexRef.current;

      if (desiredIndex < currentIdx) {
        cursor.reset();
        currentIdx = 0;
      }

      while (currentIdx < desiredIndex && !cursor.iterator.EndReached) {
        cursor.iterator.moveToNext();
        currentIdx++;
      }

      cursor.update();
      osmdCursorIndexRef.current = currentIdx;
    } catch {
      // Ignorar si OSMD está re-renderizando
    }
  };

  // 2. Renderizar partitura OSMD y mapear posiciones del cursor
  useEffect(() => {
    if (viewMode !== 'sheet' || !score || !osmdContainerRef.current) return;
    let cancelled = false;
    osmdReadyRef.current = false;
    osmdCursorBeatsRef.current = [];
    osmdCursorIndexRef.current = 0;

    const renderSheet = async () => {
      try {
        const container = osmdContainerRef.current!;
        container.innerHTML = '';

        const osmd = new OpenSheetMusicDisplay(container, {
          autoResize: true,
          drawTitle: false,
          drawComposer: false,
          followCursor: true,
          cursorsOptions: [
            {
              type: 0,
              color: '#F59E0B',
              alpha: 0.45,
              follow: true,
            },
          ],
        });

        osmdInstanceRef.current = osmd;
        await osmd.load(score.xmlString);
        if (cancelled) return;

        osmd.render();
        osmd.cursor.reset();

        const beats: number[] = [];
        const iter = osmd.cursor.iterator;
        while (!iter.EndReached && beats.length < 5000) {
          beats.push(iter.currentTimeStamp ? iter.currentTimeStamp.RealValue * 4 : 0);
          iter.moveToNext();
        }
        osmdCursorBeatsRef.current = beats;

        osmd.cursor.reset();
        osmd.cursor.show();
        osmdCursorIndexRef.current = 0;
        osmdReadyRef.current = true;

        syncOsmdCursorToBeat(currentBeatRef.current);
      } catch (e) {
        console.error('Error renderizando partitura:', e);
      }
    };

    renderSheet();

    return () => {
      cancelled = true;
      osmdReadyRef.current = false;
      osmdInstanceRef.current = null;
    };
  }, [viewMode, score]);

  // 2b. Sincronizar cursor de OSMD en vivo
  useEffect(() => {
    if (viewMode !== 'sheet' || !osmdReadyRef.current) return;
    syncOsmdCursorToBeat(currentBeat);
  }, [currentBeat, viewMode]);

  // 3. Screen Wake Lock
  useEffect(() => {
    const toggleWakeLock = async () => {
      if (isPlaying && 'wakeLock' in navigator) {
        try {
          wakeLockRef.current = await navigator.wakeLock.request('screen');
        } catch {
          // Navegador sin permiso
        }
      } else if (!isPlaying && wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
    toggleWakeLock();
  }, [isPlaying]);

  // 4. Sincronizar Bucle A-B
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

  // 5. Registro de sesiones (con cola offline automática si se corta la señal)
  const registrarTiempoEnsayo = async () => {
    if (!playStartTimeRef.current) return;
    const segundos = Math.round((Date.now() - playStartTimeRef.current) / 1000);
    playStartTimeRef.current = null;

    if (segundos < 3) return;

    await saveOrQueueSession({
      miembroId: membresia.id,
      obraId: obra.id,
      modo: studyMode,
      segundosActivos: segundos,
      compasInicio: loopEnabled ? loopStartMeasure : null,
      compasFin: loopEnabled ? loopEndMeasure : null,
    });
  };

  const registrarSesionAfinacion = async (
    accuracy: number,
    startMeasure: number,
    endMeasure: number,
    segundos: number
  ) => {
    await saveOrQueueSession({
      miembroId: membresia.id,
      obraId: obra.id,
      modo: studyMode,
      segundosActivos: Math.max(1, Math.round(segundos)),
      compasInicio: startMeasure,
      compasFin: endMeasure,
      precisionAfinacion: accuracy,
    });
  };

  // Controles de reproducción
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
    if (!navigator.onLine) return;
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

  // Entrenador Vocal: Escucha y Repite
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

  // Compás actual y navegación -1 / +1 compás
  const currentMeasure =
    score?.measureBounds.find(
      (b) => currentBeat >= b.startBeat - 0.01 && currentBeat < b.endBeat
    )?.measure ?? (score && currentBeat >= score.totalBeats - 0.1 ? score.totalMeasures : 1);

  const handleStepMeasure = (delta: number) => {
    if (!score || !engineRef.current) return;
    const targetMeasure = Math.max(1, Math.min(score.totalMeasures, currentMeasure + delta));
    const bound = score.measureBounds[targetMeasure - 1];
    if (bound) {
      engineRef.current.seek(bound.startBeat);
    }
  };

  const progressPct = score && score.totalBeats > 0 ? (currentBeat / score.totalBeats) * 100 : 0;
  const isCoachActive = coachPhase === 'listening' || coachPhase === 'singing';

  return (
    <div className="min-h-screen bg-canvas-light dark:bg-canvas-dark text-slate-900 dark:text-slate-100 pb-12">
      {/* Header moderno translúcido */}
      <header className="sticky top-0 z-30 bg-surface-light/80 dark:bg-surface-dark/80 backdrop-blur-md border-b border-slate-200/80 dark:border-white/10">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => {
                if (isCoachActive) stopCoach(false);
                else if (isPlaying) {
                  engineRef.current?.pause();
                  registrarTiempoEnsayo();
                }
                onBack();
              }}
              className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 transition shrink-0"
              aria-label="Volver al repertorio"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-bold text-sm sm:text-base tracking-tight truncate">
                {obra.titulo}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate flex items-center gap-1.5">
                <span className="truncate">{obra.compositor || 'Sala de Ensayo'}</span>
                {isOffline ? (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-bold shrink-0">
                    <WifiOff className="w-3 h-3" /> Offline
                  </span>
                ) : loadedFromCache ? (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold shrink-0">
                    <HardDriveDownload className="w-3 h-3" /> En dispositivo
                  </span>
                ) : null}
              </p>
            </div>
          </div>

          <button
            onClick={handleToggleAprendida}
            className={`px-3.5 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 transition shrink-0 ${
              aprendida
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 ring-1 ring-emerald-500/30'
                : 'bg-slate-100 dark:bg-white/5 hover:bg-slate-200/70 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span className="hidden sm:inline">{aprendida ? 'Línea aprendida' : 'Marcar lista'}</span>
            <span className="sm:hidden">{aprendida ? 'Lista' : 'Marcar'}</span>
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 pt-5 space-y-5">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-28 gap-3">
            <Loader2 className="w-9 h-9 animate-spin text-accent" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Preparando partitura y voces...
            </p>
          </div>
        ) : errorMsg || !score ? (
          <div className="p-6 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-center space-y-2">
            <AlertTriangle className="w-10 h-10 text-rose-500 mx-auto" />
            <h2 className="font-bold text-rose-600 dark:text-rose-400">No se pudo abrir la obra</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">{errorMsg}</p>
          </div>
        ) : (
          <>
            {/* Nota del Director */}
            {obra.notas_director && (
              <div className="px-4 py-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-start gap-2.5 text-sm">
                <Sparkles className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-amber-700 dark:text-amber-400">
                    Nota del director:{' '}
                  </span>
                  <span className="text-slate-700 dark:text-slate-200">{obra.notas_director}</span>
                </div>
              </div>
            )}

            {/* Barra de selectores segmentados */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {/* Vista */}
              <div className="inline-flex p-1 rounded-xl bg-slate-200/70 dark:bg-white/5 border border-slate-200/60 dark:border-white/5">
                <button
                  onClick={() => setViewMode('pianoroll')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                    viewMode === 'pianoroll'
                      ? 'bg-surface-light dark:bg-surface-dark text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5 text-accent" /> Guía Visual
                </button>
                <button
                  onClick={() => setViewMode('sheet')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                    viewMode === 'sheet'
                      ? 'bg-surface-light dark:bg-surface-dark text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <Music className="w-3.5 h-3.5 text-accent" /> Partitura
                </button>
              </div>

              {/* Modo de estudio */}
              <div className="inline-flex p-1 rounded-xl bg-slate-200/70 dark:bg-white/5 border border-slate-200/60 dark:border-white/5">
                <button
                  onClick={() => handleChangeStudyMode('individual')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                    studyMode === 'individual'
                      ? 'bg-accent text-slate-950 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <User className="w-3.5 h-3.5" /> Mi Voz Sola
                </button>
                <button
                  onClick={() => handleChangeStudyMode('ensamble')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                    studyMode === 'ensamble'
                      ? 'bg-accent text-slate-950 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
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
              <div className="w-full max-h-[55vh] overflow-y-auto rounded-2xl bg-white text-slate-900 p-4 border border-slate-200/80 shadow-sm">
                <div ref={osmdContainerRef} />
              </div>
            )}

            {/* ENTRENADOR DE AFINACIÓN: ESCUCHA Y REPITE */}
            <section className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-amber-500/[0.07] via-surface-light to-surface-light dark:from-amber-500/[0.09] dark:via-surface-dark dark:to-surface-dark border border-amber-500/25 shadow-sm space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition ${
                      coachPhase === 'singing'
                        ? 'bg-rose-500/15 text-rose-500 ring-1 ring-rose-500/30'
                        : 'bg-accent/15 text-accent ring-1 ring-accent/25'
                    }`}
                  >
                    {coachPhase === 'listening' ? (
                      <Headphones className="w-5 h-5 animate-pulse" />
                    ) : (
                      <Mic className={`w-5 h-5 ${coachPhase === 'singing' ? 'animate-pulse' : ''}`} />
                    )}
                  </div>
                  <div>
                    <h3 className="text-sm font-bold tracking-tight">
                      {coachPhase === 'listening'
                        ? `Paso 1: Escucha · Compases ${loopStartMeasure}–${loopEndMeasure}`
                        : coachPhase === 'singing'
                        ? countInDisplay
                          ? `Prepárate... ${countInDisplay}`
                          : 'Paso 2: ¡Tu turno! Canta ahora'
                        : 'Entrenador de Afinación'}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {coachPhase === 'idle' || coachPhase === 'result'
                        ? `Escucha los compases ${loopStartMeasure} a ${loopEndMeasure} y cántalos para medir tu afinación.`
                        : coachPhase === 'listening'
                        ? 'Pon atención a la línea melódica...'
                        : 'Mantén el trazo verde sobre las barras de tu cuerda.'}
                    </p>
                  </div>
                </div>

                {isCoachActive ? (
                  <button
                    onClick={() => stopCoach(true)}
                    className="px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold shadow-sm flex items-center gap-1.5 transition"
                  >
                    <MicOff className="w-4 h-4" /> Detener
                  </button>
                ) : (
                  <button
                    onClick={() => iniciarEscuchaYRepite()}
                    className="px-4 py-2.5 rounded-xl bg-accent hover:bg-amber-400 text-slate-950 text-xs font-bold shadow-md shadow-amber-500/20 flex items-center gap-1.5 transition"
                  >
                    <Mic className="w-4 h-4" /> Escucha y Repite
                  </button>
                )}
              </div>

              {/* Opciones del entrenador */}
              <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                <button
                  type="button"
                  disabled={isCoachActive}
                  onClick={() => setGuideWithHeadphones(!guideWithHeadphones)}
                  className={`px-3 py-1.5 rounded-lg border font-semibold flex items-center gap-1.5 transition disabled:opacity-50 ${
                    guideWithHeadphones
                      ? 'border-accent/40 bg-accent/10 text-amber-700 dark:text-amber-300'
                      : 'border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                  title="Deja la voz guía muy bajita mientras cantas (recomendado solo con audífonos)"
                >
                  <Headphones className="w-3.5 h-3.5" />
                  Guía audífonos:{' '}
                  <span className="font-mono">{guideWithHeadphones ? 'ON' : 'OFF'}</span>
                </button>

                <div className="flex items-center gap-1.5">
                  <span className="text-slate-500 dark:text-slate-400">Exigencia:</span>
                  <div className="inline-flex p-0.5 rounded-lg bg-slate-200/70 dark:bg-white/5">
                    {[
                      { label: 'Relajado', val: 55 as const },
                      { label: 'Coral', val: 40 as const },
                      { label: 'Estricto', val: 25 as const },
                    ].map((opt) => (
                      <button
                        key={opt.val}
                        type="button"
                        disabled={isCoachActive}
                        onClick={() => setToleranceCents(opt.val)}
                        className={`px-2.5 py-1 rounded-md font-semibold transition disabled:opacity-50 ${
                          toleranceCents === opt.val
                            ? 'bg-surface-light dark:bg-surface-dark text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {micError && (
                <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-500/10 px-3 py-2 rounded-xl border border-rose-500/20">
                  {micError}
                </p>
              )}

              {coachPhase === 'result' && coachResult && (
                <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 flex-wrap">
                    <div
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold font-mono flex items-center gap-1.5 ${
                        coachResult.accuracy >= 80
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 ring-1 ring-emerald-500/30'
                          : coachResult.accuracy >= 55
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/30'
                          : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 ring-1 ring-rose-500/30'
                      }`}
                    >
                      <Award className="w-4 h-4" />
                      {coachResult.totalSamples > 0
                        ? `${coachResult.accuracy}% AFINADO`
                        : 'SIN VOZ DETECTADA'}
                    </div>
                    {coachResult.worstMeasure && coachResult.accuracy < 90 && (
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        Reforzar:{' '}
                        <strong className="font-mono text-slate-800 dark:text-slate-200">
                          Compás {coachResult.worstMeasure}
                        </strong>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => iniciarEscuchaYRepite()}
                      className="px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold hover:border-accent transition"
                    >
                      Repetir
                    </button>
                    {loopEndMeasure < score.totalMeasures && (
                      <button
                        onClick={avanzarSiguienteFragmento}
                        className="px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold flex items-center gap-1 transition hover:opacity-90"
                      >
                        Siguiente <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* CONSOLA DE REPRODUCCIÓN */}
            <section className="p-4 sm:p-5 rounded-2xl bg-surface-light dark:bg-surface-dark border border-slate-200/80 dark:border-white/10 shadow-sm space-y-4">
              {/* Progreso */}
              <div className="space-y-1.5">
                <input
                  type="range"
                  min={0}
                  max={score.totalBeats || 1}
                  step={0.25}
                  value={currentBeat}
                  onChange={(e) => engineRef.current?.seek(parseFloat(e.target.value))}
                  className="w-full"
                />
                <div className="flex justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <span>
                    COMPÁS {currentMeasure} / {score.totalMeasures}
                  </span>
                  <span>{Math.round(progressPct)}%</span>
                </div>
              </div>

              {/* Transporte y velocidad */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleRestart}
                    disabled={isCoachActive}
                    className="p-2.5 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-slate-200/70 dark:hover:bg-white/10 transition disabled:opacity-40"
                    title="Volver al inicio"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => handleStepMeasure(-1)}
                    disabled={isCoachActive}
                    className="p-2.5 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-slate-200/70 dark:hover:bg-white/10 transition disabled:opacity-40"
                    title="Compás anterior"
                  >
                    <SkipBack className="w-4 h-4" />
                  </button>

                  <button
                    onClick={handleTogglePlay}
                    disabled={isCoachActive}
                    className="px-6 py-2.5 rounded-full bg-slate-900 dark:bg-white hover:opacity-90 text-white dark:text-slate-950 text-sm font-bold shadow-md flex items-center gap-2 transition disabled:opacity-40"
                  >
                    {isPlaying && !isCoachActive ? (
                      <Pause className="w-4 h-4" />
                    ) : (
                      <Play className="w-4 h-4 fill-current" />
                    )}
                    {isPlaying && !isCoachActive ? 'Pausar' : 'Ensayar'}
                  </button>

                  <button
                    onClick={() => handleStepMeasure(1)}
                    disabled={isCoachActive}
                    className="p-2.5 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-slate-200/70 dark:hover:bg-white/10 transition disabled:opacity-40"
                    title="Siguiente compás"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>

                  <button
                    onClick={handleDiapason}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-slate-200/70 dark:hover:bg-white/10 text-xs font-semibold flex items-center gap-1.5 transition"
                    title="Escuchar nota de entrada de mi voz"
                  >
                    <Radio className="w-4 h-4 text-accent" />
                    Nota guía
                  </button>
                </div>

                {/* Velocidad */}
                <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-white/5">
                  {[0.7, 0.85, 1.0].map((spd) => (
                    <button
                      key={spd}
                      onClick={() => handleSpeedChange(spd)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold transition ${
                        speed === spd
                          ? 'bg-surface-light dark:bg-surface-dark text-accent shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>

              {/* Conteo Previo + Bucle A-B */}
              <div className="pt-3.5 border-t border-slate-200/70 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                <button
                  onClick={() => setCountInEnabled(!countInEnabled)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition ${
                    countInEnabled
                      ? 'border-accent/40 bg-accent/10 text-amber-700 dark:text-amber-300'
                      : 'border-slate-200 dark:border-white/10 text-slate-500'
                  }`}
                >
                  <Timer className="w-3.5 h-3.5" />
                  Conteo 4t{' '}
                  <span className="font-mono">
                    {countInDisplay ? `(${countInDisplay})` : countInEnabled ? 'ON' : 'OFF'}
                  </span>
                </button>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    onClick={() => {
                      const next = !loopEnabled;
                      setLoopEnabled(next);
                      if (next && score.measureBounds[loopStartMeasure - 1]) {
                        engineRef.current?.seek(score.measureBounds[loopStartMeasure - 1].startBeat);
                      }
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition ${
                      loopEnabled
                        ? 'border-accent bg-accent text-slate-950'
                        : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:border-accent/50'
                    }`}
                  >
                    <Repeat className="w-3.5 h-3.5" />
                    Bucle A–B
                  </button>

                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">Compás</span>
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, score.totalMeasures)}
                      value={loopStartMeasure}
                      onChange={(e) => {
                        const val = Math.max(
                          1,
                          Math.min(score.totalMeasures, Number(e.target.value) || 1)
                        );
                        setLoopStartMeasure(val);
                        if (val > loopEndMeasure) setLoopEndMeasure(val);
                      }}
                      className="w-14 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-center font-mono font-semibold focus:outline-none focus:border-accent"
                    />
                    <span className="text-slate-500 dark:text-slate-400">a</span>
                    <input
                      type="number"
                      min={loopStartMeasure}
                      max={Math.max(1, score.totalMeasures)}
                      value={loopEndMeasure}
                      onChange={(e) => {
                        const val = Math.max(
                          loopStartMeasure,
                          Math.min(score.totalMeasures, Number(e.target.value) || loopStartMeasure)
                        );
                        setLoopEndMeasure(val);
                      }}
                      className="w-14 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-center font-mono font-semibold focus:outline-none focus:border-accent"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* MEZCLADOR DE CUERDAS (SATB) */}
            <section className="p-4 sm:p-5 rounded-2xl bg-surface-light dark:bg-surface-dark border border-slate-200/80 dark:border-white/10 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Mezclador de cuerdas
                </h3>
                <span className="text-[11px] text-slate-400">Toca una voz para fijarla</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {score.parts.map((part) => {
                  const vol = volumes[part.id] ?? 0;
                  const isSelected = part.id === activePartId;

                  return (
                    <div
                      key={part.id}
                      className={`p-3 rounded-xl border transition flex items-center gap-3 ${
                        isSelected
                          ? 'border-accent/50 bg-amber-500/[0.06] dark:bg-amber-500/[0.08]'
                          : 'border-slate-200/70 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02]'
                      }`}
                    >
                      <button
                        onClick={() => handleSelectActivePart(part.id)}
                        className="flex items-center gap-2 shrink-0 text-left group"
                        title="Seleccionar como mi voz principal"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: part.colorHex }}
                        />
                        <span className="text-xs font-bold max-w-[92px] truncate group-hover:text-accent transition">
                          {part.name}
                        </span>
                      </button>

                      <button
                        onClick={() => handlePartVolume(part.id, vol > 0 ? 0 : 0.8)}
                        className="p-1 text-slate-400 hover:text-accent transition shrink-0"
                        aria-label="Silenciar o activar cuerda"
                      >
                        {vol > 0 ? (
                          <Volume2 className="w-4 h-4" />
                        ) : (
                          <VolumeX className="w-4 h-4 opacity-50" />
                        )}
                      </button>

                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={vol}
                        onChange={(e) => handlePartVolume(part.id, parseFloat(e.target.value))}
                        className="flex-1 min-w-0"
                      />
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
};