import React, { useState } from 'react';
import { z } from 'zod';
import { supabase } from '../lib/supabase';
import { useTheme } from '../context/ThemeContext';
import {
  Sun,
  Moon,
  Eye,
  EyeOff,
  Loader2,
  ArrowRight,
  MailCheck,
  RefreshCw,
} from 'lucide-react';

const loginSchema = z.object({
  email: z.string().email('Ingresa un correo válido'),
  password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres'),
});

const registerSchema = loginSchema.extend({
  nombreCompleto: z.string().min(2, 'Ingresa tu nombre'),
});

export const AuthPage: React.FC = () => {
  const { resolvedTheme, setTheme } = useTheme();
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nombreCompleto, setNombreCompleto] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    try {
      if (isLogin) {
        loginSchema.parse({ email, password });
        setLoading(true);
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          if (error.message.toLowerCase().includes('email not confirmed')) {
            setPendingVerificationEmail(email.trim());
            return;
          }
          throw error;
        }
      } else {
        registerSchema.parse({ email, password, nombreCompleto });
        setLoading(true);
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: window.location.origin,
            data: { nombre_completo: nombreCompleto.trim() },
          },
        });
        if (error) throw error;

        // Si la verificación por correo está activa, session viene en null
        if (!data.session) {
          setPendingVerificationEmail(email.trim());
        }
      }
    } catch (err: unknown) {
      if (err instanceof z.ZodError) {
        setErrorMsg(err.issues[0]?.message || 'Verifica los datos ingresados.');
      } else if (err instanceof Error) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Ocurrió un error al autenticar.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!pendingVerificationEmail) return;
    setResending(true);
    setErrorMsg(null);
    setInfoMsg(null);

    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: pendingVerificationEmail,
      options: { emailRedirectTo: window.location.origin },
    });

    setResending(false);
    if (error) {
      setErrorMsg(error.message);
    } else {
      setInfoMsg('Te reenviamos el correo de verificación. Revisa tu bandeja o Spam.');
    }
  };

  const handleResetPassword = async () => {
    if (!email) {
      setErrorMsg('Escribe tu correo arriba primero para enviarte el enlace de recuperación.');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setInfoMsg(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin,
    });
    setLoading(false);
    if (error) setErrorMsg(error.message);
    else setInfoMsg('Te enviamos un correo para restablecer tu contraseña.');
  };

  return (
    <div className="relative min-h-screen flex flex-col justify-center items-center px-4 py-10 bg-canvas-light dark:bg-canvas-dark text-slate-900 dark:text-slate-100 transition-colors overflow-hidden">
      {/* Resplandor ambiental sutil */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[520px] h-[320px] rounded-full bg-amber-500/15 dark:bg-amber-500/10 blur-3xl"
      />

      {/* Botón rápido de tema */}
      <button
        onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
        className="fixed top-4 right-4 z-20 p-2.5 rounded-xl bg-surface-light/80 dark:bg-surface-dark/80 backdrop-blur-md border border-slate-200/80 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:border-accent/50 shadow-sm transition"
        aria-label="Cambiar tema"
        title="Cambiar tema"
      >
        {resolvedTheme === 'dark' ? (
          <Sun className="w-4 h-4 text-accent" />
        ) : (
          <Moon className="w-4 h-4" />
        )}
      </button>

      {/* Tarjeta principal */}
      <div className="relative z-10 w-full max-w-md bg-surface-light dark:bg-surface-dark rounded-3xl shadow-2xl shadow-slate-900/10 dark:shadow-black/50 border border-slate-200/80 dark:border-white/10 p-6 sm:p-8">
        {pendingVerificationEmail ? (
          /* Pantalla de verificación pendiente */
          <div className="text-center space-y-5 py-2">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-500/15 ring-1 ring-amber-500/30 flex items-center justify-center">
              <MailCheck className="w-8 h-8 text-accent" />
            </div>

            <div className="space-y-2">
              <h1 className="text-xl font-extrabold tracking-tight">Verifica tu correo</h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Enviamos un enlace de confirmación a{' '}
                <strong className="font-mono text-slate-900 dark:text-white break-all">
                  {pendingVerificationEmail}
                </strong>
                . Abre el correo y toca <strong>Confirmar mi correo</strong> para activar tu cuenta.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Si no lo ves en un minuto, revisa tu carpeta de Spam o Promociones.
              </p>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-medium">
                {errorMsg}
              </div>
            )}

            {infoMsg && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs font-medium">
                {infoMsg}
              </div>
            )}

            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setPendingVerificationEmail(null);
                  setIsLogin(true);
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className="w-full py-3 rounded-xl bg-accent hover:bg-amber-400 text-slate-950 text-sm font-bold shadow-md shadow-amber-500/20 transition"
              >
                Ya lo verifiqué, iniciar sesión
              </button>

              <button
                type="button"
                disabled={resending}
                onClick={handleResendVerification}
                className="w-full py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-accent/50 flex items-center justify-center gap-2 transition disabled:opacity-50"
              >
                {resending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                Reenviar correo de verificación
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Marca */}
            <div className="flex flex-col items-center text-center mb-6">
              <img
                src="/pwa-192x192.png"
                alt="Chant Master"
                className="w-14 h-14 rounded-2xl mb-3.5 shadow-md ring-1 ring-white/10"
              />
              <h1 className="text-2xl font-extrabold tracking-tight">Chant Master</h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                Ensayo coral multipista y entrenador de afinación
              </p>
            </div>

            {/* Selector segmentado */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-white/5 border border-slate-200/60 dark:border-white/5 rounded-xl mb-6">
              <button
                type="button"
                onClick={() => {
                  setIsLogin(true);
                  setErrorMsg(null);
                }}
                className={`py-2 text-xs font-bold rounded-lg transition ${
                  isLogin
                    ? 'bg-surface-light dark:bg-surface-dark text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Iniciar Sesión
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsLogin(false);
                  setErrorMsg(null);
                }}
                className={`py-2 text-xs font-bold rounded-lg transition ${
                  !isLogin
                    ? 'bg-surface-light dark:bg-surface-dark text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Crear Cuenta
              </button>
            </div>

            {errorMsg && (
              <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-medium">
                {errorMsg}
              </div>
            )}

            {infoMsg && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs font-medium">
                {infoMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {!isLogin && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Nombre completo
                  </label>
                  <input
                    type="text"
                    value={nombreCompleto}
                    onChange={(e) => setNombreCompleto(e.target.value)}
                    placeholder="Ej. Carlos Mendoza"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-sm focus:outline-none focus:ring-2 focus:ring-accent focus:border-accent transition"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Correo electrónico
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="cantor@correo.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-sm focus:outline-none focus:ring-2 focus:ring-accent focus:border-accent transition"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Contraseña
                  </label>
                  {isLogin && (
                    <button
                      type="button"
                      onClick={handleResetPassword}
                      className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:underline"
                    >
                      ¿La olvidaste?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-sm focus:outline-none focus:ring-2 focus:ring-accent focus:border-accent pr-10 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
                    aria-label="Mostrar u ocultar contraseña"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-accent hover:bg-amber-400 text-slate-950 text-sm font-bold shadow-md shadow-amber-500/20 transition flex items-center justify-center gap-2 disabled:opacity-60 mt-2"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    {isLogin ? 'Entrar a Chant Master' : 'Crear mi cuenta'}
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
};