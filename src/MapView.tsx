/// <reference types="@arcgis/map-components/types/react" />
/// <reference types="@arcgis/charts-components/types/react" />
import React, { useEffect, useMemo, useRef, useState } from 'react';
import FeatureLayer from '@arcgis/core/layers/FeatureLayer.js';
import FormTemplate from '@arcgis/core/form/FormTemplate.js';
import type { GroupElementProperties } from '@arcgis/core/form/elements/GroupElement.js';
import Graphic from '@arcgis/core/Graphic.js';
import Point from '@arcgis/core/geometry/Point.js';
import { geographicToWebMercator } from '@arcgis/core/geometry/support/webMercatorUtils.js';
import UniqueValueRenderer from '@arcgis/core/renderers/UniqueValueRenderer.js';
import SimpleRenderer from '@arcgis/core/renderers/SimpleRenderer.js';
import SimpleMarkerSymbol from '@arcgis/core/symbols/SimpleMarkerSymbol.js';
import TimeExtent from '@arcgis/core/time/TimeExtent.js';
import { watch } from '@arcgis/core/core/reactiveUtils.js';
import { createModel } from '@arcgis/charts-components/model/shared/setup-utils';
import '@arcgis/charts-components/components/arcgis-chart';

type CategoryChartModel = Awaited<ReturnType<typeof createModel<'pieChart'>>>;
import { useTranslation, translate, Language } from './i18n';
import {
    breedingSites,
    formSections,
    type Choice,
    type Condition,
    type FormField,
    type DaysField,
    type PhotoField,
} from './formConfig';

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
import type { ArcgisExpand } from '@arcgis/map-components/components/arcgis-expand';

// START HERE: change these settings to use your own ArcGIS Online data.
// The form fields (editor and popup) are configured in src/formConfig.ts.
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

    // The Editor saves directly to ArcGIS Online when the user clicks Save.
    // The layer's sharing and editing permissions decide which actions are allowed.
    showEditor: true,

    // The time slider reads the layer's time settings from ArcGIS Online.
    // In ArcGIS Online, enable time using dateObservation to show the slider.
    // Having a date field alone does not enable time on the layer.
    // Set this to false if your layer has no time data.
    showTimeBar: true,
};

type Element = FormField | DaysField | PhotoField;
type NestableElement = NonNullable<GroupElementProperties['elements']>[number];

// Arcade expressions used by the form (visibility, required, calculated days).
const visibleName = (c: Condition) => `show_${c.field}_${c.equals}`;
const daysName = (f: DaysField) => `days_${f.fieldName}`;
const choiceName = (f: FormField) => `label_${f.fieldName}`;
const arcadeString = (text: string) => JSON.stringify(text);

function daysExpression(field: DaysField) {
    return `var start = $feature.${field.from};
var end = $feature.${field.to};
if (IsEmpty(start) || IsEmpty(end)) { return null; }
return Round(DateDiff(end, start, 'days'));`;
}

// Shows the translated label of a stored choice code in the popup.
function choiceExpression(field: FormField, t: (key: string) => string) {
    const pairs = (field.choices ?? [])
        .map((c) => `${arcadeString(c.code)}, ${arcadeString(t(c.labelKey))}`)
        .join(', ');
    return `Decode($feature.${field.fieldName}, ${pairs}, $feature.${field.fieldName})`;
}

function codedDomain(
    fieldName: string,
    choices: Choice[],
    t: (key: string) => string
) {
    return {
        type: 'coded-value' as const,
        name: fieldName,
        codedValues: choices.map((c) => ({
            code: c.code,
            name: t(c.labelKey),
        })),
    };
}

