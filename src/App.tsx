import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import {
  AlertTriangle,
  BarChart3,
  ClipboardList,
  Compass,
  FilePlus2,
  GitMerge,
  Globe,
  HelpCircle,
  Home,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Search,
  Settings,
  Shield,
  TrendingUp,
  User,
  X,
} from 'lucide-react';
import { ToastContainer, type ToastItem } from './components/ToastConfirm';
import { UI_TEXT } from './i18n/translations';
import { apiRequest, resolveApiUrl, setAuthToken } from './lib/api';
import { auth } from './lib/firebase';
import { AdminAnalyticsForecasts } from './pages/AdminAnalyticsForecasts';
import { AdminAuthPage } from './pages/AdminAuthPage';
import { AdminComplaints, ComplaintInspectorDrawer } from './pages/AdminComplaints';
import { AdminDashboard } from './pages/AdminDashboard';
import { AdminDuplicates } from './pages/AdminDuplicates';
import { AdminHotspotMapPage } from './pages/AdminHotspotMap';
import { AdminSettings } from './pages/AdminSettings';
import { CitizenHome } from './pages/CitizenHome';
import { HelpTransparencyPage } from './pages/HelpTransparencyPage';
import { MyComplaints } from './pages/MyComplaints';
import { ProfilePage } from './pages/ProfilePage';
import { ReportWizard, type WizardDraft } from './pages/ReportWizard';
import { TrackComplaint } from './pages/TrackComplaint';
import type {
  AdminOverview,
  AiAnalyticsBrief,
  AuthUser,
  CategoryId,
  Complaint,
  Language,
  PublicConfig,
} from './types';
import { CHENNAI_WARDS } from './types';

type CitizenRoute = 'home' | 'report' | 'my-complaints' | 'track' | 'profile' | 'help';
type AdminRoute =
  | 'admin-dashboard'
  | 'admin-complaints'
  | 'admin-priority'
  | 'admin-duplicates'
  | 'admin-map'
  | 'admin-analytics'
  | 'admin-forecasts'
  | 'admin-settings';
type AppRoute = CitizenRoute | AdminRoute | 'admin-login';

const DEFAULT_PUBLIC_STATS = {
  total: 0,
  pending: 0,
  inProgress: 0,
  resolved: 0,
  liveCount: 0,
  demoCount: 0,
};

