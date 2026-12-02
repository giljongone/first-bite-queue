import { StrictMode, createContext, useCallback, useContext, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api, type Me } from './api';
import { SooMascot, Toast } from './components/ui';
import { HomePage } from './pages/Home';
import { SuggestPage } from './pages/Suggest';
import { EpisodePage } from './pages/Episode';
import { ClubPage } from './pages/Club';
import { BrandsPage } from './pages/Brands';
import { CreatorPage } from './pages/Creator';
import { MePage } from './pages/Me';
import { LoginPage } from './pages/Login';
import './styles.css';

type Ctx = { me: Me; refreshMe: () => Promise<void>; toast: (t: string) => void; go: (hash: string) => void };
export const AppCtx = createContext<Ctx>(null as any);
export const useApp = () => useContext(AppCtx);

function useHash() {
  const [hash, setHash] = useState(location.hash || '#/');
  useEffect(() => {
    const on = () => {
      setHash(location.hash || '#/');
      window.scrollTo(0, 0);
    };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return hash;
}

function App() {
  const hash = useHash();
  const [me, setMe] = useState<Me>(null);
  const [toastText, setToast] = useState('');
  const [unread, setUnread] = useState(0);
  const refreshMe = useCallback(async () => {
    setMe(await api('/api/me'));
  }, []);
  useEffect(() => {
    refreshMe();
  }, [refreshMe]);
  useEffect(() => {
    if (!me) return setUnread(0);
    api('/api/inbox').then((d) => setUnread(d.items.filter((i: any) => !i.read).length)).catch(() => {});
  }, [me, hash]);
  const go = (h: string) => {
    location.hash = h;
  };
  const [path, ...rest] = hash.slice(2).split('/');
  let page;
  switch (path) {
    case 'suggest':
      page = <SuggestPage />;
      break;
    case 'episode':
      page = <EpisodePage id={Number(rest[0])} />;
      break;
    case 'club':
      page = <ClubPage />;
      break;
    case 'brands':
      page = <BrandsPage />;
      break;
    case 'creator':
      page = <CreatorPage />;
      break;
    case 'me':
      page = <MePage />;
      break;
    case 'login':
      page = <LoginPage />;
      break;
    default:
      page = <HomePage />;
  }
  const nav = [
    ['#/', 'Queue'],
    ['#/club', 'Soo Club'],
    ['#/brands', 'For brands'],
    ...(me?.role === 'creator' ? [['#/creator', 'Creator console']] : []),
  ];
  return (
    <AppCtx.Provider value={{ me, refreshMe, toast: setToast, go }}>
      <header className="top">
        <a href="#/" className="logo">
          <SooMascot size={28} /> First Bite Queue
        </a>
        <nav>
          {nav.map(([h, l]) => (
            <a key={h} href={h} className={hash === h || (h !== '#/' && hash.startsWith(h)) ? 'active' : ''}>
              {l}
            </a>
          ))}
        </nav>
        <a href={me ? '#/me' : '#/login'} className="who">
          {me ? (
            <>
              {me.display_name.split(' (')[0]}
              {me.is_member && <span className="club-dot" title="Soo Club member">★</span>}
              {unread > 0 && <span className="unread">{unread}</span>}
            </>
          ) : (
            'Sign in'
          )}
        </a>
      </header>
      <main>{page}</main>
      <footer>
        Hackathon demo for LOVE SOO · payments are test mode · all brands are fictional · Soo is an original AI-painted mascot, not a likeness ·{' '}
        <a href="https://github.com/giljongone/first-bite-queue">source</a>
      </footer>
      {toastText && <Toast text={toastText} onDone={() => setToast('')} />}
    </AppCtx.Provider>
  );
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
