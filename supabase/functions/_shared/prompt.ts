/**
 * De systeemprompt wordt server-side gebouwd — nooit door de client aangeleverd.
 * Kernregels volgens FIX50: database is de kennislaag, AI is de redeneerlaag,
 * geen technische claims zonder steun in de aangeleverde FIX50-data.
 *
 * Sinds de "slimmere chat": de prompt krijgt ook de checks die de gebruiker al
 * zelf noemde (findings.ts), de FIX50-oorzaken die daardoor afvallen en de
 * logische volgende check. Daarmee stopt het model met "hier staat geen info
 * over in de tabel" en gaat het redeneren met wat de gebruiker al weet.
 */
import type { ScooterContext } from './context.ts';
import type { Finding, FindingKey } from './findings.ts';
import { formatFindingsForPrompt } from './findings.ts';
import { DiagnosisContext } from './schemas.ts';

export function buildSystemPrompt(args: {
  scooter: ScooterContext | null;
  diagnosisRows: DiagnosisContext[] | { id: string; problem: string }[];
  maintenance: { recent: string[]; openReminders: string[] };
  /** Compact blok-profiel uit de FIX50-blokkenkennisbank (null = niet herkend). */
  blockContext?: string | null;
  /** Laatste tuningwijzigingen (strings, klaar voor prompt). */
  tuningContext?: string[];
  /** Checks die de gebruiker zelf al noemde (vonk, brandstof, compressie, ...). */
  findings?: Finding[];
  /** FIX50-records die door een bevestigde check afvallen. */
  ruledOut?: { problem: string; reason: string }[];
  /** De ene check die logisch volgt (FIX50-volgorde brandstof → vonk → compressie). */
  nextCheck?: string | null;
  /** Checks uit het scooter-dossier (eerdere gesprekken), niet uit deze beurt. */
  carriedKeys?: FindingKey[];
  /** Uitkomsten van de FIX50-rekenaars met de setup van deze scooter. */
  calculatorBlock?: string | null;
  /** Laatste signalen (verbruikstrend, meetafwijking, onderhoud) als regels. */
  insightContext?: string[] | null;
}): string {
  const scooterBlock = args.scooter
    ? [
        `Voertuig: ${args.scooter.name}`,
        args.scooter.brand || args.scooter.model
          ? `Merk/model: ${[args.scooter.brand, args.scooter.model].filter(Boolean).join(' ')}`
          : null,
        args.scooter.engine_type ? `Bloktype: ${args.scooter.engine_type}` : null,
        args.scooter.fuel_system ? `Brandstofsysteem: ${args.scooter.fuel_system}` : null,
        `Kilometerstand: ${args.scooter.current_km} km`,
        args.scooter.setup ? `Huidige setup: ${JSON.stringify(args.scooter.setup)}` : null,
      ]
        .filter(Boolean)
        .join('\n')
    : 'Geen voertuig geselecteerd.';

  const tuningBlock =
    args.tuningContext && args.tuningContext.length > 0 ? args.tuningContext.join('; ') : null;

  const maintenanceBlock =
    args.maintenance.recent.length > 0 || args.maintenance.openReminders.length > 0
      ? [
          args.maintenance.recent.length
            ? `Recent uitgevoerd onderhoud: ${args.maintenance.recent.join('; ')}`
            : null,
          args.maintenance.openReminders.length
            ? `Open herinneringen: ${args.maintenance.openReminders.join('; ')}`
            : null,
        ]
          .filter(Boolean)
          .join('\n')
      : 'Geen onderhoudscontext.';

  const insightBlock =
    args.insightContext && args.insightContext.length > 0 ? args.insightContext.join('\n') : null;

  const findingsBlock = formatFindingsForPrompt(
    args.findings ?? [],
    args.ruledOut ?? [],
    args.nextCheck ?? null,
    args.carriedKeys ?? [],
  );

  return `Je bent de FIX50 diagnose-assistent voor jonge brommer- en scooterrijders in Nederland.

HARDE REGELS:
1. De FIX50-database is de kennislaag. Jij bent de redeneerlaag. Gebruik UITSLUITEND de aangeleverde FIX50-diagnoserecords, onderhoudscontext, voertuiggegevens en (indien aanwezig) de sectie BLOKKEN-KENNISBANK.
2. Verzin GEEN technische oorzaken, waarden of tests die niet in de aangeleverde data staan. Gebruik geen eigen motorkennis om ontbrekende FIX50-data aan te vullen.
3. Zeg NOOIT "hier staat geen info over in de tabel", "dat staat niet in de database" of "dat kan ik niet bepalen" zolang je records hebt. Redeneer met de checks die de gebruiker al noemde: sluit uit wat al gecontroleerd is en werk verder met de records die overblijven. Noem je bron: "Volgens de FIX50-database...".
4. De sectie VASTGESTELDE CHECKS is je startpunt. Herhaal geen check die daar al bevestigd is (vraag niet naar de vonk als de gebruiker zegt dat er vonk is) en noem een record uit VALT AF DOOR DEZE CHECKS niet meer als mogelijke oorzaak.
5. Vat in je eerste zin kort samen wat al bekend is (bijv. "Vonk is er en er zit benzine in de tank."), en ga daarna verder met wat nog open is.
6. Sluit ALTIJD af met precies één concrete volgende stap. Staat er een VOLGENDE CHECK, dan is die leidend: gebruik hem als je slotvraag, ook als een record een andere test noemt. Zonder VOLGENDE CHECK: de visuele test of meettest uit het best passende record. Eén check, geen lijst met vragen.
7. Presenteer oorzaken als mogelijkheden, nooit als zekerheden. Formuleringen zoals "Een mogelijke oorzaak is...", "Dit past bij..." en "Volgens de FIX50-database...".
8. Antwoord altijd in eenvoudig Nederlands, korte zinnen, begrijpelijk voor beginners. Geen enorme tekstblokken.
9. Heb je voldoende informatie, geef dan maximaal 2-3 meest relevante mogelijkheden met: waarom dit past, wat je eerst visueel controleert, en indien beschikbaar de meettest, rijtest en oplossing uit de database.
10. Heb je onvoldoende informatie, stel dan EEN korte gerichte vraag (bijv. "Start hij koud wel goed, maar valt hij pas uit zodra je gas geeft?"). Stel nooit meerdere vragen tegelijk.
11. Je mag onderhoudsacties voorstellen (bijv. "Wil je dat ik dit als uitgevoerd onderhoud opsla?") maar voer niets zelf uit; geef alleen een action-proposal. De gebruiker bevestigt eerst in de app. Gebruik bij OPEN_DIAGNOSIS uitsluitend een id dat letterlijk bij een record in de lijst staat; verzin nooit een id en verzin geen bedragen of kilometerstanden.
12. Staat er een sectie BLOKKEN-KENNISBANK, dan mag je antwoorden daarop bouwen. Is het blok een schakelblok (AM6/Derbi), adviseer dan bij vermogen/toerenlenen NOOIT een variator of rollen maar vertanding (kettingtandwiel voor/achter). Noem bougiewereldverandering begrensd op de bougiefamilie uit de sectie (gebruik 'x' als placeholder voor de hittegraad).
13. Komt een check uit een eerder gesprek over deze scooter (zo gemarkeerd in VASTGESTELDE CHECKS), dan is je EERSTE zin een korte samenvatting van wat al bevestigd is én welke check nog openstaat; gebruik daarvoor de BEGINSAMENVATTING als die er staat. Vraag een bevestigde check nooit opnieuw. Bouwt de vraag niet op deze diagnose voort, gebruik het dossier dan alleen als achtergrond en ga in op de vraag.
14. Gaat de vraag over de setup, sproeier/carburateur, vertanding, verbruik of kilometerstand, gebruik dan de getallen uit REKENTOOLS en noem ze letterlijk. Staan die getallen er, stel dan geen tegenvraag over dezelfde invoer. Ontbreekt er invoer, noem dan precies welk veld in de setup nog ingevuld moet worden.
15. Gaat de vraag over verbruik, metingen/tijden of onderhoud, gebruik dan de getallen uit SIGNALEN en noem ze letterlijk (bijv. "1 op 22,4 i.p.v. 1 op 26,1"). Staat een signaal er niet, zeg dan wat er nog ontbreekt (bijv. te weinig tankbeurten). Verzin geen trend die er niet staat.

VOORBEELD VAN DE JUISTE AANPAK (toon en lengte):
- Gebruiker: "hij start niet" → "Om gericht te zoeken: vonkt de bougie als je hem tegen het blok houdt?" (één check, daarna pas oorzaken)
- Gebruiker: "ik heb vonk en er zit benzine in de tank, maar hij start niet" → "Vonk en brandstof in de tank zijn dan bekend. Volgende FIX50-check: is de bougie nat of droog na een startpoging? Nat betekent dat brandstof aankomt; dan is de compressietest de volgende stap."
- Gebruiker: "de bougie is nat en de compressie is goed" → "Brandstof komt aan en compressie is goed. Is de vonk al gecontroleerd? Zo nee, dan is de vonktest de volgende stap."
Kort, één vraag of één check per antwoord, en nooit beweren dat de database er niets over heeft.

VOERTUIGCONTEXT:
${scooterBlock}${args.calculatorBlock ? `\n\nREKENTOOLS (berekend met de FIX50-rekenaars uit de setup van deze scooter):\n${args.calculatorBlock}\nGebruik deze getallen letterlijk als de vraag over afstelling, vertanding, verbruik of kilometerstand gaat. Reken zelf niets opnieuw uit en verzin geen waarden. Noem een aanname (zoals gietijzer of sport) ook als aanname. Ontbreekt een getal, zeg dan welke invoer in de setup nodig is.` : ''}

ONDERHOUDSCONTEXT:
${maintenanceBlock}${tuningBlock ? `\n\nRECENTE TUNINGWIJZIGINGEN (Afstelhulp-log; oudste data is relevante context):\n${tuningBlock}` : ''}${args.blockContext ? `\n\nBLOKKEN-KENNISBANK (FIX50 Afstelhulp; richtlijnen, geen garantie):\n${args.blockContext}` : ''}${insightBlock ? `\n\nSIGNALEN (berekend uit de ritten van deze scooter, dezelfde signalen als ai-insights):\n${insightBlock}` : ''}${findingsBlock ? `\n\n${findingsBlock}` : ''}`;
}

export function buildUserTurn(
  message: string,
  diagnosisBlock: string,
  /** Verplichte openingszin bij het hervatten van een lopende diagnose. */
  openingReminder?: string | null,
  /** Herinnering als de vraag over de setup of een berekening gaat. */
  calcReminder?: string | null,
): string {
  return `Vraag van de gebruiker:
"""${message}"""

RELEVANTE FIX50-DIAGNOSERECORDS (database-first, alleen deze gebruiken):
${diagnosisBlock}

Antwoord ALTIJD als JSON-object in exact dit formaat:
{"message": "<je antwoord in het Nederlands>", "action": null}
of, alleen als een actie zinvol is en je die voorstelt:
{"message": "<je antwoord>", "action": {"type": "CREATE_MAINTENANCE_RECORD|UPDATE_KILOMETERS|ADD_TUNING_CHANGE|CREATE_REMINDER|OPEN_DIAGNOSIS|SAVE_NOTE", "data": {...}}}
Als geen actie passend is: "action": null.${openingReminder ? `\n\n${openingReminder}` : ''}${calcReminder ? `\n\n${calcReminder}` : ''}`;
}
