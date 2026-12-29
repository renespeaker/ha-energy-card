# Energie-Karte fürs Wall Panel

Eine Seite für Home Assistant, gebaut für ein Wall Panel (1280 × 1024, quer): Was macht der Sonnenstrom gerade, und wann lohnt es sich, Spülmaschine, Waschmaschine und Trockner einzuschalten?

![Energie-Karte mit Beispieldaten, tagsüber](docs/vorschau.png)

[Winterabend, dunkel](docs/vorschau-abend.png). *Alle Werte sind ausgedacht.*

Gleiches Aussehen wie die anderen Wall-Panel-Karten, siehe [docs/design-system.md](docs/design-system.md).

## Was die Karte zeigt

- **Jetzt:** Dach, Speicher, Haus und Netz. Die Bänder sind so breit wie die Leistung. Gelb ist eigener Strom, Grau kommt aus dem Netz. Die Solarmodule leuchten nach Sonnenstand und Leistung, die sonnigste Dachseite am hellsten. Das ist berechnet, nicht je Modul gemessen.
- **Wann einschalten:** je Gerät die erste Zeit, zu der die Sonne mindestens 90 % des Bedarfs deckt, den das Haus nicht selbst braucht. Die Geräte teilen sich die Sonne, der Trockner kommt nach der Wäsche. Reicht es heute nicht, steht dort die Zeit für morgen; gibt es an beiden Tagen keinen Überschuss, steht dort „Jederzeit“. Grün heißt: jetzt. Ob der Speicher noch laden will, zählt nicht mit, denn direkt genutzter Strom hat keinen Speicherverlust.
- **Sonne heute oder morgen:** Balken je Stunde. Vergangene Stunden sind gemessen, der Rest ist Prognose.
- **Heute bisher:** aus der Statistik von Home Assistant berechnet. Führt Home Assistant für die Sensoren keine Statistik, nimmt die Karte den aufgezeichneten Verlauf; eigene Tageswerte gehen vor. Mit `price` und `feed_in` steht dort auch, was der eigene Strom gespart, die Einspeisung verdient und der Netzstrom gekostet hat, ohne Grundpreis und mit einem Preis für den ganzen Tag.

Verläufe über Wochen und Monate zeigt das Energie-Dashboard von Home Assistant besser; der Knopf „Verlauf“ führt dorthin.

## Einbau

1. HACS → **Benutzerdefinierte Repositories** → `https://github.com/renespeaker/ha-energy-card`, Typ **Dashboard**, herunterladen, Browser neu laden.
2. Eine Ansicht vom Typ **Panel (eine Karte)** anlegen, siehe [examples/wandpanel.yaml](examples/wandpanel.yaml).

| Option | Bedeutung |
|---|---|
| `energy.solar`, `energy.house` | **Pflicht.** Leistung des Dachs und Verbrauch des Hauses |
| `energy.external` | Leistung eines weiteren Wechselrichters (oder eine Liste), wenn `energy.solar` ihn nicht enthält. Die Karte zählt ihn zum Dach, das Vorzeichen ist egal |
| `energy.soc`, `energy.battery` | Ladestand in % und Leistung des Speichers (plus lädt, minus entlädt; `invert_battery: true` dreht das um) |
| `energy.grid_import`, `energy.grid_export` | Bezug und Einspeisung. Statt beider geht ein gemeinsamer Sensor `energy.grid` (plus Bezug, `invert_grid: true` dreht das um) |
| `energy.today` | Eigene Tageswerte: `autarky` (%), `produced`, `bought` und `fed` (eingespeist, kWh) |
| `capacity`, `charge_max` | Nutzbarer Speicher in kWh und höchste Ladeleistung in kW, für „voll gegen“ und „leer gegen“ |
| `reserve` | Notstromreserve in % (Zahl oder Entität). Die Karte zeichnet sie als Linie in den Speicher und rechnet die Entladung nur bis dorthin |
| `reserve_compare` | Ein oder zwei kleinere Reserven in %, zum Beispiel `[50, 25]`. Die Karte zeigt, was sie gespart hätten, siehe unten |
| `reserve_since` | Zählt den Vergleich erst ab diesem Datum (`"2026-01-31"`), sonst über die letzten 90 Tage |
| `price`, `feed_in` | Strompreis und Einspeisevergütung in ct/kWh (Zahl oder Entität, diese auch in €/kWh). Dann stehen bei „Heute bisher“ auch Euro |
| `forecast` | `auto` (Standard), `energy`, `open-meteo` oder `weather`, siehe unten |
| `weather` | Wetter-Entität mit stündlicher Vorhersage |
| `roof` | Je Dachseite `azimuth` (0 Norden, 90 Osten, 180 Süden), `tilt` und `kwp` |
| `devices` | `dishwasher`, `washer`, `dryer`: `false` blendet das Gerät aus, sonst `need` (kW im Mittel), `hours`, `name`, `short`, `state` und `finish` (Entitäten) |
| `picture` | Eigenes Hausbild: `day`, `night` und `panels`, siehe unten |
| `navigation_path` | Ziel des Knopfs „Verlauf“ |
| `latitude`, `longitude` | Nur nötig, wenn der Ort von Home Assistant nicht passt |
| `theme` | `light` (Standard), `dark` oder `auto` (folgt Home Assistant) |

