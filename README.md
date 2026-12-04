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

## Wie die Seite entsteht

Dieses Repo enthält nur den Bauauftrag
[`.github/workflows/layerling.yml`](.github/workflows/layerling.yml): Er holt
den Zweig `marcus`, baut die statische Fassung (`npm run export`) und stellt
sie auf GitHub Pages. Er läuft bei jeder Änderung hier, einmal in der Nacht
und von Hand unter **Actions → Layerling-Webseite → Run workflow**.

## Teständerungen

Änderungen, die noch nicht bei Stefan sind, liegen als Datei im Ordner
[`testaenderungen/`](testaenderungen/) und werden beim Bauen dazugenommen –
so lassen sie sich hier schon ausprobieren. Zurzeit:

- `1917-gridfinity-groesse.patch` – Gridfinity-Behälter und -Tabletts so groß,
  wie das gewählte Druckbett reicht (Discussion #1917; Zweig
  `gridfinity-larger-boxes-1917` in marcus040473/layerling).
- `bauteile-modellhaeuser.patch` – Bauteile für Modellhäuser: 60 Türen, Fenster,
  Gauben, Kamine, Schilder und Wasserspeier in 9 Stilen, in der Formen-Bibliothek
  unter „Häuser & Bauteile“ (Zweig `ccr-08f16cc1-bg21zf` in marcus040473/layerling).
- `skadis-halter.patch` – Skådis-Halter: Generator für Halter am IKEA-Skådis-Brett
  (5 Grundformen, 30 Vorlagen, Beschriftung, Magnetfächer, Passungstest), in der
  Formen-Bibliothek neben Stefans Skådis-Haken (Zweig `skadis-generator` in
  marcus040473/layerling). Baut auf `bauteile-modellhaeuser.patch` auf: Wird
  diese ausgebaut, muss der Skådis-Halter neu erzeugt werden.

Ausbauen: die Datei löschen. Passt eine Datei nicht mehr, wird sie übersprungen
(Warnung unter Actions), die Seite wird trotzdem gebaut.
