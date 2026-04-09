import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getAnalytics } from "firebase/analytics";

const firebaseConfig = {
  apiKey: "AIzaSyA3XUJPm0EYXFr7USUqMwWPSdaJNZkqvF8",
  authDomain: "studyquest-af235.firebaseapp.com",
  projectId: "studyquest-af235",
  storageBucket: "studyquest-af235.firebasestorage.app",
  messagingSenderId: "871997386060",
  appId: "1:871997386060:web:cd6ea9cc7fd5cc920cb3e9",
  measurementId: "G-D820CX6FFP",
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const analytics = typeof window !== "undefined" ? getAnalytics(app) : null;
