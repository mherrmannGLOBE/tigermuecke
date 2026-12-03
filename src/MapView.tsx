/// <reference types="@arcgis/map-components/types/react" />
/// <reference types="@arcgis/charts-components/types/react" />
import React, { useEffect, useMemo, useRef, useState } from 'react';
import FeatureLayer from '@arcgis/core/layers/FeatureLayer.js';
import FormTemplate from '@arcgis/core/form/FormTemplate.js';
import FieldElement from '@arcgis/core/form/elements/FieldElement.js';
import UniqueValueRenderer from '@arcgis/core/renderers/UniqueValueRenderer.js';
import SimpleMarkerSymbol from '@arcgis/core/symbols/SimpleMarkerSymbol.js';
import TimeExtent from '@arcgis/core/time/TimeExtent.js';
import { watch } from '@arcgis/core/core/reactiveUtils.js';
import { createModel } from '@arcgis/charts-components/model/shared/setup-utils';
import '@arcgis/charts-components/components/arcgis-chart';

type CategoryChartModel = Awaited<ReturnType<typeof createModel<'pieChart'>>>;
import { useTranslation, translate, Language } from './i18n';

// These imports register the custom HTML elements used in the TSX below.
import '@arcgis/map-components/components/arcgis-map';
import '@arcgis/map-components/components/arcgis-zoom';
import '@arcgis/map-components/components/arcgis-home';
import '@arcgis/map-components/components/arcgis-locate';
import '@arcgis/map-components/components/arcgis-expand';
import '@arcgis/map-components/components/arcgis-legend';
import '@arcgis/map-components/components/arcgis-editor';
import '@arcgis/map-components/components/arcgis-popup';
import '@arcgis/map-components/components/arcgis-time-bar';
import '@arcgis/map-components/components/arcgis-time-bar-slider';
import type { ArcgisMap } from '@arcgis/map-components/components/arcgis-map';
import type { ArcgisEditor } from '@arcgis/map-components/components/arcgis-editor';

// START HERE: change these settings to use your own ArcGIS Online data.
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

    // Unique-value rendering: match stored category codes, not display labels.
    // Add or change entries here to customize the map colors and legend.
    categoryRenderer: {
        field: 'category',
        values: [
            { value: 'cat1', labelKey: 'category1', color: '#0072B2' },
            { value: 'cat2', labelKey: 'category2', color: '#E69F00' },
            { value: 'cat3', labelKey: 'category3', color: '#009E73' },
        ],
        defaultColor: '#808080',
        defaultLabelKey: 'otherCategory',
    },

    // Text keys (titleKey, labelKey) refer to src/translations.json.
    // Field names and stored category codes stay unchanged in every language.
    // Braces insert an attribute from the clicked feature.
    popupTitle: '{name}',
    popupFields: [
        { fieldName: 'name', labelKey: 'name' },
        { fieldName: 'category', labelKey: 'category' },
        { fieldName: 'description', labelKey: 'description' },
        {
            fieldName: 'dateObservation',
            labelKey: 'observationDate',
            format: { dateFormat: 'short-date' as const },
        },
    ],

    // The Editor saves directly to ArcGIS Online when the user clicks Save.
    // The layer's sharing and editing permissions decide which actions are allowed.
    showEditor: true,
    editorFields: [
        { fieldName: 'name', labelKey: 'name' },
        { fieldName: 'category', labelKey: 'category' },
        { fieldName: 'description', labelKey: 'description' },
        { fieldName: 'dateObservation', labelKey: 'observationDate' },
    ],

    // The time slider reads the layer's time settings from ArcGIS Online.
    // In ArcGIS Online, enable time using dateObservation to show the slider.
    // Having a date field alone does not enable time on the layer.
    // Set this to false if your layer has no time data.
    showTimeBar: true,
};

// Field names and category codes are data; only labels are translated.
function updateLayerLabels(layer: FeatureLayer, language: Language) {
    const t = (key: string) => translate(language, key);
    layer.title = t(mapConfig.layerTitleKey);
    layer.renderer = new UniqueValueRenderer({
        field: mapConfig.categoryRenderer.field,
        defaultLabel: t(mapConfig.categoryRenderer.defaultLabelKey),
        defaultSymbol: new SimpleMarkerSymbol({
            color: mapConfig.categoryRenderer.defaultColor,
            size: 10,
            outline: { color: 'white', width: 1 },
        }),
        uniqueValueInfos: mapConfig.categoryRenderer.values.map((category) => ({
            value: category.value,
            label: t(category.labelKey),
            symbol: new SimpleMarkerSymbol({
                color: category.color,
                size: 10,
                outline: { color: 'white', width: 1 },
            }),
        })),
    });
    layer.popupTemplate = {
        title: mapConfig.popupTitle,
        content: [
            {
                type: 'fields',
                fieldInfos: mapConfig.popupFields.map((field) => ({
                    ...field,
                    label: t(field.labelKey),
                })),
            },
        ],
    };
    layer.formTemplate = new FormTemplate({
        title: t(mapConfig.layerTitleKey),
        elements: mapConfig.editorFields.map(
            (field) =>
                new FieldElement({
                    fieldName: field.fieldName,
                    label: t(field.labelKey),
                })
        ),
    });
}

