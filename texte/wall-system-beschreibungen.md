# Wall-System – Beschreibungen

## 1. GitHub – Pull Request an Stefan (englisch)

**Title:** Wall-System: Nordic Hook, Box, Cup and Board – hook styles, rounding, label holder and grip notches

### What this does

The pegboard parts get their own library section **Wall-System** and grow from a plain mounting plate into a small, practical pegboard toolkit. It answers the request in Discussion #1427 (round hooks) and includes the inner fillet from #2425.

**1. Neutral names (no trademark in the UI)**
- New library section **Wall-System** with **Nordic Hook**, **Nordic Box**, **Nordic Cup** and **Nordic Board**. The names are the same in all 27 languages.
- "IKEA" and "Skådis" no longer appear in visible texts: UI, guide, what's-new card, MCP descriptions and SKILL.md. The pegboard is described by its dimensions instead: 5 × 15 mm slots on the 40 mm grid, about 5 mm thick.
- Internal ids (`skadis`, `skadisPart`, …) are unchanged, so existing designs and MCP clients keep working. "skadis" is still a hidden search keyword.

**2. Rounding**
- **Inner corners** (from #2425): the corner above each hook and peg is filleted, so hooks break less easily. New parts get 1 mm, saved designs stay sharp. It now also applies to the Box and Cup.
- **Round edges** (new, default 0): rounds the convex edges of the mounting hooks, lips and pegs and of the hook arms. The plate and the box or cup body stay sharp.
  - The radius is limited to `min(lip, tab, slot − 2·clearance) / 2` = 1.5 mm.
  - Rounding only removes material, so the hooks still pass through the slot and catch.

**3. Hook styles with adjustable dimensions**

| Setting | Values |
|---|---|
| Hook style | Standard (unchanged plate), J hook, Double hook, Fork, Shelf, Pin rack |
| Arm length | 5–150 mm |
| Arm thickness | 2–15 mm |
| Tip height | 0–100 mm |
| J opening | 2–150 mm |
| Fork gap | 2–80 mm |

All styles use the same mounting hooks on the board side.

**4. Box and Cup extras**
- **Label holder (Box):** a slide-in pocket on the front, open at the top.
  - Its rails and stop have 45° undersides, so the box still prints upright without supports.
  - There is 0.4 mm play around the label.
  - Label width, height and thickness are adjustable.
- **Label part:** a new part, "Label", in the part dropdown. It is a flat tag that fits the pocket and can carry text.
- **Grip notches (Box and Cup):** separate switches for left, front and right, with a shared width and depth. Each notch is a U-shaped cut with a round bottom. The front notch is hidden while the label holder is on.
- **Cup back plate:** ends 2.5 mm beside the outermost hooks instead of spanning the whole cup. It is at least 16 mm wide.

**5. Icons**
- Nordic Hook, magnet pocket, thread insert and folding handle get rendered gray 3D icons from their real geometry, like the other shapes, instead of line art.
- The Cup icon is rendered from real geometry too.

### Compatibility
- Every new setting defaults to off or to today's geometry. Old designs open unchanged, and missing values in `.lyl` files fall back to the defaults.
- All settings are wired through the inspector, the workspace defaults, `.lyl` save/load and the MCP tools.
- Texts are in all 27 languages, with paragraphs in the Wall-System section of the guide.

### Tests
- Unit tests for every style and option:
  - closed mesh;
  - bounding box equal to the shape;
  - hooks inside the slot envelope;
  - defaults give byte-identical geometry;
  - limits at both ends of each range;
  - the label fits its pocket with play;
  - no face below 45° in front of the wall.
- `npm run typecheck` is clean, and `npm run export` builds.

Supersedes #2425.

Live preview: https://marcus040473.github.io

---

## 2. Facebook (deutsch)

🧲🔩 **Neu in Layerling: das Wall-System für deine Lochwand!**

Haken, Boxen und Becher für die Lochwand kannst du jetzt direkt in Layerling entwerfen, passend für die üblichen Lochwände mit 5 × 15-mm-Schlitzen im 40-mm-Raster. Alles in der Formen-Bibliothek unter **Wall-System**:

🪝 **Nordic Hook**, jetzt in 6 Formen: Standard, J-Haken, Doppelhaken, Gabel (für Zangen & Schraubendreher), Ablage und Stiftleiste (Schlüsselbrett).
📏 **Alles verstellbar:** Armlänge bis 150 mm, Armstärke, Höhe der Spitze, Öffnung des J-Bogens, Spalt der Gabel. So hängt auch Breites und Sperriges sicher.
⚪ **Runde Haken:** Innenecken und Kanten der Befestigungshaken lassen sich runden. Das sieht schöner aus und bricht nicht so leicht. Der Haken passt trotzdem in jeden Schlitz.
📦 **Nordic Box** mit **Schildhalter**: vorne eine Einschubtasche für ein Beschriftungsschild, druckbar ohne Stützen. Das passende Schild gibt's gleich dazu.
✂️ **Griffkerben** links, vorne und rechts, je einzeln einschaltbar, mit wählbarer Breite und Tiefe. Damit holst du Zettel und Kleinteile bequem heraus.
🥤 **Nordic Cup**: der runde Becher, jetzt mit schlanker Rückplatte und ebenfalls mit Kerben.
🖼️ Dazu neue 3D-Symbole in der Formen-Bibliothek.

Alles im Browser, kostenlos, ohne Anmeldung, und in 27 Sprachen:
👉 https://marcus040473.github.io

Danke an alle, die sich runde Haken gewünscht haben! Was soll als Nächstes an die Lochwand? Schreibt's in die Kommentare 👇

#3DDruck #3DPrinting #Lochwand #Pegboard #Werkstatt #Organisation #CAD #Layerling
