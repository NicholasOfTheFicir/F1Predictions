// OpenF1 API Service per F1 Predictions
const OPENF1_BASE_URL = "https://api.openf1.org/v1";

const OpenF1Service = {
    formatLocationParam(locationStr) {
        if (!locationStr) return "";
        return encodeURIComponent(locationStr.trim()).replace(/%20/g, "+");
    },

    async getSessionKey(year, location, sessionName) {
        try {
            const formattedLocation = this.formatLocationParam(location);
            const url = `${OPENF1_BASE_URL}/sessions?session_name=${encodeURIComponent(sessionName)}&year=${year}&location=${formattedLocation}`;
            
            console.log(`[OpenF1 Debug] Chiamo Session URL: ${url}`);
            const res = await fetch(url);
            if (!res.ok) return null;
            const data = await res.json();

            if (data && data.length > 0 && data[0].session_key) {
                console.log(`[OpenF1 Debug] Trovata SessionKey: ${data[0].session_key} per ${location} (${sessionName})`);
                return data[0].session_key;
            }
            console.warn(`[OpenF1 Debug] Nessuna session_key trovata per ${location} (${sessionName})`);
            return null;
        } catch (err) {
            console.error(`[OpenF1 Debug] Errore getSessionKey:`, err);
            return null;
        }
    },

    async getSessionStandings(sessionKey) {
        try {
            const url = `${OPENF1_BASE_URL}/session_result?session_key=${sessionKey}`;
            const res = await fetch(url);
            if (!res.ok) return [];
            const data = await res.json();

            if (!Array.isArray(data)) return [];

            return data.map(item => ({
                position: Number(item.position),
                driver_number: String(item.driver_number), // Forzato a Stringa
                dnf: item.dnf || false,
                dsq: item.dsq || false
            })).sort((a, b) => a.position - b.position);

        } catch (err) {
            console.error(`[OpenF1 Debug] Errore getSessionStandings:`, err);
            return [];
        }
    },

    async computeAutomaticResults(raceObj, predictions, randomPosition, driversList) {
        console.log("[OpenF1 Debug] Inizio calcolo automatico per:", raceObj);
        if (!raceObj || !raceObj.location) {
            console.warn("[OpenF1 Debug] Manca il campo location nel raceObj!");
            return null;
        }

        const year = new Date(raceObj.date || "2026-01-01").getFullYear();
        const location = raceObj.location;
        const results = {};
        const players = ["Peponer", "NicFicir"];

        // Helper con conversione forzata a String
        const getPredictedDriverNumber = (predictedValue) => {
            if (!predictedValue) return null;
            const cleanVal = String(predictedValue).trim().toLowerCase();
            const found = driversList.find(d => d.name && d.name.trim().toLowerCase() === cleanVal);
            
            if (!found) {
                console.warn(`[OpenF1 Debug] Pilota non trovato in drivers.json per il valore: "${predictedValue}"`);
                return null;
            }
            return String(found.driver_number || found.number);
        };

        const getDriverActualPosition = (driverNumStr, standings) => {
            if (!driverNumStr || !standings || standings.length === 0) return 999;
            const item = standings.find(s => String(s.driver_number) === String(driverNumStr));
            return item ? item.position : 999;
        };

        // --- A. QUALIFICHE ---
        const qualySessionKey = await this.getSessionKey(year, location, "Qualifying");
        if (qualySessionKey) {
            const qualyStandings = await this.getSessionStandings(qualySessionKey);
            const poleDriver = qualyStandings.find(s => s.position === 1);
            
            if (poleDriver) {
                console.log(`[OpenF1 Debug] Pole Position Reale Numero: ${poleDriver.driver_number}`);
                results["pole"] = {};
                players.forEach(p => {
                    const pick = predictions["pole"] ? predictions["pole"][p] : null;
                    const pickNum = getPredictedDriverNumber(pick);
                    console.log(`[OpenF1 Debug] Giocatore ${p} ha scelto: ${pick} (Numero: ${pickNum})`);
                    results["pole"][p] = { check1: (pickNum === poleDriver.driver_number), check2: false };
                });
            }
        }

        // --- B. GARA ---
        const raceSessionKey = await this.getSessionKey(year, location, "Race");
        if (raceSessionKey) {
            const raceStandings = await this.getSessionStandings(raceSessionKey);

            if (raceStandings.length > 0) {
                const podiumPositions = { "p1": 1, "p2": 2, "p3": 3 };
                
                for (const [catKey, targetPos] of Object.entries(podiumPositions)) {
                    const actualDriver = raceStandings.find(s => s.position === targetPos);
                    results[catKey] = {};
                    players.forEach(p => {
                        const pick = predictions[catKey] ? predictions[catKey][p] : null;
                        const pickNum = getPredictedDriverNumber(pick);
                        const isMatch = actualDriver ? (pickNum === actualDriver.driver_number) : false;
                        results[catKey][p] = { check1: isMatch, check2: false };
                    });
                }

                // P-RANDOM
                if (randomPosition && predictions["p-rand"]) {
                    results["p-rand"] = {};

                    const p1Pick = predictions["p-rand"]["Peponer"];
                    const p2Pick = predictions["p-rand"]["NicFicir"];

                    const p1Num = getPredictedDriverNumber(p1Pick);
                    const p2Num = getPredictedDriverNumber(p2Pick);

                    const p1ActualPos = getDriverActualPosition(p1Num, raceStandings);
                    const p2ActualPos = getDriverActualPosition(p2Num, raceStandings);

                    const targetRand = Number(randomPosition);
                    const p1Exact = (p1ActualPos === targetRand);
                    const p2Exact = (p2ActualPos === targetRand);

                    if (p1Exact || p2Exact) {
                        results["p-rand"]["Peponer"] = { check1: p1Exact, check2: p1Exact };
                        results["p-rand"]["NicFicir"] = { check1: p2Exact, check2: p2Exact };
                    } else {
                        const p1Diff = Math.abs(p1ActualPos - targetRand);
                        const p2Diff = Math.abs(p2ActualPos - targetRand);

                        if (p1Diff < p2Diff) {
                            results["p-rand"]["Peponer"] = { check1: true, check2: false };
                            results["p-rand"]["NicFicir"] = { check1: false, check2: false };
                        } else if (p2Diff < p1Diff) {
                            results["p-rand"]["Peponer"] = { check1: false, check2: false };
                            results["p-rand"]["NicFicir"] = { check1: true, check2: false };
                        } else if (p1ActualPos !== 999 && p2ActualPos !== 999) {
                            results["p-rand"]["Peponer"] = { check1: true, check2: false };
                            results["p-rand"]["NicFicir"] = { check1: true, check2: false };
                        } else {
                            results["p-rand"]["Peponer"] = { check1: false, check2: false };
                            results["p-rand"]["NicFicir"] = { check1: false, check2: false };
                        }
                    }
                }
            }
        }

        console.log("[OpenF1 Debug] Esiti Calcolati con Successo:", results);
        return results;
    }
};