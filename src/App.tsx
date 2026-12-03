import React from 'react';
import MapView from './MapView';
import { isLanguage, languages, useTranslation } from './i18n';

export default function App() {
    const { language, setLanguage, t } = useTranslation();
    return (
        <main className="app">
            <header className="app-header">
                <div>
                    <h1>{t('appTitle')}</h1>
                </div>
                <label className="language-selector">
                    <span>{t('language')}</span>
                    <select
                        value={language}
                        onChange={(event) => {
                            if (isLanguage(event.target.value))
                                setLanguage(event.target.value);
                        }}
                    >
                        {Object.entries(languages).map(([code, name]) => (
                            <option key={code} value={code}>
                                {name}
                            </option>
                        ))}
                    </select>
                </label>
            </header>
            <MapView />
        </main>
    );
}