**Prognose:** Ist im Energie-Dashboard der Solaranlage eine Prognose zugeordnet, zum Beispiel [Forecast.Solar](https://www.home-assistant.io/integrations/forecast_solar/), nimmt die Karte diese. Sonst rechnet sie mit `roof` und der stündlichen Sonnenstrahlung von [Open-Meteo](https://open-meteo.com/) (frei für private Nutzung, ohne Schlüssel, Daten unter CC BY 4.0). Der Browser fragt dafür alle 30 Minuten dort an und schickt den auf etwa einen Kilometer gerundeten Ort mit; wer das nicht will, setzt `forecast: energy` oder `forecast: weather`. Antwortet Open-Meteo nicht, schätzt die Karte gröber aus der Bewölkung von `weather`. Schatten kennt keine der beiden Rechnungen. Sie springen auch ein, wenn die zugeordnete Prognose unter 3 % des möglichen Ertrags liegt; dann ist dort meist die Leistung falsch eingetragen (Watt, nicht kW).

**Stromfluss:** Auf den Bändern wandern kleine gelbe Pfeile in Richtung des Stroms, bei mehr Leistung schneller. Wer es ruhig mag, setzt `animation: false`; dann stehen die Pfeile still. Das gilt auch, wenn das Gerät „Bewegung reduzieren“ eingestellt hat.

**Kleinere Reserve:** Mit `reserve_compare` rechnet die Karte aus den Stundenwerten der Statistik mit, was eine kleinere Notstromreserve gespart hätte. Der freigegebene Teil des Speichers liefert, wenn an der Reserve Netzstrom gekauft wird, und lädt nur aus Strom, der sonst eingespeist worden wäre (mit 12 % Verlust). Im dunklen Winter hilft er darum nur einmal, nicht jeden Tag. Es ist eine Schätzung, der wirkliche Speicher regelt feiner. Nötig sind Langzeitwerte für Ladestand, Bezug und Einspeisung. Steht dort „noch keine Statistik“, fehlt den Sensoren `state_class`; in `configuration.yaml` ergänzen und Home Assistant neu starten:

```yaml
homeassistant:
  customize:
    sensor.battery_state_of_charge: {state_class: measurement, device_class: battery}
    sensor.grid_import_power: {state_class: measurement, device_class: power}
    sensor.grid_export_power: {state_class: measurement, device_class: power}
```

**Geräte:** Spülmaschine, Waschmaschine und Trockner aus der Integration Home Connect erkennt die Karte von selbst und zeigt, wenn sie laufen. Vorgabe sind 2 Stunden mit 1 kW im Mittel, beim Trockner 0,7 kW.

**Eigenes Hausbild:** `day` und `night` sind Bilder aus `/config/www` (Adresse `/local/…`), Seitenverhältnis 1,12 : 1, am besten mit durchsichtigem Hintergrund. `panels` enthält je Modul `[azimuth, x1, y1, x2, y2, x3, y3, x4, y4]` mit den Ecken als Anteil von Breite und Höhe; `azimuth` muss in `roof` stehen. Ohne Bild zeichnet die Karte ein einfaches Haus. Findet sie ein Bild nicht, steht die gesuchte Adresse darunter; sie versucht es jede Minute noch einmal.

## Entwickeln

```sh
npm test                # Logik-Tests
npm run build           # dist/ha-energy-card.js aus src/ bauen
node test/preview.mjs   # Vorschaubilder in docs/ (braucht Playwright)
```

Lizenz: [MIT](LICENSE)
