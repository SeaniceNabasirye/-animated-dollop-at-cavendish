import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  ClipboardCheck,
  Languages,
  Mic,
  MessageCircle,
  Moon,
  Sun,
} from 'lucide-react';
import { BrandMark } from './components/BrandMark';
import { ChatView } from './components/ChatView';
import { LiveTranslatorView } from './components/LiveTranslatorView';
import { ResultsView } from './components/ResultsView';
import { TestModeView } from './components/TestModeView';
import { TranslatorView } from './components/TranslatorView';
import type {
  AppView,
  BadReplyReport,
  BadTranslationReport,
  ChatMessage,
  ChatTestEvaluation,
  HistoryItem,
  ModelChoice,
  TestPhraseEvaluation,
  ThemeMode,
  UserProfile,
} from './types';
import { DEFAULT_MODEL_CONFIG, fetchHealthConfig, type ServerHealthConfig } from './utils/api';
import {
  DEFAULT_USER_PROFILE,
  clearPersonalChatData,
  loadBadReplyReports,
  loadChatHistory,
  loadChatTestEvaluations,
  loadHistory,
  loadReports,
  loadTestEvaluations,
  loadTheme,
  loadUserProfile,
  mergeChatTestEvaluation,
  mergeTestEvaluation,
  persistBadReplyReports,
  persistChatHistory,
  persistChatTestEvaluations,
  persistHistory,
  persistReports,
  persistTestEvaluations,
  persistUserProfile,
  removeChatTestEvaluationsForModel,
  removeTestEvaluationsForModel,
  saveTheme,
} from './utils/storage';

type NavItem = { view: AppView; label: string };

const PRIMARY_NAV: NavItem[] = [
  { view: 'chat', label: 'Chat' },
  { view: 'translate', label: 'Translate' },
  { view: 'live', label: 'Live voice' },
];

const REVIEW_NAV: NavItem[] = [
  { view: 'test', label: 'Test mode' },
  { view: 'results', label: 'Results' },
];

const MOBILE_NAV: Array<{ label: string; views: AppView[]; icon: typeof Mic }> = [
  { label: 'Chat', views: ['chat'], icon: MessageCircle },
  { label: 'Translate', views: ['translate'], icon: Languages },
  { label: 'Live', views: ['live'], icon: Mic },
  { label: 'Review', views: ['test', 'results'], icon: ClipboardCheck },
];

function NavLink({
  label,
  active,
  quiet = false,
  onClick,
}: {
  label: string;
  active: boolean;
  quiet?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`relative min-h-[44px] rounded-lg px-3 text-sm transition-colors ${
        active
          ? 'font-semibold text-ink'
          : quiet
            ? 'font-medium text-ink-3 hover:text-ink'
            : 'font-medium text-ink-2 hover:text-ink'
      }`}
    >
      {label}
      {active && (
        <span
          className="absolute inset-x-3 -bottom-[1px] h-[3px] rounded-t-full bg-sun"
          aria-hidden="true"
        />
      )}
    </button>
  );
}