export default function MapView() {
    const { language, t } = useTranslation();
    const mapElement = useRef<ArcgisMap>(null);
    const editorElement = useRef<ArcgisEditor>(null);
    const request = useRef<AbortController | null>(null);
    const selectionHandle = useRef<{ remove(): void } | null>(null);
    const editorHandle = useRef<{ remove(): void } | null>(null);
    const [chartModel, setChartModel] = useState<CategoryChartModel>();
    const [selectedIds, setSelectedIds] = useState<(number | string)[]>([]);
    const selectedCount = selectedIds.length;
    // One-way native query filter: chart updates must not clear the Editor selection.
    const chartFilter = useMemo(
        () => ({
            objectIds: selectedIds.length ? selectedIds : undefined,
        }),
        [selectedIds]
    );
    const [chartError, setChartError] = useState(false);
    const [status, setStatus] = useState('loading');
    const [error, setError] = useState('');
    const [fullTimeExtent, setFullTimeExtent] = useState<TimeExtent | null>(
        null
    );

    // Create one layer for this map; React renders the controls below.
    const [layer] = useState(
        () =>
            new FeatureLayer({
                portalItem: { id: mapConfig.featureLayerItemId },
                layerId: mapConfig.layerId,
                outFields: ['*'],
            })
    );

    // Keep this object stable: replacing layerInfos resets the Editor workflow.
    const editorLayers = useMemo(() => [{ layer }], [layer]);
    const timeStops = useMemo(() => ({ count: 50 }), []);

    // Modern components follow the page language without rebuilding the map.
    useEffect(() => {
        updateLayerLabels(layer, language);
    }, [layer, language]);
    useEffect(
        () => () => {
            request.current?.abort();
            selectionHandle.current?.remove();
            editorHandle.current?.remove();
        },
        []
    );

    function updateChartSelection() {
        const ids =
            mapElement.current?.selectionManager.getSelection(layer) ?? [];
        // A single point opens the edit form directly, bypassing the selection list.
        const workflow = editorElement.current?.activeWorkflow;
        const form =
            workflow?.type === 'update'
                ? workflow.data.viewModel.formViewModel
                : undefined;
        const feature =
            form &&
            ('activeFeature' in form ? form.activeFeature : form.feature);
        const id = feature?.getObjectId();
        setSelectedIds(ids.length ? [...ids] : id != null ? [id] : []);
    }

    function handleEditorReady() {
        editorHandle.current?.remove();
        const workflow = editorElement.current?.activeWorkflow;
        editorHandle.current = watch(
            () => {
                const form =
                    workflow?.type === 'update'
                        ? workflow.data.viewModel.formViewModel
                        : undefined;
                return (
                    form &&
                    ('activeFeature' in form
                        ? form.activeFeature
                        : form.feature)
                );
            },
            updateChartSelection,
            { initial: true }
        );
    }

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
            // Editor and chart use the same native ArcGIS selection manager.
            // No custom rectangle/lasso selection or manual aggregation is needed.
            const manager = element.selectionManager;
            if (!manager.sources.includes(layer)) manager.sources.add(layer);
            selectionHandle.current?.remove();
            selectionHandle.current = manager.on(
                'selection-change',
                updateChartSelection
            );
            updateChartSelection();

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
                setFullTimeExtent(extent.clone());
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

    return (
        <section className="map-section" aria-label={t('mapLabel')}>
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
                <arcgis-popup />
                <arcgis-expand
                    slot="top-right"
                    group="top-right"
                    expandTooltip={t('showLegend')}
                    collapseTooltip={t('collapse')}
                >
                    <arcgis-legend />
                </arcgis-expand>
                {mapConfig.showEditor && (
                    <arcgis-expand
                        slot="top-right"
                        group="top-right"
                        expandIcon="pencil"
                        expandTooltip={t('editObservations')}
                        collapseTooltip={t('collapse')}
                    >
                        <arcgis-editor
                            ref={editorElement}
                            onarcgisReady={handleEditorReady}
                            onarcgisPropertyChange={handleEditorReady}
                            referenceElement="observations-map"
                            layerInfos={editorLayers}
                            syncViewSelection
                        />
                    </arcgis-expand>
                )}
                <aside
                    slot="bottom-right"
                    className="category-chart"
                    aria-label={t('chartTitle')}
                >
                    <h2>{t('chartTitle')}</h2>
                    <p role="status">
                        {selectedCount > 0
                            ? t('chartSelected').replace(
                                  '{count}',
                                  String(selectedCount)
                              )
                            : t('chartAll')}
                    </p>
                    {chartError ? (
                        <p role="alert">{t('chartError')}</p>
                    ) : chartModel ? (
                        <arcgis-chart
                            model={chartModel}
                            layer={layer}
                            referenceElement="observations-map"
                            syncViewTimeExtent
                            runtimeDataFilters={chartFilter}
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
            <p
                className={`map-status${error ? ' map-status-error' : ''}`}
                role={error ? 'alert' : 'status'}
            >
                {t(error || status)}
            </p>
        </section>
    );
}
