import React, { useEffect, useMemo, useState } from 'react';
import Graphic from '@arcgis/core/Graphic.js';
import Point from '@arcgis/core/geometry/Point.js';
import { geographicToWebMercator } from '@arcgis/core/geometry/support/webMercatorUtils.js';
import SimpleMarkerSymbol from '@arcgis/core/symbols/SimpleMarkerSymbol.js';
import type FeatureLayer from '@arcgis/core/layers/FeatureLayer.js';
import type MapView from '@arcgis/core/views/MapView.js';
import {
    formSections,
    type Condition,
    type DaysField,
    type FormField,
    type PhotoField,
} from './formConfig';
import { useTranslation } from './i18n';

// Large, step-by-step form in a side panel for new and existing entries.
// The sections, fields and choice lists come from src/formConfig.ts.

export type EntryTarget = { kind: 'new' } | { kind: 'edit'; feature: Graphic };

type Props = {
    layer: FeatureLayer;
    view: MapView;
    target: EntryTarget;
    onClose: () => void;
    // Called after saving or deleting, with a translation key for the message.
    onSaved: (messageKey: string) => void;
};

type Values = Record<string, string>;
type ExistingPhoto = { id: number; url: string; name: string };

const pad = (n: number) => String(n).padStart(2, '0');
const dateString = (d: Date) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateTimeString = (d: Date) =>
    `${dateString(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

// Date-only values are stored at noon, so time zones never change the day.
function parseDate(value: string) {
    const [y, m, d] = value.split('-').map(Number);
    return new Date(y, m - 1, d, 12).getTime();
}
function daysBetween(from: string, to: string) {
    if (!from || !to) return null;
    const [y1, m1, d1] = from.split('-').map(Number);
    const [y2, m2, d2] = to.split('-').map(Number);
    return Math.round(
        (Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000
    );
}

const markerSymbol = new SimpleMarkerSymbol({
    style: 'circle',
    color: '#d55e00',
    size: 18,
    outline: { color: 'white', width: 3 },
});

type Field = FormField | DaysField | PhotoField;
type ViewClick = { mapPoint: Point | null; stopPropagation(): void };

export default function EntryPanel({
    layer,
    view,
    target,
    onClose,
    onSaved,
}: Props) {
    const { t } = useTranslation();
    const editFeature = target.kind === 'edit' ? target.feature : undefined;
    const objectId = editFeature?.getObjectId();

    // Only fields that exist in the ArcGIS layer are shown and saved.
    const hasField = (name: string) => !!layer.fieldsIndex.get(name);
    const supportsPhotos = !!layer.capabilities?.data.supportsAttachment;
    const isShown = (field: Field) =>
        field.kind === 'photos' ? supportsPhotos : hasField(field.fieldName);

    const steps = useMemo(
        () =>
            formSections
                .map((section) => ({
                    ...section,
                    fields: section.fields.filter(isShown),
                }))
                .filter((section, i) => i === 0 || section.fields.length > 0),
        [layer]
    );
    const missingFields = useMemo(
        () =>
            formSections
                .flatMap((s) => s.fields)
                .filter((f): f is FormField | DaysField => f.kind !== 'photos')
                .map((f) => f.fieldName)
                .filter((name) => !hasField(name)),
        [layer]
    );

    const [step, setStep] = useState(0);
    const [values, setValues] = useState<Values>(() =>
        initialValues(editFeature)
    );
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [location, setLocation] = useState<Point | null>(
        () => (editFeature?.geometry as Point | undefined) ?? null
    );
    const [picking, setPicking] = useState(
        () => target.kind === 'new' && window.innerWidth > 700
    );
    const [gpsState, setGpsState] = useState('');
    const [photos, setPhotos] = useState<Record<string, File[]>>({});
    const [existingPhotos, setExistingPhotos] = useState<
        Record<string, ExistingPhoto[]>
    >({});
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');

    function initialValues(feature?: Graphic): Values {
        const result: Values = {};
        for (const field of formSections.flatMap((s) => s.fields)) {
            if (field.kind === 'photos' || field.kind === 'days') continue;
            const value = feature?.attributes?.[field.fieldName];
            if (value == null || value === '') continue;
            if (field.kind === 'dateTime')
                result[field.fieldName] = dateTimeString(new Date(value));
            else if (field.kind === 'date')
                result[field.fieldName] = dateString(new Date(value));
            else result[field.fieldName] = String(value);
        }
        if (!feature) result.dateObservation = dateTimeString(new Date());
        return result;
    }

    const isVisible = (condition?: Condition) =>
        !condition ||
        !hasField(condition.field) ||
        values[condition.field] === condition.equals;

    function clearError(name: string) {
        setErrors((old) => {
            const rest = { ...old };
            delete rest[name];
            return rest;
        });
    }

    function setValue(name: string, value: string) {
        setValues((old) => ({ ...old, [name]: value }));
        clearError(name);
    }

    // Choosing a location on the map: the next click sets the point.
    useEffect(() => {
        if (!picking) return;
        const container = view.container;
        if (container) container.style.cursor = 'crosshair';
        const handle = view.on('click', (event: ViewClick) => {
            event.stopPropagation();
            if (!event.mapPoint) return;
            setLocation(event.mapPoint);
            clearError('location');
            setPicking(false);
        });
        return () => {
            handle.remove();
            if (container) container.style.cursor = '';
        };
    }, [picking, view]);

    // Show the chosen location as a marker while the panel is open.
    useEffect(() => {
        if (!location) return;
        const marker = new Graphic({
            geometry: location,
            symbol: markerSymbol,
        });
        view.graphics.add(marker);
        return () => {
            view.graphics.remove(marker);
        };
    }, [location, view]);

    // Existing photos of an entry, grouped by keyword (eggs, adults).
    useEffect(() => {
        if (objectId == null || !supportsPhotos) return;
        const id = Number(objectId);
        layer
            .queryAttachments({ objectIds: [id] })
            .then((result) => {
                const grouped: Record<string, ExistingPhoto[]> = {};
                for (const info of result[id] ?? []) {
                    const key = info.keywords || '';
                    (grouped[key] ??= []).push({
                        id: info.id,
                        url: info.url ?? '',
                        name: info.name ?? '',
                    });
                }
                setExistingPhotos(grouped);
            })
            .catch((cause) =>
                console.error('Could not load the photos:', cause)
            );
    }, [layer, objectId, supportsPhotos]);

    function locateWithGps() {
        if (!('geolocation' in navigator)) {
            setGpsState('gpsUnavailable');
            return;
        }
        setGpsState('gpsLocating');
        navigator.geolocation.getCurrentPosition(
            (position) => {
                const point = geographicToWebMercator(
                    new Point({
                        longitude: position.coords.longitude,
                        latitude: position.coords.latitude,
                    })
                ) as Point;
                setLocation(point);
                setPicking(false);
                setGpsState('');
                clearError('location');
                view.goTo({ target: point, zoom: 17 }).catch(() => {
                    /* Zooming is optional. */
                });
            },
            () => setGpsState('gpsError'),
            { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 }
        );
    }

    // Returns the errors of one step (or all steps when index is undefined).
    function validate(index?: number) {
        const result: Record<string, string> = {};
        const checked = index == null ? steps : [steps[index]];
        if ((index == null || index === 0) && !location)
            result.location = t('locationMissing');
        for (const section of checked)
            for (const field of section.fields) {
                if (field.kind === 'photos') continue;
                if (field.kind === 'days') {
                    const days = daysBetween(
                        values[field.from],
                        values[field.to]
                    );
                    if (days != null && days < 0)
                        result[field.to] = t('endBeforeStart');
                    continue;
                }
                if (!isVisible(field.visibleWhen)) continue;
                if (field.required && !values[field.fieldName])
                    result[field.fieldName] = t('requiredMissing');
                if (field.kind === 'count' && values[field.fieldName]) {
                    const n = Number(values[field.fieldName]);
                    if (!Number.isInteger(n) || n < 0)
                        result[field.fieldName] = t('countInvalid');
                }
            }
        return result;
    }

    function goTo(index: number) {
        // Moving forward checks the current step first.
        if (index > step) {
            const stepErrors = validate(step);
            setErrors(stepErrors);
            if (Object.keys(stepErrors).length) return;
        }
        setStep(index);
        document.querySelector('.entry-body')?.scrollTo({ top: 0 });
    }

    function attributesToSave() {
        const attributes: Record<string, unknown> = {};
        for (const section of steps)
            for (const field of section.fields) {
                if (field.kind === 'photos') continue;
                if (field.kind === 'days') {
                    attributes[field.fieldName] = daysBetween(
                        values[field.from],
                        values[field.to]
                    );
                    continue;
                }
                const raw = values[field.fieldName] ?? '';
                // Hidden follow-up questions are cleared, e.g. counts when "no eggs".
                if (!isVisible(field.visibleWhen) || raw === '') {
                    attributes[field.fieldName] = null;
                } else if (field.kind === 'dateTime') {
                    attributes[field.fieldName] = new Date(raw).getTime();
                } else if (field.kind === 'date') {
                    attributes[field.fieldName] = parseDate(raw);
                } else if (field.kind === 'count') {
                    attributes[field.fieldName] = Number(raw);
                } else {
                    attributes[field.fieldName] = raw.trim();
                }
            }
        return attributes;
    }

    async function save() {
        const allErrors = validate();
        setErrors(allErrors);
        if (Object.keys(allErrors).length) {
            const firstStep = steps.findIndex(
                (section, i) =>
                    (i === 0 && allErrors.location) ||
                    section.fields.some(
                        (f) => f.kind !== 'photos' && allErrors[f.fieldName]
                    )
            );
            setStep(Math.max(0, firstStep));
            return;
        }
        setSaving(true);
        setSaveError('');
        try {
            const attributes = attributesToSave();
            let id: number;
            if (target.kind === 'new') {
                const result = await layer.applyEdits({
                    addFeatures: [
                        new Graphic({ geometry: location!, attributes }),
                    ],
                });
                const added = result.addFeatureResults[0];
                if (added?.error || added?.objectId == null)
                    throw added?.error ?? new Error('No object ID returned.');
                id = added.objectId;
            } else {
                id = Number(objectId);
                const result = await layer.applyEdits({
                    updateFeatures: [
                        new Graphic({
                            geometry: location!,
                            attributes: {
                                ...attributes,
                                [layer.objectIdField]: id,
                            },
                        }),
                    ],
                });
                const updated = result.updateFeatureResults[0];
                if (updated?.error) throw updated.error;
            }
            // Upload photos of visible photo fields, tagged with their keyword.
            const saved = new Graphic({
                attributes: { [layer.objectIdField]: id },
            });
            for (const section of steps)
                for (const field of section.fields) {
                    if (
                        field.kind !== 'photos' ||
                        !isVisible(field.visibleWhen)
                    )
                        continue;
                    for (const file of photos[field.keyword] ?? []) {
                        const data = new FormData();
                        data.append('attachment', file);
                        data.append('keywords', field.keyword);
                        data.append('f', 'json');
                        await layer.addAttachment(saved, data);
                    }
                }
            onSaved(target.kind === 'new' ? 'savedNew' : 'savedEdit');
        } catch (cause) {
            console.error('Could not save the entry:', cause);
            setSaveError(t('saveError'));
        } finally {
            setSaving(false);
        }
    }

    async function remove() {
        if (objectId == null || !window.confirm(t('confirmDelete'))) return;
        setSaving(true);
        setSaveError('');
        try {
            const result = await layer.applyEdits({
                deleteFeatures: [{ objectId: Number(objectId) }],
            });
            const deleted = result.deleteFeatureResults[0];
            if (deleted?.error) throw deleted.error;
            onSaved('deleted');
        } catch (cause) {
            console.error('Could not delete the entry:', cause);
            setSaveError(t('saveError'));
        } finally {
            setSaving(false);
        }
    }

    function renderField(field: Field) {
        if (field.kind === 'photos')
            return isVisible(field.visibleWhen) ? renderPhotos(field) : null;
        if (field.kind === 'days') {
            const days = daysBetween(values[field.from], values[field.to]);
            return (
                <div className="entry-field" key={field.fieldName}>
                    <span className="entry-label">{t(field.labelKey)}</span>
                    <div className="entry-computed">
                        {days != null && days >= 0 ? days : '–'}
                    </div>
                    <p className="entry-hint">{t('calculatedHint')}</p>
                </div>
            );
        }
        if (!isVisible(field.visibleWhen)) return null;
        const id = `entry-${field.fieldName}`;
        const value = values[field.fieldName] ?? '';
        const error = errors[field.fieldName];
        const label = (
            <>
                {t(field.labelKey)}
                {field.required && <span className="entry-required"> *</span>}
            </>
        );
        const hint = field.hintKey && (
            <p className="entry-hint">{t(field.hintKey)}</p>
        );
        const errorText = error && (
            <p className="entry-error" role="alert">
                {error}
            </p>
        );

        // Short choice lists as large buttons, long lists as a drop-down.
        if (field.choices && field.choices.length <= 10)
            return (
                <fieldset className="entry-field" key={field.fieldName}>
                    <legend className="entry-label">{label}</legend>
                    {hint}
                    <div
                        className={`entry-tiles${
                            field.choices.length > 3 ? ' entry-tiles-grid' : ''
                        }`}
                    >
                        {field.choices.map((choice) => (
                            <button
                                key={choice.code}
                                type="button"
                                className="entry-tile"
                                aria-pressed={value === choice.code}
                                onClick={() =>
                                    setValue(
                                        field.fieldName,
                                        value === choice.code ? '' : choice.code
                                    )
                                }
                            >
                                {t(choice.labelKey)}
                            </button>
                        ))}
                    </div>
                    {errorText}
                </fieldset>
            );

        const common = {
            id,
            value,
            className: `entry-input${error ? ' entry-input-error' : ''}`,
            'aria-invalid': !!error,
            onChange: (
                event: React.ChangeEvent<
                    HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
                >
            ) => setValue(field.fieldName, event.target.value),
        };
        let input: React.ReactNode;
        if (field.choices)
            input = (
                <select {...common}>
                    <option value="">{t('chooseOption')}</option>
                    {field.choices.map((choice) => (
                        <option key={choice.code} value={choice.code}>
                            {t(choice.labelKey)}
                        </option>
                    ))}
                </select>
            );
        else if (field.kind === 'textArea')
            input = <textarea {...common} rows={4} />;
        else if (field.kind === 'dateTime')
            input = <input {...common} type="datetime-local" />;
        else if (field.kind === 'date')
            input = <input {...common} type="date" />;
        else if (field.kind === 'count')
            input = (
                <input
                    {...common}
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                />
            );
        else input = <input {...common} type="text" />;

        return (
            <div className="entry-field" key={field.fieldName}>
                <label className="entry-label" htmlFor={id}>
                    {label}
                </label>
                {hint}
                {input}
                {errorText}
            </div>
        );
    }

    function renderPhotos(field: PhotoField) {
        const files = photos[field.keyword] ?? [];
        const existing = existingPhotos[field.keyword] ?? [];
        const id = `entry-photos-${field.keyword}`;
        return (
            <div className="entry-field" key={id}>
                <span className="entry-label">{t(field.labelKey)}</span>
                <div className="entry-photos">
                    {existing.map((photo) => (
                        <figure key={photo.id} className="entry-photo">
                            <img src={photo.url} alt={photo.name} />
                            <figcaption>{t('photoSaved')}</figcaption>
                        </figure>
                    ))}
                    {files.map((file, i) => (
                        <PhotoPreview
                            key={`${file.name}-${i}`}
                            file={file}
                            removeLabel={t('removePhoto')}
                            onRemove={() =>
                                setPhotos((old) => ({
                                    ...old,
                                    [field.keyword]: files.filter(
                                        (_, j) => j !== i
                                    ),
                                }))
                            }
                        />
                    ))}
                </div>
                <label
                    htmlFor={id}
                    className="entry-button entry-button-secondary"
                >
                    {t('addPhotos')}
                </label>
                <input
                    id={id}
                    className="entry-file-input"
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(event) => {
                        const chosen = Array.from(event.target.files ?? []);
                        setPhotos((old) => ({
                            ...old,
                            [field.keyword]: [...files, ...chosen],
                        }));
                        event.target.value = '';
                    }}
                />
            </div>
        );
    }

    const section = steps[step];
    const isLast = step === steps.length - 1;

    return (
        <aside
            className={`entry-panel${picking ? ' entry-panel-picking' : ''}`}
            aria-label={t(target.kind === 'new' ? 'newEntry' : 'editEntry')}
        >
            <header className="entry-header">
                <div>
                    <h2>
                        {t(target.kind === 'new' ? 'newEntry' : 'editEntry')}
                    </h2>
                    <p>
                        {t('stepOf')
                            .replace('{n}', String(step + 1))
                            .replace('{total}', String(steps.length))}
                    </p>
                </div>
                <button
                    type="button"
                    className="entry-close"
                    onClick={onClose}
                    aria-label={t('close')}
                    title={t('close')}
                >
                    ×
                </button>
            </header>

            {picking ? (
                <div className="entry-picking">
                    <p>{t('pickHint')}</p>
                    <button
                        type="button"
                        className="entry-button entry-button-secondary"
                        onClick={() => setPicking(false)}
                    >
                        {t(location ? 'cancel' : 'backToForm')}
                    </button>
                </div>
            ) : (
                <nav className="entry-steps" aria-label={t('steps')}>
                    {steps.map((s, i) => (
                        <button
                            key={s.labelKey}
                            type="button"
                            className="entry-step"
                            aria-current={i === step ? 'step' : undefined}
                            onClick={() => goTo(i)}
                        >
                            <span className="entry-step-number">{i + 1}</span>
                            <span className="entry-step-label">
                                {t(s.labelKey).replace(/^\d+[a-z]?\.\s*/, '')}
                            </span>
                        </button>
                    ))}
                </nav>
            )}

            <div className="entry-body">
                <h3>{t(section.labelKey)}</h3>
                {section.descriptionKey && (
                    <p className="entry-section-hint">
                        {t(section.descriptionKey)}
                    </p>
                )}

                {step === 0 && missingFields.length > 0 && (
                    <div className="entry-notice">
                        {t('missingFieldsPanel')}{' '}
                        <code>{missingFields.join(', ')}</code>
                    </div>
                )}

                {step === 0 && (
                    <div className="entry-field">
                        <span className="entry-label">
                            {t('location')}
                            <span className="entry-required"> *</span>
                        </span>
                        <div
                            className={`entry-location${
                                location ? ' entry-location-set' : ''
                            }`}
                        >
                            {location ? t('locationSet') : t('locationNotSet')}
                        </div>
                        <div className="entry-tiles">
                            <button
                                type="button"
                                className="entry-tile"
                                aria-pressed={picking}
                                onClick={() => setPicking(true)}
                            >
                                {t('pickOnMap')}
                            </button>
                            <button
                                type="button"
                                className="entry-tile"
                                onClick={locateWithGps}
                            >
                                {t('useGps')}
                            </button>
                        </div>
                        {gpsState && (
                            <p className="entry-hint" role="status">
                                {t(gpsState)}
                            </p>
                        )}
                        {errors.location && (
                            <p className="entry-error" role="alert">
                                {errors.location}
                            </p>
                        )}
                    </div>
                )}

                {section.fields.map(renderField)}
            </div>

            <footer className="entry-footer">
                {saveError && (
                    <p className="entry-error" role="alert">
                        {saveError}
                    </p>
                )}
                <div className="entry-footer-buttons">
                    {step > 0 ? (
                        <button
                            type="button"
                            className="entry-button entry-button-secondary"
                            onClick={() => goTo(step - 1)}
                            disabled={saving}
                        >
                            {t('back')}
                        </button>
                    ) : target.kind === 'edit' ? (
                        <button
                            type="button"
                            className="entry-button entry-button-danger"
                            onClick={remove}
                            disabled={saving}
                        >
                            {t('delete')}
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="entry-button entry-button-secondary"
                            onClick={onClose}
                            disabled={saving}
                        >
                            {t('cancel')}
                        </button>
                    )}
                    {isLast ? (
                        <button
                            type="button"
                            className="entry-button entry-button-primary"
                            onClick={save}
                            disabled={saving}
                        >
                            {t(saving ? 'saving' : 'save')}
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="entry-button entry-button-primary"
                            onClick={() => goTo(step + 1)}
                        >
                            {t('next')}
                        </button>
                    )}
                </div>
                {!isLast && (
                    <button
                        type="button"
                        className="entry-link"
                        onClick={save}
                        disabled={saving}
                    >
                        {t(saving ? 'saving' : 'saveNow')}
                    </button>
                )}
            </footer>
        </aside>
    );
}

function PhotoPreview({
    file,
    removeLabel,
    onRemove,
}: {
    file: File;
    removeLabel: string;
    onRemove: () => void;
}) {
    const [url, setUrl] = useState('');
    useEffect(() => {
        const objectUrl = URL.createObjectURL(file);
        setUrl(objectUrl);
        return () => URL.revokeObjectURL(objectUrl);
    }, [file]);
    return (
        <figure className="entry-photo">
            {url && <img src={url} alt={file.name} />}
            <button type="button" onClick={onRemove}>
                {removeLabel}
            </button>
        </figure>
    );
}
