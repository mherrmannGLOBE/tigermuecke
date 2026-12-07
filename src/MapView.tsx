/// <reference types="@arcgis/map-components/types/react" />
/// <reference types="@arcgis/charts-components/types/react" />
import React, { useEffect, useMemo, useRef, useState } from 'react';
import FeatureLayer from '@arcgis/core/layers/FeatureLayer.js';
import type Graphic from '@arcgis/core/Graphic.js';
import UniqueValueRenderer from '@arcgis/core/renderers/UniqueValueRenderer.js';
import SimpleRenderer from '@arcgis/core/renderers/SimpleRenderer.js';
import SimpleMarkerSymbol from '@arcgis/core/symbols/SimpleMarkerSymbol.js';
import TimeExtent from '@arcgis/core/time/TimeExtent.js';
import { createModel } from '@arcgis/charts-components/model/shared/setup-utils';
import '@arcgis/charts-components/components/arcgis-chart';
import type { ArcgisChart } from '@arcgis/charts-components/components/arcgis-chart';

type CategoryChartModel = Awaited<ReturnType<typeof createModel<'pieChart'>>>;
import { useTranslation, translate, Language } from './i18n';
import {
    breedingSites,
    formSections,
    type FormField,
    type DaysField,
    type PhotoField,
} from './formConfig';
import EntryPanel, { type EntryTarget } from './EntryPanel';

// These imports register the custom HTML elements used in the TSX below.
import '@arcgis/map-components/components/arcgis-map';
import '@arcgis/map-components/components/arcgis-zoom';
import '@arcgis/map-components/components/arcgis-home';
import '@arcgis/map-components/components/arcgis-locate';
import '@arcgis/map-components/components/arcgis-expand';
import '@arcgis/map-components/components/arcgis-legend';
import '@arcgis/map-components/components/arcgis-popup';
import '@arcgis/map-components/components/arcgis-time-bar';
import '@arcgis/map-components/components/arcgis-time-bar-slider';
import type { ArcgisMap } from '@arcgis/map-components/components/arcgis-map';
import type { ArcgisPopup } from '@arcgis/map-components/components/arcgis-popup';

// START HERE: change these settings to use your own ArcGIS Online data.
// The entry form (fields, choice lists) is configured in src/formConfig.ts.
// Copy the item ID from the ArcGIS Online item page: .../home/item.html?id=YOUR_ID.
// This is the item ID, not a web map ID or a service URL.
const mapConfig = {
    featureLayerItemId: 'df98584392c148bb9d88a2b30ba7d091',
    // An item can contain several layers. Choose the layer number within it.
    layerId: 0,
    layerTitleKey: 'layerTitle',

    // Longitude comes first, then latitude. This view starts over Switzerland.
    center: [8.2, 46.8],
    zoom: 8,

    // This basemap works without an API key for this starter.
    basemap: 'topo',

    // Map colors, legend and pie chart: one color per breeding site type.
    // Values must match the codes in src/formConfig.ts (breedingSites).
    categoryRenderer: {
        field: 'breedingSite',
        values: breedingSites.map((site) => ({
            value: site.code,
            labelKey: site.labelKey,
            color: (
                {
                    flowerPot: '#E69F00',
                    rainBarrel: '#0072B2',
                    birdBath: '#56B4E9',
                    gutter: '#009E73',
                    cupsTyres: '#CC79A7',
                    drain: '#D55E00',
                    wallHole: '#8C6D31',
                    tarp: '#000000',
                } as Record<string, string>
            )[site.code],
        })),
        defaultColor: '#808080',
        defaultLabelKey: 'noBreedingSite',
    },

    // Braces insert an attribute from the clicked feature.
    popupTitle: '{name}',

    // Show the "New entry" button and the "Edit" button in popups.
    // Saving goes directly to ArcGIS Online; the layer's editing settings decide what is allowed.
    allowEntries: true,

    // The time slider reads the layer's time settings from ArcGIS Online.
    // In ArcGIS Online, enable time using dateObservation to show the slider.
    // Having a date field alone does not enable time on the layer.
    // Set this to false if your layer has no time data.
    showTimeBar: true,
};

