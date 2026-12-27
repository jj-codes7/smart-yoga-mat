// From Firebase console > Project settings > Your apps.
// Leave apiKey empty to run without Firebase and save in this browser only.
// These values are not secrets. firebase/firestore.rules is what protects the data.
export const firebaseConfig = {
  apiKey: "AIzaSyBXR_tmFHYjvWG9SXzoPPR2A5QXAZqnTYU",
  authDomain: "smart-yoga-mat-f3cfc.firebaseapp.com",
  projectId: "smart-yoga-mat-f3cfc",
  storageBucket: "smart-yoga-mat-f3cfc.firebasestorage.app",
  messagingSenderId: "683023993545",
  appId: "1:683023993545:web:b844ae7c6e6b4fdbc69b18",
};

// Must match Serial.begin() in hardware/smart_yoga_mat/smart_yoga_mat.ino
export const SERIAL_BAUD = 9600;

export const CALIBRATION_SECONDS = 3;
export const HOLD_SECONDS = 30;
export const MIN_SAVE_SECONDS = 5;
