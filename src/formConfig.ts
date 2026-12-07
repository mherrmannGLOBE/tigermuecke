// START HERE to change the data-entry form.
// Each section becomes a collapsible group in the Editor form.
// fieldName must match the field name in the ArcGIS Online layer exactly.
// labelKey, hintKey and descriptionKey refer to src/translations.json.
// Choice lists are defined here (code = value stored in ArcGIS, labelKey = text shown).
// The matching ArcGIS field definitions are in arcgis/layer-fields.json.

export type Choice = { code: string; labelKey: string };

// Show an element only when another field has a certain value.
export type Condition = { field: string; equals: string };

export type FormField = {
    kind:
        | 'text' // one line of text
        | 'textArea' // several lines of text
        | 'dateTime' // date and time
        | 'date' // date only
        | 'choice' // drop-down list
        | 'radio' // a few buttons, e.g. yes / no
        | 'count'; // whole number, 0 or more
    fieldName: string;
    labelKey: string;
    hintKey?: string;
    choices?: Choice[];
    required?: boolean;
    visibleWhen?: Condition;
};

// Calculated, read-only: number of days between two date fields.
export type DaysField = {
    kind: 'days';
    fieldName: string;
    labelKey: string;
    from: string;
    to: string;
};

// Photo upload. Photos are stored as attachments with this keyword.
export type PhotoField = {
    kind: 'photos';
    keyword: string;
    labelKey: string;
    visibleWhen?: Condition;
};

export type FormSection = {
    labelKey: string;
    descriptionKey?: string;
    expanded?: boolean;
    fields: (FormField | DaysField | PhotoField)[];
};

const yesNo: Choice[] = [
    { code: 'yes', labelKey: 'yes' },
    { code: 'no', labelKey: 'no' },
];

export const cantons: Choice[] = [
    'AG',
    'AI',
    'AR',
    'BE',
    'BL',
    'BS',
    'FR',
    'GE',
    'GL',
    'GR',
    'JU',
    'LU',
    'NE',
    'NW',
    'OW',
    'SG',
    'SH',
    'SO',
    'SZ',
    'TG',
    'TI',
    'UR',
    'VD',
    'VS',
    'ZG',
    'ZH',
].map((code) => ({ code, labelKey: `canton${code}` }));

export const breedingSites: Choice[] = [
    { code: 'flowerPot', labelKey: 'siteFlowerPot' },
    { code: 'rainBarrel', labelKey: 'siteRainBarrel' },
    { code: 'birdBath', labelKey: 'siteBirdBath' },
    { code: 'gutter', labelKey: 'siteGutter' },
    { code: 'cupsTyres', labelKey: 'siteCupsTyres' },
    { code: 'drain', labelKey: 'siteDrain' },
    { code: 'wallHole', labelKey: 'siteWallHole' },
    { code: 'tarp', labelKey: 'siteTarp' },
];

export const formSections: FormSection[] = [
    {
        labelKey: 'sectionGeneral',
        descriptionKey: 'sectionGeneralHint',
        expanded: true,
        fields: [
            {
                kind: 'text',
                fieldName: 'name',
                labelKey: 'reporter',
                required: true,
            },
            {
                kind: 'dateTime',
                fieldName: 'dateObservation',
                labelKey: 'observationDateTime',
                required: true,
            },
            {
                kind: 'choice',
                fieldName: 'canton',
                labelKey: 'canton',
                choices: cantons,
            },
            {
                kind: 'text',
                fieldName: 'municipality',
                labelKey: 'municipality',
            },
            { kind: 'text', fieldName: 'address', labelKey: 'address' },
            {
                kind: 'textArea',
                fieldName: 'description',
                labelKey: 'comments',
            },
        ],
    },
    {
        labelKey: 'sectionBreeding',
        descriptionKey: 'sectionBreedingHint',
        fields: [
            {
                kind: 'choice',
                fieldName: 'breedingSite',
                labelKey: 'breedingSite',
                choices: breedingSites,
            },
            {
                kind: 'radio',
                fieldName: 'breedingSiteAction',
                labelKey: 'breedingSiteAction',
                choices: [
                    { code: 'yes', labelKey: 'yes' },
                    { code: 'no', labelKey: 'no' },
                    { code: 'notPossible', labelKey: 'notPossible' },
                ],
            },
        ],
    },
    {
        labelKey: 'sectionEggTrap',
        descriptionKey: 'photoHelp1',
        fields: [
            { kind: 'date', fieldName: 'eggTrapStart', labelKey: 'trapStart' },
            { kind: 'date', fieldName: 'eggTrapEnd', labelKey: 'trapEnd' },
            {
                kind: 'days',
                fieldName: 'eggTrapDays',
                labelKey: 'exposureDays',
                from: 'eggTrapStart',
                to: 'eggTrapEnd',
            },
            {
                kind: 'choice',
                fieldName: 'eggTrapCondition',
                labelKey: 'trapCondition',
                hintKey: 'trapConditionHint',
                choices: [
                    { code: 'ok', labelKey: 'conditionOk' },
                    { code: 'driedOut', labelKey: 'conditionDriedOut' },
                    { code: 'tippedOver', labelKey: 'conditionTippedOver' },
                    { code: 'missing', labelKey: 'conditionMissing' },
                    { code: 'other', labelKey: 'conditionOther' },
                ],
            },
            {
                kind: 'radio',
                fieldName: 'eggsFound',
                labelKey: 'eggsFound',
                choices: yesNo,
            },
            ...(
                [
                    ['eggsAedes', 'eggsAedes'],
                    ['eggsAnopheles', 'eggsAnopheles'],
                    ['eggsCulex', 'eggsCulex'],
                ] as const
            ).map(
                ([fieldName, labelKey]): FormField => ({
                    kind: 'count',
                    fieldName,
                    labelKey,
                    visibleWhen: { field: 'eggsFound', equals: 'yes' },
                })
            ),
            {
                kind: 'photos',
                keyword: 'eggs',
                labelKey: 'eggPhotos',
                visibleWhen: { field: 'eggsFound', equals: 'yes' },
            },
        ],
    },
    {
        labelKey: 'sectionAdults',
        descriptionKey: 'photoHelp2',
        fields: [
            {
                kind: 'date',
                fieldName: 'adultTrapStart',
                labelKey: 'trapStart',
            },
            { kind: 'date', fieldName: 'adultTrapEnd', labelKey: 'trapEnd' },
            {
                kind: 'days',
                fieldName: 'adultTrapDays',
                labelKey: 'catchDays',
                from: 'adultTrapStart',
                to: 'adultTrapEnd',
            },
            {
                kind: 'radio',
                fieldName: 'adultsFound',
                labelKey: 'adultsFound',
                choices: yesNo,
            },
            ...(
                [
                    ['adultsAlbopictus', 'adultsAlbopictus'],
                    ['adultsJaponicus', 'adultsJaponicus'],
                    // Later: add the field adultsKoreicus in ArcGIS Online, then uncomment.
                    // ['adultsKoreicus', 'adultsKoreicus'],
                ] as const
            ).map(
                ([fieldName, labelKey]): FormField => ({
                    kind: 'count',
                    fieldName,
                    labelKey,
                    visibleWhen: { field: 'adultsFound', equals: 'yes' },
                })
            ),
            {
                kind: 'photos',
                keyword: 'adults',
                labelKey: 'adultPhotos',
                visibleWhen: { field: 'adultsFound', equals: 'yes' },
            },
        ],
    },
];
