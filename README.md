---
title: Femkant
emoji: 🎲
colorFrom: yellow
colorTo: pink
sdk: docker
app_port: 7860
---
# Femkant

Terningspill på nett for 2 til 6 spillere, med samme regler som Qwinto. Uoffisielt fanspill, ikke tilknyttet utgiveren. Node 18 eller nyere, ingen pakker å installere.

    npm start        # http://localhost:3000
    npm test         # tester spillreglene

## Legge ut på nett
Bruk en tjeneste som kjører Node eller Docker hele tiden, med én instans. Vanlig webhotell med bare PHP/HTML holder ikke.
Startkommando: `npm start`. Porten leses fra `PORT`. Pek så domenet (for eksempel `spill.dittdomene.no`) dit med DNS-oppføringen tjenesten oppgir.
Pågående spill ligger i minnet og forsvinner når serveren starter på nytt.

## Roboter
Lett robot følger faste tommelfingerregler. Vanskelig robot (`strong.js` og mappen `bots`) er fem trente roboter, én for hvert antall spillere fra 2 til 6. Riktig robot velges automatisk når spillet starter.
Ingen av dem trenger API-nøkkel eller koster noe per trekk.
