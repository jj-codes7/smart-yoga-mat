# Hardware plan

Not built or tested yet. The app is ready to receive data in the format below.

## Parts

Arduino Uno R3, four FSR pressure sensors, four 10 kΩ resistors, breadboard, jumper wires, USB cable and a yoga mat.

## Wiring

Each sensor uses the same circuit: `5V → FSR → analog pin`, and from that same pin `→ 10 kΩ resistor → GND`.

| Zone (facing the front of the mat) | Pin |
|---|---|
| Front left | A0 |
| Front right | A1 |
| Back left | A2 |
| Back right | A3 |

## What the Arduino sends

One line, about 16 times a second, at 9600 baud. Four numbers from 0 to 1023:

```
frontLeft,frontRight,backLeft,backRight
512,498,530,501
```

## Connecting it

1. Upload `smart_yoga_mat/smart_yoga_mat.ino` with the Arduino IDE.
2. Close the Serial Monitor. Only one program can use the port.
3. Open the app in Chrome or Edge on a computer and go to **Mat setup**.
4. Click **Connect Arduino** and choose the port.
5. Step off the mat and click **Calibrate**.
6. Press each corner by hand and check that the matching zone rises in the table.

## Things to check on the real mat

- **Sensors at their limit.** If a reading sticks near 1023 when someone stands on it, try a smaller resistor or spread the load with a stiff plate.
- **Missed feet.** A small FSR only feels what is right above it. A stiff plate over each sensor helps.
- **Pose targets.** The numbers in `balanceScore()` in `js/analysis.js` are starting guesses. Tune them with real readings.
