# JETLAB — Interaktiver 3D-Turbofan-Explorer

## Projektstruktur

Alle sechs Laufzeitdateien liegen direkt im Hauptverzeichnis des GitHub-Repositories:

```text
.
├── index.html
├── style.css
├── app.js
├── engine.js
├── data.js
└── README.md
```

## GitHub Pages

1. Lade alle sechs Dateien in den Branch `main` und in das Hauptverzeichnis (`/`).
2. Öffne `Settings` → `Pages`.
3. Wähle `Deploy from a branch`, Branch `main`, Ordner `/(root)` und speichere.
4. Rufe anschließend die von GitHub angezeigte Pages-Adresse auf.

## Wichtig

Die Dateien sind ES-Module. Three.js wird über eine Import Map von jsDelivr geladen; eine Internetverbindung ist nötig. Die App ist ein didaktisches, generisches Zwei-Wellen-Turbofanmodell. Telemetrie und Strömung sind illustrative Visualisierungen, keine zertifizierten Triebwerksdaten oder CFD-Berechnungen.
