# Datalog

Part of [Paget96 Garage](../../README.md), by Danijel Markov (Paget96).

Your car's strip day in one app. Datalog times 201 m, 402 m and 1/2 mile runs from a standstill, with 0 to 100 km/h,
60 to 100 km/h, 201 m, the trap speed and your reaction, and corrects every time to standard air (SAE J1349) so runs
on different days compare fairly. Next to that: a dyno sheet from a full throttle pull, Bottleneck (what holds the car
back under hard load and what to upgrade first), the boost and the wastegate, the three air
temperatures from the mirror to the throttle, the tyres from cold to hot, the fluids, a log of every run and two runs
side by side. After a cold start, Warm-up shows how far you may rev while the oil warms, the shift point for now with its reason in a word (the HUD's shift cue uses the same), which fluid holds the
limit, when full revs are allowed and what to do meanwhile.

**Home-screen widget.** Datalog's widget shows the Warm-up page's safe rev limit now, what holds it and when full revs
come (a guess from how fast the oils warmed in the last two minutes), with a bar up to the redline; once everything is
warm it shows the redline in green until the next cold start. With no car or no engine temperature yet it shows no
number, and on a car without an engine it says so. A tap opens Datalog on its Warm-up page (not tried on a car yet).

Datalog shows only what your car reports: a page, card, chart line or setting appears once your car has sent that
value (remembered for this car). Demo data shows everything a car of the chosen Demo car has.

![Datalog working](../../docs/media/p96_datalog/demo.gif)

![Datalog explained: the boost popup and How to use](../../docs/media/p96_datalog/explain.gif)

**Drift: your car sliding, the points as they come in.**

![Drift: a slide to one side, over to the other and back, the points and the multiplier climbing, then the result](../../docs/media/p96_datalog/drift.gif)

- The car is a 3D G20 in the paint you chose in Settings, else the app's colour. Its front wheels turn as you turn the
  steering wheel, so you see your counter-steer. It leaves tyre marks and smoke, and its brake lamps light up.
- The angle lies on the ground: the arrow is the way the car goes, the coloured fan goes from there to its nose. The same
  number is on the dial at the left, where the two white marks are your best slide.
- Points are the angle times the metres slid. Every 60 m and every second change of side raise the multiplier, up to x5. On top
  come bonuses: a change of side, a deep angle, a long slide, one held steady, a fast entry, full counter-steer. A spin gets none.
- After the slide you see what it was worth, one to five stars. Slides has all of them.
- Play shows a slide again: at full, half or quarter speed, from behind, the side, the front or going round it. Tap the time line
  to jump. The last 8 and your best 4 can be played.
- The GIF shows demo data. Nothing leaves the car.

**Laps: a lap timer that needs no list of tracks.**

![Laps: a lap against the best one, then every lap with its sectors, ten times as fast as it is driven](../../docs/media/p96_datalog/laps.gif)

- Start a session and drive one lap. The line is drawn from the car's own position, and once you are back where you were, the
  track is known. No internet, and the position never leaves the car.
- On the track: green where you are faster than in your best lap, amber where you are slower. The blue dot is you, the grey one is
  where you were in your best lap at this moment, the white line is the start.
- Lap times shows every lap with its three sectors, and where your best lap was fast or slow.
- The GIF runs ten times as fast as the lap is driven. Both GIFs show demo data.

| Page | Screenshot |
|---|---|
| Now: boost, the air, the run, oil and gearbox | ![](../../docs/media/p96_datalog/now.png) |
| Warm-up: the safe rpm while the oils warm, how long until full revs, what to do meanwhile | ![](../../docs/media/p96_datalog/warm-up.png) |
| Cockpit: sets of tiles you arrange yourself (tyres, altitude, pedal, steering, g, boost) | ![](../../docs/media/p96_datalog/cockpit.png) |
| Cockpit: the tiles for each wheel's speed, the slip angle and the power at the engine | ![](../../docs/media/p96_datalog/cockpit-drift.png) |
| Runs: the last run and every run today | ![](../../docs/media/p96_datalog/runs.png) |
| Runs: the start lights, waiting for green | ![](../../docs/media/p96_datalog/start-lights.png) |
| Runs: off the lights, you and the car apart | ![](../../docs/media/p96_datalog/start-lights-done.png) |
| Laps: the track learned on your first lap, this lap against your best | ![](../../docs/media/p96_datalog/laps.png) |
| Lap times: every lap with its three sectors, where the best one was fast | ![](../../docs/media/p96_datalog/lap-times.png) |
| Drift: your car at its angle with its marks and smoke, the angle on the ground, the points and the multiplier | ![](../../docs/media/p96_datalog/drift.png) |
| Dyno: power and torque over the rev range | ![](../../docs/media/p96_datalog/dyno.png) |
| Bottleneck: what holds the car back under hard load, what to upgrade first | ![](../../docs/media/p96_datalog/bottleneck.png) |
| Correction: three air temperatures, pressure, the SAE factor | ![](../../docs/media/p96_datalog/correction.png) |
| Tyres: pressure and temperature, cold to hot | ![](../../docs/media/p96_datalog/tyres.png) |
| Boost: manifold minus outside, target and peak, the wastegate | ![](../../docs/media/p96_datalog/boost.png) |
| Temps: oil, coolant, gearbox, air, exhaust, 10 minutes | ![](../../docs/media/p96_datalog/temps.png) |
| Fuel mix: the ethanol share when the engine reports it, else the E85 blend calculator | ![](../../docs/media/p96_datalog/fuel-mix.png) |
| Log: sessions and their runs | ![](../../docs/media/p96_datalog/log.png) |
| Log: a run opened | ![](../../docs/media/p96_datalog/log-run.png) |
| Compare: two runs, every split, boost, charge air, the air | ![](../../docs/media/p96_datalog/compare.png) |
| Clips: the last minute saved on a hard event, and its replay (Clip recording on) | ![](../../docs/media/p96_datalog/clips.png) |
| Info popup: boost, animated | ![](../../docs/media/p96_datalog/popup-boost.png) |
| Info popup: charge air, the air path | ![](../../docs/media/p96_datalog/popup-charge.png) |
| Info popup: the dyno sheet | ![](../../docs/media/p96_datalog/popup-dyno.png) |
| Info popup: the wastegate, gas through the turbine or past it | ![](../../docs/media/p96_datalog/popup-wastegate.png) |
| How to use | ![](../../docs/media/p96_datalog/help.png) |
| Settings | ![](../../docs/media/p96_datalog/settings.png) |

The screenshots and GIFs come from the upstream emulator (the car's own draw engine) on demo data.

**What it reads from the car.** Only reads, never writes. From the car's own broadcasts: speed, engine speed, engine
torque, the gear, oil and coolant temperature, the gearbox oil temperature, the outside temperature (mirror sensor),
the tyre pressures and temperatures (TPMS), the steering, the sideways and lengthwise g, how fast the car turns (yaw
rate), the speed of each wheel and, for the lap timer, the navigation's position. The position is used only while a
lap session runs. The track, its start line and the laps stay in a file on the head unit until you end the session or
start one on a new track; a position is never in a log or a report. From the engine unit, with read requests only (UDS 22, through the kit's
read only diagnostic link) and only while Datalog's screen is shown: the intake air after the filter, the charge air
before the throttle, the intake manifold pressure, the outside air pressure, the boost target, the engine's own torque
figure, the accelerator pedal, the exhaust gas temperature model, knock control, lambda, the fuel rail pressure and,
on engines with an electric wastegate, its position and the duty cycle at its actuator. The ethanol share in the tank (Fuel mix page, petrol engines) is read with the standard OBD read (service 01, PID 52) when the engine unit lists that PID as supported, else from the unit's own value (22 55 0D), which some flex fuel kits fill in and where 0 % counts as no reading; most engines have neither, and then the page says so and offers the E85 blend calculator, for a full tank or a level you set (tank size in Settings, the rest on the page). A share is never guessed. When Datalog is not on the screen nothing goes on
the bus; runs are still timed from the broadcasts.

**xDrive off by Cancel hold (Settings, xDrive).** Off by default. While it is Off the key is not read, the DSC is not
asked and nothing is sent. Turning it on first shows a warning that must be confirmed: with xDrive off the car is
rear-wheel drive, DSC and traction control behave differently, and it is for a closed road or a track only. While it
is on, Datalog reads the cruise control Cancel key from the body unit (UDS 22 E4 B4) four times a second and asks the
DSC which variant it is (22 F1 50) and how xDrive stands (22 DB E1). A hold counts only when the car's own speed
signal says 0 and the key stays pressed for a full 4 s; a release, a missed read or any speed starts it again.

The write: DSC LMV_FUNKTION, `2E DB E1 00` (xDrive off for this ignition cycle) and `2E DB E1 01` (back to normal),
to the DSC (0x29) and nothing else, adapted from idrive7-apps' Engine Config research. It is offered only on
**DSC_G30N (SGBD index 0F2850)**, the one DSC where other drivers measured that `01` brings xDrive straight back. The
other researched DSCs (DSC_G20, DSC_G11, DSC_I1, IB_G2X) show "not supported yet, the way back is not verified on this
DSC", any other DSC "not supported yet", and neither ever gets a write. A write needs the car standing still (speed
exactly 0) and the selector in P, from the car's own fresh signals; a missing or old signal sends nothing. Switching
off asks once more, naming the DSC found and saying that Paget96 Garage has not tested it on that car. Every write is
read back; if the read back does not match, the screen says so and nothing more is sent until the next start.

While xDrive is off a red "xDrive OFF" mark stays in the header. Datalog keeps a small record (xdrive.json) that it
switched xDrive off; on every start with that record it reads the DSC: normal clears it, off is switched back on by
itself as soon as the car stands still in P (and the same 4 s hold switches it back on too). Turning the switch Off
while xDrive is off also switches it back on. Not tested by us: the owner's car has no xDrive, so other drivers test
it (D44).

**How it works out the numbers.**

- Start lights: five red lights, then green after a wait that is different every time. Off the lights is shown in two
  parts: you (green to the throttle) and the car (the throttle to moving). Moving before green is a false start.
- Lap timer (Laps, Lap times): start a session and drive. When the car drives where it already was, the same way, the
  lap is closed, the start line is there and the track is known; Start line here puts the line where the car is instead.
  A lap counts from the line to the line on the track: one through the pits, or with the position gone for 5 s, does not.
  The moment at the line is worked out between two positions, so a lap time is good to a few hundredths of a second. The
  three sectors are equally long. Ahead or behind is against the best lap at the same place of the track. Not tried on a
  car yet, and only for a closed track.
- Slip angle (Drift, Cockpit): the angle between where the car points and where it goes. No sensor in the car measures
  it, so it is an estimate from the yaw rate, the sideways g, the speed and the steering. It first needs a few ordinary
  corners to learn which way each of these counts, and it uses the wheelbase and steering ratio of a mid size BMW, so on
  a much smaller or bigger car it is less exact. Not tried on a car yet, and only for a closed road or a track.
- Speed of each wheel: the car does not say in which unit it sends it, so the scale is learned on a straight against the
  car's own speed. Until then, and on a car that does not send it, the tile shows nothing.
- Power at the engine: the engine's torque times its speed, shown in hp and kW. It is not the power at the wheels.
- Times start when the car moves (0.5 km/h), so the reaction (throttle to moving) is shown on its own. Crossing
  moments are worked out between speed samples, so they do not depend on how often the car sends speed.
- Weather correction: SAE J1349 from the intake air temperature and the outside pressure at the launch, as dry air.
  Distances are corrected by the cube root of the factor, speed windows by the factor, the trap speed the other way.
  The raw time is always shown next to the corrected one.
- Road slope: the car's longitudinal acceleration sensor feels gravity's share along the road, the speed does not;
  their difference over the run is the grade. The run card shows the grade (Road) and each time on a flat road beside
  the time as driven; Compare has a flat road row. No acceleration from the car for most of the run, or a grade over
  12 %, gives "slope unknown" and the time as driven only. Distances use an even acceleration, close enough for a
  few percent of grade.
- Boost = intake manifold pressure minus the outside pressure, so it is below zero (vacuum) at idle.
- Wastegate: its position, 0 % shut to 100 % open, on the Boost page and as its own line on the right axis of the
  pressure chart. The card says in words when it opened and closed in the last run (shut while the boost builds,
  the boost at which it opened to hold the target, how it sits at idle), and warns when the boost went 0.15 bar or
  more past the target or stayed that much short of it (a wastegate stuck or slow shut, or open). Shown only when
  the engine reports it.
- Dyno: a pull is full throttle in one gear (2nd or higher) with the rpm climbing over at least 1 500 rpm. Torque is
  the engine unit's own figure; power = torque x rpm / 7 121 (hp). Both corrected to standard air. On a plug-in
  hybrid the engine stopping ends a pull and none starts in the 2 s after it comes on again (the electric motor's
  share is not in the sheet: it shows the engine alone).
- Bottleneck: every stretch of full throttle (pedal 85 % or more) held 3 s or longer is kept, over drives. Each is
  judged on turbo and boost (short of target with the wastegate shut: the turbo, or short all along: a leak), the
  charge air over outside (the intercooler), the intake air, knock, misfires, the fuel rail falling or lean at full
  load, exhaust gas heat and the particulate filter's pressure, coolant, oil and gearbox heat, and torque lost pull to
  pull in one drive (with what changed with it, such as heat soak). A check is red only when it showed in two pulls
  or in one of 8 s or more; worst first, so the top red row is what to upgrade first, with the evidence, what to do
  (the cheap check before the part) and its values live.

**Limits.**

- The dyno sheet is an estimate at the engine from the engine unit's own torque figure: not a real dyno, and not at
  the wheels (where 10 to 15 % less arrives).
- Bottleneck judges from the engine unit's own values against plain thresholds: a pointer to what to check or
  upgrade first, not a workshop diagnosis. Knock, lambda and the rail are read with Health's scales, still to be
  checked on a car (unsure); misfires are not read by Datalog yet.
- The car reports no humidity, so the correction treats the air as dry. A turbo engine makes up some of the thin air
  itself, so the correction overstates its loss up high.
- The engine unit values are read only while the screen is shown, so a run timed with Datalog in the background has
  no boost or air trace.
- A value the engine unit has not sent again for 4 s is shown dim and marked OLD, and after 15 s it is a dash
  (`lib/live.js`). An engine unit that sleeps when Datalog opens (ignition on, engine off) is asked again until it
  wakes; nothing is given up as "not on this car" while it says nothing.
- Units (Metric, Metric with psi, Mph with °C, Imperial) are one setting shared with the other Garage apps (`lib/units.js`); a
  change in Health reaches Datalog within 30 s, and the other way round.
- The exhaust gas temperature is the engine unit's model, not a sensor, and not every engine has it.
- The wastegate position is the engine unit's own reading of its electric actuator; engines with a vacuum wastegate
  do not report one, and the engine unit gives no wastegate target to compare with.
- The identifiers are BMW's DME8FF_R ones (B38, B48, B58, the V8s' engine units in the same family); a diesel's
  engine unit answers some of them. Not tried on a car yet: tested with demo data in the PC preview and the emulator.
  iDrive 7 and iDrive 8 (iDrive 8 is not tried on a car yet).

