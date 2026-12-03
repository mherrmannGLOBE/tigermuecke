import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { LanguageProvider } from './i18n';
import esriConfig from '@arcgis/core/config.js';
import { setAssetPath as setChartAssetPath } from '@arcgis/charts-components';
import { setAssetPath as setMapAssetPath } from '@arcgis/map-components';
import { setAssetPath as setCalciteAssetPath } from '@esri/calcite-components';
import { setAssetPath as setCommonAssetPath } from '@arcgis/common-components';

// Map components load their own styles, including Calcite.
import './styles.css';

// Webpack copies these runtime files into dist/assets when building.
esriConfig.assetsPath = new URL('./assets/core/', document.baseURI).href;
setMapAssetPath(new URL('./assets/map-components/', document.baseURI).href);
setCalciteAssetPath(new URL('./assets/calcite/', document.baseURI).href);
setCommonAssetPath(new URL('./assets/common/', document.baseURI).href);
setChartAssetPath(new URL('./assets/charts/', document.baseURI).href);

const container = document.getElementById('root');
if (!container)
    throw new Error('The HTML page needs an element with id="root".');

createRoot(container).render(
    <React.StrictMode>
        <LanguageProvider>
            <App />
        </LanguageProvider>
    </React.StrictMode>
);
