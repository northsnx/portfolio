import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

export const app = initializeApp({
  apiKey: "AIzaSyBJCPSj8_ri7hac9tXsARk8Jetct4YhBPI",
  authDomain: "protfolio-northsnx.firebaseapp.com",
  projectId: "protfolio-northsnx",
  storageBucket: "protfolio-northsnx.firebasestorage.app",
  messagingSenderId: "490217881335",
  appId: "1:490217881335:web:585273d0961d3653921df2",
  measurementId: "G-Q9Q0GM1ND5"
});

export const db = getFirestore(app);
