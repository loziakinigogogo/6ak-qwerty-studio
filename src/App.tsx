import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import { soundEngine } from './audio/soundEngine';
import { AnalyticsView } from './components/AnalyticsView';
import { DictionaryManager } from './components/DictionaryManager';
import { DrillHub } from './components/DrillHub';
import { MistakesView } from './components/MistakesView';
import { ProfileSyncModal } from './components/ProfileSyncModal';
import { TopNav } from './components/TopNav';
import { TypingStage } from './components/TypingStage';
import type {
  ActiveTab,
  DictionaryItem,
  DrillLaunchConfig,
  DrillPacePreset,
  SoundProfile,
  ThemeMode,
  UserPreferences,
  WordItem,
} from './types';

const VALID_CHAPTER_SIZES = [10, 20, 30, 50];
const VALID_DRILL_PACES: DrillPacePreset[] = ['relaxed', 'recommended', 'advanced', 'sprint'];

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('practice');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('qs_theme');
    return saved === 'light' ? 'light' : 'dark';
  });
  const [soundProfile, setSoundProfile] = useState<SoundProfile>(() => {
    const saved = localStorage.getItem('qs_sound_profile') as SoundProfile | null;
    if (saved && ['thocky', 'clicky', 'tactile', 'soft', 'off'].includes(saved)) {
      return saved;
    }
    return 'thocky';
  });
  const [volume, setVolume] = useState<number>(() => {
    const saved = localStorage.getItem('qs_volume');
    const n = saved !== null ? Number(saved) : 0.65;
    return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.65;
  });
  const [chapterSize, setChapterSize] = useState<number>(() => {
    const saved = Number(localStorage.getItem('qs_chapter_size'));
    return VALID_CHAPTER_SIZES.includes(saved) ? saved : 20;
  });
  const [showPhonetic, setShowPhonetic] = useState<boolean>(
    () => localStorage.getItem('qs_show_phonetic') !== '0'
  );
  const [showTranslation, setShowTranslation] = useState<boolean>(
    () => localStorage.getItem('qs_show_translation') !== '0'
  );
  const [confirmWithEnter, setConfirmWithEnter] = useState<boolean>(
    () => localStorage.getItem('qs_confirm_with_enter') !== '0'
  );
  const [drillPacePreset, setDrillPacePreset] = useState<DrillPacePreset>(() => {
    const saved = localStorage.getItem('qs_drill_pace_preset') as DrillPacePreset | null;
    return saved && VALID_DRILL_PACES.includes(saved) ? saved : 'recommended';
  });

  const [dictionaries, setDictionaries] = useState<DictionaryItem[]>([]);
  const [activeSlug, setActiveSlug] = useState<string>(
    () => localStorage.getItem('qs_active_slug') || 'en-core'
  );
  const [practiceMistakes, setPracticeMistakes] = useState<WordItem[] | null>(null);
  const [pendingDrillLaunch, setPendingDrillLaunch] = useState<DrillLaunchConfig | null>(null);
  const [drillHubResetKey, setDrillHubResetKey] = useState<number>(0);
  const [isFocusTyping, setIsFocusTyping] = useState<boolean>(false);
  const [syncModalOpen, setSyncModalOpen] = useState<boolean>(false);
  const [dataVersion, setDataVersion] = useState<number>(0);
  const prefsHydratedRef = useRef<boolean>(false);
  const skipNextPrefSyncRef = useRef<boolean>(false);

  const applyPreferences = useCallback((prefs: UserPreferences) => {
    if (prefs.theme === 'light' || prefs.theme === 'dark') {
      setTheme(prefs.theme);
    }
    if (
      prefs.soundProfile &&
      ['thocky', 'clicky', 'tactile', 'soft', 'off'].includes(prefs.soundProfile)
    ) {
      setSoundProfile(prefs.soundProfile);
    }
    if (typeof prefs.volume === 'number' && Number.isFinite(prefs.volume)) {
      setVolume(Math.max(0, Math.min(1, prefs.volume)));
    }
    if (typeof prefs.chapterSize === 'number' && prefs.chapterSize >= 5 && prefs.chapterSize <= 100) {
      setChapterSize(prefs.chapterSize);
    }
    if (typeof prefs.showPhonetic === 'boolean') {
      setShowPhonetic(prefs.showPhonetic);
    }
    if (typeof prefs.showTranslation === 'boolean') {
      setShowTranslation(prefs.showTranslation);
    }
    if (typeof prefs.confirmWithEnter === 'boolean') {
      setConfirmWithEnter(prefs.confirmWithEnter);
    }
    if (typeof prefs.activeSlug === 'string' && prefs.activeSlug.trim()) {
      setActiveSlug(prefs.activeSlug.trim());
    }
    if (prefs.drillPacePreset && VALID_DRILL_PACES.includes(prefs.drillPacePreset)) {
      setDrillPacePreset(prefs.drillPacePreset);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void api
      .getPreferences()
      .then((res) => {
        if (cancelled) return;
        const prefs = res.preferences || {};
        if (Object.keys(prefs).length > 0) {
          skipNextPrefSyncRef.current = true;
          applyPreferences(prefs);
        } else {
          void api.updatePreferences({
            theme,
            soundProfile,
            volume,
            chapterSize,
            showPhonetic,
            showTranslation,
            confirmWithEnter,
            activeSlug,
            drillPacePreset,
          });
        }
        prefsHydratedRef.current = true;
      })
      .catch(() => {
        prefsHydratedRef.current = true;
      });
    return () => {
      cancelled = true;
    };
    // Run once on mount to hydrate server preferences
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('qs_theme', theme);
  }, [theme]);

  useEffect(() => {
    soundEngine.setProfile(soundProfile);
    localStorage.setItem('qs_sound_profile', soundProfile);
  }, [soundProfile]);

  useEffect(() => {
    soundEngine.setVolume(volume);
    localStorage.setItem('qs_volume', String(volume));
  }, [volume]);

  useEffect(() => {
    localStorage.setItem('qs_chapter_size', String(chapterSize));
  }, [chapterSize]);

  useEffect(() => {
    localStorage.setItem('qs_show_phonetic', showPhonetic ? '1' : '0');
  }, [showPhonetic]);

  useEffect(() => {
    localStorage.setItem('qs_show_translation', showTranslation ? '1' : '0');
  }, [showTranslation]);

  useEffect(() => {
    localStorage.setItem('qs_confirm_with_enter', confirmWithEnter ? '1' : '0');
  }, [confirmWithEnter]);

  useEffect(() => {
    if (activeSlug) localStorage.setItem('qs_active_slug', activeSlug);
  }, [activeSlug]);

  useEffect(() => {
    localStorage.setItem('qs_drill_pace_preset', drillPacePreset);
  }, [drillPacePreset]);

  useEffect(() => {
    if (!prefsHydratedRef.current) return;
    if (skipNextPrefSyncRef.current) {
      skipNextPrefSyncRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      void api
        .updatePreferences({
          theme,
          soundProfile,
          volume,
          chapterSize,
          showPhonetic,
          showTranslation,
          confirmWithEnter,
          activeSlug,
          drillPacePreset,
        })
        .catch(() => {
          // keep local state working even if backend is temporarily unavailable
        });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [
    theme,
    soundProfile,
    volume,
    chapterSize,
    showPhonetic,
    showTranslation,
    confirmWithEnter,
    activeSlug,
    drillPacePreset,
  ]);

  const refreshDictionaries = useCallback(async () => {
    try {
      const res = await api.getDictionaries();
      setDictionaries(res.dictionaries);
      if (res.dictionaries.length > 0) {
        const exists = res.dictionaries.some((d) => d.slug === activeSlug);
        if (!exists) {
          setActiveSlug(res.dictionaries[0].slug);
        }
      }
    } catch (err) {
      console.error('获取词库列表失败:', err);
    }
  }, [activeSlug]);

  useEffect(() => {
    void refreshDictionaries();
  }, [refreshDictionaries]);

  const totalMistakeCount = useMemo(
    () => dictionaries.reduce((sum, d) => sum + Number(d.mistakeCount || 0), 0),
    [dictionaries]
  );

  const activeDictLanguage = useMemo(() => {
    const found = dictionaries.find((d) => d.slug === activeSlug);
    return found?.language || 'en';
  }, [dictionaries, activeSlug]);

  const handleTabChange = (tab: ActiveTab) => {
    if (tab === 'drill' && activeTab === 'drill') {
      setDrillHubResetKey((k) => k + 1);
    }
    setActiveTab(tab);
    setIsFocusTyping(false);
    if (tab !== 'practice') {
      setPracticeMistakes(null);
    }
  };

  const handlePracticeMistakes = (words: WordItem[]) => {
    setPracticeMistakes(words);
    setActiveTab('practice');
  };

  const handleStartDrill = (config: DrillLaunchConfig) => {
    setPracticeMistakes(null);
    setIsFocusTyping(false);
    setPendingDrillLaunch(config);
    setActiveTab('drill');
  };

  const handleProfileImported = (prefs: UserPreferences) => {
    skipNextPrefSyncRef.current = true;
    applyPreferences(prefs);
    void refreshDictionaries();
    setDataVersion((v) => v + 1);
  };

  return (
    <div className="app-shell">
      <TopNav
        activeTab={activeTab}
        onTabChange={handleTabChange}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        soundProfile={soundProfile}
        onSoundProfileChange={setSoundProfile}
        volume={volume}
        onVolumeChange={setVolume}
        mistakeCount={totalMistakeCount}
        onOpenSync={() => setSyncModalOpen(true)}
        dimmed={(activeTab === 'practice' || activeTab === 'drill') && isFocusTyping}
      />

      <main className="main-content">
        {activeTab === 'practice' && (
          <TypingStage
            key={`practice-${dataVersion}`}
            dictionaries={dictionaries}
            activeSlug={activeSlug}
            onSelectSlug={setActiveSlug}
            chapterSize={chapterSize}
            onChapterSizeChange={setChapterSize}
            showPhonetic={showPhonetic}
            onTogglePhonetic={() => setShowPhonetic((v) => !v)}
            showTranslation={showTranslation}
            onToggleTranslation={() => setShowTranslation((v) => !v)}
            confirmWithEnter={confirmWithEnter}
            onToggleConfirmWithEnter={() => setConfirmWithEnter((v) => !v)}
            practiceMistakes={practiceMistakes}
            onExitMistakesMode={() => setPracticeMistakes(null)}
            onDataChanged={() => void refreshDictionaries()}
            onFocusChange={setIsFocusTyping}
          />
        )}

        {activeTab === 'drill' && (
          <DrillHub
            key={`drill-hub-${dataVersion}`}
            activeDictLanguage={activeDictLanguage}
            pendingLaunch={pendingDrillLaunch}
            onConsumePendingLaunch={() => setPendingDrillLaunch(null)}
            resetSignal={drillHubResetKey}
            pacePreset={drillPacePreset}
            onPacePresetChange={setDrillPacePreset}
            onNavigateAnalytics={() => {
              setIsFocusTyping(false);
              setActiveTab('analytics');
            }}
            onDataChanged={() => void refreshDictionaries()}
            onFocusChange={setIsFocusTyping}
          />
        )}

        {activeTab === 'dictionaries' && (
          <DictionaryManager
            dictionaries={dictionaries}
            activeSlug={activeSlug}
            onSelectSlug={setActiveSlug}
            onDataChanged={() => void refreshDictionaries()}
          />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsView
            key={`analytics-${dataVersion}`}
            dictionaries={dictionaries}
            activeDictLanguage={activeDictLanguage}
            onStartDrill={handleStartDrill}
            onOpenDrillHub={() => {
              setIsFocusTyping(false);
              setActiveTab('drill');
            }}
          />
        )}

        {activeTab === 'mistakes' && (
          <MistakesView
            key={`mistakes-${dataVersion}`}
            dictionaries={dictionaries}
            onPracticeMistakes={handlePracticeMistakes}
            onDataChanged={() => void refreshDictionaries()}
          />
        )}
      </main>

      <ProfileSyncModal
        open={syncModalOpen}
        onClose={() => setSyncModalOpen(false)}
        onImported={handleProfileImported}
      />
    </div>
  );
}

export default App;
