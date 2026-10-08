// --- CONFIGURAZIONE E CREDENZIALI ---
const PASSWORDS = {
    "Peponer": "pepinz",
    "NicFicir": "nickir"
};

let currentUser = null; // Memorizza il giocatore attualmente autenticato
let currentRace = null;
let rawDriversData = []; // Mantiene tutti i dati di drivers.json
let driversList = [];
let teamsList = [];

// Recupera la variabile globale definita in inserisci-pronostici.html
const database = window.database || (typeof firebase !== "undefined" ? firebase.database() : null);

// Stato globale del draft
let draftState = {
    currentPickIndex: 0, // Indice della scelta corrente
    turnsSequence: []    // Array ordinato con { catKey, player }
};

// Funzione helper per ricavare un ID pulito per Firebase in base al GP corrente
function getRaceId(race) {
    if (!race) return "australia";
    if (race.id) return race.id;
    
    // Converte titoli come "GP d'Australia" o "GP del Bahrein in Malesia" in slug ("australia", "bahrein-in-malesia")
    return race.title
        .toLowerCase()
        .replace(/^gp\s+(d'|della\s+|del\s+|di\s+|degli\s+)?/, '')
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "") // Rimuove accenti
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

document.addEventListener("DOMContentLoaded", () => {
    initLoginSystem();
});

// Genera la sequenza di scelte a serpente
function buildSnakeTurnSequence() {
    const activeCategories = getCategories();
    const p1 = currentRace.firstPlayer || "Peponer";
    const p2 = (p1 === "Peponer") ? "NicFicir" : "Peponer";

    draftState.turnsSequence = [];

    activeCategories.forEach((cat, index) => {
        // Se l'indice è pari (0, 2, 4...) inizia p1 poi p2
        // Se è dispari (1, 3, 5...) inizia p2 poi p1 (Serpente)
        if (index % 2 === 0) {
            draftState.turnsSequence.push({ catKey: cat.key, player: p1 });
            draftState.turnsSequence.push({ catKey: cat.key, player: p2 });
        } else {
            draftState.turnsSequence.push({ catKey: cat.key, player: p2 });
            draftState.turnsSequence.push({ catKey: cat.key, player: p1 });
        }
    });
}

function initLoginSystem() {
    const btnPeponer = document.getElementById("selectPeponer");
    const btnNicFicir = document.getElementById("selectNicFicir");
    const passWrapper = document.getElementById("passWrapper");
    const passInput = document.getElementById("playerPass");
    const btnLogin = document.getElementById("btnLogin");
    const loginError = document.getElementById("loginError");
    const passLabel = document.getElementById("passLabel");

    let selectedPlayer = null;

    btnPeponer.addEventListener("click", () => {
        selectedPlayer = "Peponer";
        btnPeponer.classList.add("selected");
        btnNicFicir.classList.remove("selected");
        
        passLabel.textContent = "PASSWORD PER PEPONER:";
        passWrapper.style.display = "block";
        passInput.value = "";
        passInput.focus();
        loginError.style.display = "none";
    });

    btnNicFicir.addEventListener("click", () => {
        selectedPlayer = "NicFicir";
        btnNicFicir.classList.add("selected");
        btnPeponer.classList.remove("selected");
        
        passLabel.textContent = "PASSWORD PER NICFICIR:";
        passWrapper.style.display = "block";
        passInput.value = "";
        passInput.focus();
        loginError.style.display = "none";
    });

    function handleLogin() {
        if (!selectedPlayer) return;

        const enteredPass = passInput.value.trim();

        if (enteredPass === PASSWORDS[selectedPlayer]) {
            currentUser = selectedPlayer;
            loginError.style.display = "none";

            document.getElementById("loginCard").style.display = "none";
            document.getElementById("draftCard").style.display = "block";

            const userBadge = document.getElementById("draftUserBadge");
            userBadge.textContent = currentUser.toUpperCase();
            userBadge.style.backgroundColor = currentUser === "Peponer" ? "#172440" : "#40171c";
            userBadge.style.color = currentUser === "Peponer" ? "#3b82f6" : "#ef4444";
            userBadge.style.border = `1px solid ${currentUser === "Peponer" ? "#1d4fc7" : "#cf1128"}`;

            if (typeof onLoginSuccess === "function") {
                onLoginSuccess(currentUser);
            }
        } else {
            loginError.textContent = "❌ Password errata. Riprova.";
            loginError.style.display = "block";
            passInput.value = "";
            passInput.focus();
        }
    }

    btnLogin.addEventListener("click", handleLogin);
    passInput.addEventListener("keypress", (e) => {
        if (e.key === "Enter") handleLogin();
    });
}

function onLoginSuccess(user) {
    loadDraftData().then(() => {
        updateTurnUI(); // 🔒 Applica subito le restrizioni del turno dopo il login
    });
}

async function loadDraftData() {
    try {
        const [driversRes, racesRes] = await Promise.all([
            fetch('drivers.json'),
            fetch('races.json')
        ]);
        
        rawDriversData = await driversRes.json();
        const racesData = await racesRes.json();

        // 1. Piloti ordinati alfabeticamente
        driversList = rawDriversData
            .filter(d => d.type === "driver")
            .sort((a, b) => a.name.localeCompare(b.name));

        // 2. Scuderie uniche
        const uniqueTeams = [...new Set(rawDriversData.filter(d => d.team).map(d => d.team))].sort();
        teamsList = uniqueTeams.map(teamName => {
            const teamDriver = rawDriversData.find(d => d.team === teamName);
            return {
                name: teamName,
                colors: teamDriver ? teamDriver.colors : ['#4a5568', '#2d3748']
            };
        });

        // 3. SELEZIONE AUTOMATICA DELLA GARA CORRENTE IN BASE ALLA DATA
        const today = new Date();
        today.setHours(0, 0, 0, 0); // Azzera l'ora per confrontare solo la data

        // Trova la prima gara futura o di oggi
        let upcomingRace = racesData.find(r => {
            const raceDate = new Date(r.date);
            raceDate.setHours(23, 59, 59, 999); // Include tutta la giornata della gara
            return raceDate >= today;
        });

        // Se tutte le gare sono passate, prende l'ultima della stagione
        currentRace = upcomingRace || racesData[racesData.length - 1];

        // Aggiorna il titolo nell'interfaccia
        document.getElementById('draftRaceTitle').textContent = currentRace.title.toUpperCase();

        renderDraftTable();
        initCustomSelectEvents();
        buildSnakeTurnSequence();
        updateTurnUI();

    } catch (err) {
        console.error("Errore nel caricamento dati draft:", err);
    }
}

const ALL_CATEGORIES = [
    { key: "good-surp", label: "Good Surprise", type: "driver_or_team" },
    { key: "big-flop", label: "Big Flop", type: "driver_or_team" },
    { key: "pole-sprint", label: "Pole Sprint", isSprint: true, type: "driver" },
    { key: "sprint-winner", label: "Sprint Winner", isSprint: true, type: "driver" },
    { key: "pole", label: "Pole Position", type: "driver" },
    { key: "p3", badgeClass: "p3-badge", badgeText: "P3", type: "driver" },
    { key: "p2", badgeClass: "p2-badge", badgeText: "P2", type: "driver" },
    { key: "p1", badgeClass: "p1-badge", badgeText: "P1", type: "driver" },
    { key: "p-rand", label: "P-Random", type: "p_random" },
    { key: "crazy-pred", label: "Crazy Prediction", type: "crazy" },
    { key: "rand-lucky", label: "Random Lucky Driver", type: "lucky_driver" }
];

function getCategories() {
    return ALL_CATEGORIES.filter(cat => {
        if (cat.isSprint && !currentRace.isSprint) return false;
        return true;
    });
}

function renderDraftTable() {
    const tbody = document.getElementById("draftTableBody");
    tbody.innerHTML = "";

    const activeCategories = getCategories();

    activeCategories.forEach((cat) => {
        const tr = document.createElement("tr");
        tr.dataset.catKey = cat.key;

        const tdCat = document.createElement("td");
        tdCat.className = "cat-label cell-center";
        
        let labelHtml = cat.label || "";

        if (cat.badgeText) {
            labelHtml = `<span class="podium-badge ${cat.badgeClass}">${cat.badgeText}</span> ${labelHtml}`;
        } else if (cat.key === "p-rand") {
            if (currentRace.randomPosition) {
                labelHtml = `${cat.label} <span class="rand-pos-badge">P${currentRace.randomPosition}</span>`;
            } else {
                labelHtml = `${cat.label} <button type="button" class="btn-dice-extract" onclick="extractPRandomInline()" title="Estrai Posizione"><span class="dice-emoji">🎲</span></button>`;
            }
        }

        tdCat.innerHTML = `<strong>${labelHtml}</strong>`;
        tr.appendChild(tdCat);

        // Cella Peponer
        const tdPeponer = document.createElement("td");
        tdPeponer.className = "pred-value border-thick-left player-bg-0 cell-center";
        tdPeponer.id = `cell-${cat.key}-Peponer`;
        tdPeponer.innerHTML = renderCellControl(cat, "Peponer");
        tr.appendChild(tdPeponer);

        // Cella NicFicir
        const tdNicFicir = document.createElement("td");
        tdNicFicir.className = "pred-value border-thick-left player-bg-1 cell-center";
        tdNicFicir.id = `cell-${cat.key}-NicFicir`;
        tdNicFicir.innerHTML = renderCellControl(cat, "NicFicir");
        tr.appendChild(tdNicFicir);

        tbody.appendChild(tr);
    });
}

function renderCellControl(cat, player) {
    if (cat.type === "driver" || cat.type === "driver_or_team" || cat.type === "p_random") {
        return buildCustomSelectHTML(cat.key, player, cat.type);
    }

    if (cat.type === "crazy") {
        return `<input type="text" class="draft-input" id="input-${cat.key}-${player}" placeholder="Scrivi la tua prediction...">`;
    }

    if (cat.type === "lucky_driver") {
        return `
            <div class="lucky-driver-wrapper" id="lucky-container-${player}">
                <button type="button" class="btn-lucky-extract" onclick="extractLuckyDriver('${player}')">
                    <span class="dice-emoji">🎲</span> ESTRAI PILOTA
                </button>
            </div>
        `;
    }

    return "";
}

function buildCustomSelectHTML(catKey, player, catType) {
    const selectId = `custom-select-${catKey}-${player}`;

    let optionsHTML = `
        <div class="custom-option" data-value="">
            <div class="driver-card-option default-card">-- Seleziona --</div>
        </div>
    `;

    if (catType === "driver_or_team") {
        optionsHTML += `<div class="custom-opt-group-label">🛡️ SCUDERIE (2 PTS)</div>`;
        teamsList.forEach(t => {
            const badgeStyle = getGradientStyle(t.colors);
            optionsHTML += `
                <div class="custom-option" data-value="TEAM:${t.name}">
                    <div class="driver-card-option" style="${badgeStyle}">
                        SCUDERIA ${t.name}
                    </div>
                </div>
            `;
        });
        optionsHTML += `<div class="custom-opt-group-label">🏎️ PILOTI (1 PT)</div>`;
    }

    driversList.forEach(d => {
        const badgeStyle = getGradientStyle(d.colors);
        optionsHTML += `
            <div class="custom-option" data-value="${d.name}">
                <div class="driver-card-option" style="${badgeStyle}">
                    ${d.name}
                </div>
            </div>
        `;
    });

    return `
        <div class="custom-select-wrapper" id="${selectId}">
            <input type="hidden" class="custom-select-value" id="val-${catKey}-${player}" value="">
            <div class="custom-select-trigger">
                <span class="selected-value">-- Seleziona --</span>
            </div>
            <div class="custom-options">
                ${optionsHTML}
            </div>
        </div>
    `;
}

function getGradientStyle(colors) {
    const [c1, c2] = (colors && colors.length >= 2) ? colors : ['#2a2e3d', '#15151e'];
    return `background: linear-gradient(135deg, ${c1} 0%, ${c1} 45%, ${c2} 100%); border: 1px solid ${c1};`;
}

function initCustomSelectEvents() {
    document.querySelectorAll('.custom-select-wrapper').forEach(wrapper => {
        const trigger = wrapper.querySelector('.custom-select-trigger');
        const optionsContainer = wrapper.querySelector('.custom-options');
        const options = wrapper.querySelectorAll('.custom-option');
        const hiddenInput = wrapper.querySelector('.custom-select-value');
        const selectedValueSpan = wrapper.querySelector('.selected-value');

        trigger.addEventListener('click', (e) => {
            e.stopPropagation();
            const isOpen = wrapper.classList.contains('open');

            document.querySelectorAll('.custom-select-wrapper').forEach(w => {
                if (w !== wrapper) w.classList.remove('open');
            });

            if (!isOpen) {
                const rect = trigger.getBoundingClientRect();
                optionsContainer.style.top = `${rect.bottom + 4}px`;
                optionsContainer.style.left = `${rect.left + (rect.width / 2)}px`;
                wrapper.classList.add('open');
            } else {
                wrapper.classList.remove('open');
            }
        });

        options.forEach(option => {
            option.addEventListener('click', (e) => {
                e.stopPropagation();
                const val = option.dataset.value;
                hiddenInput.value = val;

                const innerBadge = option.querySelector('.driver-card-option');
                if (innerBadge && val !== "") {
                    selectedValueSpan.innerHTML = innerBadge.outerHTML;
                    wrapper.classList.add('has-selection');
                } else {
                    selectedValueSpan.innerHTML = `-- Seleziona --`;
                    wrapper.classList.remove('has-selection');
                }

                wrapper.classList.remove('open');

                const wrapperId = wrapper.id; 
                const parts = wrapperId.replace("custom-select-", "").split("-");
                const player = parts.pop();
                const catKey = parts.join("-");

                const raceId = getRaceId(currentRace);

                if (val === "") {
                    if (database) {
                        database.ref(`races/${raceId}/predictions/${catKey}/${player}`).remove();
                    }
                    return;
                }

                if (database) {
                    database.ref(`races/${raceId}/predictions/${catKey}/${player}`).set(val);
                    database.ref(`races/${raceId}/currentPickIndex`).set(draftState.currentPickIndex + 1);
                }
            });
        });
    });

    window.addEventListener('click', (e) => {
        if (!e.target.closest('.custom-select-wrapper') && !e.target.closest('.custom-options')) {
            document.querySelectorAll('.custom-select-wrapper').forEach(w => w.classList.remove('open'));
        }
    });

    window.addEventListener('scroll', (e) => {
        if (!e.target.classList || !e.target.classList.contains('custom-options')) {
            document.querySelectorAll('.custom-select-wrapper').forEach(w => w.classList.remove('open'));
        }
    }, true);
}

function extractPRandomInline() {
    const minPos = 4;
    const maxPos = 22;
    const randomPos = Math.floor(Math.random() * (maxPos - minPos + 1)) + minPos;

    if (currentRace) {
        currentRace.randomPosition = randomPos;
    }

    const raceId = getRaceId(currentRace);

    // Salva la posizione random estratta su Firebase senza consumare il turno
    if (database) {
        database.ref(`races/${raceId}/randomPosition`).set(randomPos);
    }
}

function extractLuckyDriver(player) {
    if (!driversList || driversList.length === 0) return;

    const randomIndex = Math.floor(Math.random() * driversList.length);
    const selectedDriver = driversList[randomIndex];

    const badgeStyle = getGradientStyle(selectedDriver.colors);
    const container = document.getElementById(`lucky-container-${player}`);
    if (container) {
        container.innerHTML = `
            <div class="driver-card-option pulse-anim" style="${badgeStyle}">
                ${selectedDriver.name}
            </div>
        `;
    }

    const raceId = getRaceId(currentRace);

    if (database) {
        database.ref(`races/${raceId}/predictions/rand-lucky/${player}`).set(selectedDriver.name);
        database.ref(`races/${raceId}/currentPickIndex`).set(draftState.currentPickIndex + 1);
    }
}

// Listener per la Crazy Prediction
document.addEventListener("change", (e) => {
    if (e.target && e.target.classList.contains("draft-input")) {
        const inputId = e.target.id;
        const parts = inputId.replace("input-", "").split("-");
        
        const player = parts.pop();
        const catKey = parts.join("-");
        const val = e.target.value.trim();
        const raceId = getRaceId(currentRace);

        if (database) {
            database.ref(`races/${raceId}/predictions/${catKey}/${player}`).set(val);
            database.ref(`races/${raceId}/currentPickIndex`).set(draftState.currentPickIndex + 1);
        }
    }
});

function initFirebaseSync() {
    if (!database || !currentRace) return;

    const raceId = getRaceId(currentRace);

    database.ref(`races/${raceId}`).on('value', (snapshot) => {
        const raceData = snapshot.val() || {};

        // Sincronizza l'indice del turno del draft (se assente parte da 0)
        if (typeof raceData.currentPickIndex === "number") {
            draftState.currentPickIndex = raceData.currentPickIndex;
        } else {
            draftState.currentPickIndex = 0;
        }

        // Sincronizza P-Random
        if (raceData.randomPosition) {
            currentRace.randomPosition = raceData.randomPosition;
            const catCell = document.querySelector('tr[data-cat-key="p-rand"] .cat-label');
            if (catCell) {
                catCell.innerHTML = `<strong>P-Random <span class="rand-pos-badge pulse-anim">P${raceData.randomPosition}</span></strong>`;
            }
        }

        // Sincronizza le selezioni esistenti
        if (raceData.predictions) {
            Object.keys(raceData.predictions).forEach(catKey => {
                ["Peponer", "NicFicir"].forEach(player => {
                    const val = raceData.predictions[catKey][player];
                    
                    const selectWrapper = document.getElementById(`custom-select-${catKey}-${player}`);
                    if (selectWrapper) {
                        const hiddenInput = selectWrapper.querySelector('.custom-select-value');
                        const selectedValueSpan = selectWrapper.querySelector('.selected-value');
                        
                        if (val !== undefined && val !== null && val !== "") {
                            hiddenInput.value = val;
                            const opt = selectWrapper.querySelector(`.custom-option[data-value="${val}"]`);
                            if (opt) {
                                selectedValueSpan.innerHTML = opt.querySelector('.driver-card-option').outerHTML;
                                selectWrapper.classList.add('has-selection');
                            }
                        } else {
                            hiddenInput.value = "";
                            selectedValueSpan.innerHTML = `-- Seleziona --`;
                            selectWrapper.classList.remove('has-selection');
                        }
                    }

                    // Crazy Input
                    const input = document.getElementById(`input-${catKey}-${player}`);
                    if (input) {
                        input.value = (val !== undefined && val !== null) ? val : "";
                    }

                    // Lucky Driver
                    if (catKey === "rand-lucky" && val) {
                        const container = document.getElementById(`lucky-container-${player}`);
                        if (container) {
                            const driverObj = driversList.find(d => d.name === val);
                            const badgeStyle = getGradientStyle(driverObj ? driverObj.colors : []);
                            container.innerHTML = `
                                <div class="driver-card-option pulse-anim" style="${badgeStyle}">
                                    ${val}
                                </div>
                            `;
                        }
                    }
                });
            });
        }

        // 🔒 Aggiorna SEMPRE lo stato dei controlli
        updateTurnUI();
    });
}

const originalLoadDraftData = loadDraftData;
loadDraftData = async function() {
    await originalLoadDraftData();
    buildSnakeTurnSequence();
    initFirebaseSync();
};

function updateTurnUI() {
    if (!draftState.turnsSequence.length) return;

    const currentTurn = draftState.turnsSequence[draftState.currentPickIndex];
    const turnBadge = document.getElementById("turnStatus");

    if (!currentTurn) {
        if (turnBadge) {
            turnBadge.textContent = "✅ Draft Completato!";
            turnBadge.className = "turn-status-badge my-turn";
        }
        disableAllControls();
        return;
    }

    const isMyTurn = (currentUser === currentTurn.player);

    if (turnBadge) {
        if (isMyTurn) {
            turnBadge.textContent = `🎯 È IL TUO TURNO! (${currentTurn.catKey.toUpperCase()})`;
            turnBadge.className = "turn-status-badge my-turn";
        } else {
            turnBadge.textContent = `⏳ Turno di ${currentTurn.player}...`;
            turnBadge.className = "turn-status-badge waiting";
        }
    }

    const activeCategories = getCategories();
    const isPRandExtracted = !!currentRace.randomPosition; // Controlla se P-Random è stato già estratto

    activeCategories.forEach(cat => {
        ["Peponer", "NicFicir"].forEach(player => {
            const isCurrentActiveSlot = (cat.key === currentTurn.catKey && player === currentTurn.player);
            
            // Se siamo nella riga P-Random e la posizione NON è stata ancora estratta:
            // I dropdown dei piloti devono rimanere bloccati finché non si estrae col dado!
            let canControl = isMyTurn && isCurrentActiveSlot;
            if (cat.key === "p-rand" && !isPRandExtracted) {
                canControl = false; // Blocca i dropdown piloti
            }

            toggleCellControlState(cat.key, player, canControl);
        });
    });

    // Gestione specifica del pulsante dado di P-Random:
    // Deve essere cliccabile SOLO dal giocatore di turno se la posizione non è ancora stata estratta
    const diceBtn = document.querySelector('tr[data-cat-key="p-rand"] .btn-dice-extract');
    if (diceBtn) {
        const canRollDice = isMyTurn && (currentTurn.catKey === "p-rand") && !isPRandExtracted;
        diceBtn.disabled = !canRollDice;
        diceBtn.style.opacity = canRollDice ? "1" : "0.4";
        diceBtn.style.pointerEvents = canRollDice ? "auto" : "none";
    }
}

function toggleCellControlState(catKey, player, enable) {
    const selectWrapper = document.getElementById(`custom-select-${catKey}-${player}`);
    if (selectWrapper) {
        const trigger = selectWrapper.querySelector('.custom-select-trigger');
        if (trigger) {
            trigger.style.pointerEvents = enable ? "auto" : "none";
            trigger.style.opacity = enable ? "1" : "0.4";
        }
    }

    const input = document.getElementById(`input-${catKey}-${player}`);
    if (input) {
        input.disabled = !enable;
        input.style.opacity = enable ? "1" : "0.4";
    }

    const luckyBtn = document.querySelector(`#lucky-container-${player} .btn-lucky-extract`);
    if (luckyBtn) {
        luckyBtn.disabled = !enable;
        luckyBtn.style.opacity = enable ? "1" : "0.4";
    }

    const diceBtn = document.querySelector('tr[data-cat-key="p-rand"] .btn-dice-extract');
    if (diceBtn && catKey === "p-rand") {
        diceBtn.disabled = !enable;
        diceBtn.style.opacity = enable ? "1" : "0.4";
    }
}

function disableAllControls() {
    const activeCategories = getCategories();
    activeCategories.forEach(cat => {
        ["Peponer", "NicFicir"].forEach(player => {
            toggleCellControlState(cat.key, player, false);
        });
    });
}

// Funzione per azzerare e resettare la gara corrente su Firebase
function resetCurrentRaceDraft() {
    const confirmReset = confirm("⚠️ Sei sicuro di voler resettare completamente questo draft?\nTutti i pronostici e i turni di questa gara verranno cancellati!");
    
    if (!confirmReset) return;

    const raceId = getRaceId(currentRace);

    if (database) {
        database.ref(`races/${raceId}`).remove()
            .then(() => {
                alert("✅ Draft resettato con successo!");
                draftState.currentPickIndex = 0;
                if (currentRace) {
                    currentRace.randomPosition = null;
                }
                renderDraftTable();
                initCustomSelectEvents();
                updateTurnUI();
            })
            .catch((err) => {
                console.error("Errore durante il reset del draft:", err);
                alert("❌ Errore durante il reset: " + err.message);
            });
    } else {
        alert("❌ Errore: Connessione a Firebase non disponibile.");
    }
}