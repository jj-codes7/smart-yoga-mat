# Smart Yoga Mat

A yoga mat that shows where your weight is while you hold a pose, and tells you how to correct it. Four pressure zones measure balance, and a webcam checks body position.

This is our Interdisciplinary Project at RNS Institute of Technology, Bengaluru.

**Live app:** https://jj-codes7.github.io/smart-yoga-mat/

**Status:** the software works. The mat hardware is not connected yet, so pressure readings come from a simulated mat.

![Home page](docs/home.png)

![Practice screen](docs/practice.png)

## What we have done

| Part | Status |
|---|---|
| Home page explaining the project | Done |
| Practice screen with calibration, live balance and a timed hold | Done, using a simulated mat |
| Balance and stability scores with one correction at a time | Done |
| Webcam posture check for Mountain, Tree and Warrior II | Done, needs testing with people doing the poses |
| Login and database with Firebase | Connected to our project, needs a final sign-in test |
| Dashboard with progress graphs and session history | Done |
| Guided breathing timer | Done |
| Arduino connection from the browser | Code ready, not tested with a real Arduino |
| Pressure sensors in the mat | Next |

![Dashboard](docs/dashboard.png)

The dashboard picture uses example data.

## How it works

```
Pressure sensors → Arduino → USB ─┐
   (simulated for now)            ├→ Web app → Scores and advice → Firebase → Dashboard
Webcam → MediaPipe pose model ────┘
```

1. **Calibrate.** The app averages three seconds of readings from the empty mat.
2. **Measure.** It subtracts those empty readings, so only the person's weight is left.
3. **Compare.** It works out the balance point and compares it with what the pose needs.
4. **Check posture.** If the camera is on, it measures joint angles and gives a posture score.
5. **Save.** Each hold is saved with its scores and appears on the dashboard.

### The scores

| Score | Meaning |
|---|---|
| Stability | How little the balance point moved during the hold |
| Balance | How close the weight was to the pose's target |
| Posture | How well the joints matched the pose, only with the camera on |
| Overall | Half stability and half balance. With the camera: 35%, 35% and 30% posture |

These are our own scales for comparing sessions. They are not medical measurements.

## Run it

You need [Node.js](https://nodejs.org) 22 or newer. In this folder:

```
npx serve
```

Open the address it prints. Double-clicking `index.html` will not work, because browsers block parts of the app when it is opened as a file.

To run the tests:

```
npm test
```

## Firebase

The app already uses our Firebase project, `smart-yoga-mat-f3cfc`. Its details are in `js/config.js`. Signed-out users save in the browser only.

Check these once in the [Firebase console](https://console.firebase.google.com):

1. Open the `smart-yoga-mat-f3cfc` project.
2. Open **Authentication > Sign-in method** and turn on **Email/Password** and **Google**.
3. Open **Firestore Database > Rules**, paste in everything from `firebase/firestore.rules`, and click **Publish**. This replaces the rules already there.
4. Check that `jj-codes7.github.io` is listed under **Authentication > Settings > Authorized domains**.

The config values are not passwords, so they can be public. The rules are what stop people reading each other's data.

### What is saved

Each session is stored at `users/{userId}/sessions/{sessionId}`. An example:

```json
{
  "pose": "mountain",
  "side": null,
  "source": "simulated",
  "at": 1798362823404,
  "seconds": 30,
  "stability": 83,
  "balance": 53,
  "posture": null,
  "overall": 68,
  "leftRight": -0.282,
  "frontBack": 0.122,
  "shares": [0.36, 0.201, 0.281, 0.158],
  "advice": "Shift to your right. Your left side carries 64%."
}
```

`source` shows where the readings came from: `simulated`, `mat`, `sample` for example data, or `timer` for breathing. Camera video is never saved or uploaded.

Sessions saved by the first version of the app still appear in the history. They have no stability score, so they are left out of the graphs.

## Put it online with GitHub Pages

In the GitHub repo, open **Settings > Pages**, choose **Deploy from a branch**, then `main` and `/ (root)`. The link appears there after a minute or two.

## Files

| Path | What it does |
|---|---|
| `index.html`, `app.html` | Home page and the app |
| `js/analysis.js` | Calibration, balance, stability and advice |
| `js/poses.js` | The three poses and their joint checks |
| `js/sources.js` | Simulated mat and Arduino connection |
| `js/camera.js` | Webcam and pose model |
| `js/store.js` | Firebase login and saving |
| `js/charts.js`, `js/mat-view.js` | Graphs and the mat drawing |
| `firebase/firestore.rules` | Who can read and write what |
| `hardware/` | Wiring plan and Arduino sketch |
| `tests/` | Checks for the calculations |

## What we have tested

- 17 automatic checks on the calibration, scoring, pose and sensor-reading code.
- The full practice flow and dashboard in Chromium at laptop and phone sizes.
- The pose model on a photo of a standing person.
- Arduino input using fake serial data, including broken lines and the cable being pulled out.
- Login, saving and error messages using a stand-in for Firebase.

**Not tested yet:** signing in and saving with the real Firebase project, the published security rules, a real Arduino, real sensors, and people doing Tree and Warrior II on camera.

## Next steps

1. Publish the rules and test login with two accounts.
2. Build the four-sensor circuit and connect it through **Mat setup**. See [hardware/README.md](hardware/README.md).
3. Tune the pose targets using real readings.

## Why the app runs in the browser

Our first plan used Python, OpenCV and Streamlit. We moved the processing to JavaScript so the app opens from a link with nothing to install, works with Firebase login, and can read the Arduino over USB. MediaPipe is still what detects the body.

## Team

D S Deeksha, Likhith B Gowda, Medhansh Rathi, Jerome Joemon, Navanith Nandan and Gayathri Sree P. Guided by Uma S V.

## Credits

[MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) by Google (Apache 2.0), Firebase, and the Schibsted Grotesk typeface (SIL Open Font License).

This is a student project and not medical advice. Stop if a pose hurts.
