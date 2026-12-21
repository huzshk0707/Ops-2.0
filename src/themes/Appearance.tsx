import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { ChevronDown, Palette } from 'lucide-react';

type Appearance = 'classic' | 'doom';
const preference = 'ops.appearance.v1';
const AppearanceContext = createContext<{
  theme: Appearance;
  change: (theme: Appearance) => void;
}>({ theme: 'classic', change: () => {} });

function savedTheme(): Appearance {
  try {
    return localStorage.getItem(preference) === 'classic' ? 'classic' : 'doom';
  } catch {
    return 'doom';
  }
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState(savedTheme);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  function change(next: Appearance) {
    setTheme(next);
    try {
      localStorage.setItem(preference, next);
    } catch {
      // Browsers that block storage can still change the current view.
    }
  }

  return <AppearanceContext.Provider value={{ theme, change }}>{children}</AppearanceContext.Provider>;
}

export function useAppearance() {
  return useContext(AppearanceContext).theme;
}

export function ThemePicker() {
  const { theme, change } = useContext(AppearanceContext);
  return (
    <label className="theme-picker" title="Appearance theme">
      <Palette size={16} aria-hidden />
      <span>{theme === 'doom' ? 'Doom' : 'Classic'}</span>
      <ChevronDown size={14} aria-hidden />
      <select
        aria-label="Appearance theme"
        value={theme}
        onChange={(event) => change(event.target.value === 'classic' ? 'classic' : 'doom')}
      >
        <option value="doom">Doom</option>
        <option value="classic">Classic</option>
      </select>
    </label>
  );
}
