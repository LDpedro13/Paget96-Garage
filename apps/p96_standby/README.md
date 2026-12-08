# Standby

Standby is a calm screen for waiting in the car and for night drives. A big clock whose digits never
move, the date, and under it the outside temperature, the 12 V battery and the range. After a few
seconds the menu fades out and only the clock stays; a tap brings it back. At night only the time
stays, large and dim on black, in the app's colour (the cabin light's, with Follow ambient lighting). Glance shows the car at a glance, Last drive this drive and today. Standby only
reads.

![Standby working](../../docs/media/p96_standby/standby.gif)

| Page | Screenshot |
|---|---|
| Clock | ![](../../docs/media/p96_standby/clock.png) |
| Clock, the menu faded out | ![](../../docs/media/p96_standby/clock-quiet.png) |
| Clock at night | ![](../../docs/media/p96_standby/night.png) |
| Clock at night with seconds, speed and 25 % brightness | ![](../../docs/media/p96_standby/night-seconds.png) |
| Glance | ![](../../docs/media/p96_standby/glance.png) |
| Last drive | ![](../../docs/media/p96_standby/drive.png) |
| Trips: every drive, the months, since refuelling | ![](../../docs/media/p96_standby/trips.png) |
| Card info | ![](../../docs/media/p96_standby/popup.png) |
| How to use | ![](../../docs/media/p96_standby/help.png) |
| Settings | ![](../../docs/media/p96_standby/settings.png) |

## Pages

- **Clock:** the time, every digit in a slot as wide as the widest digit, so nothing shifts when a
  minute passes. The date, and the outside temperature (blue when ice is possible), the 12 V battery
  and the range under it. The menu (name, tabs, buttons) fades out after the set delay; tap anywhere
  to bring it back. At night it becomes the quiet night clock: the time alone, larger, on black, down to 15 % bright, with
  the outside temperature, the speed, both or nothing under it. Small seconds or a blinking colon if you want them.
- **Glance:** outside with the ice warning (possible from 3 °C down, likely from 0 °C down), the 12 V
  battery, range and fuel, doors (windows and the lock where the car sends them), seat heating (a level per
  seat) and the steering wheel (a small wheel, orange while its heating is on, shown only when the car has
  wheel heating), and the climate (on or off, A/C, fan). On a plug-in hybrid or an electric car with
  the Electric app installed, also its battery: the charge, the electric range and, while charging, the
  power and the time to the charge target (Standby reads them from Electric and asks the car nothing).
  The range turns amber under 60 km with a tank, under 50 km on an electric car.
- **Last drive:** this drive, or the last one: distance, time, average, the trip computer's fuel
  figure and the outside temperature on the way. Today: every drive of the day on one line.
- **Trips:** a trip book that writes itself. Every drive with its date, time, distance and, from 2 litres on, the fuel; the
  distance of the last six months; and the distance, litres and consumption since you last refuelled. The newest 400 trips are
  kept on the head unit and go nowhere else. For this Standby now starts with the head unit.

Every card has an (i) that explains it, and How to use walks through the app.

## What it reads from the car

Only broadcast signals, except one read: the outside temperature, the 12 V charge (CDS), range and
fuel in the tank, the odometer and the trip computer's average (KombiIF), speed (Vehicle2), the car's day or night
(Vehicle), the door switches (DoorsWindowsRoofMirrors), seat heating (Climate), steering wheel heating,
the climate control and A/C (ClimateMaster), the blower (Climate2) and whether the car is locked and
left (VehicleCondition). The 12 V voltage has no broadcast signal, so it is read from the engine
unit's battery sensor (22 5853), or where a car has none (diesels, some M engines, electric cars) from the supply of the
engine, gearbox or high-voltage battery unit (22 F442), through the kit's read-only link, every 10 seconds and only while
Clock or Glance is on the screen, never while the car is locked and left.

A card, a row or a small value appears only once your car has sent its value.

## Limits

- Nothing has been tested on a car yet.
- Windows and the central lock are found by the names of the door panel's fields; whether your car
  sends them, and under which names, is not known yet. Without them the card shows the doors only.
- The distance of a drive comes from the speed signal: close, not exact. On Trips a drive of 50 km or more takes the
  odometer's, when the two agree within 10 %.
- Litres on Trips come from the tank, which the car gives in whole litres and which moves on every slope: they are about right,
  and l/100 km is shown only once 5 litres were used. A refuelling is a rise of 5 litres or more that stays for two minutes.
- Fuel on Last drive is the car's trip computer average (trip 1), and only in l/100 km.
- Range comes from the car in km; with Units on Imperial it is shown in miles.
- The info texts and their drawings still say km and °C.
- Last drive keeps today's drives, Trips the newest 400 and two years of months, both in the app's data folder.

## Works with

Every BMW with the MGU Store on an iDrive 7 or iDrive 8 head unit, petrol, diesel, hybrid or electric: Standby shows what the car
broadcasts. On an electric car the range card has no fuel line. Settings, Demo car shows each.

![Glance on an electric car](../../docs/media/cars/standby-electric.png)

## Settings

- **Renderer, Frame rate, Follow ambient lighting, Demo data:** the same in every Paget96 Garage app. Demo data is
  Off or On, Off by default; while it is on the header says DEMO (tap it to turn it off) and Demo car shows here.
- **Send a report** (Settings, About): see [Send a report](../../README.md#send-a-report).
- **Clock:** 24 h or 12 h (with AM and PM).
- **Night dimming:** Auto (the car's own day and night, else 20:00 to 07:00), On or Off.
- **Clock at night:** Quiet (only the time, on black) or As by day (the date and the small values stay, dimmer).
- **Brightness at night:** 15, 25, 40, 60 or 100 % of the quiet clock's figures. The screen's own backlight stays the car's.
- **Under the night clock:** Outside, Speed, Both or Nothing. The speed is the true one, not the dashboard's.
- **Seconds:** None, Colon (it blinks) or Seconds, small beside the time, day and night.
- **Hide the menu after:** 5, 10 or 30 seconds, or Never.
- **Trip book:** on or off. Off, no new trip is written down; those already there stay.
- **Units:** Metric, Metric with psi, Mph with °C or Imperial, one setting shared with the other Garage apps. The outside
  temperature, range, distances and the average speed follow it; the ice warning still goes by 3 °C and 0 °C.
