# GLOBE ArcGIS Boilerplate

Einfache Kartenanwendung mit React 19, TypeScript und ArcGIS Maps SDK 5.2.11: Popups, Legende,
Zeitschieber, Editor und Standortsuche. Die Daten liegen in ArcGIS Online.

## Lokal starten

Voraussetzung: Node.js 22 oder neuer.

```sh
npm install
npm start
```

Die Anwendung öffnet sich unter http://localhost:8080.

## Konfiguration

Alle Karteneinstellungen stehen direkt oben in `src/MapView.tsx`:

-   `featureLayerItemId`: Item-ID des Feature-Layers aus der ArcGIS-Online-URL.
-   `layerId`: Layernummer innerhalb des Items, meist `0`.
-   `center`, `zoom`, `basemap`: Kartenausschnitt und Hintergrundkarte.
    Koordinaten als `[Längengrad, Breitengrad]` angeben.
-   `popupTitle`: Titel des Popups.
-   `categoryRenderer`: Farben je Brutstättentyp (`breedingSite`); ohne Angabe grau.
-   `showEditor`: Editor und GPS-Schaltfläche einblenden.
-   `showTimeBar`: Zeitschieber einblenden.

Das Meldeformular (Editor und Popup) steht in `src/formConfig.ts`, siehe
[Meldeformular](#meldeformular).

Feldnamen müssen den tatsächlichen Namen im Layer entsprechen, nicht den Aliasnamen.
Das Formular verwendet `name`, `description`, `dateObservation` und die Felder aus
`arcgis/layer-fields.json`.

Der Layer muss öffentlich freigegeben sein. Der Editor (Stiftsymbol oben rechts)
speichert direkt in ArcGIS Online. Bearbeiten und Löschen sind nur gemäss den
Layer-Berechtigungen möglich. Eine Anmeldung ist nicht eingebaut.

Für den Zeitschieber die Zeitfunktion des Layers in ArcGIS Online aktivieren,
im Beispiel für `dateObservation`. Ein Datumsfeld allein genügt nicht.

## Sprachen

Die Sprachauswahl oben rechts bietet Deutsch, Englisch, Französisch und Italienisch.
Die Auswahl wird lokal gespeichert; beim ersten Besuch gilt die Browsersprache
(sonst Englisch). Kartenausschnitt und Datumsfilter bleiben beim Sprachwechsel erhalten.
Die Kartenkomponenten folgen der Sprache der Seite. Laufende Editor-Eingaben
vor einem Sprachwechsel speichern.

Alle Texte stehen in `src/translations.json`. Jeder Schlüssel enthält die
Übersetzungen für `en`, `de`, `fr` und `it`, zum Beispiel:

```json
{
    "title": {
        "en": "Watercourses",
        "de": "Fliessgewässer",
        "fr": "Cours d'eau",
        "it": "Corsi d'acqua"
    }
}
```

Im Code:

```tsx
const { t } = useTranslation(); // aus ./i18n importieren
return <p>{t('instructions')}</p>;
```

Die `labelKey`-Einträge in `src/MapView.tsx` verweisen auf diese Schlüssel.
ArcGIS übersetzt seine Bedienelemente selbst; gespeicherte Daten und Feldnamen
werden nicht übersetzt. Weitere Sprachen in `src/i18n.tsx` registrieren.

## Meldeformular

Über das Stiftsymbol (oben rechts) erfassen Nutzende neue Einträge. Das Formular hat vier
aufklappbare Abschnitte:

1. **Neuer Punkt:** Name/Organisation/Schule, Datum und Uhrzeit, Kanton, Sichtungsgemeinde,
   Sichtungsadresse, Kommentare. Den Standort auf der Karte setzen oder die Schaltfläche
   **Neuer Punkt an meinem Standort (GPS)** oben links verwenden.
2. **Brutstätten:** Art der Brutstätte (Auswahlliste) und ob sie entfernt/geleert/abgedeckt
   wurde.
3. **Eifallen:** Aufstell- und Einsammeldatum, daraus berechnete Expositionsdauer, Zustand
   der Falle, Eier gefunden (Ja/Nein). Bei «Ja» erscheinen Anzahl Eier (Aedes, Anopheles,
   Culex) und ein Foto-Upload.
4. **Adulte Mücken:** Aufstell- und Einsammeldatum, berechnete Fangdauer, Mücken gefunden
   (Ja/Nein). Bei «Ja» erscheinen Anzahl Aedes albopictus und Aedes japonicus und ein
   Foto-Upload.

Abschnitte, Felder, Auswahllisten und Pflichtfelder werden in `src/formConfig.ts`
festgelegt. Die Texte der Auswahllisten stehen in `src/translations.json` und erscheinen
in der gewählten Sprache. In ArcGIS werden nur die Codes gespeichert (z. B. `flowerPot`,
`yes`). Fotos werden als Anhänge mit dem Stichwort `eggs` bzw. `adults` gespeichert.

### Felder im ArcGIS-Layer anlegen (einmalig)

Die neuen Felder müssen im Feature-Layer existieren, sonst kann ArcGIS sie nicht speichern.
Fehlende Felder blendet die App im Formular aus und nennt sie oben in der Karte.
Die Felddefinitionen stehen in `arcgis/layer-fields.json`.

**Variante A – alle Felder auf einmal (REST-Admin):**

1. In ArcGIS Online als Besitzer:in des Layers anmelden.
2. Die Admin-Adresse des Layers öffnen, für den Beispiellayer:
   `https://services4.arcgis.com/T6ikGXCqPpu6vwwI/arcgis/rest/admin/services/ExampleData/FeatureServer/0/addToDefinition`
3. Den Inhalt von `arcgis/layer-fields.json` in das Feld **addToDefinition** kopieren
   und **Add To Layer Definition** klicken.

**Variante B – von Hand:** Auf der Elementseite des Layers unter
**Daten → Felder → Feld hinzufügen** jedes Feld aus `arcgis/layer-fields.json` mit
gleichem Namen und Typ anlegen (`esriFieldTypeString` = Text, `esriFieldTypeDate` =
Datum, `esriFieldTypeInteger` = Ganzzahl). Listen müssen dabei nicht angelegt werden;
die App bringt sie mit.

Ausserdem in den Einstellungen des Layers prüfen: Bearbeitung aktiviert (Hinzufügen und
Aktualisieren), Anlagen aktiviert (für Fotos) und Freigabe für die Zielgruppe.

**Später: Koreanische Buschmücke.** Feld `adultsKoreicus` (Ganzzahl) im Layer anlegen
und in `src/formConfig.ts` die Zeile mit `adultsKoreicus` einkommentieren.

## Wichtige Dateien

```text
src/MapView.tsx      Einstellungen, Layer und Kartenkomponenten in TSX
src/formConfig.ts    Meldeformular: Abschnitte, Felder, Auswahllisten
arcgis/              Felder, die im ArcGIS-Layer angelegt werden müssen
src/App.tsx          Seitenaufbau
src/styles.css      Gestaltung
src/index.tsx       Einstiegspunkt
webpack.config.js   Build und Entwicklungsserver
```

## Kartenkomponenten in TSX

Die Bedienelemente stehen als Web Components direkt im JSX, zum Beispiel
`<arcgis-zoom />`, `<arcgis-editor />` und `<arcgis-legend />` innerhalb von
`<arcgis-map>`. React 19 unterstützt diese Elemente ohne React-Wrapper.
Die Imports am Anfang der Datei registrieren die verwendeten Komponenten.

Der Zeitschieber verwendet die neue **Time Bar** aus SDK 5.2 statt des veralteten
TimeSlider-Widgets. Das Popup verwendet die neue Popup-Komponente (laut Esri noch Beta).
ArcGIS-Pakete sind auf 5.2.11 festgelegt, damit Aktualisierungen bewusst erfolgen.

## Kreisdiagramm

Unten rechts zeigt die ArcGIS-Chart-Komponente die Verteilung der Brutstättentypen
(`breedingSite`) mit den Kartenfarben. Eine Auswahl im Editor (Punkt, Rechteck oder Lasso)
filtert das Diagramm auf die ausgewählten Beobachtungen. Ohne Auswahl zeigt es
alle Beobachtungen im aktuellen Datumsfilter. Die Auswahl wird über den
ArcGIS SelectionManager geteilt; die Aggregation übernimmt ArcGIS Charts.

## Prüfen und bauen

```sh
npm run typecheck
npm run lint
npm run build
```

`npm run format` formatiert den Code. Der Build erzeugt:

```text
dist/
├── index.html
└── assets/          JavaScript, Bilder, Schriften und ArcGIS-Dateien
```

Den gesamten Inhalt von `dist/` auf einen statischen HTTPS-Webserver hochladen.
Die Anwendung funktioniert auch in einem Unterordner.

## GitHub Pages

1. Code ins GitHub-Repository auf den Branch `main` pushen.
2. Unter **Settings → Pages → Source** die Option **GitHub Actions** wählen.
3. Unter **Actions → Deploy to GitHub Pages** den Workflow bei Bedarf erneut starten.

Der Workflow veröffentlicht jeden Push auf `main` automatisch. Die Adresse lautet
normalerweise `https://BENUTZERNAME.github.io/REPOSITORY/`.

## Lizenz

Apache 2.0, siehe [LICENSE](LICENSE). Für ArcGIS und Hintergrundkarten gelten
die jeweiligen Nutzungsbedingungen und Quellenangaben.
