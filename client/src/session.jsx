import { createContext, useContext, useEffect, useState } from 'react';
import { api } from './api.js';

const Session = createContext(null);
export const useSession = () => useContext(Session);

export function SessionProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined means we are still checking
  const [offline, setOffline] = useState('');
  const check = () => {
    setOffline('');
    setUser(undefined);
    api.get('/auth/session').then((r) => setUser(r.user)).catch((e) => {
      if (e.status !== 401) setOffline(e.message);
      setUser(null);
    });
  };
  useEffect(check, []);

  // Chrome and Edge tell us when the app can be installed.
  const [installer, setInstaller] = useState(null);
  useEffect(() => {
    const ready = (e) => { e.preventDefault(); setInstaller(e); };
    const done = () => setInstaller(null);
    addEventListener('beforeinstallprompt', ready);
    addEventListener('appinstalled', done);
    return () => { removeEventListener('beforeinstallprompt', ready); removeEventListener('appinstalled', done); };
  }, []);
  const install = installer && (async () => { await installer.prompt(); setInstaller(null); });

  return <Session.Provider value={{ user, setUser, offline, retry: check, install }}>{children}</Session.Provider>;
}
