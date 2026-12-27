# JETLAB — Interaktiver 3D-Turbofan Explorer

Eine clientseitige Three.js-Webanwendung zur Untersuchung des Aufbaus und des grundlegenden Betriebsprinzips eines modernen High-Bypass-Turbofan-Triebwerks. Das Projekt ist für GitHub Pages vorbereitet und benötigt weder Backend noch Build-Prozess.

> **Technischer Hinweis:** Das Modell ist ein generisches, didaktisches Zwei-Wellen-Turbofanmodell. Es ist keine maßhaltige CAD-Konstruktion, kein Modell eines konkreten Herstellers und keine CFD-, Leistungs- oder Thermodynamiksimulation. Die angezeigten Drehzahlen, Temperatur, Druckverhältnis und Schubwerte sind illustrative Simulationswerte und dürfen nicht als reale Triebwerksdaten verwendet werden.

## Projektstruktur

```text
jetlab-engine/
├── index.html          # App-Struktur, Import Map, Bedienelemente
├── style.css           # Dark technical UI, responsive Layout
├── README.md           # Diese Anleitung
└── js/
    ├── app.js          # UI, Bedienlogik, Telemetrie und Lernmodus
    ├── data.js         # Bauteiltexte, Kategorien, Lernschritte, Glossar
    └── engine.js       # Three.js-Szene, Geometrie, Kamera, Animation, Auswahl
```

## Funktionen

- Interaktives 3D-Modell mit Fan, LPC, HPC, Ringbrennkammer, HPT, LPT, Abgasdüse, Bypass-Kanal, koaxialen Wellen, Lagern, Gehäusen und vereinfachten Nebenaggregaten.
- Maussteuerung über `OrbitControls`: linke Maustaste drehen, Mausrad zoomen, rechte Maustaste verschieben.
- Bauteile per Mausklick auswählen; Doppelklick fokussiert das gewählte Bauteil.
- Hover-Vorschau und dynamischer Bauteilinspektor mit Aufgabe, Position, Verbindungen, Werkstoffen und technischen Besonderheiten.
- Bauteilsuche, Kategorienfilter und Sichtbarkeit je Bauteil.
- Gesamtansicht, Längsschnitt, Querschnitt und vereinfachte technische Darstellung.
- Flüssig regelbare Explosionsansicht und Gehäusetransparenz.
- Kamera-Presets: ISO, Seite, Front, Heck, oben und unten.
- Start/Stopp, Leistungshebel, getrennte LP-/HP-Spool-Animation, Luftstrompartikel und symbolische Flammenanimation.
- Telemetrie für Fan-/LP-/HP-Drehzahl, Modellschub, Temperaturindikator und vereinfachtes Druckverhältnis.
- Zehnstufiger Lernmodus mit Bauteilfokus.
- Glossar, Tastaturkürzel und Performance-Modus.
- Responsive Bedienoberfläche für Desktop, Tablet und Smartphone.

## Lokal starten

Die Dateien sind ES-Module. Öffne `index.html` daher nicht per Doppelklick als `file://`-URL, sondern starte einen lokalen HTTP-Server.

### Möglichkeit A: Visual Studio Code

1. Öffne den Ordner `jetlab-engine` in Visual Studio Code.
2. Installiere bei Bedarf die Erweiterung **Live Server**.
3. Rechtsklick auf `index.html` → **Open with Live Server**.

### Möglichkeit B: Python

Im Projektordner im Terminal:

```bash
python -m http.server 8000
```

Dann im Browser `http://localhost:8000` öffnen.

## Auf GitHub Pages veröffentlichen

1. Erstelle auf GitHub ein neues Repository, z. B. `jetlab-engine`.
2. Lade den Inhalt dieses Ordners hoch. Wichtig: `index.html`, `style.css`, `README.md` und der Ordner `js` müssen im Repository-Hauptverzeichnis liegen.
3. Öffne im Repository **Settings → Pages**.
4. Wähle unter **Build and deployment** die Option **Deploy from a branch**.
5. Wähle Branch `main` und Ordner `/ (root)`, dann **Save**.
6. Nach dem GitHub-Pages-Deployment ist die Website unter `https://DEIN-ACCOUNT.github.io/jetlab-engine/` erreichbar.

