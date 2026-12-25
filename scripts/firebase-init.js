// Инициализация Firebase для MirozForms.
//
// Конфигурация веб-приложения Firebase не является секретом: она в любом
// случае попадает в клиентский JS. Доступ к данным ограничивается правилами
// Firestore (см. firestore.rules), а API-ключ стоит ограничить по домену
// в Google Cloud Console.
//
// Если SDK не загрузился (например, нет сети), приложение продолжает
// работать только с localStorage.

(function () {
  const firebaseConfig = {
    apiKey: "AIzaSyDxCfLhovTtwEjGXOTv8ygmMyFiEVQ3nqo",
    authDomain: "mirozforms.firebaseapp.com",
    projectId: "mirozforms",
    storageBucket: "mirozforms.firebasestorage.app",
    messagingSenderId: "300584195951",
    appId: "1:300584195951:web:17b15433a61f6e62d97a9a",
    measurementId: "G-TT8XB17G3C"
  };

  if (typeof firebase === "undefined") {
    console.warn("MirozForms: Firebase SDK не загружен, работаем только с localStorage.");
    window.MirozFirebase = null;
    return;
  }

  try {
    const app = firebase.initializeApp(firebaseConfig);
    const db = app.firestore();
    window.MirozFirebase = { app: app, db: db };
  } catch (error) {
    console.error("MirozForms: не удалось инициализировать Firebase", error);
    window.MirozFirebase = null;
  }
})();
