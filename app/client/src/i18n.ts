import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import nl from './locales/nl.json';

export type Language = 'nl' | 'en';

// Dutch unless the phone asks for English.
export function phoneLanguage(): Language {
  return navigator.language.toLowerCase().startsWith('en') ? 'en' : 'nl';
}

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, nl: { translation: nl } },
  lng: phoneLanguage(),
  fallbackLng: 'en',
  initAsync: false,
  interpolation: { escapeValue: false },
});

export default i18n;