**Works with.** Every BMW with the MGU Store on an iDrive 7 or iDrive 8 head unit, whatever its engine. Four and six cylinders
with one turbo: boost, the electric wastegate, the dyno. Two turbos (S58): both drawn in the air path and the
wastegate picture. A V8 with two engine units (N63, S63, S68): boost and wastegate of bank 1 and bank 2 side by side,
bank 2 from its own engine unit. Diesels (B47, B57): boost and the dyno, no wastegate card (their turbo has variable
vanes). A plug-in hybrid: the engine values while the engine runs. An electric car: the speed ring, runs, tyres and
temperatures; no Boost or Dyno page. The engine is found from the car's own answers, never assumed; Settings,
Demo car shows each layout.

| Car | Screenshot |
|---|---|
| V8, two engine units: boost of both banks, both wastegates | ![](../../docs/media/cars/datalog-boost-s63-v8.png) |
| S58, two turbos: the wastegate explained for both | ![](../../docs/media/cars/datalog-wastegate-s58.png) |
| Electric: the speed ring in place of the boost | ![](../../docs/media/cars/datalog-electric.png) |

**Settings.** The Display block (the same in every Paget96 Garage app): Renderer, Frame rate (Auto by default: 60 fps while you touch or the page moves, 30 otherwise; 15, 30 or 60 always),
Follow ambient lighting, Demo data (Off or On, Off by default; while it is on the header says DEMO, tap it to turn it off), and while the demo runs Demo car (B48, B58, S58, S63 V8, B57 diesel, PHEV or EV). Then Datalog's own: Run length (201 m, 402 m or 1/2 mile), Boost target (the
mark on the boost ring, 1.45 bar by default), Tyre target (hot, 2.40 bar by default, the Tyres page compares with it)
and Units (metric or imperial).

**Send a report** sits in Settings, About, and How to use explains it: a QR code that your phone opens as
a filled-in GitHub issue, after a screen that shows every line it carries ([Send a report](../../README.md#send-a-report)).

