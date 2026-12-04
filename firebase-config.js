const firebaseConfig = {
    apiKey: "AIzaSyDFsTLXpdTdp2E7p1m7zsKuLXT1AjXJ23U",
    authDomain: "pronostici-f1.firebaseapp.com",
    projectId: "pronostici-f1",
    storageBucket: "pronostici-f1.firebasestorage.app",
    messagingSenderId: "820121640208",
    appId: "1:820121640208:web:7b1a318ecb2ca9adf0d995",
    databaseURL: "https://pronostici-f1-default-rtdb.europe-west1.firebasedatabase.app/"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.database();

function getRaceId(race) {
    if (!race) return "australia";
    if (race.id) return race.id;

    return race.title
        .toLowerCase()
        .replace(/^gp\s+(d'|della\s+|del\s+|di\s+|degli\s+)?/, '')
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}