// Story-Weg pro Spiel, gruppiert nach Anzahl Orden. Abschnitt n = was zwischen Orden n und n+1 passiert.
// Kurz gehalten: Ort fett mit **, Free-Pokémon/Extras in Klammern.
export const STORY = {
  fr: [
    { t: 'Start bis Orden 1', s: ['**Alabastia**: Starter bei Prof. Eich, erster Kampf gegen Blau.', '**Vertania City**: Paket im Pokémon-Markt abholen und zu Eich bringen, dafür gibt es den Pokédex.', 'Über **Route 2** durch den **Vertania-Wald** nach **Marmoria City**.', 'Arena **Marmoria City**: Rocko.'] },
    { t: 'Orden 1 bis 2', s: ['**Route 3** zum **Mondberg**: Team Rocket, am Ende Fossil wählen (Amonitas + Kabuto sind Free-Pokémon).', 'Über **Route 4** nach **Azuria City**.', 'Arena **Azuria City**: Misty.', 'Nach Misty: Evoli in Azuria abholen.'] },
    { t: 'Orden 2 bis 3', s: ['Nördlich von Azuria: Blau auf der **Nugget-Brücke**, dann **Route 25** zu Bill, du bekommst das Bootsticket.', 'Einbruch im Haus in Azuria: Rüpel besiegen, weiter über **Route 5/6** nach **Orania City**.', '**M.S. Anne**: Blau besiegen, Kapitän gibt VM Zerschneider.', 'Arena **Orania City**: Surge (Baum mit Zerschneider wegschneiden).'] },
    { t: 'Orden 3 bis 4', s: ['VM Blitz: Professor-Gehilfe auf **Route 2** (Digdas Höhle von **Route 11** als Abkürzung).', '**Route 9/10** zum **Felstunnel** (Blitz hilft), nach **Lavandia**.', '**Route 8** und Untergrundweg nach **Prismania City**.', 'Arena **Prismania City**: Erika.', 'Nach Erika: Porygon, Kicklee, Nockchan in Prismania. Mew in Orania (37,18) ab Orden 4.'] },
    { t: 'Orden 4 bis 5', s: ['**Rocket-Versteck** unter der Spielhalle Prismania: Giovanni besiegen, Silph Scope.', '**Pokémon-Turm Lavandia**: Blau, Geist enttarnen, Mr. Fuji retten, Poké-Flöte.', 'Relaxo auf **Route 12** oder **16** wecken (Free-Pokémon).', 'Über die Radwege nach **Fuchsania City**.', 'Arena **Fuchsania City**: Koga. Danach Aerodactyl.'] },
    { t: 'Orden 5 bis 6', s: ['**Safari-Zone**: VM Surfer und Goldzahn, Wärter gibt VM Stärke.', 'Tee im Prismania-Hotel holen, damit die Wachen dich nach **Saffronia City** lassen.', '**Silph Co.**: Blau, Giovanni, Lapras als Free-Pokémon.', 'Arena **Saffronia City**: Sabrina.', 'Zapdos im **Kraftwerk** (Route 10, surfen).'] },
    { t: 'Orden 6 bis 7', s: ['Von Fuchsania über **Route 19/20** surfen, **Seeschauminseln** (Arktos).', '**Zinnoberinsel**: Schlüssel in der **Pokémon-Villa**.', 'Arena **Zinnoberinsel**: Pyro.'] },
    { t: 'Orden 7 bis 8', s: ['Bill nimmt dich mit nach **Eiland 1**: Celio helfen, Rubin vom Glutberg, Biker auf **Eiland 2/3** stoppen.', 'Zurück: die Arena in **Vertania City** ist jetzt offen.', 'Arena **Vertania City**: Giovanni (Sonder-Snobilikat!).', 'Ab Orden 8 liegt Mewtu im PC.'] },
    { t: 'Liga', s: ['**Route 22**: letzter Kampf gegen Blau.', '**Route 23** und **Siegesstraße** (Stärke, Lavados).', '**Indigo-Plateau**: Lorelei, Bruno, Agathe, Siegfried, Champion Blau.', 'Nach dem Champion ist Feuerrot fertig, weiter geht es in Johto.'] },
  ],
  ss: [
    { t: 'Start bis Orden 1', s: ['**Neuborkia**: Starter bei Prof. Lind.', '**Route 29/30** zu Mr. Pokémon, Ei abholen (Togepi-Ei), zurück: Rivale Silber.', 'Über **Route 31** nach **Viola City**, Knofensa-Turm (Blitz).', 'Arena **Viola City**: Falk.'] },
    { t: 'Orden 1 bis 2', s: ['**Route 32**, **Einheitstunnel**, **Route 33** nach **Azalea City**.', '**Flegmon-Brunnen**: Team Rocket vertreiben.', 'Arena **Azalea City**: Kai. Danach Rivale Silber.'] },
    { t: 'Orden 2 bis 3', s: ['**Steineichenwald** (Celebi am Schrein, Zerschneider vom Lehrling).', '**Route 34** nach **Dukatia City**.', 'Arena **Dukatia City**: Bianka. Danach Evoli bei Bill.'] },
    { t: 'Orden 3 bis 4', s: ['Mogelbaum auf **Route 36** mit der Schiggykanne (Free-Pokémon).', '**Route 37** nach **Teak City**, **Turmruine**: Rivale Silber.', 'Arena **Teak City**: Jens. Danach Surfer.'] },
    { t: 'Orden 4 bis 5', s: ['**Route 38/39** nach **Oliviana City**, Leuchtturm: Ampharos ist krank.', 'Über **Route 40/41** (Strudelinseln) nach **Anemonia City**.', 'Arena **Anemonia City**: Hartwig. Danach Pottrott und Rabauz, Medizin holen.'] },
    { t: 'Orden 5 bis 6', s: ['Medizin zum Ampharos im **Leuchtturm Oliviana** bringen.', 'Arena **Oliviana City**: Jasmin. Danach Lapras im Einheitstunnel.'] },
    { t: 'Orden 6 bis 7', s: ['**Route 42** nach **Mahagonia City**, **Wutsee**: rotes Garados.', '**Rocket-Versteck Mahagonia** mit Siegfried.', 'Arena **Mahagonia City**: Norbert. Danach Raikou, Entei, Suicune in der Turmruine.'] },
    { t: 'Orden 7 bis 8', s: ['**Radioturm Dukatia** befreien, Rivale im **Dukatia-Untergrund**.', '**Route 44** und **Eispfad** nach **Ebenholz City**.', 'Arena **Ebenholz City**: Sandra. Danach Lugia, Ho-Oh, Dratini.'] },
    { t: 'Liga', s: ['**Drachenhöhle**: Prüfung bestehen.', '**Route 27/26**, **Siegesstraße**: letzter Kampf gegen Silber.', '**Indigo-Plateau**: Willi, Koga, Bruno, Melanie, Champion Siegfried.', 'Nach dem Champion ist Johto fertig, weiter geht es in Hoenn.'] },
  ],
  em: [
    { t: 'Start bis Orden 1', s: ['**Wurzelheim**: Prof. Birk auf **Route 101** retten, Starter.', '**Route 103**: Kampf gegen Maike.', '**Blütenburg City**: Papa Norman, Heiko beim Fangen helfen.', '**Route 104** und **Blütenburg-Wald** nach **Metarost City**.', 'Arena **Metarost City**: Felizia.'] },
    { t: 'Orden 1 bis 2', s: ['Devon-Waren im **Metarost-Tunnel** von Team Aqua zurückholen.', 'Herr Stein gibt dir einen Brief, Boot von Herrn Brack (**Route 104**).', 'Arena **Faustauhaven**: Kamillo.'] },
    { t: 'Orden 2 bis 3', s: ['**Granithöhle**: Brief an Troy.', 'Boot nach **Graphitport City**, Devon-Waren zu Kapitän Brigg (Museum, Team Aqua).', '**Route 110**: Kampf gegen Maike.', 'Arena **Malvenfroh City**: Walter.'] },
    { t: 'Orden 3 bis 4', s: ['**Route 111–114**, **Laubwechselfeld**, **Meteorfälle** (Team Magma).', 'Seilbahn auf den **Schlotberg**: Marc und Team Magma stoppen.', 'Arena **Bad Lavastadt**: Flavia. Danach Isso-Ei, Liliep + Anorith in der Wüste.'] },
    { t: 'Orden 4 bis 5', s: ['Zurück nach **Blütenburg City**.', 'Arena **Blütenburg City**: Norman. Danach Surfer von Heikos Vater.'] },
    { t: 'Orden 5 bis 6', s: ['**Route 118/119**: Maike, **Wetterinstitut** befreien (Formeo).', 'Kecleon auf **Route 120** (Devon-Scope von Troy).', 'Arena **Baumhausen City**: Wibke.'] },
    { t: 'Orden 6 bis 7', s: ['**Route 120/121** nach **Seegrasulb City**: Maike.', '**Pyroberg**: Kugeln, Team Aqua.', '**Aqua-Versteck** in Seegrasulb.', 'Arena **Moosbach City**: Ben & Svenja (Doppelkampf). Danach Tanhel und Jirachi.'] },
    { t: 'Orden 7 bis 8', s: ['**Weltraumzentrum Moosbach**: Team Magma stoppen.', 'Tauchen zur **Meeresgrundhöhle** (Route 128): Adrian.', '**Xeneroville**: Himmelssäule, Rayquaza beruhigt Groudon und Kyogre.', 'Arena **Xeneroville**: Wassili. Danach Rayquaza, Groudon, Kyogre, Latias, Latios, Regis. Deoxys im PC.'] },
    { t: 'Liga', s: ['**Siegesstraße**: Heiko.', '**Prachtpolis City**: Ulrich, Antonia, Frosina, Dragan, Champion Troy.', 'Nach dem Champion ist die Challenge 1 geschafft!'] },
  ],
};
