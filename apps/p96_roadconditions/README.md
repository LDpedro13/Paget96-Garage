# Road Conditions

Two things the car can tell about the road ahead: the ice risk from the outside temperature, with its last
30 minutes, and how gusty the side wind is, estimated from your steering on straight roads. One word says what
matters most. It never says the road is safe: the car measures the air and your steering, not the road. Road
Conditions only reads. It is new and has not been tried on a car yet.

![Road Conditions working](../../docs/media/p96_roadconditions/roadconditions.gif)

| Page | Screenshot |
|---|---|
| Now | ![](../../docs/media/p96_roadconditions/now.png) |
| Ice risk | ![](../../docs/media/p96_roadconditions/ice.png) |
| Side wind | ![](../../docs/media/p96_roadconditions/wind.png) |
| Card info | ![](../../docs/media/p96_roadconditions/popup.png) |
| How to use | ![](../../docs/media/p96_roadconditions/help.png) |
| Settings | ![](../../docs/media/p96_roadconditions/settings.png) |

## Pages

- **Now:** one word, the most important first: ICE RISK, GUSTY, GETTING COLD or NO WARNING, and WAITING until the car
  has sent the outside temperature. Beside it the ice and the side wind cards.
- **Ice risk:** the outside temperature against the ice band, and its last 30 minutes. ICE RISK shows at the ice line
  and below (3 °C unless you change it), in red at 0 °C and below. GETTING COLD shows up to 3 °C above the line when
  the temperature has fallen 1 °C or more; it needs 10 minutes of readings.
- **Side wind:** how much the steering moves around its average on straight stretches above 80 km/h: steady, breezy or
  gusty, the largest of the last 2 minutes, and the last 30 minutes. Curves, town and slower driving are gaps.

## What it reads from the car

Broadcast signals only: the outside temperature, the speed, the steering angle, the sideways acceleration, day or
night, the cluster's clock and the ambient light's colour. It asks no control unit anything. It starts with the car
and keeps the last 30 minutes in memory, so the charts are there when you open it; they are not saved and begin again
after a restart.

## Limits

- The outside temperature is the air's, not the road's: black ice can form without a warning here.
- The car has no wind sensor. The side wind is an estimate, and its limits (breezy from 1.5 degrees, gusty from 3) are
  not confirmed on a car yet. A rutted road also shows as corrections.
- A car that sends no steering angle gets the estimate from its sideways movement.
- It reads no rain, wiper or humidity signal, so it says nothing about a wet road.
- The info texts say °C and km/h with every Units choice.

## Works with

Made for BMWs with the MGU Store on an iDrive 7 or 8 head unit, petrol, diesel, hybrid or electric. Which of these
signals your car sends is seen only in the car; without one, its page says so.

## Settings

The Display block (the same in every Paget96 Garage app), then Ice risk at and below (2 to 6 °C, 3 °C by default) and
Units (Metric, Metric with psi, Mph with °C or Imperial, shared with the other Garage apps). Send a report is in
Settings, About: see [Send a report](../../README.md#send-a-report).
