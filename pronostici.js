const PASSWORDS = {
    "Peponer": "pepinz",
    "NicFicir": "nickir"
};

const CATEGORIES = [
    { key: "good-surp", label: "Good Surprise", doubleCheck: true },
    { key: "big-flop", label: "Big Flop", doubleCheck: true },
    { key: "pole-sprint", label: "Pole Sprint", isSprint: true },
    { key: "sprint-winner", label: "Sprint Winner", isSprint: true },
    { key: "pole", label: "Pole Position" },
    { key: "p3", badgeClass: "p3-badge", badgeText: "P3" },
    { key: "p2", badgeClass: "p2-badge", badgeText: "P2" },
    { key: "p1", badgeClass: "p1-badge", badgeText: "P1" },
    { key: "p-rand", label: "P-Random", doubleCheck: true },
    { key: "crazy-pred", label: "Crazy Prediction" },
    { key: "rand-lucky", label: "Random Lucky Driver" }
];

let isEditMode = false;
let currentRaceId = null;
let currentRaceObj = null;
let currentRaceRef = null;
let selectedModalPlayer = null;

document.addEventListener("DOMContentLoaded", async () => {
    const raceSelect = document.getElementById("raceSelect");
    const btnPrevRace = document.getElementById("btnPrevRace");
    const btnNextRace = document.getElementById("btnNextRace");
    const predictionDetails = document.getElementById("predictionDetails");
    const selectedRaceTitle = document.getElementById("selectedRaceTitle");
    const selectedRaceDate = document.getElementById("selectedRaceDate");
    const predictionsGrid = document.getElementById("predictionsGrid");
    const btnAdminEdit = document.getElementById("btnAdminEdit");

    let races = [];
    let drivers = [];

    function updateNavButtons() {
        if (!btnPrevRace || !btnNextRace) return;
        const idx = raceSelect.selectedIndex;
        // L'indice 0 è "-- Seleziona un Gran Premio --", quindi il primo GP è all'indice 1
        btnPrevRace.disabled = idx <= 1;
        btnNextRace.disabled = idx >= races.length || races.length === 0;
    }

    btnPrevRace?.addEventListener("click", () => {
        if (raceSelect.selectedIndex > 1) {
            raceSelect.selectedIndex -= 1;
            raceSelect.dispatchEvent(new Event("change"));
        }
    });

    btnNextRace?.addEventListener("click", () => {
        if (raceSelect.selectedIndex < races.length) {
            raceSelect.selectedIndex += 1;
            raceSelect.dispatchEvent(new Event("change"));
        }
    });

    try {
        const [racesRes, driversRes] = await Promise.all([
            fetch("races.json"),
            fetch("drivers.json")
        ]);

        if (!racesRes.ok || !driversRes.ok) {
            throw new Error("Errore nel caricamento dei JSON.");
        }

        races = await racesRes.json();
        drivers = await driversRes.json();

        raceSelect.innerHTML = '<option value="">-- Seleziona un Gran Premio --</option>';

        races.forEach(race => {
            const option = document.createElement("option");
            option.value = getRaceId(race);
            option.textContent = `${race.title} (${race.date || race.displayDate})`;
            raceSelect.appendChild(option);
        });

        const urlParams = new URLSearchParams(window.location.search);
        const gpParam = urlParams.get("gp");

        if (gpParam) {
            const found = races.find(r => getRaceId(r) === gpParam || r.title === gpParam);
            if (found) {
                const targetId = getRaceId(found);
                raceSelect.value = targetId;
                caricaGara(targetId, found, drivers);
            }
        }

        updateNavButtons();

        raceSelect.addEventListener("change", (e) => {
            const selectedId = e.target.value;
            updateNavButtons();

            if (selectedId) {
                const raceObj = races.find(r => getRaceId(r) === selectedId);
                caricaGara(selectedId, raceObj, drivers);
            } else {
                if (currentRaceRef) currentRaceRef.off();
                predictionDetails.style.display = "none";
            }
        });

    } catch (err) {
        console.error("Errore nel caricamento dei dati:", err);
        raceSelect.innerHTML = '<option value="">Errore nel caricamento gare</option>';
        updateNavButtons();
    }

    if (btnAdminEdit) {
        btnAdminEdit.addEventListener("click", () => {
            if (isEditMode) {
                isEditMode = false;
                document.getElementById("adminBadge").style.display = "none";
                btnAdminEdit.textContent = "MODIFICA ESITI";
                if (currentRaceId) {
                    ascoltaPronosticiFirebase(currentRaceId, currentRaceObj, drivers);
                }
            } else {
                openLoginModal();
            }
        });
    }

    function caricaGara(raceId, raceObj, driversList) {
        currentRaceId = raceId;
        currentRaceObj = raceObj;
        ascoltaPronosticiFirebase(raceId, raceObj, driversList);
    }

    function ascoltaPronosticiFirebase(raceId, raceObj, driversList) {
        if (currentRaceRef) {
            currentRaceRef.off();
        }

        currentRaceRef = db.ref(`races/${raceId}`);
        currentRaceRef.on("value", (snapshot) => {
            const data = snapshot.val() || {};

            if (raceObj) {
                selectedRaceTitle.textContent = raceObj.title;
                selectedRaceDate.textContent = raceObj.date || raceObj.displayDate || "";
            }

            if (data.predictions) {
                renderPredictionTable(data.predictions, data.randomPosition, driversList, data.results || {}, data.scores);
            } else {
                predictionsGrid.innerHTML = "<p class='no-data'>Nessun pronostico registrato per questo GP.</p>";
            }

            predictionDetails.style.display = "block";
        });
    }

    function renderPredictionTable(predictions, randomPosition, driversList, results, savedScores) {
        const players = ["Peponer", "NicFicir"];
        const pointsTotal = { "Peponer": 0, "NicFicir": 0 };

        let tableHTML = `
            <div class="table-responsive">
                <table class="predictions-table">
                    <thead>
                        <tr>
                            <th class="col-cat">Categoria</th>
                            ${players.map((pName, index) => `
                                <th class="col-player-data border-thick-left player-bg-${index}">
                                    <div class="player-th-centered">👤 ${pName}</div>
                                </th>
                                <th class="col-status player-bg-${index}">Esito</th>
                            `).join("")}
                        </tr>
                    </thead>
                    <tbody>
        `;

        CATEGORIES.forEach(cat => {
            if (cat.isSprint) {
                const hasSprintData = players.some(pName => predictions[cat.key]?.[pName]);
                if (!hasSprintData) return;
            }

            let categoryLabel = cat.label || "";
            if (cat.badgeClass) {
                categoryLabel = `<span class="podium-badge ${cat.badgeClass}">${cat.badgeText}</span>`;
            } else if (cat.key === "p-rand" && randomPosition) {
                categoryLabel = `${cat.label} <span class="rand-pos-badge">P${randomPosition}</span>`;
            }

            tableHTML += `<tr><td class="cat-label"><strong>${categoryLabel}</strong></td>`;

            players.forEach((pName, index) => {
                const value = predictions[cat.key]?.[pName] || "-";
                const badgeHTML = createDriverBadge(value, driversList);

                const resVal = results[cat.key]?.[pName] || { check1: false, check2: false };
                if (resVal.check1) pointsTotal[pName] += 1;
                if (resVal.check2) pointsTotal[pName] += 1;

                const tickHTML = isEditMode
                    ? `
                        <div class="excel-check-group">
                            <input type="checkbox" class="excel-box" ${resVal.check1 ? "checked" : ""}
                                   onchange="updateResultCheck('${cat.key}', '${pName}', 1, this.checked)">
                            ${cat.doubleCheck ? `
                                <input type="checkbox" class="excel-box" ${resVal.check2 ? "checked" : ""}
                                       onchange="updateResultCheck('${cat.key}', '${pName}', 2, this.checked)">
                            ` : ""}
                        </div>
                    `
                    : `
                        <div class="excel-check-group">
                            <span class="excel-tick ${resVal.check1 ? "active" : ""}">${resVal.check1 ? "☑" : "☐"}</span>
                            ${cat.doubleCheck ? `<span class="excel-tick ${resVal.check2 ? "active" : ""}">${resVal.check2 ? "☑" : "☐"}</span>` : ""}
                        </div>
                    `;

                tableHTML += `<td class="pred-value border-thick-left player-bg-${index} cell-center">${badgeHTML}</td>`;
                tableHTML += `<td class="col-status player-bg-${index}">${tickHTML}</td>`;
            });

            tableHTML += `</tr>`;
        });

        if (currentRaceId && (!savedScores || savedScores.Peponer !== pointsTotal.Peponer || savedScores.NicFicir !== pointsTotal.NicFicir)) {
            db.ref(`races/${currentRaceId}/scores`).set(pointsTotal);
        }

        tableHTML += `
                    </tbody>
                    <tfoot>
                        <tr class="total-points-row">
                            <td class="cat-label footer-label"><strong>PUNTEGGIO TOTALE</strong></td>
                            ${players.map((pName, index) => `
                                <td colspan="2" class="border-thick-left player-bg-${index} cell-center footer-points-cell">
                                    <span class="total-points-badge">+${pointsTotal[pName]} PTS</span>
                                </td>
                            `).join("")}
                        </tr>
                    </tfoot>
                </table>
            </div>
        `;

        predictionsGrid.innerHTML = tableHTML;
    }

    function createDriverBadge(value, driversList) {
        if (!value || value === "-") return "-";

        let displayName = value.trim();
        let isTeam = false;

        if (displayName.startsWith("TEAM:")) {
            displayName = displayName.replace("TEAM:", "").trim();
            isTeam = true;
        }

        let colors = null;

        if (isTeam) {
            const teamDriver = driversList.find(d => d.team?.toLowerCase() === displayName.toLowerCase());
            if (teamDriver) colors = teamDriver.colors;
        } else {
            const driverObj = driversList.find(d => d.name?.toLowerCase() === displayName.toLowerCase());
            if (driverObj) {
                colors = driverObj.colors;
            } else {
                const teamDriver = driversList.find(d => d.team?.toLowerCase() === displayName.toLowerCase());
                if (teamDriver) {
                    colors = teamDriver.colors;
                    isTeam = true;
                }
            }
        }

        if (!colors || colors.length < 2) {
            return `<span class="raw-prediction-text">${value}</span>`;
        }

        const [c1, c2] = colors;
        const badgeStyle = `background: linear-gradient(135deg, ${c1} 0%, ${c1} 45%, ${c2} 100%); border-color: ${c1};`;
        const labelText = isTeam ? `SCUDERIA ${displayName.toUpperCase()}` : displayName;

        return `<div class="driver-card" style="${badgeStyle}">${labelText}</div>`;
    }
});

