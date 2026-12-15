import { supabase } from './supabase';

const DB_NAME = 'chant-master-offline';
const DB_VERSION = 1;
const STORE_SCORES = 'scores';
const PENDING_SESSIONS_KEY = 'chant-master-pending-sessions';

export interface CachedScore {
  obraId: string;
  version: number;
  xmlString: string;
  cachedAt: number;
}

export interface PendingSession {
  id: string;
  miembroId: string;
  obraId: string;
  modo: 'individual' | 'ensamble';
  segundosActivos: number;
  compasInicio: number | null;
  compasFin: number | null;
  precisionAfinacion?: number | null;
  registradoEn: string;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_SCORES)) {
        db.createObjectStore(STORE_SCORES, { keyPath: 'obraId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function getCachedScore(obraId: string): Promise<CachedScore | null> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SCORES, 'readonly');
      const req = tx.objectStore(STORE_SCORES).get(obraId);
      req.onsuccess = () => resolve((req.result as CachedScore) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveCachedScore(entry: CachedScore): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SCORES, 'readwrite');
      tx.objectStore(STORE_SCORES).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignorar si el navegador está en modo incógnito sin cuota
  }
}

export async function deleteCachedScore(obraId: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SCORES, 'readwrite');
      tx.objectStore(STORE_SCORES).delete(obraId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignorar errores de limpieza
  }
}

export async function getAllCachedScoreVersions(): Promise<Record<string, number>> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SCORES, 'readonly');
      const req = tx.objectStore(STORE_SCORES).getAll();
      req.onsuccess = () => {
        const map: Record<string, number> = {};
        for (const item of (req.result as CachedScore[]) || []) {
          map[item.obraId] = item.version;
        }
        resolve(map);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return {};
  }
}

// ==================================================
// COLA DE SESIONES OFFLINE (TIEMPOS Y AFINACIÓN)
// ==================================================

function readQueue(): PendingSession[] {
  try {
    const raw = localStorage.getItem(PENDING_SESSIONS_KEY);
    return raw ? (JSON.parse(raw) as PendingSession[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(items: PendingSession[]): void {
  try {
    localStorage.setItem(PENDING_SESSIONS_KEY, JSON.stringify(items));
  } catch {
    // Ignorar si localStorage no está disponible
  }
}

export function enqueuePendingSession(
  session: Omit<PendingSession, 'id' | 'registradoEn'>
): void {
  const queue = readQueue();
  queue.push({
    ...session,
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    registradoEn: new Date().toISOString(),
  });
  writeQueue(queue);
}

export async function saveOrQueueSession(
  session: Omit<PendingSession, 'id' | 'registradoEn'>
): Promise<boolean> {
  if (!navigator.onLine) {
    enqueuePendingSession(session);
    return false;
  }

  try {
    const { data: progreso, error: progErr } = await supabase
      .from('progreso_usuario_obra')
      .upsert(
        {
          miembro_id: session.miembroId,
          obra_id: session.obraId,
          ultimo_acceso: new Date().toISOString(),
        },
        { onConflict: 'miembro_id,obra_id' }
      )
      .select('id')
      .single();

    if (progErr || !progreso) throw progErr || new Error('Sin progreso');

    const payload: Record<string, unknown> = {
      progreso_id: progreso.id,
      modo: session.modo,
      segundos_activos: Math.max(1, Math.round(session.segundosActivos)),
      compas_inicio: session.compasInicio,
      compas_fin: session.compasFin,
    };

    if (typeof session.precisionAfinacion === 'number') {
      payload.precision_afinacion = session.precisionAfinacion;
    }

    const { error: insertErr } = await supabase.from('sesiones_ensayo').insert(payload);
    if (insertErr) throw insertErr;

    return true;
  } catch {
    enqueuePendingSession(session);
    return false;
  }
}

export async function flushPendingSessions(): Promise<number> {
  if (!navigator.onLine) return 0;
  const queue = readQueue();
  if (queue.length === 0) return 0;

  const remaining: PendingSession[] = [];
  let synced = 0;

  for (const item of queue) {
    try {
      const { data: progreso, error: progErr } = await supabase
        .from('progreso_usuario_obra')
        .upsert(
          {
            miembro_id: item.miembroId,
            obra_id: item.obraId,
            ultimo_acceso: item.registradoEn,
          },
          { onConflict: 'miembro_id,obra_id' }
        )
        .select('id')
        .single();

      if (progErr || !progreso) {
        remaining.push(item);
        continue;
      }

      const payload: Record<string, unknown> = {
        progreso_id: progreso.id,
        modo: item.modo,
        segundos_activos: Math.max(1, Math.round(item.segundosActivos)),
        compas_inicio: item.compasInicio,
        compas_fin: item.compasFin,
      };

      if (typeof item.precisionAfinacion === 'number') {
        payload.precision_afinacion = item.precisionAfinacion;
      }

      const { error: insertErr } = await supabase.from('sesiones_ensayo').insert(payload);
      if (insertErr) remaining.push(item);
      else synced++;
    } catch {
      remaining.push(item);
    }
  }

  writeQueue(remaining);
  return synced;
}