import React, { createContext, useContext, useEffect, useState } from 'react';
import { setLocale } from '@arcgis/core/intl';
import translations from './translations.json';

// Add translations and an entry here to support another language.
export const languages = {
    de: 'Deutsch',
    en: 'English',
    fr: 'Français',
    it: 'Italiano',
};
export type Language = keyof typeof languages;
export type TranslationKey = keyof typeof translations;
const translationEntries: Record<string, Partial<Record<Language, string>>> =
    translations;

export function isLanguage(value: string | null): value is Language {
    return (
        value !== null && Object.prototype.hasOwnProperty.call(languages, value)
    );
}

// A missing translation falls back to English; custom labels are returned unchanged.
export function translate(language: Language, key: string): string {
    return (
        translationEntries[key]?.[language] ??
        translationEntries[key]?.en ??
        key
    );
}

function initialLanguage(): Language {
    try {
        const saved = localStorage.getItem('globe-language');
        if (isLanguage(saved)) return saved;
    } catch {
        /* The app also works when browser storage is disabled. */
    }
    const browserLanguage = navigator.language.split('-')[0].toLowerCase();
    return isLanguage(browserLanguage) ? browserLanguage : 'en';
}

const LanguageContext = createContext<{
    language: Language;
    setLanguage: (language: Language) => void;
} | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
    const [language, setLanguage] = useState<Language>(initialLanguage);
    useEffect(() => {
        document.documentElement.lang = language;
        document.title = translate(language, 'appTitle');
        // ArcGIS translates its own buttons, forms, and dates using this locale.
        setLocale(language);
        try {
            localStorage.setItem('globe-language', language);
        } catch {
            /* Saving a preference is optional. */
        }
    }, [language]);
    return (
        <LanguageContext.Provider value={{ language, setLanguage }}>
            {children}
        </LanguageContext.Provider>
    );
}

// Example: const { t } = useTranslation(); then render t('instructions').
export function useTranslation() {
    const context = useContext(LanguageContext);
    if (!context) throw new Error('useTranslation needs a LanguageProvider.');
    return { ...context, t: (key: string) => translate(context.language, key) };
}