export default function App() {
  const [view, setView] = useState<AppView>('chat');
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [profile, setProfile] = useState<UserProfile>(() => loadUserProfile());
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(() => loadChatHistory());
  const [badReplyReports, setBadReplyReports] = useState<BadReplyReport[]>(() =>
    loadBadReplyReports(),
  );
  const [chatEvaluations, setChatEvaluations] = useState<Record<string, ChatTestEvaluation>>(() =>
    loadChatTestEvaluations(),
  );
  const [history, setHistory] = useState<HistoryItem[]>(() => loadHistory());
  const [reports, setReports] = useState<BadTranslationReport[]>(() => loadReports());
  const [evaluations, setEvaluations] = useState<Record<string, TestPhraseEvaluation>>(() =>
    loadTestEvaluations(),
  );
  const [pendingTranslateText, setPendingTranslateText] = useState<string | null>(null);
  const [modelConfig, setModelConfig] = useState<ServerHealthConfig>(DEFAULT_MODEL_CONFIG);
  const [storageWarning, setStorageWarning] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    let active = true;
    void fetchHealthConfig().then((cfg) => {
      if (active) setModelConfig(cfg);
    });
    return () => {
      active = false;
    };
  }, []);

  function toggleTheme() {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }

  function handleSaveProfile(nextProfile: UserProfile) {
    setProfile(nextProfile);
    if (!persistUserProfile(nextProfile)) setStorageWarning(true);
  }

  function handleAddChatMessages(newMessages: ChatMessage[]) {
    setChatMessages((prev) => {
      const next = [...prev, ...newMessages].slice(-60);
      if (!persistChatHistory(next)) setStorageWarning(true);
      return next;
    });
  }

  function handleNewConversation() {
    persistChatHistory([]);
    setChatMessages([]);
  }

  function handleClearPersonalData() {
    clearPersonalChatData();
    setProfile(DEFAULT_USER_PROFILE);
    setChatMessages([]);
  }

  function handleSubmitBadReplyReport(report: BadReplyReport) {
    setBadReplyReports((prev) => {
      const next = [report, ...prev];
      if (!persistBadReplyReports(next)) setStorageWarning(true);
      return next;
    });
  }

  function handleDeleteBadReplyReport(id: string) {
    setBadReplyReports((prev) => {
      const next = prev.filter((r) => r.id !== id);
      if (!persistBadReplyReports(next)) setStorageWarning(true);
      return next;
    });
  }

  function handleTranslateReply(text: string) {
    setPendingTranslateText(text);
    setView('translate');
  }

  function handleTranslationSuccess(item: HistoryItem) {
    setHistory((prev) => {
      const next = [item, ...prev].slice(0, 10);
      if (!persistHistory(next)) setStorageWarning(true);
      return next;
    });
  }

  function handleClearHistory() {
    persistHistory([]);
    setHistory([]);
  }

  function handleSubmitReport(report: BadTranslationReport) {
    setReports((prev) => {
      const next = [report, ...prev];
      if (!persistReports(next)) setStorageWarning(true);
      return next;
    });
  }

  function handleDeleteReport(id: string) {
    setReports((prev) => {
      const next = prev.filter((r) => r.id !== id);
      if (!persistReports(next)) setStorageWarning(true);
      return next;
    });
  }

  function handleUpdateChatEvaluation(
    modelChoice: ModelChoice,
    caseId: string,
    patch: Partial<ChatTestEvaluation>,
  ) {
    setChatEvaluations((prev) => {
      const next = mergeChatTestEvaluation(prev, modelChoice, caseId, patch);
      if (!persistChatTestEvaluations(next)) setStorageWarning(true);
      return next;
    });
  }

  function handleResetChatEvaluations(modelChoice: ModelChoice) {
    setChatEvaluations((prev) => {
      const next = removeChatTestEvaluationsForModel(prev, modelChoice);
      if (!persistChatTestEvaluations(next)) setStorageWarning(true);
      return next;
    });
  }

  function handleUpdateEvaluation(
    modelChoice: ModelChoice,
    phraseId: string,
    patch: Partial<TestPhraseEvaluation>,
  ) {
    setEvaluations((prev) => {
      const next = mergeTestEvaluation(prev, modelChoice, phraseId, patch);
      if (!persistTestEvaluations(next)) setStorageWarning(true);
      return next;
    });
  }

  function handleResetEvaluations(modelChoice: ModelChoice) {
    setEvaluations((prev) => {
      const next = removeTestEvaluationsForModel(prev, modelChoice);
      if (!persistTestEvaluations(next)) setStorageWarning(true);
      return next;
    });
  }

  return (
    <div className="flex min-h-screen flex-col pb-20 md:pb-0">
      {/* Header (3-zone top bar) */}
      <header className="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-6 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setView('chat')}
            className="flex shrink-0 items-center gap-2.5 rounded-lg"
            aria-label="Mukwano-Rafiki home"
          >
            <BrandMark className="h-7 w-8" />
            <span className="font-display text-[1.35rem] font-semibold tracking-tight text-ink">
              Mukwano-Rafiki
            </span>
          </button>

          <nav
            className="ml-2 hidden flex-1 items-center gap-1 md:flex"
            aria-label="Primary navigation"
          >
            {PRIMARY_NAV.map((item) => (
              <NavLink
                key={item.view}
                label={item.label}
                active={view === item.view}
                onClick={() => setView(item.view)}
              />
            ))}
            <span className="mx-3 h-5 w-px bg-line-strong" aria-hidden="true" />
            <span className="eyebrow mr-1 hidden lg:inline">Review</span>
            {REVIEW_NAV.map((item) => (
              <NavLink
                key={item.view}
                label={item.label}
                active={view === item.view}
                quiet
                onClick={() => setView(item.view)}
              />
            ))}
          </nav>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            className="btn btn-quiet ml-auto !min-h-[40px] !w-10 !px-0 md:ml-0"
          >
            {theme === 'dark' ? (
              <Sun className="h-[18px] w-[18px]" aria-hidden="true" />
            ) : (
              <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
        {storageWarning && (
          <div
            role="status"
            className="mb-4 flex items-center gap-2 rounded-[10px] border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Browser storage is full or disabled. Data remains active in this tab—export CSV before closing.
            </span>
          </div>
        )}

        {view === 'chat' && (
          <ChatView
            profile={profile}
            messages={chatMessages}
            onSaveProfile={handleSaveProfile}
            onAddMessages={handleAddChatMessages}
            onNewConversation={handleNewConversation}
            onClearPersonalData={handleClearPersonalData}
            onSubmitBadReplyReport={handleSubmitBadReplyReport}
            onTranslateReply={handleTranslateReply}
            onNavigateToResults={() => setView('results')}
          />
        )}

        {view === 'translate' && (
          <TranslatorView
            history={history}
            initialText={pendingTranslateText}
            onConsumeInitialText={() => setPendingTranslateText(null)}
            onTranslationSuccess={handleTranslationSuccess}
            onClearHistory={handleClearHistory}
            onSubmitReport={handleSubmitReport}
            onNavigateToReports={() => setView('results')}
          />
        )}

        {view === 'live' && <LiveTranslatorView />}

        {(view === 'test' || view === 'results') && (
          <div
            className="mb-6 inline-flex rounded-xl border border-line bg-sunken p-1 md:hidden"
            role="tablist"
            aria-label="Review"
          >
            {REVIEW_NAV.map((item) => (
              <button
                key={item.view}
                type="button"
                role="tab"
                aria-selected={view === item.view}
                onClick={() => setView(item.view)}
                className={`min-h-[40px] rounded-lg px-4 text-sm font-semibold transition-colors ${
                  view === item.view ? 'bg-surface text-ink shadow-sm' : 'text-ink-2'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}

        {view === 'test' && (
          <TestModeView
            chatEvaluations={chatEvaluations}
            evaluations={evaluations}
            modelConfig={modelConfig}
            onUpdateChatEvaluation={handleUpdateChatEvaluation}
            onUpdateEvaluation={handleUpdateEvaluation}
            onResetChatEvaluations={handleResetChatEvaluations}
            onResetEvaluations={handleResetEvaluations}
            onNavigateToResults={() => setView('results')}
          />
        )}

        {view === 'results' && (
          <ResultsView
            chatEvaluations={chatEvaluations}
            badReplyReports={badReplyReports}
            evaluations={evaluations}
            reports={reports}
            modelConfig={modelConfig}
            onDeleteBadReplyReport={handleDeleteBadReplyReport}
            onDeleteReport={handleDeleteReport}
            onNavigateToTest={() => setView('test')}
          />
        )}
      </main>

      {/* Footer Note */}
      <footer className="border-t border-line pb-24 pt-5 md:pb-6">
        <p className="mx-auto max-w-6xl px-4 text-xs leading-relaxed text-ink-2 sm:px-6">
          Mukwano-Rafiki gives general information only. It is not medical, legal or financial
          advice. For anything urgent or serious, see a clinic or a trusted professional.
        </p>
      </footer>

      {/* Mobile Fixed Bottom Thumb Navigation (< md, 64px <= 15% mobile viewport cap) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid h-16 grid-cols-4 border-t border-line bg-paper/95 backdrop-blur-md md:hidden"
      >
        {MOBILE_NAV.map((item) => {
          const active = item.views.includes(view);
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => setView(item.views[0])}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
                active ? 'text-ink' : 'text-ink-3'
              }`}
            >
              {active && (
                <span
                  className="absolute inset-x-6 top-0 h-[3px] rounded-b-full bg-sun"
                  aria-hidden="true"
                />
              )}
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