Wenn du eine Projektseite veröffentlichst, muss `index.html` direkt im gewählten Veröffentlichungsordner liegen. Die relativen Pfade in diesem Projekt (`./style.css`, `./js/app.js`) sind für eine GitHub-Pages-Projektseite ausgelegt.

## Bedienung

| Aktion | Bedienung |
|---|---|
| Modell drehen | Linke Maustaste ziehen |
| Modell verschieben | Rechte Maustaste ziehen |
| Zoomen | Mausrad |
| Bauteil auswählen | Einfach anklicken |
| Bauteil fokussieren | Doppelklick |
| Ansicht zurücksetzen | Button „Ansicht zurücksetzen“ oder `R` |
| Triebwerk starten/stoppen | Button oder Leertaste |
| Explosionsansicht | Explode-Button oder Explosionsregler |
| Bauteil aus-/einblenden | Augen-Symbol in der Bauteilliste |
| Suche fokussieren | `/` |

## Technische Modellannahmen und Grenzen

- Die Architektur ist ein **direkt angetriebener Zwei-Wellen-Turbofan**: Fan, LPC und LPT sind dem Niederdrucksystem zugeordnet; HPC und HPT dem Hochdrucksystem. Die Wellen drehen unabhängig voneinander und erhalten unterschiedliche illustrative Drehzahlverläufe.
- Ein Getriebefan wird nicht dargestellt. Das gezeigte Zubehörgetriebe ist ein schematisches Accessory Gearbox und kein Fan-Reduktionsgetriebe.
- Die Stufenanzahl und Schaufelgeometrie sind illustrative Modellentscheidungen. Sie entsprechen keiner konkreten Triebwerksbaureihe.
- Schnittansichten verwenden WebGL-Clipping. Die Explosionsansicht verschiebt Baugruppen entlang vordefinierter Vektoren; sie ist keine vollständige Demontageanimation aller Einzelteile bis auf Schraubenebene.
- Luftstrompartikel visualisieren die grundsätzliche Strömungsrichtung. Sie lösen keine Navier-Stokes-Gleichungen und stellen weder lokale Geschwindigkeit noch Druck oder Temperatur quantitativ dar.
- Die Flammenanimation ist eine optische Darstellung. Chemie, Emissionen, Flammenstabilität, Brennkammerdruckverlust, Turbinenkühlung und thermische Materialbelastung werden nicht berechnet.
- Schub, Drehzahl, Temperatur und Druckverhältnis folgen einfachen didaktischen Kennlinien. Es gibt keine reale Kennfeldrechnung, keine Triebwerksregelung und keine Betriebsgrenzenerkennung.
- Materialien sind typische Werkstofffamilien und können je nach Hersteller, Stufe und Triebwerkskonzept variieren.

## Quellen zur fachlichen Orientierung

- NASA Glenn Research Center: [Turbofan Engine](https://www.nasa.gov/aeronautics/aeronautics-stem/bga/turbofan-engine/) — Kernstrom, Bypassstrom und Zwei-Spool-Grundprinzip.
- NASA Glenn Research Center: [Gas Turbine Parts](https://www.nasa.gov/aeronautics/aeronautics-stem/bga/gas-turbine-parts/) — Rotor-/Statorprinzip, Verdichter, Brennkammer, Turbine und Düse.
- Three.js: [Installation / Import Maps](https://threejs.org/manual/pages/installation.html) — Nutzung von Three.js über ES-Module und CDN.

## Abhängigkeiten

Three.js `0.188.0` und `OrbitControls` werden über jsDelivr geladen. Es gibt keine npm-Abhängigkeiten, keinen Build-Schritt und keine Serverkomponente. Eine Internetverbindung ist erforderlich, damit Three.js und die optionalen Google-Fonts geladen werden können.
