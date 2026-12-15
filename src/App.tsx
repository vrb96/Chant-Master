import { useEffect, useState } from 'react';
import { type Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import { ThemeProvider } from './context/ThemeContext';
import { AuthPage } from './pages/AuthPage';
import { ChoirsPage, type MembresiaCoro } from './pages/ChoirsPage';
import { RepertoirePage, type Obra } from './pages/RepertoirePage';
import { RehearsalRoomPage } from './pages/RehearsalRoomPage';
import { Loader2 } from 'lucide-react';

function AppContent() {
  const [session, setSession] = useState<Session | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [activeChoir, setActiveChoir] = useState<MembresiaCoro | null>(null);
  const [activeObra, setActiveObra] = useState<Obra | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setLoadingSession(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (!session) {
        setActiveChoir(null);
        setActiveObra(null);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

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

  return <ChoirsPage userId={session.user.id} onSelectChoir={setActiveChoir} />;
}

export default function App() {
  return (
    <ThemeProvider>
      <AppContent />
    </ThemeProvider>
  );
}