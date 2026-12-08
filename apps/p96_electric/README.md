# Electric (draft)

The high-voltage battery of a plug-in hybrid or an electric car, and a mild hybrid's 48 V battery. A draft: not in
the Store until it has been seen and tried in a car.

| Page | What it shows |
|---|---|
| Range | The charge (with where a hybrid's engine starts), the electric range learned from your driving per speed and outside temperature (an estimate with its spread until then), what the climate costs, the energy in the battery and its health, the last charge or, while charging, the power going in and the time to the charge target |
| Drives | Each drive's electric and engine km, the engine's starts (and cold starts, with the oil and coolant at each), the battery's energy, regen and the cost; today and the last 7 days |
| Efficiency | kWh per 100 km of each of the last 30 days, the cost per 100 km from your prices, the cheapest and dearest drive; a hybrid's fuel in the tank (days since the last refuel, litres a month) |
| Energy | The battery's power now and the last two minutes, this drive's energy and regen (and the km it is worth), where the power goes, use per speed |
| Battery | Every cell's voltage and the spread, the cells' temperature and the coolant, the health month by month, the power limits now |
| Charges | Every charge with its kWh, range and cost, this month and all time, the last 14 days, the last charge's power curve |
| 48 V | A mild hybrid's 48 V battery and its converter (identifiers not yet confirmed on a car) |

Electric only reads, with one exception below. Nothing is asked while the car is locked and left, or parked for 3 minutes with the app unused for 10,
so the car can sleep; a charge done meanwhile shows at the next start. Other apps (Standby) get the charge, the
range and charging from Electric through a small file, so they never ask the car for them.

**The driving mode, switched for you (Settings, plug-in hybrid only).** Both are off until you turn them on, and while they
are off nothing is ever sent.

- **Battery Control at every start:** the car always starts in Hybrid. Three seconds after it is ready to drive, and only in
  the first minute, Battery Control is asked for, with the charge target set in the car's own menu. The car opens its own
  Battery Control screen then, as with the button.
- **Sport at a low charge:** when the charge is down to the level you set (20 % unless changed) and the car is in Hybrid or
  Electric, the Sport mode you chose (Sport, Individual, Sport+) is asked for. Never out of Battery Control or Sport.

The write: the car's own switch for the driving mode, interface `de.bmw.infotainment.drivingexcitement.FES`, field
`fesVehicleDynamicSwitchHMI`, the same as pressing the button. No control unit is written to and nothing is coded. Each acts
once per drive, only while the car says it is ready to drive, and only on a car that has itself reported a plug-in hybrid's
mode. The mode is read back; a request the car did not follow is sent once more, then not again on that drive. A mode the
driver picks is left alone. Another owner's X5 45e takes this switch; Paget96 Garage has not tried it on a car yet.

Units (Metric, Metric with psi, Mph with °C, Imperial) are one setting shared with the other Garage apps (`lib/units.js`): the
ranges, distances, speed bands and temperatures follow it. kWh per 100 km, litres and the Range setting stay metric.

The range model and most identifiers come from eDrive in idrive7-apps by cauliflowermossgrape (MIT); see NOTICE.
