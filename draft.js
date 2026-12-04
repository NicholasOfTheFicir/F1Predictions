const PASSWORDS = {
    "Peponer": "pepinz",
    "NicFicir": "nickir"
};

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

let currentUser = null;
let currentRace = null;
let driversList = [];
let teamsList = [];

const draftState = {
    currentPickIndex: 0,
    turnsSequence: []
};

document.addEventListener("DOMContentLoaded", () => {
    initLoginSystem();
    document.getElementById("btnResetDraft")?.addEventListener("click", resetCurrentRaceDraft);
});

function getCategories() {
    return ALL_CATEGORIES.filter(cat => !cat.isSprint || currentRace?.isSprint);
}

function buildSnakeTurnSequence() {
    const activeCategories = getCategories();
    const p1 = currentRace.firstPlayer || "Peponer";
    const p2 = (p1 === "Peponer") ? "NicFicir" : "Peponer";

    draftState.turnsSequence = [];

    activeCategories.forEach((cat, index) => {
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

    function selectPlayer(player, activeBtn, otherBtn) {
        selectedPlayer = player;
        activeBtn.classList.add("selected");
        otherBtn.classList.remove("selected");

        passLabel.textContent = `PASSWORD PER ${player.toUpperCase()}:`;
        passWrapper.style.display = "block";
        passInput.value = "";
        passInput.focus();
        loginError.style.display = "none";
    }

    btnPeponer.addEventListener("click", () => selectPlayer("Peponer", btnPeponer, btnNicFicir));
    btnNicFicir.addEventListener("click", () => selectPlayer("NicFicir", btnNicFicir, btnPeponer));

    function handleLogin() {
        if (!selectedPlayer) return;

        if (passInput.value.trim() === PASSWORDS[selectedPlayer]) {
            currentUser = selectedPlayer;
            loginError.style.display = "none";

            document.getElementById("loginCard").style.display = "none";
            document.getElementById("draftCard").style.display = "block";

            const userBadge = document.getElementById("draftUserBadge");
            userBadge.textContent = currentUser.toUpperCase();
            userBadge.style.backgroundColor = currentUser === "Peponer" ? "#172440" : "#40171c";
            userBadge.style.color = currentUser === "Peponer" ? "#3b82f6" : "#ef4444";
            userBadge.style.border = `1px solid ${currentUser === "Peponer" ? "#1d4fc7" : "#cf1128"}`;

            loadDraftData();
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

async function loadDraftData() {
    try {
        const [driversRes, racesRes] = await Promise.all([
            fetch("drivers.json"),
            fetch("races.json")
        ]);

        const rawDriversData = await driversRes.json();
        const racesData = await racesRes.json();

        driversList = rawDriversData
            .filter(d => d.type === "driver")
            .sort((a, b) => a.name.localeCompare(b.name));

        const uniqueTeams = [...new Set(rawDriversData.filter(d => d.team).map(d => d.team))].sort();
        teamsList = uniqueTeams.map(teamName => {
            const teamDriver = rawDriversData.find(d => d.team === teamName);
            return {
                name: teamName,
                colors: teamDriver ? teamDriver.colors : ["#4a5568", "#2d3748"]
            };
        });

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const upcomingRace = racesData.find(r => {
            const raceDate = new Date(r.date);
            raceDate.setHours(23, 59, 59, 999);
            return raceDate >= today;
        });

        currentRace = upcomingRace || racesData[racesData.length - 1];
        document.getElementById("draftRaceTitle").textContent = currentRace.title.toUpperCase();

        renderDraftTable();
        initCustomSelectEvents();
        buildSnakeTurnSequence();
        updateTurnUI();
        initFirebaseSync();

    } catch (err) {
        console.error("Errore nel caricamento dati draft:", err);
    }
}

function renderDraftTable() {
    const tbody = document.getElementById("draftTableBody");
    tbody.innerHTML = "";

    getCategories().forEach(cat => {
        const tr = document.createElement("tr");
        tr.dataset.catKey = cat.key;

        const tdCat = document.createElement("td");
        tdCat.className = "cat-label cell-center";

        let labelHtml = cat.label || "";
        if (cat.badgeText) {
            labelHtml = `<span class="podium-badge ${cat.badgeClass}">${cat.badgeText}</span>`;
        } else if (cat.key === "p-rand") {
            labelHtml = currentRace.randomPosition
                ? `${cat.label} <span class="rand-pos-badge">P${currentRace.randomPosition}</span>`
                : `${cat.label} <button type="button" class="btn-dice-extract" onclick="extractPRandomInline()" title="Estrai Posizione"><span class="dice-emoji">🎲</span></button>`;
        }

        tdCat.innerHTML = `<strong>${labelHtml}</strong>`;
        tr.appendChild(tdCat);

        ["Peponer", "NicFicir"].forEach((player, idx) => {
            const td = document.createElement("td");
            td.className = `pred-value border-thick-left player-bg-${idx} cell-center`;
            td.id = `cell-${cat.key}-${player}`;
            td.innerHTML = renderCellControl(cat, player);
            tr.appendChild(td);
        });

        tbody.appendChild(tr);
    });
}

function renderCellControl(cat, player) {
    if (cat.type === "driver" || cat.type === "driver_or_team" || cat.type === "p_random") {
        return buildCustomSelectHTML(cat.key, player, cat.type);
    }

    if (cat.type === "crazy") {
        return `
            <div class="crazy-input-group">
                <input type="text" class="draft-input" id="input-${cat.key}-${player}" data-cat-key="${cat.key}" data-player="${player}" placeholder="Scrivi prediction...">
                <button type="button" class="btn-crazy-submit" id="btn-${cat.key}-${player}" data-cat-key="${cat.key}" data-player="${player}" title="Invia pronostico">✔</button>
            </div>
        `;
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
    let optionsHTML = `
        <div class="custom-option" data-value="">
            <div class="driver-card-option default-card">-- Seleziona --</div>
        </div>
    `;

    if (catType === "driver_or_team") {
        optionsHTML += `<div class="custom-opt-group-label">🛡️ SCUDERIE (2 PTS)</div>`;
        teamsList.forEach(t => {
            optionsHTML += `
                <div class="custom-option" data-value="TEAM:${t.name}">
                    <div class="driver-card-option" style="${getGradientStyle(t.colors)}">
                        SCUDERIA ${t.name}
                    </div>
                </div>
            `;
        });
        optionsHTML += `<div class="custom-opt-group-label">🏎️ PILOTI (1 PT)</div>`;
    }

    driversList.forEach(d => {
        optionsHTML += `
            <div class="custom-option" data-value="${d.name}">
                <div class="driver-card-option" style="${getGradientStyle(d.colors)}">
                    ${d.name}
                </div>
            </div>
        `;
    });

    return `
        <div class="custom-select-wrapper" id="custom-select-${catKey}-${player}" data-cat-key="${catKey}" data-player="${player}">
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
    const [c1, c2] = (colors && colors.length >= 2) ? colors : ["#2a2e3d", "#15151e"];
    return `background: linear-gradient(135deg, ${c1} 0%, ${c1} 45%, ${c2} 100%); border: 1px solid ${c1};`;
}

function initCustomSelectEvents() {
    document.querySelectorAll(".custom-select-wrapper").forEach(wrapper => {
        const trigger = wrapper.querySelector(".custom-select-trigger");
        const optionsContainer = wrapper.querySelector(".custom-options");
        const options = wrapper.querySelectorAll(".custom-option");
        const hiddenInput = wrapper.querySelector(".custom-select-value");
        const selectedValueSpan = wrapper.querySelector(".selected-value");
        const { catKey, player } = wrapper.dataset;

        trigger.addEventListener("click", (e) => {
            e.stopPropagation();
            const isOpen = wrapper.classList.contains("open");

            document.querySelectorAll(".custom-select-wrapper").forEach(w => {
                if (w !== wrapper) w.classList.remove("open");
            });

            if (!isOpen) {
                const rect = trigger.getBoundingClientRect();
                optionsContainer.style.top = `${rect.bottom + 4}px`;
                optionsContainer.style.left = `${rect.left + (rect.width / 2)}px`;
                wrapper.classList.add("open");
            } else {
                wrapper.classList.remove("open");
            }
        });

        options.forEach(option => {
            option.addEventListener("click", (e) => {
                e.stopPropagation();
                if (option.dataset.disabled === "true") return;

                const val = option.dataset.value;
                hiddenInput.value = val;

                const innerBadge = option.querySelector(".driver-card-option");
                if (innerBadge && val !== "") {
                    selectedValueSpan.innerHTML = innerBadge.outerHTML;
                    wrapper.classList.add("has-selection");
                } else {
                    selectedValueSpan.innerHTML = "-- Seleziona --";
                    wrapper.classList.remove("has-selection");
                }

                wrapper.classList.remove("open");

                const raceId = getRaceId(currentRace);
                if (val === "") {
                    db.ref(`races/${raceId}/predictions/${catKey}/${player}`).remove();
                    return;
                }

                db.ref(`races/${raceId}/predictions/${catKey}/${player}`).set(val);
                db.ref(`races/${raceId}/currentPickIndex`).set(draftState.currentPickIndex + 1);
            });
        });
    });

    window.addEventListener("click", (e) => {
        if (!e.target.closest(".custom-select-wrapper") && !e.target.closest(".custom-options")) {
            document.querySelectorAll(".custom-select-wrapper").forEach(w => w.classList.remove("open"));
        }
    });

    window.addEventListener("scroll", (e) => {
        if (!e.target.classList || !e.target.classList.contains("custom-options")) {
            document.querySelectorAll(".custom-select-wrapper").forEach(w => w.classList.remove("open"));
        }
    }, true);
}

function extractPRandomInline() {
    const randomPos = Math.floor(Math.random() * (22 - 4 + 1)) + 4;
    if (currentRace) currentRace.randomPosition = randomPos;

    const raceId = getRaceId(currentRace);
    db.ref(`races/${raceId}/randomPosition`).set(randomPos);
}

function extractLuckyDriver(player) {
    if (!driversList.length) return;

    const selectedDriver = driversList[Math.floor(Math.random() * driversList.length)];
    const container = document.getElementById(`lucky-container-${player}`);
    if (container) {
        container.innerHTML = `
            <div class="driver-card-option pulse-anim" style="${getGradientStyle(selectedDriver.colors)}">
                ${selectedDriver.name}
            </div>
        `;
    }

    const raceId = getRaceId(currentRace);
    db.ref(`races/${raceId}/predictions/rand-lucky/${player}`).set(selectedDriver.name);
    db.ref(`races/${raceId}/currentPickIndex`).set(draftState.currentPickIndex + 1);
}

function submitCrazyPrediction(catKey, player) {
    const input = document.getElementById(`input-${catKey}-${player}`);
    if (!input || input.disabled) return;

    const val = input.value.trim();
    if (!val) {
        input.focus();
        return;
    }

    const raceId = getRaceId(currentRace);
    db.ref(`races/${raceId}/predictions/${catKey}/${player}`).set(val);
    db.ref(`races/${raceId}/currentPickIndex`).set(draftState.currentPickIndex + 1);
}

document.addEventListener("click", (e) => {
    const btn = e.target.closest(".btn-crazy-submit");
    if (btn) {
        submitCrazyPrediction(btn.dataset.catKey, btn.dataset.player);
    }
});

document.addEventListener("keypress", (e) => {
    if (e.key === "Enter" && e.target?.classList.contains("draft-input")) {
        e.preventDefault();
        submitCrazyPrediction(e.target.dataset.catKey, e.target.dataset.player);
    }
});

function initFirebaseSync() {
    if (!currentRace) return;

    const raceId = getRaceId(currentRace);

    db.ref(`races/${raceId}`).on("value", (snapshot) => {
        const raceData = snapshot.val() || {};

        draftState.currentPickIndex = typeof raceData.currentPickIndex === "number"
            ? raceData.currentPickIndex
            : 0;

        if (raceData.randomPosition) {
            currentRace.randomPosition = raceData.randomPosition;
            const catCell = document.querySelector('tr[data-cat-key="p-rand"] .cat-label');
            if (catCell) {
                catCell.innerHTML = `<strong>P-Random <span class="rand-pos-badge pulse-anim">P${raceData.randomPosition}</span></strong>`;
            }
        } else {
            currentRace.randomPosition = null;
        }

        const predictions = raceData.predictions || {};

        getCategories().forEach(cat => {
            const catPreds = predictions[cat.key] || {};

            ["Peponer", "NicFicir"].forEach(player => {
                const otherPlayer = player === "Peponer" ? "NicFicir" : "Peponer";
                const val = catPreds[player];
                const otherVal = catPreds[otherPlayer];

                const selectWrapper = document.getElementById(`custom-select-${cat.key}-${player}`);
                if (selectWrapper) {
                    const hiddenInput = selectWrapper.querySelector(".custom-select-value");
                    const selectedValueSpan = selectWrapper.querySelector(".selected-value");

                    if (val) {
                        hiddenInput.value = val;
                        const opt = selectWrapper.querySelector(`.custom-option[data-value="${val}"]`);
                        if (opt) {
                            selectedValueSpan.innerHTML = opt.querySelector(".driver-card-option").outerHTML;
                            selectWrapper.classList.add("has-selection");
                        }
                    } else {
                        hiddenInput.value = "";
                        selectedValueSpan.innerHTML = "-- Seleziona --";
                        selectWrapper.classList.remove("has-selection");
                    }

                    // Impedisce di scegliere l'opzione già presa dall'altro giocatore nella stessa sezione
                    selectWrapper.querySelectorAll(".custom-option").forEach(opt => {
                        const optVal = opt.dataset.value;
                        if (optVal && optVal === otherVal) {
                            opt.classList.add("disabled-option");
                            opt.dataset.disabled = "true";
                        } else {
                            opt.classList.remove("disabled-option");
                            delete opt.dataset.disabled;
                        }
                    });
                }

                const input = document.getElementById(`input-${cat.key}-${player}`);
                if (input) {
                    input.value = val ?? "";
                }

                if (cat.key === "rand-lucky" && val) {
                    const container = document.getElementById(`lucky-container-${player}`);
                    if (container) {
                        const driverObj = driversList.find(d => d.name === val);
                        container.innerHTML = `
                            <div class="driver-card-option pulse-anim" style="${getGradientStyle(driverObj?.colors)}">
                                ${val}
                            </div>
                        `;
                    }
                }
            });
        });

        updateTurnUI();
    });
}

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

    const isPRandExtracted = !!currentRace.randomPosition;

    getCategories().forEach(cat => {
        ["Peponer", "NicFicir"].forEach(player => {
            const isCurrentActiveSlot = (cat.key === currentTurn.catKey && player === currentTurn.player);
            let canControl = isMyTurn && isCurrentActiveSlot;

            if (cat.key === "p-rand" && !isPRandExtracted) {
                canControl = false;
            }

            toggleCellControlState(cat.key, player, canControl);
        });
    });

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
        const trigger = selectWrapper.querySelector(".custom-select-trigger");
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

    const crazyBtn = document.getElementById(`btn-${catKey}-${player}`);
    if (crazyBtn) {
        crazyBtn.disabled = !enable;
        crazyBtn.style.opacity = enable ? "1" : "0.4";
    }

    const luckyBtn = document.querySelector(`#lucky-container-${player} .btn-lucky-extract`);
    if (luckyBtn) {
        luckyBtn.disabled = !enable;
        luckyBtn.style.opacity = enable ? "1" : "0.4";
    }
}

function disableAllControls() {
    getCategories().forEach(cat => {
        ["Peponer", "NicFicir"].forEach(player => {
            toggleCellControlState(cat.key, player, false);
        });
    });
}

function resetCurrentRaceDraft() {
    const confirmReset = confirm("⚠️ Sei sicuro di voler resettare completamente questo draft?\nTutti i pronostici e i turni di questa gara verranno cancellati!");
    if (!confirmReset) return;

    const raceId = getRaceId(currentRace);

    db.ref(`races/${raceId}`).remove()
        .then(() => {
            alert("✅ Draft resettato con successo!");
            draftState.currentPickIndex = 0;
            if (currentRace) currentRace.randomPosition = null;
            renderDraftTable();
            initCustomSelectEvents();
            updateTurnUI();
        })
        .catch((err) => {
            console.error("Errore durante il reset del draft:", err);
            alert("❌ Errore durante il reset: " + err.message);
        });
}