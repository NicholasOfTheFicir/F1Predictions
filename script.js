document.addEventListener("DOMContentLoaded", async () => {
    const container = document.getElementById("racesCarousel");
    if (!container) return;

    // variabili scorrimento
    let targetScrollLeft = 0;
    let isScrolling = false;
    let currentIndex = 0; // Traccia la card attualmente centrata

    // Funzione per calcolare lo scrollLeft esatto per centrare la card a un determinato indice
    function getCenteredScrollPosition(index) {
        const cards = container.querySelectorAll(".race-card");
        if (!cards[index]) return 0;
        
        const card = cards[index];
        // Posizione centrale della card rispetto al contenitore
        const cardCenter = card.offsetLeft + (card.offsetWidth / 2);
        // Centra la card sottraendo metà della larghezza visibile del contenitore
        return cardCenter - (container.clientWidth / 2);
    }

    // Gestione rotellina basata su Indice Card
    container.addEventListener("wheel", (event) => {
        event.preventDefault();

        const cards = container.querySelectorAll(".race-card");
        if (!cards.length) return;

        // Determina la direzione dello scatto (+1 verso destra, -1 verso sinistra)
        const direction = Math.sign(event.deltaY);

        if (direction > 0) {
            currentIndex = Math.min(currentIndex + 1, cards.length - 1);
        } else if (direction < 0) {
            currentIndex = Math.max(currentIndex - 1, 0);
        }

        // Calcola la posizione di centraggio geometrico esatta per la nuova card target
        targetScrollLeft = getCenteredScrollPosition(currentIndex);

        if (!isScrolling) {
            smoothScrollLoop();
        }
    }, { passive: false }); //permette uso di preventDefault

    function smoothScrollLoop() {
        isScrolling = true;

        const distance = targetScrollLeft - container.scrollLeft;

        // Muove progressivamente lo schermo verso la destinazione
        container.scrollLeft += distance * 0.15;

        // Continua finché la distanza dal target è rilevante
        if (Math.abs(distance) > 0.5) {
            requestAnimationFrame(smoothScrollLoop);
        } else {
            // Sincronizza esattamente la posizione finale
            container.scrollLeft = targetScrollLeft;
            isScrolling = false;
        }
    }

    // In caso di ridimensionamento della finestra, ricalcola il centro della card corrente
    window.addEventListener("resize", () => {
        targetScrollLeft = getCenteredScrollPosition(currentIndex);
        container.scrollLeft = targetScrollLeft;
    });

    try {
        // carica lista gp da json
        const response = await fetch("races.json");
        const races = await response.json();

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        let activeIndex = -1;

        // Trova indice del primo GP con data >= oggi
        races.forEach((race, index) => {
            const raceDate = new Date(race.date);
            if (raceDate >= today && activeIndex === -1) {
                activeIndex = index;
            }
        });

        // Se tutti GP passati attiva ultimo
        if (activeIndex === -1 && races.length > 0) {
            activeIndex = races.length -1;
        }
        
        // Sincronizza l'indice visivo corrente con l'indice del GP attivo trovato
        currentIndex = activeIndex >= 0 ? activeIndex : 0;

        // Genera card HTML per ogni GP
        races.forEach((race, index) => {
            const raceDate = new Date(race.date);
            const card = document.createElement("div");
            card.className = "card race-card";
            card.style.setProperty("--flag-url", `url('${race.flagUrl}')`);

            let statusHTML = "";
            let btnHTML = "";

            if (index < activeIndex) {
                //GP Passato
                statusHTML = `<p class="status closed">🔴 Pronostici Chiusi</p>`;
                btnHTML = `<a href="pronostici.html?gp=${encodeURIComponent(race.title)}" class="btn secondary">Vedi Pronostici</a>`;
            } else if (index === activeIndex) {
                // GP Corrente
                card.classList.add("active");
                statusHTML = `<p class="status open">🟢 Pronostici Aperti</p>`;
                btnHTML = `<a href="inserisci-pronostici.html" class="btn">Inserisci le tue previsioni</a>`;
            } else {
                // GP Futuro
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

        // Posiziona lo schermo esattamente sulla card attiva al caricamento
        setTimeout(() => {
            targetScrollLeft = getCenteredScrollPosition(currentIndex);
            container.scrollLeft = targetScrollLeft;
        }, 100);

    } catch (error) {
        console.error("Errore nel caricamento dei GP: ", error);
    }
});