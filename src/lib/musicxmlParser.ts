import JSZip from 'jszip';

export interface ParsedNote {
  midi: number;
  startBeat: number;
  durationBeats: number;
  measure: number;
  lyric?: string;
}

export interface ParsedPart {
  id: string;
  name: string;
  cuerdaCodigo: 'S' | 'A' | 'T' | 'B' | 'SOL';
  colorHex: string;
  notes: ParsedNote[];
}
export interface MeasureBound {
  measure: number;
  startBeat: number;
  endBeat: number;
}

export interface ParsedScore {
  xmlString: string;
  tempoBpm: number;
  totalBeats: number;
  totalMeasures: number;
  measureBounds: MeasureBound[];
  parts: ParsedPart[];
}

const STEP_TO_SEMITONE: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

function detectarCuerda(nombre: string, index: number): { codigo: 'S' | 'A' | 'T' | 'B' | 'SOL'; color: string } {
  const n = nombre.toLowerCase();
  if (n.includes('sop') || n === 's' || n.startsWith('s ')) return { codigo: 'S', color: '#E11D48' };
  if (n.includes('alt') || n.includes('contralt') || n === 'a' || n.startsWith('a ')) return { codigo: 'A', color: '#EA580C' };
  if (n.includes('ten') || n === 't' || n.startsWith('t ')) return { codigo: 'T', color: '#0D9488' };
  if (n.includes('baj') || n.includes('bas') || n === 'b' || n.startsWith('b ')) return { codigo: 'B', color: '#4F46E5' };

  // Respaldo por orden estándar SATB si el archivo de MuseScore no tiene nombres claros
  const fallback: Array<{ codigo: 'S' | 'A' | 'T' | 'B'; color: string }> = [
    { codigo: 'S', color: '#E11D48' },
    { codigo: 'A', color: '#EA580C' },
    { codigo: 'T', color: '#0D9488' },
    { codigo: 'B', color: '#4F46E5' },
  ];
  return fallback[index % 4];
}

export async function extractXmlFromBlob(blob: Blob, filename: string): Promise<string> {
  const isMxl = filename.toLowerCase().endsWith('.mxl') || blob.type === 'application/zip';
  if (!isMxl) {
    return await blob.text();
  }

  const zip = await JSZip.loadAsync(blob);

  // Buscar el archivo raíz en META-INF/container.xml (estándar MusicXML)
  const containerFile = zip.file('META-INF/container.xml');
  if (containerFile) {
    const containerXml = await containerFile.async('text');
    const doc = new DOMParser().parseFromString(containerXml, 'application/xml');
    const rootfile = doc.querySelector('rootfile');
    const fullPath = rootfile?.getAttribute('full-path');
    if (fullPath && zip.file(fullPath)) {
      return await zip.file(fullPath)!.async('text');
    }
  }

  // Respaldo: buscar el primer .xml o .musicxml fuera de META-INF
  for (const path of Object.keys(zip.files)) {
    if (!path.startsWith('META-INF') && /\.(xml|musicxml)$/i.test(path)) {
      return await zip.files[path].async('text');
    }
  }

  throw new Error('No se encontró un archivo MusicXML válido dentro del paquete .mxl');
}

