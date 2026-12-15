import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Obra } from '../pages/RepertoirePage';
import {
  X,
  Loader2,
  CheckCircle2,
  Clock,
  Flame,
  Users,
  BarChart3,
} from 'lucide-react';

interface DirectorAnalyticsModalProps {
  coroId: string;
  obra: Obra;
  onClose: () => void;
}

interface MiembroStat {
  miembroId: string;
  nombre: string;
  cuerdaCodigo: string;
  cuerdaNombre: string;
  cuerdaColor: string;
  aprendida: boolean;
  segundosIndividual: number;
  segundosEnsamble: number;
  ultimoAcceso: string | null;
  afinacionPromedio: number | null;
}

interface CuerdaResumen {
  codigo: string;
  nombre: string;
  color: string;
  total: number;
  aprendidas: number;
  minutosPromedio: number;
  afinacionPromedio: number | null;
}

interface ZonaCritica {
  rango: string;
  veces: number;
  minutos: number;
}

function formatMinutos(segundos: number): string {
  if (segundos < 60) return `${segundos}s`;
  const min = Math.floor(segundos / 60);
  const seg = segundos % 60;
  return seg > 0 ? `${min}m ${seg}s` : `${min}m`;
}

export const DirectorAnalyticsModal: React.FC<DirectorAnalyticsModalProps> = ({
  coroId,
  obra,
  onClose,
}) => {
  const [loading, setLoading] = useState(true);
  const [miembrosStats, setMiembrosStats] = useState<MiembroStat[]>([]);
  const [resumenCuerdas, setResumenCuerdas] = useState<CuerdaResumen[]>([]);
  const [zonasCriticas, setZonasCriticas] = useState<ZonaCritica[]>([]);

  useEffect(() => {
    const cargarAnaliticas = async () => {
      setLoading(true);

      // 1. Traer todos los miembros del coro con su perfil y cuerda
      const { data: miembros } = await supabase
        .from('miembros_coro')
        .select(`
          id,
          perfil:perfiles ( nombre_completo ),
          cuerda:cuerdas_catalogo ( codigo, nombre, color_hex, orden )
        `)
        .eq('coro_id', coroId);

      // 2. Traer progreso y sesiones de esta obra (incluyendo precision_afinacion)
      const { data: progresos } = await supabase
        .from('progreso_usuario_obra')
        .select(`
          id,
          miembro_id,
          linea_aprendida,
          ultimo_acceso,
          sesiones:sesiones_ensayo ( modo, segundos_activos, compas_inicio, compas_fin, precision_afinacion )
        `)
        .eq('obra_id', obra.id);

      const progresoMap = new Map<string, any>();
      (progresos || []).forEach((p: any) => progresoMap.set(p.miembro_id, p));

      const zonasMap = new Map<string, { veces: number; segundos: number }>();

      const stats: MiembroStat[] = (miembros || []).map((m: any) => {
        const prog = progresoMap.get(m.id);
        let segInd = 0;
        let segEns = 0;
        let sumaAfinacion = 0;
        let conteoAfinacion = 0;

        if (prog?.sesiones) {
          for (const s of prog.sesiones) {
            if (s.modo === 'individual') segInd += s.segundos_activos;
            else segEns += s.segundos_activos;

            if (typeof s.precision_afinacion === 'number') {
              sumaAfinacion += s.precision_afinacion;
              conteoAfinacion += 1;
            }

            if (s.compas_inicio && s.compas_fin) {
              const key = `Compases ${s.compas_inicio}–${s.compas_fin}`;
              const prev = zonasMap.get(key) || { veces: 0, segundos: 0 };
              zonasMap.set(key, {
                veces: prev.veces + 1,
                segundos: prev.segundos + s.segundos_activos,
              });
            }
          }
        }

        return {
          miembroId: m.id,
          nombre: m.perfil?.nombre_completo || 'Cantor',
          cuerdaCodigo: m.cuerda?.codigo || 'S',
          cuerdaNombre: m.cuerda?.nombre || 'Voz',
          cuerdaColor: m.cuerda?.color_hex || '#D97706',
          aprendida: Boolean(prog?.linea_aprendida),
          segundosIndividual: segInd,
          segundosEnsamble: segEns,
          ultimoAcceso: prog?.ultimo_acceso || null,
          afinacionPromedio:
            conteoAfinacion > 0 ? Math.round(sumaAfinacion / conteoAfinacion) : null,
        };
      });

      // Ordenar por tiempo total descendente
      stats.sort(
        (a, b) =>
          b.segundosIndividual + b.segundosEnsamble - (a.segundosIndividual + a.segundosEnsamble)
      );

      // 3. Agrupar resumen por cuerda
      const cuerdaMap = new Map<
        string,
        {
          nombre: string;
          color: string;
          total: number;
          aprendidas: number;
          segTotal: number;
          sumaAfin: number;
          conteoAfin: number;
        }
      >();

      for (const st of stats) {
        const prev = cuerdaMap.get(st.cuerdaCodigo) || {
          nombre: st.cuerdaNombre,
          color: st.cuerdaColor,
          total: 0,
          aprendidas: 0,
          segTotal: 0,
          sumaAfin: 0,
          conteoAfin: 0,
        };
        prev.total += 1;
        if (st.aprendida) prev.aprendidas += 1;
        prev.segTotal += st.segundosIndividual + st.segundosEnsamble;
        if (st.afinacionPromedio !== null) {
          prev.sumaAfin += st.afinacionPromedio;
          prev.conteoAfin += 1;
        }
        cuerdaMap.set(st.cuerdaCodigo, prev);
      }

      const resumen: CuerdaResumen[] = Array.from(cuerdaMap.entries()).map(([codigo, v]) => ({
        codigo,
        nombre: v.nombre,
        color: v.color,
        total: v.total,
        aprendidas: v.aprendidas,
        minutosPromedio: v.total > 0 ? Math.round(v.segTotal / v.total / 60) : 0,
        afinacionPromedio: v.conteoAfin > 0 ? Math.round(v.sumaAfin / v.conteoAfin) : null,
      }));

      // 4. Top 4 zonas críticas (compases más repasados en bucle)
      const zonas: ZonaCritica[] = Array.from(zonasMap.entries())
        .map(([rango, v]) => ({
          rango,
          veces: v.veces,
          minutos: Math.max(1, Math.round(v.segundos / 60)),
        }))
        .sort((a, b) => b.veces - a.veces)
        .slice(0, 4);

      setMiembrosStats(stats);
      setResumenCuerdas(resumen);
      setZonasCriticas(zonas);
      setLoading(false);
    };

    cargarAnaliticas();
  }, [coroId, obra.id]);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-surface-light dark:bg-surface-dark rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 my-8 overflow-hidden">
        {/* Cabecera */}
        <div className="px-6 py-4 bg-primary text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <BarChart3 className="w-5 h-5 text-accent-dark shrink-0" />
            <div className="min-w-0">
              <h2 className="font-bold text-base truncate">Progreso del Coro</h2>
              <p className="text-xs text-slate-300 truncate">{obra.titulo}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Contenido */}
        <div className="p-5 sm:p-6 max-h-[75vh] overflow-y-auto space-y-6">
          {loading ? (
            <div className="flex justify-center py-14">
              <Loader2 className="w-8 h-8 animate-spin text-accent" />
            </div>
          ) : (
            <>
              {/* 1. Resumen por Cuerda */}
              <section className="space-y-3">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Users className="w-4 h-4 text-accent" /> Avance por cuerda
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {resumenCuerdas.map((c) => {
                    const pct = c.total > 0 ? Math.round((c.aprendidas / c.total) * 100) : 0;
                    return (
                      <div
                        key={c.codigo}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-canvas-light/60 dark:bg-canvas-dark/60"
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span
                            className="px-2 py-0.5 rounded-md text-xs font-bold text-white"
                            style={{ backgroundColor: c.color }}
                          >
                            {c.nombre}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            Prom. {c.minutosPromedio} min
                            {c.afinacionPromedio !== null && ` · ${c.afinacionPromedio}% afin.`}
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${pct}%`, backgroundColor: c.color }}
                          />
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                          {c.aprendidas} de {c.total} con línea aprendida ({pct}%)
                        </p>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* 2. Zonas Críticas (Compases más repetidos en bucle) */}
              {zonasCriticas.length > 0 && (
                <section className="space-y-2.5">
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <Flame className="w-4 h-4 text-accent" /> Zonas más repasadas (Bucles A–B)
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {zonasCriticas.map((z) => (
                      <div
                        key={z.rango}
                        className="px-3 py-1.5 rounded-xl bg-accent/10 border border-accent/25 text-xs font-semibold text-accent dark:text-accent-dark"
                      >
                        {z.rango} · {z.veces} {z.veces === 1 ? 'sesión' : 'sesiones'} ({z.minutos} min)
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* 3. Detalle Individual */}
              <section className="space-y-2.5">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Clock className="w-4 h-4 text-accent" /> Detalle por integrante
                </h3>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {miembrosStats.map((m) => {
                    const totalSeg = m.segundosIndividual + m.segundosEnsamble;
                    return (
                      <div
                        key={m.miembroId}
                        className="p-3.5 flex items-center justify-between gap-3 bg-surface-light dark:bg-surface-dark"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm truncate">{m.nombre}</span>
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] font-bold text-white"
                              style={{ backgroundColor: m.cuerdaColor }}
                            >
                              {m.cuerdaCodigo}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            Voz sola: {formatMinutos(m.segundosIndividual)} · Ensamble:{' '}
                            {formatMinutos(m.segundosEnsamble)}
                          </p>
                          {m.afinacionPromedio !== null && (
                            <span
                              className={`inline-block mt-1 px-2 py-0.5 rounded-md text-[11px] font-bold ${
                                m.afinacionPromedio >= 80
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                  : m.afinacionPromedio >= 55
                                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                  : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              Afinación prom: {m.afinacionPromedio}%
                            </span>
                          )}
                        </div>

                        <div className="text-right shrink-0">
                          {m.aprendida ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Aprendida
                            </span>
                          ) : (
                            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                              {totalSeg > 0 ? `Total: ${formatMinutos(totalSeg)}` : 'Sin actividad'}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
};