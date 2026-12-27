// Smart yoga mat: reads four pressure sensors and sends one line, about 16 times a second.
// Line format: frontLeft,frontRight,backLeft,backRight   for example 512,498,530,501
//
// NOT TESTED ON HARDWARE YET. Written to match js/sources.js.
// Each sensor: 5V -> FSR -> analog pin, and the same analog pin -> 10k resistor -> GND.

const int PINS[4] = {A0, A1, A2, A3};  // front left, front right, back left, back right

void setup() {
  Serial.begin(9600);
}

void loop() {
  for (int i = 0; i < 4; i++) {
    long sum = 0;
    for (int n = 0; n < 8; n++) sum += analogRead(PINS[i]);  // average 8 reads to calm noise
    Serial.print(sum / 8);
    Serial.print(i < 3 ? "," : "\n");
  }
  delay(50);
}
