import { useEffect, useState, useTransition, lazy, Suspense } from 'react'
import Demo from './components/demo'
import FeaturePage from './components/FeaturePage'
import OmegleLanding from './components/OmegleLanding'
import { SEO_ROUTES } from './data/seoRoutes'

const OmegleMesh = lazy(() => import('./components/OmegleMesh'))

function getInitialPath(): string {
  if (typeof window !== 'undefined') {
    // Clean trailing slash (except for root '/')
    const p = window.location.pathname.replace(/\/$/, '') || '/';
    return p;
  }
  return '/';
}

function App() {
  const [currentPath, setCurrentPath] = useState<string>(getInitialPath);
  const [, startTransition] = useTransition();

  useEffect(() => {
    const onPopState = () => {
      const p = window.location.pathname.replace(/\/$/, '') || '/';
      const isTargetOmegle = p.startsWith('/omegle-live') || p === '/random-video-chat';
      const isCurrentOmegle = currentPath.startsWith('/omegle-live') || currentPath === '/random-video-chat';
      if (isTargetOmegle !== isCurrentOmegle) {
        window.location.href = p;
        return;
      }
      startTransition(() => {
        setCurrentPath(p);
      });
      const routeData = SEO_ROUTES[p];
      if (routeData) {
        document.title = routeData.title;
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [currentPath]);

  // Scrub any ads or Monetag handles inside Omegle Live
  useEffect(() => {
    const isOmegle = currentPath.startsWith('/omegle-live') || currentPath === '/random-video-chat';
    if (isOmegle) {
      document.querySelectorAll('script[src*="quge5"], script[src*="adsbygoogle"], iframe[src*="google"], ins.adsbygoogle').forEach((el) => el.remove());
      try {
        if ((window as any).monetag) {
          (window as any).monetag = undefined;
        }
      } catch {}
    }
  }, [currentPath]);

  const navigate = (path: string) => {
    const cleanPath = path.replace(/\/$/, '') || '/';
    if (cleanPath !== currentPath) {
      const isTargetOmegle = cleanPath.startsWith('/omegle-live') || cleanPath === '/random-video-chat';
      const isCurrentOmegle = currentPath.startsWith('/omegle-live') || currentPath === '/random-video-chat';

      // Transitioning into or out of Omegle Live: perform clean window reload
      // Guarantees zero lingering Monetag popunder / AdSense event listeners inside video chat
      if (isTargetOmegle !== isCurrentOmegle) {
        window.location.href = cleanPath;
        return;
      }

      window.history.pushState({}, '', cleanPath);
      startTransition(() => {
        setCurrentPath(cleanPath);
      });
      const routeData = SEO_ROUTES[cleanPath];
      if (routeData) {
        document.title = routeData.title;
      }
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  };

  // 1. Dedicated Omegle Live Full-Page Video Chat Application
  if (currentPath === '/omegle-live/chat') {
    return (
      <main className="w-full h-[100dvh] bg-[#07060D] text-white flex flex-col overflow-hidden">
        <Suspense
          fallback={
            <div className="w-full h-[100dvh] flex flex-col items-center justify-center bg-[#07060D] text-slate-400 gap-3">
              <div className="w-8 h-8 rounded-full border-2 border-indigo-500 border-t-transparent animate-spin" />
              <span className="text-sm font-semibold">Loading Omegle Live...</span>
            </div>
          }
        >
          <OmegleMesh onClose={() => navigate('/omegle-live')} autoStart={true} isStandalonePage={true} />
        </Suspense>
      </main>
    );
  }

  // 2. Omegle Live Dedicated Landing Page
  if (currentPath === '/omegle-live') {
    return <OmegleLanding onNavigate={navigate} />;
  }

  // 3. Homepage
  if (currentPath === '/') {
    return <Demo onNavigate={navigate} />;
  }

  // 4. Specific Feature / Marketing / Legal / FAQ Page
  const activeRoute = SEO_ROUTES[currentPath] || SEO_ROUTES['/404'];
  return <FeaturePage route={activeRoute} onNavigate={navigate} />;
}

export default App
