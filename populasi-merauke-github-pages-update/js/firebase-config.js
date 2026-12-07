// Import Firebase SDK melalui CDN
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

// Konfigurasi Firebase
const firebaseConfig = {
    apiKey: "AIzaSyCdzYQKuUDmuiHsrxPluM0GWRXptIumzlE",
    authDomain: "merauke-population.firebaseapp.com",
    projectId: "merauke-population",
    storageBucket: "merauke-population.firebasestorage.app",
    messagingSenderId: "180260237946",
    appId: "1:180260237946:web:67ea18daeb71002f0a81c3"
};

// Inisialisasi Firebase
const app = initializeApp(firebaseConfig);

// Inisialisasi Authentication
const auth = getAuth(app);

// Inisialisasi Firestore
const db = getFirestore(app);

console.log("Firebase berhasil dihubungkan!");

// Ekspor agar bisa digunakan file JavaScript lain
export { app, auth, db };
