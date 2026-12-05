# Rahmen-Generator

Bilderrahmen für jeden 3D-Drucker: Bildgröße eingeben, Profil, Kante und
Oberfläche wählen, Drucker aussuchen – heraus kommen fertig gelegte
Druckplatten als 3MF (oder STL), mit Anleitung. Ist der Rahmen größer als das
Druckbett, wird er in Leisten zerlegt, die aufs Bett passen (auch schräg
gelegt) und mit Schwalbenschwanz-Zapfen oder Filamentstiften zusammengesteckt
werden.

**Online:** https://marcus040473.github.io/rahmen-generator/ – eine einzige
HTML-Datei, läuft ohne Server und ohne Netz; Entwürfe bleiben im Browser.

## Was er kann

- **Formen:** Rechteck, abgerundete Ecken, Rundbogen, Oval.
- **Profile:** flach, schräg, ansteigend, Hohlkehle, Wulst, Karnies,
  Stufen, Perlstab, Rinne – mit Leistenbreite, Höhe und Reliefstärke.
- **Außenkante:** glatt, Wellen, Bögen, Perlen, Zacken.
- **Oberfläche:** Holzmaserung, Riefen, Rändel, Hammerschlag, Zellen, Waben,
  Wellen, Punkte oder ein eigenes Graustufenbild als Relief.
- **Schrift** erhaben oder vertieft auf der Leiste.
- **Falz** passend zu Glas/Acrylglas, Bild, Passepartout und Rückwand;
  Rückwand und Passepartout werden mitgedruckt (bei Bedarf gekachelt),
  das Passepartout in zweiter Farbe im 3MF.
- **Halter:** Schieberiegel für die Rückwand, Schlüssellochaufhänger,
  Aufstellfüße; jedes Teil trägt hinten seine Nummer.
- **Drucker:** über 240 Druckerprofile (Maße aus OrcaSlicer) oder eigenes
  Bett, auch rund; Spiel für Steckverbindungen einstellbar.
- **Ausgabe:** je Druckplatte eine 3MF, alles in einem 3MF, oder STL – als
  ZIP mit `Anleitung.txt` und `Einstellungen.json`. Filament und Druckzeit
  werden geschätzt.

## Aufbau

```
src/params.mjs     Einstellungen, Grenzen, Standardwerte
src/outline.mjs    Umriss des Sichtausschnitts, Maße des Falzes
src/profile.mjs    Querschnitt der Leiste
src/textures.mjs   Muster und Außenkanten als Höhenfunktionen
src/sweep.mjs      Querschnitt entlang des Umrisses → Dreiecksnetz
src/split.mjs      Zerlegen in Stücke, die aufs Bett passen
src/engine.mjs     Teile bauen (manifold-3d), Verbinder, Halter, Platten legen
src/export.mjs     ZIP, STL, 3MF, Anleitung
src/jobs.mjs       Aufträge "bauen" und "exportieren"
src/worker.mjs     Worker mit eingebettetem manifold-WASM
src/renderer.mjs   WebGL2-Ansicht
src/app.mjs        Oberfläche
src/page.html      Seitengerüst und Stil
build.mjs          bündelt alles in app/index.html
```

## Befehle

```bash
npm install
```

```bash
npm test
```

```bash
npm run build
```

`npm run build` schreibt `app/index.html`. Diese Datei wird eingecheckt; der
Bauauftrag der Seite legt sie unter `/rahmen-generator/` ab. Nach jeder
Änderung in `src/` also neu bauen und `app/index.html` mit einchecken.

## Lizenz und Herkunft

AGPL-3.0-or-later. Die Druckerliste stammt aus Layerling bzw. OrcaSlicer
(AGPL-3.0). Geometrie-Kern: [manifold-3d](https://github.com/elalish/manifold)
(Apache-2.0).

Eigenständig entwickelt: Profile, Muster, Verbinder (Schwalbenschwanz,
Stifte, Schieberiegel) und Aufteilung sind eigene Entwürfe. Aus anderen
Rahmen-Generatoren wurden keine Dateien, Maße, Formen oder Namen übernommen.
