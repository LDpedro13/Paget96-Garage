# HUD

A head-up display in the OS X look. It draws only our own picture on the HUD: the gear, your values, the revs with the shift point, shift lights for the track and the next turn while a route runs. The redline and the shift point come from your engine, never from a setting. While the oil is cold, the red zone, the shift cue and the limiter flash start at the safe rev limit for now (the same number as Datalog's Warm-up page) and climb to the redline as the oil warms; the redline keeps a dim mark. The shift point is lowered with it, and the reason shows under the revs in a word (COLD OIL, COLD ENGINE when no oil value is read, NO TEMP before the first reading); Datalog's Warm-up page shows the same shift point and word. Calls, notifications and the lists you open on the steering wheel always win: the HUD gives way to them and comes back after. The app shows the same picture on the central screen, as the driver sees it. With Show on the HUD on, it starts with the head unit and puts its picture back by itself after a restart or a long sleep; off, nothing is drawn. The picture fits the car's own HUD, the smaller ones (480 x 240) too. HUD is new and not yet tried on a car: start with Show on the HUD Off or Test.

![HUD working](../../docs/media/p96_hud/hud.gif)

| Page | Screenshot |
|---|---|
| HUD, the Drive layout | ![](../../docs/media/p96_hud/hud.png) |
| HUD, the Track layout | ![](../../docs/media/p96_hud/hud-track.png) |
| Position | ![](../../docs/media/p96_hud/position.png) |
| How to use | ![](../../docs/media/p96_hud/help.png) |

## Pages

- **HUD:** the picture on the glass, and four layouts: Drive (gear, your values, revs), Track (shift lights, lap), Turn (the next turn) and Minimal (gear and speed). Show on the HUD: Off (only shown in the app), On, or Test (a test pattern on the glass).
- **Position:** where the picture sits on the glass and how big it is; set Show on the HUD to Test to see the frame while you move it.

After the car starts, the picture comes about half a minute after the car's display is up, because the Cluster renderer
turns the HUD off when that display drops out twice just after something was put there. Once it has counted one drop, HUD
waits two minutes. If the renderer has turned the HUD off, the line under the picture says so and nothing is sent: it
stays off until Cluster renderer is updated in the Store. Not tried on a car yet.

Units (Metric, Metric with psi, Mph with °C, Imperial) are one setting shared with the other Garage apps (`lib/units.js`): the speed,
the temperatures and the boost on the screen and on the glass follow it. The next turn's distance is the car's own.

Speed (settings): the true speed, or as the dashboard shows it, which is a little higher. A car that does not send the
dashboard's figure keeps the true speed. Not tried on a car yet.
