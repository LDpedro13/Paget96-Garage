# Lights

Lights plays with the car's own lights. Ambient: any colour on the ambient light, solid, breathing, a
rainbow or a colour wave, and how bright, on a see-through cabin you turn with a finger. Shows: light
shows over the outside lamps (high beam, cornering, fog, indicators, parking lights, brake, reverse,
rear fog) and the cabin's colour, on a turning 3D car: ready made ones in Flash, Party, Rear and
Strobe, and your own, edited beat by beat, each at the speed you set. Only while the car stands
still, for a show on private ground.

The app works at once: it switches the car's lights through the body
controller the way a workshop tester does, and the car takes them back by itself when the app
stops.

The ambient light, the sequences and the flashes come from idrive7-apps' Ambient config (MIT; the
sequences from Paget96's Exterior Lights, PR #254). Not tried on a car as Lights yet.

![Lights working](../../docs/media/p96_lights/lights.gif)

| Page | Screenshot |
|---|---|
| Ambient | ![](../../docs/media/p96_lights/ambient.png) |
| Ambient, the car turned, door pockets red | ![](../../docs/media/p96_lights/ambient-turned.png) |
| Shows | ![](../../docs/media/p96_lights/party.png) |
| Edit a show | ![](../../docs/media/p96_lights/party-edit.png) |
| Outside | ![](../../docs/media/p96_lights/outside.png) |
| Read coding: reads only, every read kept in the app as a backup | ![](../../docs/media/p96_lights/coding.png) |
| The read as QR codes, to photograph and send | ![](../../docs/media/p96_lights/coding-qr.png) |
| How to use | ![](../../docs/media/p96_lights/help.png) |
| Settings | ![](../../docs/media/p96_lights/settings.png) |

Units (Metric, Metric with psi, Mph with °C, Imperial) are one setting shared with the other Garage apps (`lib/units.js`): the
headlights' temperature in the Strobe notes follows it; the 90 °C limit itself does not change.

**Open door red** (Settings, on by default): the line on an open door blinks red until it shuts. Only the line, since every
light is a write of its own to the car and more of them make the blink slower. A door line in two parts can blink as a whole
(second strip, off by default).

**When the lights do not answer** the Ambient page says so and has Look again. Lights also asks again by itself every 2 minutes
while someone is in the car.

**With the Comfort tool** (behind IterioDev's Ambient Light and Seats apps) colouring the cabin, Lights writes nothing to the
ambient light and says so, instead of both writing over each other. It only looks at that tool's files.

None of these three is tried on a car yet.

**Charge light** (Settings, off by default): while a plug-in hybrid or an electric car charges, the cabin's ambient
light fills front to back up to the charge level for about six seconds, once when charging starts and again at each
10 %, amber when low and green near full, then every light goes back to the car. It reads the charge from the Electric
app, so Electric has to be installed and running; nothing is lit while the car is locked and left. Not tried on a car
yet.

## Reading the coding

Outside, **Read coding** reads the coding of the body controller and both headlight units with UDS
ReadDataByIdentifier only (their SVK, F101, and every record from 3000 to 3FFF that answers): nothing in the car
changes. Every read is kept in the app's folder (`coding/<time>.json`) and never overwritten or deleted: it is the
backup a change to the coding starts from, and an undo goes back to it. **Show as QR codes** puts the newest read on
the screen as codes to photograph; `python tools/coding_decode.py <photos> --out read.txt` joins them again.

