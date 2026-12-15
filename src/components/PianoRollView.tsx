import React, { useEffect, useRef } from 'react';
import type { ParsedPart } from '../lib/musicxmlParser';

interface PianoRollViewProps {
  parts: ParsedPart[];
  activePartId: string;
  mode: 'individual' | 'ensamble';
  currentBeat: number;
  isDark: boolean;
}

const NOTE_NAMES = ['Do', 'Do#', 'Re', 'Mib', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'Sib', 'Si'];
const ACCIDENTAL_STEPS = new Set([1, 3, 6, 8, 10]);

function midiToLabel(midi: number): string {
  const step = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  return `${NOTE_NAMES[step]}${octave}`;
}

export const PianoRollView: React.FC<PianoRollViewProps> = ({
  parts,
  activePartId,
  mode,
  currentBeat,
  isDark,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    const gutterWidth = 64; // Ancho de la columna izquierda de notas
    const contentWidth = width - gutterWidth;

    // 1. Fondo general
    ctx.fillStyle = isDark ? '#121418' : '#F8F7F4';
    ctx.fillRect(0, 0, width, height);

    // 2. Calcular rango vertical (MIDI min/max) de las voces visibles
    const visibleParts = mode === 'individual' ? parts.filter((p) => p.id === activePartId) : parts;
    let minMidi = 127;
    let maxMidi = 0;

    for (const part of visibleParts) {
      for (const n of part.notes) {
        if (n.midi < minMidi) minMidi = n.midi;
        if (n.midi > maxMidi) maxMidi = n.midi;
      }
    }
    if (minMidi > maxMidi) {
      minMidi = 55;
      maxMidi = 75;
    } else {
      minMidi -= 2;
      maxMidi += 2;
    }

    const totalSemitones = Math.max(12, maxMidi - minMidi + 1);
    const padY = 12;
    const rowHeight = (height - padY * 2) / totalSemitones;
    const noteHeight = Math.max(10, Math.min(26, rowHeight * 0.85));
    const pixelsPerBeat = 95;
    const playheadX = gutterWidth + contentWidth * 0.22;

    const midiToCenterY = (midi: number) => {
      const idxFromTop = maxMidi - midi;
      return padY + idxFromTop * rowHeight + rowHeight / 2;
    };

    // Detectar qué nota(s) de la voz principal están sonando en este instante
    const primaryPart = parts.find((p) => p.id === activePartId);
    const activeMidis = new Set<number>();
    let activeNoteInfo: { midi: number; lyric?: string } | null = null;

    if (primaryPart) {
      for (const n of primaryPart.notes) {
        if (currentBeat >= n.startBeat && currentBeat <= n.startBeat + n.durationBeats) {
          activeMidis.add(n.midi);
          activeNoteInfo = { midi: n.midi, lyric: n.lyric };
        }
      }
    }

    // 3. Zona desplazable (recortada a la derecha de la columna de notas)
    ctx.save();
    ctx.beginPath();
    ctx.rect(gutterWidth, 0, contentWidth, height);
    ctx.clip();

    // Carriles horizontales por semitono
    for (let m = minMidi; m <= maxMidi; m++) {
      const step = ((m % 12) + 12) % 12;
      const yTop = midiToCenterY(m) - rowHeight / 2;
      const isAccidental = ACCIDENTAL_STEPS.has(step);
      const isActiveRow = activeMidis.has(m);

      if (isActiveRow && primaryPart) {
        ctx.fillStyle = isDark ? 'rgba(245, 158, 11, 0.14)' : 'rgba(217, 119, 6, 0.12)';
        ctx.fillRect(gutterWidth, yTop, contentWidth, rowHeight);
      } else if (isAccidental) {
        ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.025)' : 'rgba(15, 23, 42, 0.035)';
        ctx.fillRect(gutterWidth, yTop, contentWidth, rowHeight);
      }

      // Línea divisoria sutil en cada Do (octava)
      if (step === 0) {
        ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(gutterWidth, yTop + rowHeight);
        ctx.lineTo(width, yTop + rowHeight);
        ctx.stroke();
      }
    }

    // Rejilla vertical de tiempos (beats)
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.07)';
    ctx.lineWidth = 1;
    const startGridBeat = Math.max(0, Math.floor(currentBeat - (playheadX - gutterWidth) / pixelsPerBeat));
    const endGridBeat = Math.ceil(currentBeat + (width - playheadX) / pixelsPerBeat);

    for (let b = startGridBeat; b <= endGridBeat; b++) {
      const x = playheadX + (b - currentBeat) * pixelsPerBeat;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    // Dibujar barras de notas (acompañamiento primero, voz principal encima)
    const orderedParts = [...visibleParts].sort((a, b) =>
      a.id === activePartId ? 1 : b.id === activePartId ? -1 : 0
    );

    for (const part of orderedParts) {
      const isPrimary = part.id === activePartId;

      for (const note of part.notes) {
        const x = playheadX + (note.startBeat - currentBeat) * pixelsPerBeat;
        const w = Math.max(10, note.durationBeats * pixelsPerBeat - 3);

        if (x + w < gutterWidth - 10 || x > width + 20) continue;

        const y = midiToCenterY(note.midi) - noteHeight / 2;
        const isCurrent = currentBeat >= note.startBeat && currentBeat <= note.startBeat + note.durationBeats;

        ctx.save();
        ctx.globalAlpha = isPrimary ? (isCurrent ? 1 : 0.9) : 0.3;
        ctx.fillStyle = part.colorHex;

        ctx.beginPath();
        ctx.roundRect(x, y, w, noteHeight, 6);
        ctx.fill();

        if (isPrimary && isCurrent) {
          ctx.strokeStyle = '#F59E0B';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }

        if (isPrimary && note.lyric) {
          ctx.globalAlpha = 1;
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '600 12px system-ui, sans-serif';
          ctx.textBaseline = 'middle';
          ctx.fillText(note.lyric, x + 6, y + noteHeight / 2, Math.max(20, w - 10));
        }
        ctx.restore();
      }
    }

    // Línea de lectura vertical (Ámbar Dorado)
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(playheadX, 0);
    ctx.lineTo(playheadX, height);
    ctx.stroke();

    ctx.restore();

    // 4. COLUMNA IZQUIERDA DE NOTAS (Eje de altura fijo)
    ctx.fillStyle = isDark ? '#1A1E26' : '#EFECE6';
    ctx.fillRect(0, 0, gutterWidth, height);

    // Borde derecho de la columna
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(gutterWidth, 0);
    ctx.lineTo(gutterWidth, height);
    ctx.stroke();

    const showAllLabels = rowHeight >= 13;

    for (let m = minMidi; m <= maxMidi; m++) {
      const step = ((m % 12) + 12) % 12;
      const isAccidental = ACCIDENTAL_STEPS.has(step);
      const isActive = activeMidis.has(m);
      const centerY = midiToCenterY(m);
      const yTop = centerY - rowHeight / 2;

      // Fondo de cada tecla
      if (isActive) {
        const pillH = Math.max(rowHeight, 18);
        ctx.fillStyle = primaryPart?.colorHex || '#D97706';
        ctx.beginPath();
        ctx.roundRect(3, centerY - pillH / 2, gutterWidth - 6, pillH, 5);
        ctx.fill();
      } else if (isAccidental) {
        ctx.fillStyle = isDark ? '#111318' : '#D8D3C8';
        ctx.fillRect(0, yTop, gutterWidth - 10, rowHeight);
      }

      // Etiqueta de texto (siempre visible si está activa, o si cabe en el espacio)
      if (isActive || showAllLabels || !isAccidental) {
        ctx.fillStyle = isActive
          ? '#FFFFFF'
          : isAccidental
          ? isDark
            ? '#94A3B8'
            : '#475569'
          : isDark
          ? '#E2E8F0'
          : '#1E293B';

        const fontSize = isActive ? 11 : Math.max(9, Math.min(11, rowHeight - 2));
        ctx.font = `${isActive ? '700' : '500'} ${fontSize}px system-ui, sans-serif`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(midiToLabel(m), gutterWidth - 8, centerY);
      }
    }

    // 5. Indicador flotante de nota actual en la esquina superior derecha del visor
    if (activeNoteInfo && primaryPart) {
      const badgeText = activeNoteInfo.lyric
        ? `${midiToLabel(activeNoteInfo.midi)} · "${activeNoteInfo.lyric}"`
        : midiToLabel(activeNoteInfo.midi);

      ctx.font = '700 13px system-ui, sans-serif';
      const textW = ctx.measureText(badgeText).width;
      const boxW = textW + 24;
      const boxH = 28;
      const boxX = width - boxW - 12;
      const boxY = 10;

      ctx.fillStyle = primaryPart.colorHex;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 8);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, boxX + boxW / 2, boxY + boxH / 2);
    }
  }, [parts, activePartId, mode, currentBeat, isDark]);

  return (
    <div className="w-full h-72 sm:h-88 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-inner">
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  );
};