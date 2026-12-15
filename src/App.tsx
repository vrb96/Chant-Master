import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { AuthPage } from './pages/AuthPage';
import { ChoirsPage, type MembresiaCoro } from './pages/ChoirsPage';
import { RepertoirePage, type Obra } from './pages/RepertoirePage';
import { RehearsalRoomPage } from './pages/RehearsalRoomPage';
import { ProfilePage } from './pages/ProfilePage';
import { Loader2 } from 'lucide-react';
import { flushPendingSessions } from './lib/offlineStorage';

function AppContent() {
  const { setTheme } = useTheme();
  const [session, setSession] = useState<Session | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [activeChoir, setActiveChoir] = useState<MembresiaCoro | null>(null);
  const [activeObra, setActiveObra] = useState<Obra | null>(null);
  const [showProfile, setShowProfile] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setLoadingSession(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (!session) {
        setActiveChoir(null);
        setActiveObra(null);
        setShowProfile(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Sincronizar el tema guardado en el perfil del usuario al iniciar sesión
  useEffect(() => {
    if (!session?.user.id) return;
    supabase
      .from('perfiles')
      .select('tema_preferido')
      .eq('user_id', session.user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.tema_preferido) {
          setTheme(data.tema_preferido as 'light' | 'dark' | 'system');
        }
      });
  }, [session?.user.id]);

  // Sincronizar sesiones guardadas offline al iniciar o al recuperar señal
  useEffect(() => {
    if (!session?.user.id) return;
    flushPendingSessions();

    const handleOnline = () => {
      flushPendingSessions();
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [session?.user.id]);

  if (loadingSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas-light dark:bg-canvas-dark">
        <Loader2 className="w-8 h-8 animate-spin text-accent" />
      </div>
    );
  }

  if (!session) {
    return <AuthPage />;
  }

  if (activeChoir && activeObra) {
    return (
      <RehearsalRoomPage
        membresia={activeChoir}
        obra={activeObra}
        onBack={() => setActiveObra(null)}
      />
    );
  }

  if (activeChoir) {
    return (
      <RepertoirePage
        membresia={activeChoir}
        onBack={() => setActiveChoir(null)}
        onSelectObra={setActiveObra}
      />
    );
  }

  if (showProfile) {
    return (
      <ProfilePage
        userId={session.user.id}
        userEmail={session.user.email || ''}
        onBack={() => setShowProfile(false)}
      />
    );
  }

  return (
    <ChoirsPage
      userId={session.user.id}
      onSelectChoir={setActiveChoir}
      onOpenProfile={() => setShowProfile(true)}
    />
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppContent />
    </ThemeProvider>
  );
}