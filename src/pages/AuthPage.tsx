import React, { useState } from 'react';
import { z } from 'zod';
import { supabase } from '../lib/supabase';
import { useTheme } from '../context/ThemeContext';
import { Music, Sun, Moon, Eye, EyeOff, Loader2 } from 'lucide-react';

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
        if (error) throw error;
      } else {
        registerSchema.parse({ email, password, nombreCompleto });
        setLoading(true);
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { nombre_completo: nombreCompleto.trim() },
          },
        });
        if (error) throw error;
        setInfoMsg('Cuenta creada. Si Supabase solicita confirmación, revisa tu correo; si no, inicia sesión.');
        setIsLogin(true);
      }
    } catch (err: any) {
      if (err instanceof z.ZodError) {
        setErrorMsg(err.issues[0].message);
      } else {
        setErrorMsg(err.message || 'Ocurrió un error al autenticar');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async () => {
    if (!email) {
      setErrorMsg('Escribe tu correo arriba primero para enviarte el enlace de recuperación.');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email);
    setLoading(false);
    if (error) setErrorMsg(error.message);
    else setInfoMsg('Te enviamos un correo para restablecer tu contraseña.');
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center px-4 bg-canvas-light dark:bg-canvas-dark text-slate-900 dark:text-slate-100 transition-colors">
      {/* Botón rápido de tema */}
      <button
        onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
        className="fixed top-4 right-4 p-2.5 rounded-full bg-surface-light dark:bg-surface-dark border border-slate-200 dark:border-slate-700 shadow-sm"
        aria-label="Cambiar tema"
      >
        {resolvedTheme === 'dark' ? <Sun className="w-5 h-5 text-accent-dark" /> : <Moon className="w-5 h-5 text-primary" />}
      </button>

      <div className="w-full max-w-md bg-surface-light dark:bg-surface-dark rounded-2xl shadow-lg border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8">
        {/* Encabezado */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-primary flex items-center justify-center mb-3 shadow-md">
            <Music className="w-8 h-8 text-accent-dark" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Chant Master</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Tu sala de ensayo coral multipista
          </p>
        </div>

        {/* Selector Iniciar Sesión / Crear Cuenta */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl mb-6">
          <button
            type="button"
            onClick={() => { setIsLogin(true); setErrorMsg(null); }}
            className={`py-2 text-sm font-semibold rounded-lg transition ${
              isLogin
                ? 'bg-surface-light dark:bg-surface-dark text-accent dark:text-accent-dark shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Iniciar Sesión
          </button>
          <button
            type="button"
            onClick={() => { setIsLogin(false); setErrorMsg(null); }}
            className={`py-2 text-sm font-semibold rounded-lg transition ${
              !isLogin
                ? 'bg-surface-light dark:bg-surface-dark text-accent dark:text-accent-dark shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Crear Cuenta
          </button>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-sm">
            {errorMsg}
          </div>
        )}

        {infoMsg && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-sm">
            {infoMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {!isLogin && (
            <div>
              <label className="block text-sm font-medium mb-1">Nombre completo</label>
              <input
                type="text"
                value={nombreCompleto}
                onChange={(e) => setNombreCompleto(e.target.value)}
                placeholder="Ej. Carlos Mendoza"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>
          )}

          <div>
            <label className="block text-sm font-medium mb-1">Correo electrónico</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="cantor@correo.com"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Contraseña</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent focus:outline-none focus:ring-2 focus:ring-accent pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {isLogin && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleResetPassword}
                className="text-xs text-accent dark:text-accent-dark hover:underline"
              >
                ¿Olvidaste tu contraseña?
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-accent hover:bg-amber-600 text-white font-semibold shadow-md transition flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            {isLogin ? 'Entrar a Chant Master' : 'Registrarme'}
          </button>
        </form>
      </div>
    </div>
  );
};