const editActionId = 'edit-entry';

// Builds the popup, colors and legend in the selected language.
// Field names and stored codes are data; only labels are translated.
function updateLayerLabels(layer: FeatureLayer, language: Language) {
    const t = (key: string) => translate(language, key);
    const exists = (name: string) =>
        !layer.loaded || !!layer.fieldsIndex.get(name);
    const supportsPhotos =
        !layer.loaded || !!layer.capabilities?.data.supportsAttachment;
    const popupExpressions: {
        name: string;
        title: string;
        expression: string;
    }[] = [];

    // Choice fields store codes; an Arcade expression shows the translated label.
    function popupField(field: FormField | DaysField | PhotoField) {
        if (field.kind === 'photos' || !exists(field.fieldName)) return [];
        const label = t(field.labelKey);
        if (field.kind === 'choice' || field.kind === 'radio') {
            const name = `label_${field.fieldName}`;
            const pairs = (field.choices ?? [])
                .map(
                    (c) =>
                        `${JSON.stringify(c.code)}, ${JSON.stringify(
                            t(c.labelKey)
                        )}`
                )
                .join(', ');
            popupExpressions.push({
                name,
                title: label,
                expression: `Decode($feature.${field.fieldName}, ${pairs}, $feature.${field.fieldName})`,
            });
            return [{ fieldName: `expression/${name}`, label }];
        }
        const format =
            field.kind === 'dateTime'
                ? { dateFormat: 'short-date-short-time' as const }
                : field.kind === 'date'
                ? { dateFormat: 'short-date' as const }
                : field.kind === 'count' || field.kind === 'days'
                ? { places: 0, digitSeparator: true }
                : undefined;
        return [{ fieldName: field.fieldName, label, format }];
    }

    const popupContent = formSections
        .map((section) => ({
            type: 'fields' as const,
            title: t(section.labelKey),
            fieldInfos: section.fields.flatMap(popupField),
        }))
        .filter((content) => content.fieldInfos.length > 0);

    layer.title = t(mapConfig.layerTitleKey);
    const defaultSymbol = new SimpleMarkerSymbol({
        color: mapConfig.categoryRenderer.defaultColor,
        size: 11,
        outline: { color: 'white', width: 1.5 },
    });
    // Without the color field in the layer, all points get the default color.
    layer.renderer = exists(mapConfig.categoryRenderer.field)
        ? new UniqueValueRenderer({
              field: mapConfig.categoryRenderer.field,
              defaultLabel: t(mapConfig.categoryRenderer.defaultLabelKey),
              defaultSymbol,
              uniqueValueInfos: mapConfig.categoryRenderer.values.map(
                  (category) => ({
                      value: category.value,
                      label: t(category.labelKey),
                      symbol: new SimpleMarkerSymbol({
                          color: category.color,
                          size: 11,
                          outline: { color: 'white', width: 1.5 },
                      }),
                  })
              ),
          })
        : new SimpleRenderer({
              symbol: defaultSymbol,
              label: t(mapConfig.layerTitleKey),
          });
    layer.popupTemplate = {
        title: mapConfig.popupTitle,
        expressionInfos: popupExpressions,
        content: [
            ...popupContent,
            ...(supportsPhotos ? [{ type: 'attachments' as const }] : []),
        ],
        actions: mapConfig.allowEntries
            ? [
                  {
                      type: 'button' as const,
                      id: editActionId,
                      title: t('editEntry'),
                      icon: 'pencil',
                  },
              ]
            : [],
    };
}

// Pie chart slices show stored codes; replace them with translated labels.
async function relabelChart(model: CategoryChartModel, language: Language) {
    const t = (key: string) => translate(language, key);
    for (let i = 0; i < model.getSlicesLength(); i++) {
        const original = model.getOriginalSliceName(i);
        const site = breedingSites.find(
            (s) =>
                s.code === original || translate('de', s.labelKey) === original
        );
        model.setSliceName(
            site
                ? t(site.labelKey)
                : t(mapConfig.categoryRenderer.defaultLabelKey),
            i
        );
    }
    await model.update();
}