function updateResultCheck(catKey, player, boxIndex, isChecked) {
    if (!currentRaceId) return;
    db.ref(`races/${currentRaceId}/results/${catKey}/${player}/check${boxIndex}`).set(isChecked);
}

function openLoginModal() {
    selectedModalPlayer = null;
    const modal = document.getElementById("loginModal");
    const wrapper = document.getElementById("modalPassWrapper");
    const passInput = document.getElementById("modalPlayerPass");
    const err = document.getElementById("modalLoginError");

    if (wrapper) wrapper.style.display = "none";
    if (passInput) passInput.value = "";
    if (err) err.style.display = "none";
    if (modal) modal.style.display = "flex";
}

function closeLoginModal() {
    const modal = document.getElementById("loginModal");
    if (modal) modal.style.display = "none";
}

function selectModalPlayer(player) {
    selectedModalPlayer = player;
    const label = document.getElementById("modalPassLabel");
    const wrapper = document.getElementById("modalPassWrapper");
    const passInput = document.getElementById("modalPlayerPass");
    const err = document.getElementById("modalLoginError");

    if (label) label.textContent = `PASSWORD PER ${player.toUpperCase()}:`;
    if (wrapper) wrapper.style.display = "block";
    if (err) err.style.display = "none";
    if (passInput) {
        passInput.value = "";
        passInput.focus();
    }
}

