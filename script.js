document.addEventListener("DOMContentLoaded", async () => {
    initLeaderboardSync();

    const container = document.getElementById("racesCarousel");
    if (!container) return;

    let targetScrollLeft = 0;
    let isScrolling = false;
    let currentIndex = 0;

    function getCenteredScrollPosition(index) {
        const cards = container.querySelectorAll(".race-card");
        if (!cards[index]) return 0;

        const card = cards[index];
        const cardCenter = card.offsetLeft + (card.offsetWidth / 2);
        return cardCenter - (container.clientWidth / 2);
    }

    container.addEventListener("wheel", (event) => {
        event.preventDefault();

        const cards = container.querySelectorAll(".race-card");
        if (!cards.length) return;

        const direction = Math.sign(event.deltaY);
        if (direction > 0) {
            currentIndex = Math.min(currentIndex + 1, cards.length - 1);
        } else if (direction < 0) {
            currentIndex = Math.max(currentIndex - 1, 0);
        }

        targetScrollLeft = getCenteredScrollPosition(currentIndex);
        if (!isScrolling) smoothScrollLoop();
    }, { passive: false });

    function smoothScrollLoop() {
        isScrolling = true;
        const distance = targetScrollLeft - container.scrollLeft;
        container.scrollLeft += distance * 0.15;

        if (Math.abs(distance) > 0.5) {
            requestAnimationFrame(smoothScrollLoop);
        } else {
            container.scrollLeft = targetScrollLeft;
            isScrolling = false;
        }
    }

    window.addEventListener("resize", () => {
        targetScrollLeft = getCenteredScrollPosition(currentIndex);
        container.scrollLeft = targetScrollLeft;
    });

    try {
        const response = await fetch("races.json");
        const races = await response.json();

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        let activeIndex = races.findIndex(race => new Date(race.date) >= today);
        if (activeIndex === -1 && races.length > 0) {
            activeIndex = races.length - 1;
        }

        currentIndex = activeIndex >= 0 ? activeIndex : 0;

        races.forEach((race, index) => {
            const card = document.createElement("div");
            card.className = "card race-card";
            card.style.setProperty("--flag-url", `url('${race.flagUrl}')`);

            let statusHTML = "";
            let btnHTML = "";

            if (index < activeIndex) {
                statusHTML = `<p class="status closed">🔴 Pronostici Chiusi</p>`;
                btnHTML = `<a href="pronostici.html?gp=${encodeURIComponent(race.title)}" class="btn secondary">Vedi Pronostici</a>`;
            } else if (index === activeIndex) {
                card.classList.add("active");
                statusHTML = `<p class="status open">🟢 Pronostici Aperti</p>`;
                btnHTML = `<a href="inserisci-pronostici.html" class="btn">Inserisci le tue previsioni</a>`;
            } else {
                statusHTML = `<p class="status future">⚪ Non ancora aperto</p>`;
                btnHTML = `<span class="btn disabled">In arrivo</span>`;
            }

            card.innerHTML = `
                <h3>${race.title}</h3>
                <p><strong>Data:</strong> ${race.displayDate}</p>
                ${statusHTML}
                ${btnHTML}
            `;

            container.appendChild(card);
        });

        setTimeout(() => {
            targetScrollLeft = getCenteredScrollPosition(currentIndex);
            container.scrollLeft = targetScrollLeft;
        }, 100);

    } catch (error) {
        console.error("Errore nel caricamento dei GP:", error);
    }
});

function initLeaderboardSync() {
    const tbody = document.getElementById("leaderboardBody");
    if (!tbody || typeof db === "undefined") return;

    db.ref("races").on("value", (snapshot) => {
        const racesData = snapshot.val() || {};
        const totals = {
            "Peponer": 0,
            "NicFicir": 0
        };

        Object.values(racesData).forEach(race => {
            if (race.results) {
                Object.values(race.results).forEach(catResults => {
                    ["Peponer", "NicFicir"].forEach(player => {
                        const res = catResults?.[player];
                        if (res?.check1) totals[player] += 1;
                        if (res?.check2) totals[player] += 1;
                    });
                });
            } else if (race.scores) {
                ["Peponer", "NicFicir"].forEach(player => {
                    totals[player] += Number(race.scores[player]) || 0;
                });
            }
        });

        const ranking = Object.entries(totals)
            .map(([name, points]) => ({ name, points }))
            .sort((a, b) => b.points - a.points);

        tbody.innerHTML = ranking.map((player, index) => `
            <tr>
                <td>${index + 1}</td>
                <td><strong>${player.name}</strong></td>
                <td>${player.points}</td>
            </tr>
        `).join("");
    });
}