export default function MapView() {
    const { language, t } = useTranslation();
    const mapElement = useRef<ArcgisMap>(null);
    const popupElement = useRef<ArcgisPopup>(null);
    const chartElement = useRef<ArcgisChart>(null);
    const request = useRef<AbortController | null>(null);
    const [chartModel, setChartModel] = useState<CategoryChartModel>();
    const [chartError, setChartError] = useState(false);
    const [status, setStatus] = useState('loading');
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [layerReady, setLayerReady] = useState(false);
    const [entry, setEntry] = useState<EntryTarget | null>(null);
    const [fullTimeExtent, setFullTimeExtent] = useState<TimeExtent | null>(
        null
    );
    // Async callbacks read the current language from here.
    const languageRef = useRef(language);
    languageRef.current = language;

    // Create one layer for this map; React renders the controls below.
    const [layer] = useState(
        () =>
            new FeatureLayer({
                portalItem: { id: mapConfig.featureLayerItemId },
                layerId: mapConfig.layerId,
                outFields: ['*'],
            })
    );
    const timeStops = useMemo(() => ({ count: 50 }), []);

    // Modern components follow the page language without rebuilding the map.
    useEffect(() => {
        updateLayerLabels(layer, language);
    }, [layer, language]);
    useEffect(() => {
        if (chartModel)
            relabelChart(chartModel, language).catch((cause) =>
                console.error('Could not translate the chart:', cause)
            );
    }, [chartModel, language]);
    useEffect(() => () => request.current?.abort(), []);

    // Success messages disappear after a few seconds.
    useEffect(() => {
        if (!message) return;
        const timer = window.setTimeout(() => setMessage(''), 6000);
        return () => window.clearTimeout(timer);
    }, [message]);

    // React 19 component events use onarcgis… (lowercase "a").
    async function handleViewReady() {
        const element = mapElement.current;
        if (!element?.map || element.map.layers.includes(layer)) return;
        element.map.add(layer);
        request.current?.abort();
        const controller = new AbortController();
        request.current = controller;
        const { signal } = controller;
        try {
            await layer.load({ signal });
            // Now that the layer's fields are known, rebuild popup and colors.
            updateLayerLabels(layer, languageRef.current);
            setLayerReady(true);

            const count = await layer.queryFeatureCount(layer.createQuery(), {
                signal,
            });
            if (signal.aborted) return;
            const extent = layer.timeInfo?.fullTimeExtent;
            if (
                mapConfig.showTimeBar &&
                extent?.start &&
                extent?.end &&
                extent.start.getTime() < extent.end.getTime()
            ) {
                // Extend the range to today so that new entries stay visible.
                const endOfToday = new Date();
                endOfToday.setHours(23, 59, 59, 999);
                setFullTimeExtent(
                    new TimeExtent({
                        start: extent.start,
                        end:
                            extent.end.getTime() < endOfToday.getTime()
                                ? endOfToday
                                : extent.end,
                    })
                );
                setStatus(count === 0 ? 'empty' : 'readyTimeline');
            } else {
                setStatus(
                    count === 0
                        ? 'empty'
                        : mapConfig.showTimeBar
                        ? 'noTime'
                        : 'ready'
                );
            }
            try {
                if (!layer.fieldsIndex.get(mapConfig.categoryRenderer.field))
                    throw new Error(
                        `Field ${mapConfig.categoryRenderer.field} is missing in the layer.`
                    );
                const model = await createModel({
                    layer,
                    chartType: 'pieChart',
                });
                model.category = mapConfig.categoryRenderer.field;
                model.colorMatch = true; // Use the same category colors as the map.
                model.chartTitleVisibility = false;
                model.legendVisibility = true;
                model.legendTitleVisibility = false;
                model.legendPosition = 'right';
                model.dataLabelsVisibility = false;
                model.displayPercentageOnLegendItems = true;
                model.dataLabelsInside = true;
                model.displayPercentageOnDataLabel = true;
                model.decimalPlaces = 0;
                await model.update();
                if (!signal.aborted) setChartModel(model);
            } catch (cause) {
                if (signal.aborted) return;
                console.error('Could not create the category chart:', cause);
                setChartError(true);
            }
        } catch (cause) {
            if (signal.aborted) return;
            console.error('Could not load the feature layer:', cause);
            setError('loadError');
        }
    }

    function openEntry(target: EntryTarget) {
        if (popupElement.current) popupElement.current.open = false;
        setEntry(target);
    }

    // After saving: close the form, reload points and chart, thank the user.
    function handleSaved(messageKey: string) {
        setEntry(null);
        setMessage(messageKey);
        layer.refresh();
        chartElement.current?.refresh().catch(() => {
            /* The chart also updates on the next map change. */
        });
        if (chartModel) relabelChart(chartModel, language).catch(() => {});
    }

    const view = mapElement.current?.view;

    return (
        <section
            className={`map-section${entry ? ' map-section-with-panel' : ''}`}
            aria-label={t('mapLabel')}
        >
            <div className="map-area">
                {/* Map and controls are native web components, written directly in TSX. */}
                <arcgis-map
                    id="observations-map"
                    ref={mapElement}
                    basemap={mapConfig.basemap}
                    center={mapConfig.center}
                    zoom={mapConfig.zoom}
                    popupComponentEnabled
                    onarcgisViewReadyChange={handleViewReady}
                    onarcgisViewReadyError={() => setError('loadError')}
                >
                    <arcgis-zoom slot="top-left" />
                    <arcgis-home slot="top-left" />
                    <arcgis-locate slot="top-left" />
                    <arcgis-popup
                        ref={popupElement}
                        onarcgisTriggerAction={(event) => {
                            const feature = popupElement.current
                                ?.selectedFeature as Graphic | null | undefined;
                            if (
                                event.detail.action.id === editActionId &&
                                feature
                            )
                                openEntry({ kind: 'edit', feature });
                        }}
                    />
                    <arcgis-expand
                        slot="top-right"
                        expandTooltip={t('showLegend')}
                        collapseTooltip={t('collapse')}
                    >
                        <arcgis-legend />
                    </arcgis-expand>
                    <aside
                        slot="bottom-right"
                        className="category-chart"
                        aria-label={t('chartTitle')}
                    >
                        <h2>{t('chartTitle')}</h2>
                        <p>{t('chartAll')}</p>
                        {chartError ? (
                            <p role="alert">{t('chartError')}</p>
                        ) : chartModel ? (
                            <arcgis-chart
                                ref={chartElement}
                                model={chartModel}
                                layer={layer}
                                referenceElement="observations-map"
                                syncViewTimeExtent
                                actionMode="none"
                                legendInteractionsDisabled
                            />
                        ) : (
                            <p>{t('loading')}</p>
                        )}
                    </aside>
                    {/* Time Bar replaces the deprecated TimeSlider in SDK 5.2. */}
                    {fullTimeExtent && (
                        <arcgis-time-bar
                            slot="bottom-left"
                            mode="time-window"
                            floating
                            fullTimeExtent={fullTimeExtent}
                            timeExtent={fullTimeExtent}
                            stops={timeStops}
                            showPlay
                            showNext
                            showPrevious
                            showTimeExtent
                        >
                            <arcgis-time-bar-slider
                                slot="time-extent"
                                showMin
                                showMax
                            />
                        </arcgis-time-bar>
                    )}
                </arcgis-map>

                {mapConfig.allowEntries && layerReady && !entry && (
                    <button
                        type="button"
                        className="new-entry-button"
                        onClick={() => openEntry({ kind: 'new' })}
                    >
                        <span aria-hidden="true">+</span> {t('newEntry')}
                    </button>
                )}

                <p
                    className={`map-status${error ? ' map-status-error' : ''}${
                        message ? ' map-status-success' : ''
                    }`}
                    role={error ? 'alert' : 'status'}
                >
                    {t(error || message || status)}
                </p>
            </div>

            {entry && view && (
                <EntryPanel
                    // A new key resets the form for each entry.
                    key={
                        entry.kind === 'edit'
                            ? `edit-${entry.feature.getObjectId()}`
                            : 'new'
                    }
                    layer={layer}
                    view={view}
                    target={entry}
                    onClose={() => setEntry(null)}
                    onSaved={handleSaved}
                />
            )}
        </section>
    );
}