// Builds the Editor form, popup, colors and legend in the selected language.
// Fields missing in the ArcGIS layer are left out and returned, so the app still works.
// Field names and stored codes are data; only labels are translated.
function updateLayerLabels(layer: FeatureLayer, language: Language): string[] {
    const t = (key: string) => translate(language, key);
    const exists = (name: string) =>
        !layer.loaded || !!layer.fieldsIndex.get(name);
    const supportsPhotos =
        !layer.loaded || !!layer.capabilities?.data.supportsAttachment;
    const missing = new Set<string>();
    const check = (name: string) => {
        if (!exists(name)) missing.add(name);
        return exists(name);
    };
    const visibility = (c?: Condition) =>
        c && exists(c.field) ? visibleName(c) : undefined;

    const formExpressions = new Map<string, string>([
        ['isRequired', 'true'],
        ['notEditable', 'false'],
    ]);
    const popupExpressions: {
        name: string;
        title: string;
        expression: string;
    }[] = [];

    function formElement(field: Element): NestableElement[] {
        if (field.kind === 'photos') {
            if (!supportsPhotos) return [];
            if (field.visibleWhen && exists(field.visibleWhen.field))
                formExpressions.set(
                    visibleName(field.visibleWhen),
                    `$feature.${field.visibleWhen.field} == ${arcadeString(
                        field.visibleWhen.equals
                    )}`
                );
            return [
                {
                    type: 'attachment' as const,
                    label: t(field.labelKey),
                    attachmentKeyword: field.keyword,
                    input: { type: 'image' as const },
                    visibilityExpression: visibility(field.visibleWhen),
                },
            ];
        }
        if (!check(field.fieldName)) return [];
        const label = t(field.labelKey);
        if (field.kind === 'days') {
            const canCalculate = exists(field.from) && exists(field.to);
            if (canCalculate)
                formExpressions.set(daysName(field), daysExpression(field));
            return [
                {
                    type: 'field' as const,
                    fieldName: field.fieldName,
                    label,
                    hint: t('calculatedHint'),
                    valueExpression: canCalculate ? daysName(field) : undefined,
                    editableExpression: canCalculate
                        ? 'notEditable'
                        : undefined,
                },
            ];
        }
        if (field.visibleWhen && exists(field.visibleWhen.field))
            formExpressions.set(
                visibleName(field.visibleWhen),
                `$feature.${field.visibleWhen.field} == ${arcadeString(
                    field.visibleWhen.equals
                )}`
            );
        const inputs = {
            text: { type: 'text-box' as const },
            textArea: { type: 'text-area' as const },
            dateTime: { type: 'datetime-picker' as const, includeTime: true },
            date: { type: 'datetime-picker' as const, includeTime: false },
            choice: { type: 'combo-box' as const },
            radio: { type: 'radio-buttons' as const },
            count: { type: 'text-box' as const },
        };
        return [
            {
                type: 'field' as const,
                fieldName: field.fieldName,
                label,
                hint: field.hintKey ? t(field.hintKey) : undefined,
                input: inputs[field.kind],
                domain: field.choices
                    ? codedDomain(field.fieldName, field.choices, t)
                    : field.kind === 'count'
                    ? { type: 'range' as const, minValue: 0, maxValue: 1000000 }
                    : undefined,
                requiredExpression: field.required ? 'isRequired' : undefined,
                visibilityExpression: visibility(field.visibleWhen),
            },
        ];
    }

    function popupField(field: Element) {
        if (field.kind === 'photos' || !exists(field.fieldName)) return [];
        const label = t(field.labelKey);
        if (field.kind === 'choice' || field.kind === 'radio') {
            popupExpressions.push({
                name: choiceName(field),
                title: label,
                expression: choiceExpression(field, t),
            });
            return [{ fieldName: `expression/${choiceName(field)}`, label }];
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

    const groups = formSections
        .map((section) => ({
            type: 'group' as const,
            label: t(section.labelKey),
            description: section.descriptionKey
                ? t(section.descriptionKey)
                : undefined,
            initialState: section.expanded
                ? ('expanded' as const)
                : ('collapsed' as const),
            elements: section.fields.flatMap(formElement),
        }))
        .filter((group) => group.elements.length > 0);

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
        size: 10,
        outline: { color: 'white', width: 1 },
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
                          size: 10,
                          outline: { color: 'white', width: 1 },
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
    };
    layer.formTemplate = new FormTemplate({
        title: t(mapConfig.layerTitleKey),
        supportsAttachmentElements: supportsPhotos,
        elements: groups,
        expressionInfos: [...formExpressions].map(([name, expression]) => ({
            name,
            expression,
            returnType: name.startsWith('days_') ? 'number' : 'boolean',
        })),
    });
    return [...missing];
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
    const [missingFields, setMissingFields] = useState<string[]>([]);
    const [gpsMessage, setGpsMessage] = useState('');
    const editorExpand = useRef<ArcgisExpand>(null);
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

    // Keep this object stable: replacing layerInfos resets the Editor workflow.
    const editorLayers = useMemo(() => [{ layer }], [layer]);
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
            // Now that the layer's fields are known, rebuild the form without missing fields.
            const missing = updateLayerLabels(layer, languageRef.current);
            setMissingFields(missing);
            if (missing.length)
                console.warn(
                    'These form fields are missing in the ArcGIS layer:',
                    missing
                );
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

    // Opens the Editor form for a new point at the device's GPS position.
    function addAtGpsLocation() {
        if (!('geolocation' in navigator)) {
            setGpsMessage('gpsUnavailable');
            return;
        }
        setGpsMessage('gpsLocating');
        navigator.geolocation.getCurrentPosition(
            async (position) => {
                const editor = editorElement.current;
                const view = mapElement.current?.view;
                if (!editor || !view) return;
                try {
                    const geometry = geographicToWebMercator(
                        new Point({
                            longitude: position.coords.longitude,
                            latitude: position.coords.latitude,
                        })
                    );
                    if (editorExpand.current)
                        editorExpand.current.expanded = true;
                    if (editor.activeWorkflow) await editor.cancelWorkflow();
                    await editor.startCreateFeaturesWorkflowAtFeatureEdit({
                        initialFeature: new Graphic({
                            geometry,
                            layer,
                            attributes: { dateObservation: Date.now() },
                        }),
                    });
                    view.goTo({ target: geometry, zoom: 17 }).catch(() => {
                        /* Zooming is optional. */
                    });
                    setGpsMessage('gpsReady');
                } catch (cause) {
                    console.error(
                        'Could not start a new entry at the GPS position:',
                        cause
                    );
                    setGpsMessage('gpsError');
                }
            },
            () => setGpsMessage('gpsError'),
            { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 }
        );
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
                {mapConfig.showEditor && (
                    <button
                        slot="top-left"
                        type="button"
                        className="gps-entry-button"
                        onClick={addAtGpsLocation}
                        title={t('gpsButtonHint')}
                    >
                        {t('gpsButton')}
                    </button>
                )}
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
                        ref={editorExpand}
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
            <div
                className={`map-status${error ? ' map-status-error' : ''}`}
                role={error ? 'alert' : 'status'}
            >
                <p>{t(error || gpsMessage || status)}</p>
                {missingFields.length > 0 && (
                    <p className="map-status-warning">
                        {t('missingFields')} {missingFields.join(', ')}
                    </p>
                )}
            </div>
        </section>
    );
}
