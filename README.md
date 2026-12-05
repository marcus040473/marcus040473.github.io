# Layerling – meine Fassung

Unter **https://marcus040473.github.io** läuft eine Fassung von
[Layerling](https://github.com/henmedia/layerling), dem 3D-CAD für den
3D-Druck von Stefan (henmedia), mit dem Werkzeug **Oberfläche**: Rillen,
Rändel, Waben und Noppen auf jedem Körper, mit Masken und nachträglich
änderbar.

- **Quellcode dieser Fassung:** [marcus040473/layerling, Zweig `marcus`](https://github.com/marcus040473/layerling/tree/marcus)
- **Lizenz:** Layerling steht unter der AGPL-3.0; diese Fassung ebenso.
- **Entwürfe** werden im eigenen Browser gespeichert, nicht auf dieser Seite.
  Zum Sichern im Export-Fenster als `.lyl`-Entwurf speichern (danach Strg+S).

## Rahmen-Generator

Unter **https://marcus040473.github.io/rahmen-generator/** liegt außerdem ein
Generator für Bilderrahmen: Profil, Kante und Oberfläche wählen, Drucker
aussuchen, fertige Druckplatten (3MF/STL) herunterladen – große Rahmen werden
in Leisten zerlegt, die aufs Bett passen. Quellcode und Beschreibung im Ordner
[`rahmen-generator/`](rahmen-generator/).

## Wie die Seite entsteht

Dieses Repo enthält nur den Bauauftrag
[`.github/workflows/layerling.yml`](.github/workflows/layerling.yml): Er holt
den Zweig `marcus`, baut die statische Fassung (`npm run export`), legt den fertigen
Rahmen-Generator (`rahmen-generator/app/index.html`) dazu und stellt alles auf
GitHub Pages. Er läuft bei jeder Änderung hier, einmal in der Nacht
und von Hand unter **Actions → Layerling-Webseite → Run workflow**.

## Teständerungen

Änderungen, die noch nicht bei Stefan sind, liegen als Datei im Ordner
[`testaenderungen/`](testaenderungen/) und werden beim Bauen dazugenommen –
so lassen sie sich hier schon ausprobieren. Zurzeit:

- `bauteile-modellhaeuser.patch` – Bauteile für Modellhäuser: Türen, Fenster,
  Gauben, Kamine und Schilder in mehreren Stilen, in der Formen-Bibliothek
  (PR #2422 bei Stefan, Zweig `model-house-building-parts` in
  marcus040473/layerling; die Datei ist auf `marcus` angepasst).

Ausbauen: die Datei löschen. Passt eine Datei nicht mehr, wird sie übersprungen
(Warnung unter Actions), die Seite wird trotzdem gebaut.
