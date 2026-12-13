import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { StyleSheet, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LightColors, DarkColors } from '../constants/theme';
import { createCommonStyles, CommonStyles } from '../constants/commonStyles';

type ThemeMode = 'dark' | 'light';

export type ThemeContextValue = {
  themeMode: ThemeMode;
  colors: typeof LightColors;
  toggleTheme: () => void;
};

export const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const systemScheme = useColorScheme();
  // null until the user picks a theme: until then the OS scheme decides, and it
  // keeps deciding if the user changes it mid-session.
  const [chosenMode, setChosenMode] = useState<ThemeMode | null>(null);

  useEffect(() => {
    async function loadTheme() {
      try {
        const storedTheme = await AsyncStorage.getItem('vp_crm_theme');
        if (storedTheme === 'light' || storedTheme === 'dark') {
          setChosenMode(storedTheme);
        }
      } catch (err) {
        console.error('Failed to load theme preference:', err);
      }
    }
    loadTheme();
  }, []);

  const themeMode: ThemeMode = chosenMode ?? (systemScheme === 'dark' ? 'dark' : 'light');

  const toggleTheme = async () => {
    try {
      const newTheme = themeMode === 'dark' ? 'light' : 'dark';
      setChosenMode(newTheme);
      await AsyncStorage.setItem('vp_crm_theme', newTheme);
    } catch (err) {
      console.error('Failed to save theme preference:', err);
    }
  };

  const colors = themeMode === 'dark' ? DarkColors : LightColors;

  return (
    <ThemeContext.Provider value={{ themeMode, colors, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};

export function useStyles<T extends StyleSheet.NamedStyles<T>>(
  creator: (colors: typeof LightColors) => T
) {
  const { colors } = useTheme();
  return useMemo(() => ({ ...createCommonStyles(colors), ...creator(colors) }) as T & CommonStyles, [colors]);
}
