import {
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Flame,
  Keyboard,
  Moon,
  Sun,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { ActiveTab, SoundProfile, ThemeMode } from '../types';

interface TopNavProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  soundProfile: SoundProfile;
  onSoundProfileChange: (profile: SoundProfile) => void;
  volume: number;
  onVolumeChange: (vol: number) => void;
  mistakeCount: number;
  onOpenSync: () => void;
  dimmed?: boolean;
}

const SOUND_OPTIONS: Array<{ value: SoundProfile; label: string }> = [
  { value: 'thocky', label: '红轴闷响' },
  { value: 'tactile', label: '茶轴段落' },
  { value: 'clicky', label: '青轴清脆' },
  { value: 'soft', label: '静音柔和' },
  { value: 'off', label: '关闭音效' },
];

export function TopNav({
  activeTab,
  onTabChange,
  theme,
  onToggleTheme,
  soundProfile,
  onSoundProfileChange,
  volume,
  onVolumeChange,
  mistakeCount,
  onOpenSync,
  dimmed = false,
}: TopNavProps) {
  return (
    <header className={`top-nav${dimmed ? ' dimmed' : ''}`}>
      <div className="brand">
        <span className="brand-mark">
          <Keyboard size={16} />
        </span>
        <span>Qwerty Studio</span>
      </div>

      <nav className="nav-tabs" aria-label="主导航">
        <button
          type="button"
          className={`nav-tab${activeTab === 'practice' ? ' active' : ''}`}
          onClick={() => onTabChange('practice')}
        >
          <Keyboard size={14} />
          练习
        </button>
        <button
          type="button"
          className={`nav-tab${activeTab === 'drill' ? ' active' : ''}`}
          onClick={() => onTabChange('drill')}
        >
          <Zap size={14} />
          连击特训
        </button>
        <button
          type="button"
          className={`nav-tab${activeTab === 'dictionaries' ? ' active' : ''}`}
          onClick={() => onTabChange('dictionaries')}
        >
          <BookOpen size={14} />
          词库
        </button>
        <button
          type="button"
          className={`nav-tab${activeTab === 'analytics' ? ' active' : ''}`}
          onClick={() => onTabChange('analytics')}
        >
          <BarChart3 size={14} />
          热区统计
        </button>
        <button
          type="button"
          className={`nav-tab${activeTab === 'mistakes' ? ' active' : ''}`}
          onClick={() => onTabChange('mistakes')}
        >
          <Flame size={14} />
          错词本
          {mistakeCount > 0 && <span className="nav-badge">{mistakeCount}</span>}
        </button>
      </nav>

      <div className="nav-controls">
        <div className="sound-control" title="机械键盘敲击音效">
          {soundProfile === 'off' || volume === 0 ? (
            <VolumeX size={14} color="var(--text-muted)" />
          ) : (
            <Volume2 size={14} color="var(--text-secondary)" />
          )}
          <select
            className="sound-select"
            value={soundProfile}
            onChange={(e) => onSoundProfileChange(e.target.value as SoundProfile)}
            aria-label="轴体音效"
          >
            {SOUND_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          {soundProfile !== 'off' && (
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(volume * 100)}
              onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
              className="volume-slider"
              aria-label="音效音量"
            />
          )}
        </div>

        <button
          type="button"
          className="icon-btn"
          onClick={onOpenSync}
          title="个人档案同步 (profile.json)"
          aria-label="个人档案同步"
        >
          <ArrowLeftRight size={15} />
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onToggleTheme}
          title={theme === 'dark' ? '切换浅色纸感主题' : '切换柔和深色主题'}
          aria-label="切换主题"
        >
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </button>
      </div>
    </header>
  );
}
