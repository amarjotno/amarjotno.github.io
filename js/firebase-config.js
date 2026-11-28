// ===== Firebase কনফিগ (সব পেজ এই একটি ফাইল থেকেই পড়ে) =====
// Firebase Console > Project settings > Your apps > Web app > "firebaseConfig"
// থেকে মানগুলো কপি করে নিচের PASTE_HERE-এর জায়গায় বসান।
// এই মানগুলো গোপন কিছু নয়; নিরাপত্তা আসে firestore.rules থেকে।
window.AJ_FIREBASE_CONFIG = {
  apiKey: "AIzaSyCtJY0VzjE3m-7cwv8IRVWc7JYh_LF5cwo",
  authDomain: "amar-jotno.firebaseapp.com",
  projectId: "amar-jotno",
  storageBucket: "amar-jotno.firebasestorage.app",
  messagingSenderId: "675143449548",
  appId: "1:675143449548:web:f9ef34e880c52abdb77b69"
};

// কনফিগ বসানো হয়েছে কি না
window.AJ_IS_CONFIGURED = function () {
  var c = window.AJ_FIREBASE_CONFIG || {};
  var need = ["apiKey", "authDomain", "projectId", "appId"];
  for (var i = 0; i < need.length; i++) {
    var v = c[need[i]];
    if (!v || typeof v !== "string" || v.indexOf("PASTE_HERE") !== -1) return false;
  }
  return true;
};