document.getElementById("modalSelectPeponer")?.addEventListener("click", () => selectModalPlayer("Peponer"));
document.getElementById("modalSelectNicFicir")?.addEventListener("click", () => selectModalPlayer("NicFicir"));
document.getElementById("modalBtnCancel")?.addEventListener("click", closeLoginModal);

document.getElementById("modalBtnLogin")?.addEventListener("click", () => {
    const passInput = document.getElementById("modalPlayerPass");
    const pass = passInput ? passInput.value.trim() : "";

    if (selectedModalPlayer && PASSWORDS[selectedModalPlayer] === pass) {
        isEditMode = true;
        closeLoginModal();

        const adminBadge = document.getElementById("adminBadge");
        const btnAdminEdit = document.getElementById("btnAdminEdit");
        if (adminBadge) adminBadge.style.display = "inline-block";
        if (btnAdminEdit) btnAdminEdit.textContent = "SALVA MODIFICHE";

        document.getElementById("raceSelect").dispatchEvent(new Event("change"));
    } else {
        const err = document.getElementById("modalLoginError");
        if (err) {
            err.textContent = "❌ Password errata.";
            err.style.display = "block";
        }
    }
});

document.getElementById("modalPlayerPass")?.addEventListener("keypress", (e) => {
    if (e.key === "Enter") {
        document.getElementById("modalBtnLogin")?.click();
    }
});