const DEFAULT_ADMIN_OVERVIEW: AdminOverview = {
  kpis: {
    total: 0,
    pending: 0,
    inProgress: 0,
    resolved: 0,
    merged: 0,
    criticalHighOpen: 0,
    unreviewedAi: 0,
    duplicatePairs: 0,
    liveCount: 0,
    demoCount: 0,
  },
  categoryCounts: [],
  wardCounts: [],
  dailyTrend: [],
};

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'An unexpected rendering error occurred.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="max-w-lg mx-auto my-12 p-6 bg-white border border-zinc-200 rounded-2xl shadow-xs text-center space-y-4">
          <h2 className="text-lg font-bold text-zinc-900">Something went wrong loading this view</h2>
          <p className="text-sm text-zinc-600">{this.state.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="px-4 py-2 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-xl"
          >
            Try Again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [lang, setLang] = useState<Language>('en');
  const [route, setRoute] = useState<AppRoute>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [publicConfig, setPublicConfig] = useState<PublicConfig>({
    municipalityName: 'Greater Civic Municipal Corporation',
    mapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '',
    mapsConfigured: Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY),
    geminiConfigured: true,
    showDemoRecords: true,
  });

  // Public feed state
  const [publicComplaints, setPublicComplaints] = useState<Complaint[]>([]);
  const [publicStats, setPublicStats] = useState(DEFAULT_PUBLIC_STATS);
  const [publicLoading, setPublicLoading] = useState(true);
  const [publicError, setPublicError] = useState('');

  // Track page deep-link state
  const [trackIdParam, setTrackIdParam] = useState<string | undefined>(undefined);

  // Preserved Citizen 6-step Wizard draft (syncs uploaded imageUrl & form fields across refresh)
  const [wizardDraft, setWizardDraft] = useState<WizardDraft>(() => {
    const empty: WizardDraft = {
      category: '',
      imageUrl: '',
      imagePreviewDataUrl: '',
      imageBase64ForAi: '',
      imageMimeTypeForAi: '',
      title: '',
      description: '',
      reporterName: '',
      latitude: null,
      longitude: null,
      address: '',
      ward: CHENNAI_WARDS[0],
    };
    try {
      const raw = window.sessionStorage.getItem('civicsense_wizard_draft');
      if (!raw) return empty;
      const parsed = JSON.parse(raw) as Partial<WizardDraft>;
      return {
        ...empty,
        ...parsed,
        imagePreviewDataUrl: '',
        imageBase64ForAi: '',
        imageMimeTypeForAi: '',
      };
    } catch {
      return empty;
    }
  });

  useEffect(() => {
    try {
      const { imagePreviewDataUrl: _p, imageBase64ForAi: _b, imageMimeTypeForAi: _m, ...persistable } = wizardDraft;
      window.sessionStorage.setItem('civicsense_wizard_draft', JSON.stringify(persistable));
    } catch {
      // ignore sessionStorage quota errors
    }
  }, [wizardDraft]);

  // Admin state
  const [adminOverview, setAdminOverview] = useState<AdminOverview | null>(null);
  const [adminComplaints, setAdminComplaints] = useState<Complaint[]>([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState('');
  const [adminCategoryFilter, setAdminCategoryFilter] = useState<CategoryId | 'all'>('all');
  const [inspectedComplaint, setInspectedComplaint] = useState<Complaint | null>(null);
  const [aiBrief, setAiBrief] = useState<AiAnalyticsBrief | null>(null);
  const [aiBriefGeneratedAt, setAiBriefGeneratedAt] = useState<string | null>(null);

  // Toast notifications
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  useEffect(() => {
    const onQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const loadPublicData = useCallback(async () => {
    setPublicLoading(true);
    setPublicError('');
    try {
      const [cfgRes, pubRes] = await Promise.allSettled([
        apiRequest<PublicConfig>('/api/config/public'),
        apiRequest<{
          complaints?: Complaint[];
          stats?: Partial<typeof DEFAULT_PUBLIC_STATS>;
        }>('/api/complaints/public'),
      ]);

      if (cfgRes.status === 'fulfilled' && cfgRes.value && typeof cfgRes.value === 'object') {
        const cfg = cfgRes.value;
        setPublicConfig((prev) => ({
          ...prev,
          ...cfg,
          mapsApiKey: prev.mapsApiKey || cfg.mapsApiKey || '',
        }));
      }

      if (pubRes.status === 'fulfilled' && pubRes.value && typeof pubRes.value === 'object') {
        const pub = pubRes.value;
        setPublicComplaints(Array.isArray(pub.complaints) ? pub.complaints : []);
        setPublicStats({
          ...DEFAULT_PUBLIC_STATS,
          ...(pub.stats ?? {}),
        });
      } else if (pubRes.status === 'rejected') {
        setPublicError(
          pubRes.reason instanceof Error
            ? pubRes.reason.message
            : 'Unable to load public complaint metrics.'
        );
      }
    } catch (err) {
      setPublicError(err instanceof Error ? err.message : 'Unable to load public complaint metrics.');
    } finally {
      setPublicLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPublicData();
  }, [loadPublicData]);

  const manualSessionActiveRef = useRef(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        return;
      }
      if (manualSessionActiveRef.current) {
        return;
      }
      try {
        const idToken = await fbUser.getIdToken();
        setAuthToken(idToken);
        const res = await apiRequest<{ user: AuthUser }>('/api/auth/firebase', {
          method: 'POST',
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (res?.user) {
          setUser(res.user);
        }
      } catch {
        // Keep current state if transient token sync fails
      }
    });
    return () => unsubscribe();
  }, []);

  const loadAdminData = useCallback(async () => {
    setAdminLoading(true);
    setAdminError('');
    try {
      const [ov, list] = await Promise.all([
        apiRequest<Partial<AdminOverview>>('/api/admin/overview'),
        apiRequest<{ complaints?: Complaint[] }>('/api/admin/complaints'),
      ]);
      setAdminOverview({
        kpis: {
          ...DEFAULT_ADMIN_OVERVIEW.kpis,
          ...(ov?.kpis ?? {}),
        },
        categoryCounts: Array.isArray(ov?.categoryCounts) ? ov.categoryCounts : [],
        wardCounts: Array.isArray(ov?.wardCounts) ? ov.wardCounts : [],
        dailyTrend: Array.isArray(ov?.dailyTrend) ? ov.dailyTrend : [],
      });
      setAdminComplaints(Array.isArray(list?.complaints) ? list.complaints : []);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Unable to load municipal operations data.');
    } finally {
      setAdminLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'admin' && route.startsWith('admin-') && route !== 'admin-login') {
      void loadAdminData();
    }
  }, [user, route, loadAdminData]);

  const handleAuthenticated = (token: string, authUser: AuthUser) => {
    manualSessionActiveRef.current = Boolean(token && !token.includes('.'));
    if (token) setAuthToken(token);
    setUser(authUser);
    if (authUser.preferred_lang) {
      setLang(authUser.preferred_lang);
    }
    if (authUser.role === 'admin') {
      setRoute('admin-dashboard');
    } else if (route === 'admin-login') {
      setRoute('my-complaints');
    }
  };

  const handleDemoCitizenLogin = async () => {
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/demo-citizen', {
        method: 'POST',
      });
      handleAuthenticated(res.token, res.user);
      notify('success', lang === 'ta' ? 'மாதிரி குடிமக்கள் கணக்கில் உள்நுழைந்தீர்கள்.' : 'Signed into demonstration citizen account.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Demo login failed.');
    }
  };

  const handleLogout = async () => {
    manualSessionActiveRef.current = false;
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout
    }
    try {
      await signOut(auth);
    } catch {
      // Ignore Firebase sign-out errors
    }
    setAuthToken(null);
    setUser(null);
    if (route.startsWith('admin-')) {
      setRoute('home');
    }
    notify('info', lang === 'ta' ? 'வெளியேறினீர்கள்.' : 'Signed out.');
  };

  const navigateCitizen = (target: CitizenRoute) => {
    setRoute(target);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateAdmin = (target: AdminRoute) => {
    if (user?.role !== 'admin') {
      setRoute('admin-login');
    } else {
      setRoute(target);
    }
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openTrackWithId = (id: string) => {
    setTrackIdParam(id);
    setRoute('track');
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || publicConfig.mapsApiKey || '';

  const t = UI_TEXT[lang];
  const isAdminArea = route.startsWith('admin-') && route !== 'admin-login';

  const citizenNavItems: Array<{ id: CitizenRoute; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: t.navCitizen.home, icon: Home },
    { id: 'report', label: t.navCitizen.report, icon: FilePlus2 },
    { id: 'my-complaints', label: t.navCitizen.myComplaints, icon: ClipboardList },
    { id: 'track', label: t.navCitizen.track, icon: Search },
    { id: 'profile', label: t.navCitizen.profile, icon: User },
    { id: 'help', label: t.navCitizen.help, icon: HelpCircle },
  ];

  const adminNavItems: Array<{ id: AdminRoute; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'admin-dashboard', label: t.navAdmin.dashboard, icon: LayoutDashboard },
    { id: 'admin-complaints', label: t.navAdmin.complaints, icon: ClipboardList },
    { id: 'admin-priority', label: t.navAdmin.priority, icon: AlertTriangle },
    { id: 'admin-duplicates', label: t.navAdmin.duplicates, icon: GitMerge },
    { id: 'admin-map', label: t.navAdmin.map, icon: MapPin },
    { id: 'admin-analytics', label: t.navAdmin.analytics, icon: BarChart3 },
    { id: 'admin-forecasts', label: t.navAdmin.forecasts, icon: TrendingUp },
    { id: 'admin-settings', label: t.navAdmin.settings, icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-white text-zinc-900 flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:bg-violet-700 focus:text-white focus:rounded-lg"
      >
        {t.skipToContent}
      </a>

      {/* Required Google Maps Platform Demo Quota Notice (only fires if quota reached) */}
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* ADMIN WORKSPACE LAYOUT */}
      {isAdminArea && user?.role === 'admin' ? (
        <div className="flex-1 flex min-h-screen bg-zinc-50">
          {/* Desktop Sidebar */}
          <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-white border-r border-zinc-200 shrink-0">
            <div className="h-16 px-5 border-b border-zinc-200 flex items-center justify-between">
              <button
                type="button"
                onClick={() => navigateAdmin('admin-dashboard')}
                className="text-lg font-bold tracking-tight text-zinc-900 whitespace-nowrap"
              >
                {t.brand}
              </button>
            </div>

            <nav className="flex-1 p-3 space-y-1" aria-label="Admin navigation">
              {adminNavItems.map((item) => {
                const Icon = item.icon;
                const active = route === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateAdmin(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-xl transition-colors whitespace-nowrap min-h-[42px] ${
                      active
                        ? 'bg-violet-50 text-violet-900 font-semibold'
                        : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100/70'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-violet-700' : 'text-zinc-400'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-3 border-t border-zinc-200 space-y-2">
              <button
                type="button"
                onClick={() => navigateCitizen('home')}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-lg min-h-[38px]"
              >
                <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.switchToCitizen}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-zinc-600 hover:text-zinc-900 rounded-lg min-h-[36px]"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.signOut}</span>
              </button>
            </div>
          </aside>

          <div className="flex-1 flex flex-col min-w-0">
            {/* Admin Top Bar */}
            <header className="h-16 bg-white border-b border-zinc-200 px-4 sm:px-6 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  aria-label="Open navigation menu"
                  className="lg:hidden p-2 text-zinc-600 hover:text-zinc-900 rounded-lg hover:bg-zinc-100 min-h-[40px] min-w-[40px] flex items-center justify-center"
                >
                  <Menu className="w-5 h-5" aria-hidden="true" />
                </button>
                <div className="text-sm text-zinc-500 truncate">
                  <span className="hidden sm:inline">{publicConfig.municipalityName} / </span>
                  <span className="font-semibold text-zinc-900">
                    {adminNavItems.find((i) => i.id === route)?.label}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <div className="flex items-center p-0.5 bg-zinc-100 rounded-lg" role="group" aria-label="Language">
                  <button
                    type="button"
                    onClick={() => setLang('en')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md ${
                      lang === 'en' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600'
                    }`}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    onClick={() => setLang('ta')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md ${
                      lang === 'ta' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600'
                    }`}
                  >
                    தமிழ்
                  </button>
                </div>
                <span className="hidden sm:inline text-xs font-medium text-zinc-600 truncate max-w-[140px]">
                  {user.name}
                </span>
              </div>
            </header>

            <main id="main-content" className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
              <AppErrorBoundary>
              {route === 'admin-dashboard' && (
                <AdminDashboard
                  lang={lang}
                  overview={adminOverview}
                  complaints={adminComplaints}
                  loading={adminLoading}
                  error={adminError}
                  onRetry={() => void loadAdminData()}
                  onSelectCategoryFilter={(cat) => setAdminCategoryFilter(cat)}
                  onInspectComplaint={(c) => setInspectedComplaint(c)}
                  onNavigateTab={(tab) => navigateAdmin(tab)}
                />
              )}
              {(route === 'admin-complaints' || route === 'admin-priority') && (
                <AdminComplaints
                  lang={lang}
                  mode={route === 'admin-priority' ? 'priority' : 'all'}
                  complaints={adminComplaints}
                  loading={adminLoading}
                  initialCategoryFilter={adminCategoryFilter}
                  inspectedComplaint={inspectedComplaint}
                  setInspectedComplaint={setInspectedComplaint}
                  onRefresh={loadAdminData}
                  onNotify={notify}
                />
              )}
              {route === 'admin-duplicates' && (
                <AdminDuplicates lang={lang} onMerged={loadAdminData} onNotify={notify} />
              )}
              {route === 'admin-map' && (
                <>
                  <AdminHotspotMapPage
                    lang={lang}
                    mapsApiKey={mapsApiKey}
                    complaints={adminComplaints}
                    overview={adminOverview}
                    onInspectComplaint={(c) => setInspectedComplaint(c)}
                  />
                  {inspectedComplaint && (
                    <ComplaintInspectorDrawer
                      lang={lang}
                      complaint={inspectedComplaint}
                      onClose={() => setInspectedComplaint(null)}
                      onUpdated={async (updated) => {
                        setInspectedComplaint(updated);
                        await loadAdminData();
                      }}
                      onNotify={notify}
                    />
                  )}
                </>
              )}
              {(route === 'admin-analytics' || route === 'admin-forecasts') && (
                <AdminAnalyticsForecasts
                  lang={lang}
                  tab={route === 'admin-forecasts' ? 'forecasts' : 'analytics'}
                  overview={adminOverview}
                  complaints={adminComplaints}
                  brief={aiBrief}
                  generatedAt={aiBriefGeneratedAt}
                  onBriefGenerated={(b, ts) => {
                    setAiBrief(b);
                    setAiBriefGeneratedAt(ts);
                  }}
                  onNotify={notify}
                />
              )}
              {route === 'admin-settings' && (
                <AdminSettings
                  lang={lang}
                  onSaved={async () => {
                    await loadPublicData();
                    await loadAdminData();
                  }}
                  onNotify={notify}
                />
              )}
              </AppErrorBoundary>
            </main>
          </div>
        </div>
      ) : (
        /* CITIZEN SHELL */
        <>
          {/* Clean 3-Zone Top Bar */}
          <header className="bg-white border-b border-zinc-200 sticky top-0 z-30">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
              {/* Zone 1: Single text wordmark */}
              <button
                type="button"
                onClick={() => navigateCitizen('home')}
                className="text-xl font-bold tracking-tight text-zinc-900 whitespace-nowrap shrink-0"
              >
                {t.brand}
              </button>

              {/* Zone 2: Clean Typography Nav Links */}
              <nav className="hidden lg:flex items-center gap-6" aria-label="Citizen navigation">
                {citizenNavItems.map((item) => {
                  const active = route === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateCitizen(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                        active
                          ? 'text-violet-800 border-violet-700 font-semibold'
                          : 'text-zinc-600 border-transparent hover:text-zinc-900 hover:border-zinc-300'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </nav>

              {/* Zone 3: Language Switcher + Primary Action / Mobile Trigger */}
              <div className="flex items-center gap-2.5 shrink-0">
                <div className="flex items-center p-0.5 bg-zinc-100 rounded-lg" role="group" aria-label="Language selector">
                  <button
                    type="button"
                    onClick={() => setLang('en')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                      lang === 'en' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600 hover:text-zinc-900'
                    }`}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    onClick={() => setLang('ta')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                      lang === 'ta' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600 hover:text-zinc-900'
                    }`}
                  >
                    தமிழ்
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => navigateCitizen('report')}
                  className="hidden sm:inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
                >
                  {t.navCitizen.report}
                </button>

                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  aria-label="Open navigation menu"
                  className="lg:hidden p-2 text-zinc-700 hover:bg-zinc-100 rounded-lg min-h-[42px] min-w-[42px] flex items-center justify-center"
                >
                  <Menu className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </header>

          <main id="main-content" className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-6 sm:pt-8">
            <AppErrorBoundary>
              {route === 'home' && (
                <CitizenHome
                  lang={lang}
                  complaints={publicComplaints}
                  stats={publicStats}
                  loading={publicLoading}
                  error={publicError}
                  onRetry={() => void loadPublicData()}
                  onNavigate={(p) => navigateCitizen(p)}
                  onTrackId={openTrackWithId}
                />
              )}
            {route === 'report' && (
              <ReportWizard
                lang={lang}
                user={user}
                mapsApiKey={mapsApiKey}
                draft={wizardDraft}
                setDraft={setWizardDraft}
                onSubmitted={() => void loadPublicData()}
                onTrackComplaint={openTrackWithId}
                onNotify={notify}
              />
            )}
            {route === 'my-complaints' && (
              <MyComplaints
                lang={lang}
                user={user}
                onNavigateReport={() => navigateCitizen('report')}
                onNavigateProfile={() => navigateCitizen('profile')}
                onDemoCitizenLogin={handleDemoCitizenLogin}
              />
            )}
            {route === 'track' && <TrackComplaint lang={lang} initialTrackingId={trackIdParam} />}
            {route === 'profile' && (
              <ProfilePage
                lang={lang}
                user={user}
                onSetLang={setLang}
                onAuthenticated={handleAuthenticated}
                onDemoCitizenLogin={handleDemoCitizenLogin}
                onLogout={() => void handleLogout()}
                onOpenAdminPortal={() => navigateAdmin('admin-dashboard')}
                onNotify={notify}
              />
            )}
            {route === 'help' && (
              <HelpTransparencyPage
                lang={lang}
                onNavigateReport={() => navigateCitizen('report')}
                onNavigateTrack={() => navigateCitizen('track')}
              />
            )}
            {route === 'admin-login' && (
              <AdminAuthPage
                lang={lang}
                onAuthenticated={handleAuthenticated}
                onBackToCitizen={() => navigateCitizen('home')}
                onNotify={notify}
              />
            )}
            </AppErrorBoundary>
          </main>

          {/* Quiet Footer */}
          <footer className="border-t border-zinc-200 bg-zinc-50 mt-auto">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-zinc-600">
              <div className="space-y-1">
                <p className="font-semibold text-zinc-900">
                  {t.brand} · {publicConfig.municipalityName}
                </p>
                <p>
                  {lang === 'ta'
                    ? 'குடிமக்களின் புகார்கள் வெளிப்படையாகவும் பொறுப்புணர்வுடனும் கையாளப்படுகின்றன.'
                    : 'Transparent civic reporting with human-reviewed priority triage.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => navigateCitizen('help')}
                  className="hover:text-zinc-900 hover:underline"
                >
                  {t.navCitizen.help}
                </button>
                <button
                  type="button"
                  onClick={() => navigateCitizen('track')}
                  className="hover:text-zinc-900 hover:underline"
                >
                  {t.navCitizen.track}
                </button>
                <a
                  href={resolveApiUrl('/api/docs')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-zinc-900 hover:underline"
                >
                  {t.profile.apiDocsLabel}
                </a>
                <button
                  type="button"
                  onClick={() => navigateAdmin('admin-dashboard')}
                  className="inline-flex items-center gap-1.5 font-medium text-violet-800 hover:underline"
                >
                  <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.switchToAdmin}</span>
                </button>
              </div>
            </div>
          </footer>
        </>
      )}

      {/* Responsive Mobile Navigation Drawer (Citizen & Admin) */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div className="fixed inset-0 bg-zinc-950/40" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative bg-white w-72 max-w-[85vw] h-full shadow-xl flex flex-col z-10">
            <div className="h-16 px-4 border-b border-zinc-200 flex items-center justify-between">
              <span className="text-lg font-bold text-zinc-900">{t.brand}</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label={t.close}
                className="p-2 text-zinc-500 hover:text-zinc-900 rounded-lg"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {(isAdminArea ? adminNavItems : citizenNavItems).map((item) => {
                const Icon = item.icon;
                const active = route === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      isAdminArea
                        ? navigateAdmin(item.id as AdminRoute)
                        : navigateCitizen(item.id as CitizenRoute)
                    }
                    className={`w-full flex items-center gap-3 px-3.5 py-3 text-sm font-medium rounded-xl min-h-[44px] ${
                      active ? 'bg-violet-50 text-violet-900 font-semibold' : 'text-zinc-700 hover:bg-zinc-100'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-violet-700' : 'text-zinc-400'}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-4 border-t border-zinc-200 space-y-2.5">
              <div className="flex items-center justify-between text-xs text-zinc-600">
                <span className="inline-flex items-center gap-1.5">
                  <Globe className="w-4 h-4" aria-hidden="true" />
                  <span>{t.profile.langLabel}</span>
                </span>
                <div className="flex gap-1 bg-zinc-100 p-0.5 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setLang('en')}
                    className={`px-2 py-1 rounded-md font-semibold ${lang === 'en' ? 'bg-white text-zinc-900' : ''}`}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    onClick={() => setLang('ta')}
                    className={`px-2 py-1 rounded-md font-semibold ${lang === 'ta' ? 'bg-white text-zinc-900' : ''}`}
                  >
                    தமிழ்
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  isAdminArea ? navigateCitizen('home') : navigateAdmin('admin-dashboard')
                }
                className="w-full py-2.5 text-xs font-semibold text-violet-800 bg-violet-50 border border-violet-200 rounded-xl min-h-[40px]"
              >
                {isAdminArea ? t.switchToCitizen : t.switchToAdmin}
              </button>
            </div>
          </div>
        </div>
      )}

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((item) => item.id !== id))}
      />
    </div>
  );
}