export function parseMusicXML(xmlString: string): ParsedScore {
  const doc = new DOMParser().parseFromString(xmlString, 'application/xml');
  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    throw new Error('El archivo MusicXML tiene un formato inválido o está corrupto.');
  }

  // 1. Obtener catálogo de partes (voces)
  const partMeta = new Map<string, string>();
  doc.querySelectorAll('part-list > score-part').forEach((sp, idx) => {
    const id = sp.getAttribute('id') || `P${idx + 1}`;
    const name = sp.querySelector('part-name')?.textContent?.trim() || `Voz ${idx + 1}`;
    partMeta.set(id, name);
  });

  let globalTempo = 100;
  let maxBeats = 0;
  let maxMeasures = 0;
  const measureBounds: MeasureBound[] = [];
  const parts: ParsedPart[] = [];

  // 2. Recorrer cada parte y sus compases
  const partElements = Array.from(doc.querySelectorAll('score-partwise > part'));
  partElements.forEach((partEl, partIndex) => {
    const id = partEl.getAttribute('id') || `P${partIndex + 1}`;
    const name = partMeta.get(id) || `Voz ${partIndex + 1}`;
    const { codigo, color } = detectarCuerda(name, partIndex);

    let divisions = 1;
    let currentBeat = 0;
    let lastNoteStartBeat = 0;
    const notes: ParsedNote[] = [];
    // Mapa para unir notas ligadas (ties) del mismo tono
    const activeTies = new Map<number, ParsedNote>();

    const measures = Array.from(partEl.querySelectorAll('measure'));
    maxMeasures = Math.max(maxMeasures, measures.length);

    measures.forEach((measureEl, mIdx) => {
      const measureNum = parseInt(measureEl.getAttribute('number') || String(mIdx + 1), 10) || mIdx + 1;
      const measureStartBeat = currentBeat;

      // Detectar tempo si existe
      const soundTempo = measureEl.querySelector('sound[tempo]')?.getAttribute('tempo');
      if (soundTempo && mIdx === 0) {
        const parsedTempo = parseFloat(soundTempo);
        if (!isNaN(parsedTempo) && parsedTempo > 20 && parsedTempo < 300) {
          globalTempo = parsedTempo;
        }
      }

      const divEl = measureEl.querySelector('attributes > divisions');
      if (divEl?.textContent) {
        const d = parseFloat(divEl.textContent);
        if (d > 0) divisions = d;
      }

      // Recorrer hijos en orden (note, backup, forward)
      for (const child of Array.from(measureEl.children)) {
        const tag = child.tagName;

        if (tag === 'backup') {
          const dur = parseFloat(child.querySelector('duration')?.textContent || '0');
          currentBeat = Math.max(0, currentBeat - dur / divisions);
        } else if (tag === 'forward') {
          const dur = parseFloat(child.querySelector('duration')?.textContent || '0');
          currentBeat += dur / divisions;
        } else if (tag === 'note') {
          const isGrace = child.querySelector('grace') !== null;
          if (isGrace) continue;

          const isChord = child.querySelector('chord') !== null;
          const isRest = child.querySelector('rest') !== null;
          const durVal = parseFloat(child.querySelector('duration')?.textContent || '0');
          const durationBeats = durVal / divisions;

          const noteStart = isChord ? lastNoteStartBeat : currentBeat;

          if (!isRest) {
            const pitchEl = child.querySelector('pitch');
            if (pitchEl) {
              const step = pitchEl.querySelector('step')?.textContent?.trim() || 'C';
              const alter = parseInt(pitchEl.querySelector('alter')?.textContent || '0', 10) || 0;
              const octave = parseInt(pitchEl.querySelector('octave')?.textContent || '4', 10) || 4;
              const midi = (octave + 1) * 12 + (STEP_TO_SEMITONE[step] ?? 0) + alter;

              const lyricText = child.querySelector('lyric > text')?.textContent?.trim();
              const tieStart = child.querySelector('tie[type="start"]') !== null;
              const tieStop = child.querySelector('tie[type="stop"]') !== null;

              if (tieStop && activeTies.has(midi)) {
                // Extender la duración de la nota ligada anterior
                const prevNote = activeTies.get(midi)!;
                prevNote.durationBeats += durationBeats;
                if (!tieStart) activeTies.delete(midi);
              } else {
                const newNote: ParsedNote = {
                  midi,
                  startBeat: noteStart,
                  durationBeats,
                  measure: measureNum,
                  lyric: lyricText || undefined,
                };
                notes.push(newNote);
                if (tieStart) activeTies.set(midi, newNote);
              }
            }
          }

          if (!isChord) {
            lastNoteStartBeat = currentBeat;
            currentBeat += durationBeats;
          }
        }
      }
      if (partIndex === 0) {
        measureBounds.push({
          measure: measureNum,
          startBeat: measureStartBeat,
          endBeat: Math.max(currentBeat, measureStartBeat + 1),
        });
      }
    });

    maxBeats = Math.max(maxBeats, currentBeat);
    notes.sort((a, b) => a.startBeat - b.startBeat);

    parts.push({
      id,
      name,
      cuerdaCodigo: codigo,
      colorHex: color,
      notes,
    });
  });

  return {
    xmlString,
    tempoBpm: globalTempo,
    totalBeats: maxBeats,
    totalMeasures: maxMeasures,
    measureBounds,
    parts,
  };
}