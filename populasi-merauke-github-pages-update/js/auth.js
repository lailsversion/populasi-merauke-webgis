import { auth, db } from "./firebase-config.js";

import {
    doc,
    setDoc,
    serverTimestamp,
    getDoc
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

import {
    createUserWithEmailAndPassword,
    updateProfile,
    signInWithEmailAndPassword,
    signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

// Semua halaman HTML berada di folder ../html dari file auth.js.
// URL dibuat berdasarkan lokasi auth.js agar tidak bergantung pada
// alamat halaman yang sedang dibuka.
function openHtmlPage(fileName, replace = false) {
    const pageUrl = new URL(`../html/${fileName}`, import.meta.url).href;

    if (replace) {
        window.location.replace(pageUrl);
    } else {
        window.location.href = pageUrl;
    }
}

// =====================================
// REGISTRASI PENGGUNA
// =====================================

const registerForm = document.getElementById("registerForm");

if (registerForm) {
    registerForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        const name = document.getElementById("registerName").value.trim();
        const email = document.getElementById("registerEmail").value.trim();
        const password = document.getElementById("registerPassword").value;
        const confirmPassword = document.getElementById("confirmPassword").value;
        const message = document.getElementById("authMessage");
        const button = document.getElementById("registerButton");

        if (password !== confirmPassword) {
            message.textContent = "Konfirmasi password tidak sama.";
            message.style.color = "#c0392b";
            return;
        }

        try {
            button.disabled = true;
            button.textContent = "Mendaftarkan...";
            message.textContent = "Sedang membuat akun...";

            const userCredential = await createUserWithEmailAndPassword(
                auth,
                email,
                password
            );

            await updateProfile(userCredential.user, {
                displayName: name
            });

            await setDoc(doc(db, "users", userCredential.user.uid), {
                uid: userCredential.user.uid,
                nama: name,
                email: email,
                role: "masyarakat",
                createdAt: serverTimestamp()
            });

            await signOut(auth);

            message.textContent =
                "Registrasi berhasil! Mengalihkan ke halaman login...";
            message.style.color = "#287a43";
            registerForm.reset();

            window.setTimeout(function () {
                openHtmlPage("login.html", true);
            }, 1200);

        } catch (error) {
            console.error("Kesalahan registrasi:", error);

            let errorMessage = "Registrasi gagal. Silakan coba lagi.";

            if (error.code === "auth/email-already-in-use") {
                errorMessage = "Email sudah terdaftar.";
            } else if (error.code === "auth/invalid-email") {
                errorMessage = "Format email tidak valid.";
            } else if (error.code === "auth/weak-password") {
                errorMessage = "Password minimal 6 karakter.";
            } else if (error.code === "auth/operation-not-allowed") {
                errorMessage = "Metode Email/Password belum diaktifkan.";
            } else if (error.code === "auth/network-request-failed") {
                errorMessage = "Periksa koneksi internet kamu.";
            } else if (error.code === "permission-denied") {
                errorMessage = "Tidak memiliki izin menyimpan profil ke Firestore.";
            }

            message.textContent = errorMessage;
            message.style.color = "#c0392b";

        } finally {
            button.disabled = false;
            button.textContent = "Daftar Sekarang";
        }
    });
}

// =====================================
// LOGIN PENGGUNA
// =====================================

const loginForm = document.getElementById("loginForm");

if (loginForm) {
    loginForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        const email = document.getElementById("loginEmail").value.trim();
        const password = document.getElementById("loginPassword").value;
        const message = document.getElementById("authMessage");
        const button = document.getElementById("loginButton");

        try {
            button.disabled = true;
            button.textContent = "Memeriksa akun...";
            message.textContent = "Sedang login...";
            message.style.color = "";

            const userCredential = await signInWithEmailAndPassword(
                auth,
                email,
                password
            );

            const userDoc = await getDoc(
                doc(db, "users", userCredential.user.uid)
            );

            if (!userDoc.exists()) {
                await signOut(auth);
                throw new Error("Profil pengguna tidak ditemukan di Firestore.");
            }

            const userData = userDoc.data();
            const role = String(userData.role || "").trim().toLowerCase();

            console.log("Data pengguna:", userData);
            console.log("Role pengguna:", role);

            if (role === "admin") {
                openHtmlPage("dashboard.html", true);
            } else if (role === "masyarakat") {
                openHtmlPage("peta.html", true);
            } else {
                await signOut(auth);
                throw new Error(
                    "Role pengguna tidak valid. Periksa field role pada dokumen users di Firestore."
                );
            }

        } catch (error) {
            console.error("Kesalahan login:", error);

            let errorMessage = error.message;
            if (error.code === "auth/invalid-credential" ||
                error.code === "auth/wrong-password" ||
                error.code === "auth/user-not-found") {
                errorMessage = "Email atau password salah.";
            } else if (error.code === "auth/too-many-requests") {
                errorMessage = "Terlalu banyak percobaan. Coba lagi beberapa saat.";
            } else if (error.code === "permission-denied") {
                errorMessage = "Akses Firestore ditolak. Periksa Firebase Security Rules.";
            }

            message.textContent = errorMessage || "Login gagal. Silakan coba lagi.";
            message.style.color = "#c0392b";
            button.disabled = false;
            button.textContent = "Login";
        }
    });
}
