import type { EquipmentCategory, PeriodicalCheckTask } from '../types.ts';

export interface JsdhoRawRule {
  id: string;
  kategorie: string;
  polozka: string;
  cinnost: string;
  provadi: string;
  interval_popis: string;
  perioda_dny: number;
  predpis_norma: string;
  poznamka: string;
}

/**
 * Standard roles performing equipment inspections & maintenance (Column E: "Kdo provádí")
 * used for autocomplete suggestions when admins add/edit checks.
 */
export const COMMON_PERFORMER_ROLES: string[] = [
  'Uživatel (hasič)',
  'Strojník',
  'Strojník / hasič',
  'Strojník / technik CHS',
  'Strojník / technik TS',
  'Strojník / servis',
  'Technik CHS',
  'Technik CHS / uživatel',
  'Technik CHS / stanice HZS',
  'Technik CHS / autorizovaný servis',
  'Technik technické služby',
  'Technik TS / strojník',
  'Technik TS / autorizovaná zkušebna',
  'Obsluha MP',
  'Obsluha MP (pilař)',
  'Obsluha MP (rozbrušovač)',
  'Obsluha MP / strojník',
  'Instruktor MP / odborný servis',
  'Instruktor lezecké přípravy',
  'Zdravotník jednotky',
  'Zdravotník / hasič',
  'Zdravotník / autorizovaný servis',
  'Biomedicínský technik / servis',
  'Revizní technik elektro',
  'Revizní technik elektro / servis',
  'Revizní technik tlakových nádob',
  'Oprávněná osoba (revizák HP)',
  'Oprávněná odborná dílna',
  'Autorizovaný servis / výrobce',
];

/**
 * Complete predefined JSDH / CAS 30R inspection & maintenance schedule (71 rules, 11 categories)
 * imported from /public/assets/aistudio/Lh_tn_k_-_term_ny_kontroly_vybaven__JSDH_586126ee.
 */
export const JSDHO_PREDEFINED_RULES: JsdhoRawRule[] = [
  {
    id: 'IDP-01',
    kategorie: 'Dýchací technika (IDP)',
    polozka: 'Izolační dýchací přístroj vzduchový (přetlakový)',
    cinnost:
      'Uživatelská kontrola před použitím: tlakoměr, vysokotlaká těsnost, aktivace varovné píšťaly (50–60 bar), plicní automatika',
    provadi: 'Uživatel (hasič)',
    interval_popis: 'Před každým použitím',
    perioda_dny: 0,
    predpis_norma: 'ČSN EN 137, Řád CHS',
    poznamka: 'Zkouška prováděna před zásahem a při střídání směn',
  },
  {
    id: 'IDP-02',
    kategorie: 'Dýchací technika (IDP)',
    polozka: 'Izolační dýchací přístroj vzduchový (přetlakový)',
    cinnost:
      'Pooperační kontrola: očištění, omytí, výměna tlakové láhve za plnou, kontrola celistvosti popruhů',
    provadi: 'Uživatel (hasič)',
    interval_popis: 'Po každém použití',
    perioda_dny: 0,
    predpis_norma: 'Řád CHS (Pokyn 6/2017)',
    poznamka: 'Uvedení do akceschopného stavu',
  },
  {
    id: 'IDP-03',
    kategorie: 'Dýchací technika (IDP)',
    polozka: 'Izolační dýchací přístroj a tlakové láhve',
    cinnost:
      'Pohotovostní kontrola: tlak v láhvi nesmí klesnout pod 90 % jmenovitého tlaku (min. 270 bar u 300bar láhve)',
    provadi: 'Strojník / technik CHS',
    interval_popis: '1x měsíčně',
    perioda_dny: 30,
    predpis_norma: 'Řád chemické služby',
    poznamka: 'Záznam do knihy chemické služby',
  },
  {
    id: 'IDP-04',
    kategorie: 'Dýchací technika (IDP)',
    polozka: 'Maska celoobličejová k VDP',
    cinnost: 'Uživatelská zkouška těsnosti masky podtlakem na obličeji před nasazením',
    provadi: 'Uživatel (hasič)',
    interval_popis: 'Před každým použitím',
    perioda_dny: 0,
    predpis_norma: 'ČSN EN 136, Řád CHS',
    poznamka: 'Zkouška dotažením hlavového kříže',
  },
  {
    id: 'IDP-05',
    kategorie: 'Dýchací technika (IDP)',
    polozka: 'Maska celoobličejová k VDP',
    cinnost:
      'Očištění, mytí a dezinfekce v dezinfekčním roztoku, usušení, uložení do ochranného obalu',
    provadi: 'Uživatel / technik CHS',
    interval_popis: 'Po každém použití',
    perioda_dny: 0,
    predpis_norma: 'Řád chemické služby',
    poznamka: 'Používat schválená dezinfekční činidla',
  },
  {
    id: 'IDP-06',
    kategorie: 'Dýchací technika (IDP)',
    polozka: 'Maska celoobličejová k VDP',
    cinnost:
      'Odborná periodická zkouška těsnosti masky a funkce výdechového ventilu na zkušebním přístroji',
    provadi: 'Technik CHS / stanice HZS',
    interval_popis: '1x za 6 měsíců',
    perioda_dny: 180,
    predpis_norma: 'Lhůtník CHTS pol. 4',
    poznamka: 'Test na přístroji Smart-Test / Quaestor',
  },
  {
    id: 'IDP-07',
    kategorie: 'Dýchací technika (IDP)',
    polozka: 'Izolační dýchací přístroj (komplet)',
    cinnost:
      'Pololetní technická kontrola na zkušebním zařízení: těsnost vysokotlaku a středotlaku, varovný signál',
    provadi: 'Technik CHS / autorizovaný servis',
    interval_popis: '1x za 6 měsíců',
    perioda_dny: 180,
    predpis_norma: 'Lhůtník CHTS pol. 1',
    poznamka: 'Zápis do evidenční karty přístroje',
  },
  {
    id: 'IDP-08',
    kategorie: 'Dýchací technika (IDP)',
    polozka: 'Plicní automatika VDP',
    cinnost:
      'Periodická servisní revize plicní automatiky a redukčního ventilu autorizovaným servisem',
    provadi: 'Autorizovaný servis / výrobce',
    interval_popis: '1x za 5 let',
    perioda_dny: 1825,
    predpis_norma: 'Lhůtník CHTS pol. 2',
    poznamka: 'Kompletní výměna membrán a těsnění',
  },
  {
    id: 'IDP-09',
    kategorie: 'Dýchací technika (IDP)',
    polozka: 'Láhev kompozitní tlaková náhradní + v přístrojích',
    cinnost: 'Výměna vzduchu v tlakových láhvích (přefoukání čerstvým vzduchem)',
    provadi: 'Technik CHS',
    interval_popis: '1x ročně',
    perioda_dny: 365,
    predpis_norma: 'Lhůtník CHTS pol. 3',
    poznamka: 'Plnění kompresorem s čistým vzduchem',
  },
  {
    id: 'IDP-10',
    kategorie: 'Dýchací technika (IDP)',
    polozka: 'Láhev kompozitní tlaková',
    cinnost: 'Periodická hydrostatická tlaková zkouška a vnitřní revize tlakové nádoby',
    provadi: 'Revizní technik tlakových nádob',
    interval_popis: '1x za 5 let',
    perioda_dny: 1825,
    predpis_norma: 'ČSN EN ISO 11623, ČSN 07 8304',
    poznamka: 'Vyražení zkušební značky a vystavení protokolu',
  },
  {
    id: 'PIL-01',
    kategorie: 'Motorové pily a agregáty',
    polozka: 'Pila motorová řetězová s příslušenstvím',
    cinnost:
      'Uživatelská kontrola: napnutí řetězu, funkce brzdy, zachycovač řetězu, stav lišty, doplnění paliva a oleje',
    provadi: 'Obsluha MP (pilař)',
    interval_popis: 'Před každým použitím',
    perioda_dny: 0,
    predpis_norma: 'Pokyn GŘ HZS ČR č. 11/2014',
    poznamka: 'Platné osvědčení obsluhy podmínkou',
  },
  {
    id: 'PIL-02',
    kategorie: 'Motorové pily a agregáty',
    polozka: 'Pila motorová řetězová s příslušenstvím',
    cinnost:
      'Očištění pily a žeber válce, pročištění drážky lišty a mazacího otvoru, naostření řetězu, vyprání vzduchového filtru',
    provadi: 'Obsluha MP',
    interval_popis: 'Po každém použití',
    perioda_dny: 0,
    predpis_norma: 'Pokyn GŘ HZS ČR č. 11/2014',
    poznamka: 'Otočení lišty pro rovnoměrné opotřebení',
  },
  {
    id: 'PIL-03',
    kategorie: 'Motorové pily a agregáty',
    polozka: 'Pila motorová řetězová s příslušenstvím',
    cinnost:
      'Pravidelné nastartování a funkční zkouška motoru v chodu (kontrola mazání řetězu, volnoběhu, reakce brzdy)',
    provadi: 'Obsluha MP / strojník',
    interval_popis: '1x za 14 až 30 dní',
    perioda_dny: 30,
    predpis_norma: 'Pokyn 11/2014, Řád strojní služby',
    poznamka: 'Zápis do provozního deníku pily',
  },
  {
    id: 'PIL-04',
    kategorie: 'Motorové pily a agregáty',
    polozka: 'Pila motorová řetězová s příslušenstvím',
    cinnost:
      'Pololetní technická prohlídka: kontrola silentbloků/tlumičů vibrací, spojky, řetězky, seřízení karburátoru',
    provadi: 'Instruktor MP / odborný servis',
    interval_popis: '1x za 6 měsíců',
    perioda_dny: 180,
    predpis_norma: 'Pokyn 11/2014, Příloha č. 4',
    poznamka: 'Povinný zápis do provozního deníku',
  },
  {
    id: 'PIL-05',
    kategorie: 'Motorové pily a agregáty',
    polozka: 'Pila motorová kotoučová (rozbrušovací)',
    cinnost:
      'Uživatelská kontrola: stav a upevnění řezného kotouče, polohování krytu kotouče, stav napnutí hnacího řemene',
    provadi: 'Obsluha MP (rozbrušovač)',
    interval_popis: 'Před každým použitím',
    perioda_dny: 0,
    predpis_norma: 'Pokyn GŘ HZS ČR č. 11/2014',
    poznamka: 'Zákaz použití poškozených kotoučů',
  },
  {
    id: 'PIL-06',
    kategorie: 'Motorové pily a agregáty',
    polozka: 'Pila motorová kotoučová (rozbrušovací)',
    cinnost:
      'Očištění stroje od prachu a špon, kontrola napnutí klínového řemene, vyčištění vzduchového předfiltru',
    provadi: 'Obsluha MP',
    interval_popis: 'Po každém použití',
    perioda_dny: 0,
    predpis_norma: 'Pokyn GŘ HZS ČR č. 11/2014',
    poznamka: 'Uložení v suchém stavu',
  },
  {
    id: 'PIL-07',
    kategorie: 'Motorové pily a agregáty',
    polozka: 'Pila motorová kotoučová (rozbrušovací)',
    cinnost:
      'Pololetní technická prohlídka motoru, uložení vřetene kotouče, tlumičů vibrací a krytů',
    provadi: 'Instruktor MP / servis',
    interval_popis: '1x za 6 měsíců',
    perioda_dny: 180,
    predpis_norma: 'Pokyn 11/2014',
    poznamka: 'Zápis do provozního deníku',
  },
  {
    id: 'PIL-08',
    kategorie: 'Motorové pily a agregáty',
    polozka: 'Ochranné pomůcky k pile (přilba, návleky)',
    cinnost:
      'Vizuální kontrola celistvosti přilby se štítem/sluchátky a neporušenosti protiprořezové vrstvy návleků',
    provadi: 'Obsluha MP',
    interval_popis: 'Před a po použití',
    perioda_dny: 0,
    predpis_norma: 'ČSN EN 381, Pokyn 11/2014',
    poznamka: 'Poškozený protiprořezový oděv vyřadit',
  },
  {
    id: 'ZEB-01',
    kategorie: 'Hasičské žebříky',
    polozka: 'Žebřík záchranný a zásahový přenosný (ČSN EN 1147)',
    cinnost:
      'Uživatelská vizuální kontrola: celistvost štěřin, příčlí, zajišťovacích háků/západek a lanového převodu',
    provadi: 'Uživatel (hasič)',
    interval_popis: 'Před každým použitím',
    perioda_dny: 0,
    predpis_norma: 'Pokyn 62/2016, Lhůtník TP pol. 33-35',
    poznamka: 'Vizuální kontrola stability',
  },
  {
    id: 'ZEB-02',
    kategorie: 'Hasičské žebříky',
    polozka: 'Žebřík záchranný a zásahový přenosný (ČSN EN 1147)',
    cinnost:
      'Očištění od bláta/nečistot, kontrola svarů, kladek, promazání vodících drážek a mechanismu západek',
    provadi: 'Uživatel (hasič)',
    interval_popis: 'Po každém použití',
    perioda_dny: 0,
    predpis_norma: 'Pokyn GŘ HZS ČR č. 62/2016',
    poznamka: 'Při poškození ihned odstavit',
  },
  {
    id: 'ZEB-03',
    kategorie: 'Hasičské žebříky',
    polozka: 'Žebřík záchranný a zásahový přenosný (ČSN EN 1147)',
    cinnost:
      'Odborná technická prohlídka: detailní kontrola spojů příčlí, lan, kladek a blokovacích prvků',
    provadi: 'Technik technické služby',
    interval_popis: '1x ročně',
    perioda_dny: 365,
    predpis_norma: 'Pokyn 62/2016 (Řád TS)',
    poznamka: 'Zápis do evidenčního listu prostředku',
  },
  {
    id: 'ZEB-04',
    kategorie: 'Hasičské žebříky',
    polozka: 'Žebřík záchranný a zásahový přenosný (ČSN EN 1147)',
    cinnost:
      'Periodická zkouška průhybu a zatížení břemenem (ověření pevnosti konstrukce bez trvalých deformací)',
    provadi: 'Technik TS / autorizovaná zkušebna',
    interval_popis: '1x za 2 roky',
    perioda_dny: 730,
    predpis_norma: 'ČSN EN 1147, Pokyn 62/2016',
    poznamka: 'Protokol o zkoušce zatížením',
  },
  {
    id: 'CER-01',
    kategorie: 'Čerpací technika a stříkačky',
    polozka: 'Čerpadlo plovoucí (min. 1000 l/min)',
    cinnost:
      'Uživatelská kontrola: stav plováku, motorového oleje, množství paliva, stav sací mřížky',
    provadi: 'Strojník',
    interval_popis: 'Před každým použitím',
    perioda_dny: 0,
    predpis_norma: 'Řád strojní služby',
    poznamka: 'Kontrola před spuštěním na vodu',
  },
  {
    id: 'CER-02',
    kategorie: 'Čerpací technika a stříkačky',
    polozka: 'Čerpadlo plovoucí (min. 1000 l/min)',
    cinnost:
      'Pooperační údržba: proplach tělesa čerpadla čistou vodou, odvodnění, očista plováku, doplnění paliva',
    provadi: 'Strojník',
    interval_popis: 'Po každém použití',
    perioda_dny: 0,
    predpis_norma: 'Řád strojní služby',
    poznamka: 'Ochrana před zamrznutím a korozí',
  },
  {
    id: 'CER-03',
    kategorie: 'Čerpací technika a stříkačky',
    polozka: 'Čerpadlo plovoucí (min. 1000 l/min)',
    cinnost: 'Zkušební protočení a nastartování motoru plovoucího čerpadla v chodu',
    provadi: 'Strojník',
    interval_popis: '1x za 30 dní',
    perioda_dny: 30,
    predpis_norma: 'Řád strojní služby',
    poznamka: 'Zápis do deníku agregátu',
  },
  {
    id: 'CER-04',
    kategorie: 'Čerpací technika a stříkačky',
    polozka: 'Čerpadlo plovoucí (min. 1000 l/min)',
    cinnost:
      'Roční servisní prohlídka: výměna motorového oleje, zapalovací svíčky, kontrola ucpávky hřídele a rotoru',
    provadi: 'Strojník / servis',
    interval_popis: '1x ročně',
    perioda_dny: 365,
    predpis_norma: 'Návod výrobce, Řád strojní služby',
    poznamka: 'Příprava na sezónu',
  },
  {
    id: 'CER-05',
    kategorie: 'Čerpací technika a stříkačky',
    polozka: 'Čerpadlo ponorné kalové elektrické 230 V',
    cinnost:
      'Kontrola neporušenosti přívodního kabelu, zástrčky IP44, těla čerpadla a pohyblivosti plovákového spínače',
    provadi: 'Strojník / hasič',
    interval_popis: 'Před každým použitím',
    perioda_dny: 0,
    predpis_norma: 'ČSN EN 60335',
    poznamka: 'Zákaz použití při poškození izolace',
  },
  {
    id: 'CER-06',
    kategorie: 'Čerpací technika a stříkačky',
    polozka: 'Čerpadlo ponorné kalové elektrické 230 V',
    cinnost: 'Důkladný proplach čistou vodou od kalu a nečistot, vysušení a řádné svinutí kabelu',
    provadi: 'Uživatel (hasič)',
    interval_popis: 'Po každém použití',
    perioda_dny: 0,
    predpis_norma: 'Návod výrobce',
    poznamka: 'Zamezení zaschnutí kalu v komoře',
  },
  {
    id: 'CER-07',
    kategorie: 'Čerpací technika a stříkačky',
    polozka: 'Čerpadlo ponorné kalové elektrické 230 V',
    cinnost:
      'Periodická revize elektrické bezpečnosti spotřebiče (izolační stav, odpor ochranného vodiče dle ČSN 33 1600)',
    provadi: 'Revizní technik elektro',
    interval_popis: '1x ročně',
    perioda_dny: 365,
    predpis_norma: 'ČSN 33 1600 ed. 2',
    poznamka: 'Vystavení revizní zprávy',
  },
  {
    id: 'CER-08',
    kategorie: 'Čerpací technika a stříkačky',
    polozka: 'Stříkačka džberová s hadicí a proudnicí',
    cinnost: 'Vizuální kontrola těsnosti nádoby, proplach čistou vodou, vysušení, funkčnost ruční pumpy',
    provadi: 'Uživatel (hasič)',
    interval_popis: 'Po každém použití',
    perioda_dny: 0,
    predpis_norma: 'Lhůtník TP',
    poznamka: 'Ochrana před korozí a mrazem',
  },
  {
    id: 'CER-09',
    kategorie: 'Čerpací technika a stříkačky',
    polozka: 'Ejektor ležatý',
    cinnost: 'Očištění, proplach od nečistot a usazenin, kontrola průchodnosti difuzoru a trysky',
    provadi: 'Uživatel (hasič)',
    interval_popis: 'Po použití a 1x ročně',
    perioda_dny: 365,
    predpis_norma: 'Lhůtník TP pol. 42',
    poznamka: 'Zkouška funkce nasávání vody',
  },
  {
    id: 'MED-01',
    kategorie: 'Zdravotnické vybavení a AED',
    polozka: 'Automatizovaný externí defibrilátor (AED)',
    cinnost: 'Vizuální kontrola indikátoru provozuschopnosti (zelená blikající LED kontrolka / symbol OK)',
    provadi: 'Strojník / hasič',
    interval_popis: '1x týdně (při kontrole vozu)',
    perioda_dny: 7,
    predpis_norma: 'Návod výrobce, Pokyn 62/2016',
    poznamka: 'Při červené kontrolce ihned hlásit',
  },
  {
    id: 'MED-02',
    kategorie: 'Zdravotnické vybavení a AED',
    polozka: 'Pohotovostní sada AED (elektrody, pomůcky)',
    cinnost:
      'Kontrola neporušenosti vakuového obalu elektrod, expirace gelu elektrod, přítomnosti holítka, nůžek, rukavic',
    provadi: 'Zdravotník jednotky',
    interval_popis: '1x měsíčně',
    perioda_dny: 30,
    predpis_norma: 'Pokyn GŘ HZS ČR č. 62/2016',
    poznamka: 'Zápis do deníku zdravotnické výbavy',
  },
  {
    id: 'MED-03',
    kategorie: 'Zdravotnické vybavení a AED',
    polozka: 'Defibrilační elektrody AED',
    cinnost:
      'Povinná výměna elektrod z důvodu expirace gelu (nebo okamžitě po jakémkoliv použití u zásahu)',
    provadi: 'Zdravotník jednotky',
    interval_popis: '1x za 2 až 3 roky',
    perioda_dny: 730,
    predpis_norma: 'Pokyny výrobce elektrod',
    poznamka: 'Expirace vyznačena na obalu',
  },
  {
    id: 'MED-04',
    kategorie: 'Zdravotnické vybavení a AED',
    polozka: 'Bateriový modul AED',
    cinnost: 'Výměna primární napájecí baterie AED po uplynutí výrobcem stanovené životnosti',
    provadi: 'Zdravotník / autorizovaný servis',
    interval_popis: '1x za 4 až 5 let',
    perioda_dny: 1460,
    predpis_norma: 'Návod výrobce přístroje',
    poznamka: 'Nová baterie projde autotestem',
  },
  {
    id: 'MED-05',
    kategorie: 'Zdravotnické vybavení a AED',
    polozka: 'Defibrilátor AED (přístroj)',
    cinnost: 'Bezpečnostně-technická kontrola (BTK) zdravotnického prostředku autorizovaným servisem',
    provadi: 'Biomedicínský technik / servis',
    interval_popis: '1x za 1 až 2 roky',
    perioda_dny: 730,
    predpis_norma: 'Zákon č. 375/2022 Sb.',
    poznamka: 'Vystavení protokolu o BTK',
  },
  {
    id: 'MED-06',
    kategorie: 'Zdravotnické vybavení a AED',
    polozka: 'Prostředky první pomoci (lékárna batoh kat. 1)',
    cinnost:
      'Uživatelská kontrola po použití: okamžité doplnění spotřebovaného materiálu, obvazů a dezinfekce',
    provadi: 'Zdravotník / hasič',
    interval_popis: 'Po každém použití',
    perioda_dny: 0,
    predpis_norma: 'Pokyn GŘ HZS ČR č. 62/2016',
    poznamka: 'Udržovat 100% kompletnost dle TP',
  },
  {
    id: 'MED-07',
    kategorie: 'Zdravotnické vybavení a AED',
    polozka: 'Prostředky první pomoci (lékárna batoh kat. 1)',
    cinnost:
      'Pravidelná kontrola kompletnosti a expirace sterilního materiálu, léčiv, popáleninových roušek',
    provadi: 'Zdravotník jednotky',
    interval_popis: '1x za 3 měsíce',
    perioda_dny: 90,
    predpis_norma: 'Lhůtník CHTS pol. 13',
    poznamka: 'Expirovaný materiál vyřadit a nahradit',
  },
  {
    id: 'MED-08',
    kategorie: 'Zdravotnické vybavení a AED',
    polozka: 'Deska vyprošťovací páteřová s popruhy',
    cinnost:
      'Očištění, omytí a dezinfekce, vizuální kontrola prasklin plastu desky, neporušenosti upínacích pásů a fixátoru hlavy',
    provadi: 'Uživatel / zdravotník',
    interval_popis: 'Po každém použití',
    perioda_dny: 0,
    predpis_norma: 'Lhůtník CHTS pol. 13',
    poznamka: 'Používat šetrnou dezinfekci',
  },
  {
    id: 'ELE-01',
    kategorie: 'Elektrocentrály a osvětlení',
    polozka: 'Elektrocentrála 230 V (min. 3 kVA, IP44)',
    cinnost:
      'Uživatelská kontrola před spuštěním: stav oleje v motoru, stav paliva, vizuální stav zásuvek a krytů',
    provadi: 'Strojník / hasič',
    interval_popis: 'Před každým použitím',
    perioda_dny: 0,
    predpis_norma: 'Řád strojní služby, ČSN 33 1600',
    poznamka: 'Zajištění zemnění / ochrany',
  },
  {
    id: 'ELE-02',
    kategorie: 'Elektrocentrály a osvětlení',
    polozka: 'Elektrocentrála 230 V (min. 3 kVA, IP44)',
    cinnost:
      'Zkušební běh v zátěži (zahřátí, kontrola výstupního napětí, test měřiče izolačního stavu / chrániče)',
    provadi: 'Strojník',
    interval_popis: '1x za 30 dní',
    perioda_dny: 30,
    predpis_norma: 'Řád strojní služby',
    poznamka: 'Zápis do provozního deníku',
  },
  {
    id: 'ELE-03',
    kategorie: 'Elektrocentrály a osvětlení',
    polozka: 'Elektrocentrála 230 V (min. 3 kVA, IP44)',
    cinnost: 'Roční údržba spalovacího motoru a odborná revize elektrické části elektrocentrály',
    provadi: 'Revizní technik elektro / servis',
    interval_popis: '1x ročně',
    perioda_dny: 365,
    predpis_norma: 'ČSN 33 1600 ed. 2, Řád STS',
    poznamka: 'Revizní zpráva a štítek',
  },
  {
    id: 'ELE-04',
    kategorie: 'Elektrocentrály a osvětlení',
    polozka: 'Ventilátor přetlakový (min. 12 000 m3/h)',
    cinnost:
      'Před/po použití kontrola neporušenosti oběžného kola, ochranných mříží, rámu, naklápění',
    provadi: 'Uživatel (hasič)',
    interval_popis: 'Před a po použití',
    perioda_dny: 0,
    predpis_norma: 'Návod výrobce, Řád TS',
    poznamka: 'Zákaz provozu při poškození koše',
  },
  {
    id: 'ELE-05',
    kategorie: 'Elektrocentrály a osvětlení',
    polozka: 'Ventilátor přetlakový (min. 12 000 m3/h)',
    cinnost: 'Zkušební nastartování a krátkodobý chod motoru přetlakového ventilátoru',
    provadi: 'Strojník',
    interval_popis: '1x za 30 dní',
    perioda_dny: 30,
    predpis_norma: 'Řád strojní služby',
    poznamka: 'Prověřit plynulost chodu rotoru',
  },
  {
    id: 'ELE-06',
    kategorie: 'Elektrocentrály a osvětlení',
    polozka: 'Kabel prodlužovací 230 V 25 m na navijáku',
    cinnost:
      'Vizuální kontrola celistvosti pláště kabelu, zásuvek, těsnění IP44 před a po rozvinutí',
    provadi: 'Uživatel (hasič)',
    interval_popis: 'Před a po použití',
    perioda_dny: 0,
    predpis_norma: 'ČSN 33 1600',
    poznamka: 'Při poškození izolace ihned vyřadit',
  },
  {
    id: 'ELE-07',
    kategorie: 'Elektrocentrály a osvětlení',
    polozka: 'Kabel prodlužovací 230 V 25 m na navijáku',
    cinnost:
      'Pravidelná revize pohyblivého elektrického přívodu (odpor ochranného vodiče, izolační stav)',
    provadi: 'Revizní technik elektro',
    interval_popis: '1x ročně',
    perioda_dny: 365,
    predpis_norma: 'ČSN 33 1600 ed. 2',
    poznamka: 'Protokol o revizi',
  },
  {
    id: 'ELE-08',
    kategorie: 'Elektrocentrály a osvětlení',
    polozka: 'Světlomet požární aku se stativem LED',
    cinnost:
      'Kontrola stavu dobití akumulátoru, funkce spínačů, celistvosti krytí IP44 a mechaniky stativu',
    provadi: 'Hasič / strojník',
    interval_popis: '1x za 30 dní',
    perioda_dny: 30,
    predpis_norma: 'Lhůtník CHTS pol. 16',
    poznamka: 'Zkouška dobíjení z 230V i 12/24V',
  },
  {
    id: 'ELE-09',
    kategorie: 'Elektrocentrály a osvětlení',
    polozka: 'Svítilna ruční akumulátorová LED ATEX',
    cinnost:
      'Kontrola funkčnosti svícení, mechanického stavu obalu a nabíjení v dobíjecích držácích',
    provadi: 'Uživatel (hasič)',
    interval_popis: '1x za 30 dní',
    perioda_dny: 30,
    predpis_norma: 'Lhůtník CHTS pol. 17',
    poznamka: 'Ověření kapacity akumulátoru',
  },
  {
    id: 'HAD-01',
    kategorie: 'Hadice a armatury',
    polozka: 'Hadice sací 125 x 2,5 m (ČSN EN ISO 14557)',
    cinnost: 'Pooperační kontrola: vymytí nečistot, vizuální kontrola šroubení, manžet a stavu pláště',
    provadi: 'Uživatel (hasič)',
    interval_popis: 'Po každém použití',
    perioda_dny: 0,
    predpis_norma: 'Lhůtník TP pol. 3',
    poznamka: 'Vysušit a uložit do držáků',
  },
  {
    id: 'HAD-02',
    kategorie: 'Hadice a armatury',
    polozka: 'Hadice sací 125 x 2,5 m (ČSN EN ISO 14557)',
    cinnost: 'Pololetní a roční kontrola těsnosti savic podtlakem (zkouška nasáváním s vývěvou)',
    provadi: 'Strojník / technik TS',
    interval_popis: '1x ročně',
    perioda_dny: 365,
    predpis_norma: 'Lhůtník TP pol. 3',
    poznamka: 'Tlaková podtlaková zkouška',
  },
  {
    id: 'HAD-03',
    kategorie: 'Hadice a armatury',
    polozka: 'Koš sací 125 se zpětným ventilem',
    cinnost:
      'Proplach čistou vodou, vizuální kontrola mřížky, těsnění spojky a pohyblivosti zpětné klapky s lankem',
    provadi: 'Uživatel / strojník',
    interval_popis: 'Po použití a 1x ročně',
    perioda_dny: 365,
    predpis_norma: 'Lhůtník TP pol. 1',
    poznamka: 'Zkouška těsnosti klapky',
  },
  {
    id: 'HAD-04',
    kategorie: 'Hadice a armatury',
    polozka: 'Hadice požární izolované B (20m a 5m), C (20m), D (20m)',
    cinnost:
      'Očištění, vyprání, kontrola neporušenosti pláště a těsnění spojek, tlakové odzkoušení při zásahu, usušení',
    provadi: 'Uživatel (hasič)',
    interval_popis: 'Po každém použití',
    perioda_dny: 0,
    predpis_norma: 'Lhůtník TP pol. 10',
    poznamka: 'Hadice se ukládají suché',
  },
  {
    id: 'HAD-05',
    kategorie: 'Hadice a armatury',
    polozka: 'Hadice požární izolované B, C, D',
    cinnost: 'Pravidelná roční tlaková zkouška hadic zkušebním vodním přetlakem (dle ČSN 80 8711)',
    provadi: 'Technik technické služby',
    interval_popis: '1x ročně',
    perioda_dny: 365,
    predpis_norma: 'ČSN 80 8711, Pokyn 62/2016',
    poznamka: 'Zápis do evidenční karty hadic',
  },
  {
    id: 'HAD-06',
    kategorie: 'Hadice a armatury',
    polozka: 'Rozdělovač B-CBC a C-DCD',
    cinnost: 'Po použití očista, kontrola těsnění spojek, lehkosti chodu kulových kohoutů a promazání',
    provadi: 'Uživatel (hasič)',
    interval_popis: 'Po každém použití',
    perioda_dny: 0,
    predpis_norma: 'Lhůtník TP pol. 11',
    poznamka: 'Kontrola úkapů',
  },
  {
    id: 'HAD-07',
    kategorie: 'Hadice a armatury',
    polozka: 'Rozdělovač B-CBC a C-DCD',
    cinnost: 'Roční odborná zkouška těsnosti armatury vodním přetlakem v uzavřeném stavu',
    provadi: 'Technik technické služby',
    interval_popis: '1x ročně',
    perioda_dny: 365,
    predpis_norma: 'Lhůtník TP pol. 11',
    poznamka: 'Tlaková zkouška těsnosti',
  },
  {
    id: 'HAD-08',
    kategorie: 'Hadice a armatury',
    polozka: 'Proudnice kombinované C, D a proudnice pěnotvorné',
    cinnost:
      'Očista, proplach (u pěnotvorných důkladný výplach od pěnidla), kontrola chodu uzávěru a kuželu',
    provadi: 'Uživatel (hasič)',
    interval_popis: 'Po použití a 1x ročně',
    perioda_dny: 365,
    predpis_norma: 'Lhůtník TP pol. 19, 22, 29, 30',
    poznamka: 'Zkouška funkce a těsnosti',
  },
  {
    id: 'HAD-09',
    kategorie: 'Hadice a armatury',
    polozka: 'Nástavec hydrantový a klíče k hydrantům',
    cinnost: 'Očista závitů vřetene, promazání tukem, kontrola těsnění a funkčnosti ventilů',
    provadi: 'Uživatel (hasič)',
    interval_popis: 'Po použití a 1x ročně',
    perioda_dny: 365,
    predpis_norma: 'Lhůtník TP pol. 6, 7',
    poznamka: 'Zkouška těsnosti vřeten',
  },
  {
    id: 'HAD-10',
    kategorie: 'Hadice a armatury',
    polozka: 'Přetlakový ventil požární B',
    cinnost:
      'Kontrola nastavení regulační pružiny, promazání, zkouška funkce odpouštění vody při přetlaku',
    provadi: 'Technik TS / strojník',
    interval_popis: 'Po použití a 1x ročně',
    perioda_dny: 365,
    predpis_norma: 'Lhůtník TP pol. 14',
    poznamka: 'Zkouška kalibrace otevření',
  },
  {
    id: 'HAS-01',
    kategorie: 'Hasicí přístroje',
    polozka: 'Přístroj hasicí práškový 34A/183B a CO2 89B',
    cinnost:
      'Pohotovostní kontrola: kontrola manometru (v zeleném poli), celistvosti plomby a zajišťovacího kolíku',
    provadi: 'Strojník / hasič',
    interval_popis: '1x za 30 dní',
    perioda_dny: 30,
    predpis_norma: 'Vyhláška č. 246/2001 Sb.',
    poznamka: 'Záznam v knize technické služby',
  },
  {
    id: 'HAS-02',
    kategorie: 'Hasicí přístroje',
    polozka: 'Přístroj hasicí práškový a CO2',
    cinnost:
      'Pravidelná roční kontrola provozuschopnosti hasicího přístroje oprávněnou osobou (kontrolní štítek)',
    provadi: 'Oprávněná osoba (revizák HP)',
    interval_popis: '1x ročně',
    perioda_dny: 365,
    predpis_norma: 'Vyhl. 246/2001 Sb., Lhůtník CHTS pol. 12',
    poznamka: 'Vystavení dokladu o kontrole',
  },
  {
    id: 'HAS-03',
    kategorie: 'Hasicí přístroje',
    polozka: 'Přístroj hasicí práškový a CO2',
    cinnost: 'Periodická tlaková zkouška nádoby hasicího přístroje a kontrola hasiva',
    provadi: 'Oprávněná odborná dílna',
    interval_popis: '1x za 5 let',
    perioda_dny: 1825,
    predpis_norma: 'Vyhláška č. 246/2001 Sb.',
    poznamka: 'Vyražení zkušební značky',
  },
  {
    id: 'LAN-01',
    kategorie: 'Lana a vázací prostředky',
    polozka: 'Lano nízkoprůtažné s opláštěným jádrem (30m, 60m)',
    cinnost:
      'Uživatelská hmatová a vizuální kontrola opletu a jádra po každém rozvinutí, očištění, vysušení',
    provadi: 'Uživatel (hasič-lezec)',
    interval_popis: 'Po každém použití',
    perioda_dny: 0,
    predpis_norma: 'Pokyn GŘ HZS ČR č. 62/2016',
    poznamka: 'Zápis do deníku lana (pád, zatížení)',
  },
  {
    id: 'LAN-02',
    kategorie: 'Lana a vázací prostředky',
    polozka: 'Lano nízkoprůtažné s opláštěným jádrem',
    cinnost:
      'Odborná periodická revize lana a prostředků pro práci ve výškách instruktorem lezectví / specialistou',
    provadi: 'Instruktor lezecké přípravy',
    interval_popis: '1x ročně',
    perioda_dny: 365,
    predpis_norma: 'Lhůtník CHTS pol. 10',
    poznamka: 'Evidenční list lana (životnost max 10 let)',
  },
  {
    id: 'LAN-03',
    kategorie: 'Lana a vázací prostředky',
    polozka: 'Lano záchytné a lano ventilové na vidlici',
    cinnost: 'Vizuální kontrola celistvosti vláken, karabin a vidlice, vysušení po nasazení',
    provadi: 'Uživatel (hasič)',
    interval_popis: 'Po použití a 1x ročně',
    perioda_dny: 365,
    predpis_norma: 'Lhůtník TP pol. 4, 5',
    poznamka: 'Vyřazení při naříznutí vláken',
  },
  {
    id: 'LAN-04',
    kategorie: 'Lana a vázací prostředky',
    polozka: 'Popruh upínací (kurtna 50 kN) s napínákem',
    cinnost: 'Vizuální kontrola ráčny, stavu pásu a čitelnosti identifikačního štítku',
    provadi: 'Uživatel (hasič)',
    interval_popis: 'Po použití a 1x ročně',
    perioda_dny: 365,
    predpis_norma: 'ČSN EN 12195-2',
    poznamka: 'Vyřadit při poškození švů',
  },
  {
    id: 'OOP-01',
    kategorie: 'Ochranné obleky a OOPP',
    polozka: 'Oděv ochranný protichemický typ 3B',
    cinnost:
      'Vizuální kontrola celistvosti materiálu, rukavic, holínek a neporušenosti hermetického zipu',
    provadi: 'Technik CHS / uživatel',
    interval_popis: 'Po použití a 1x za 6 měsíců',
    perioda_dny: 180,
    predpis_norma: 'Lhůtník CHTS pol. 7',
    poznamka: 'Zkouška těsnosti dle výrobce',
  },
  {
    id: 'OOP-02',
    kategorie: 'Ochranné obleky a OOPP',
    polozka: 'Rukavice proti tepelným rizikům do 600 °C',
    cinnost: 'Vizuální kontrola neporušenosti švů a absence propálených míst',
    provadi: 'Uživatel (hasič)',
    interval_popis: 'Před a po použití',
    perioda_dny: 0,
    predpis_norma: 'ČSN EN 407',
    poznamka: 'Při poškození ihned vyměnit',
  },
  {
    id: 'NAR-01',
    kategorie: 'Ruční a bourací nářadí',
    polozka: 'Nástroj vyprošťovací ruční (VRVN 1 / Halligan)',
    cinnost: 'Očista, konzervace břitů, kontrola svarů a absence deformací čelistí',
    provadi: 'Uživatel (hasič)',
    interval_popis: 'Po použití a 1x ročně',
    perioda_dny: 365,
    predpis_norma: 'Lhůtník TP pol. 41',
    poznamka: 'Zápis do evidenční karty TS',
  },
  {
    id: 'NAR-02',
    kategorie: 'Ruční a bourací nářadí',
    polozka: 'Skříňka s elektrotechnickými nástroji (do 1000 V)',
    cinnost:
      'Vizuální kontrola neporušenosti dielektrické izolace rukojetí a periodická elektro revize nářadí',
    provadi: 'Revizní technik elektro',
    interval_popis: '1x za 2 roky',
    perioda_dny: 730,
    predpis_norma: 'Lhůtník TP pol. 32, ČSN EN 60900',
    poznamka: 'Zkouška napěťové průraznosti',
  },
  {
    id: 'NAR-03',
    kategorie: 'Ruční a bourací nářadí',
    polozka: 'Sada nářadí bouracího (sekery, palice, páčidla)',
    cinnost: 'Očištění, naostření ostří, kontrola upevnění topůrek a klínů proti uvolnění',
    provadi: 'Uživatel (hasič)',
    interval_popis: 'Po použití a 1x ročně',
    perioda_dny: 365,
    predpis_norma: 'Lhůtník TP pol. 39',
    poznamka: 'Pravidelná údržba na zbrojnici',
  },
  {
    id: 'NAR-04',
    kategorie: 'Ruční a bourací nářadí',
    polozka: 'Hák trhací s násadou ze slitiny lehkých kovů (5m)',
    cinnost: 'Kontrola pevnosti hrotu a zajištění spojů násady',
    provadi: 'Uživatel (hasič)',
    interval_popis: 'Po použití a 1x ročně',
    perioda_dny: 365,
    predpis_norma: 'ČSN 38 9552',
    poznamka: 'Bezpečnost při strhávání konstrukcí',
  },
];

const CATEGORY_META_BY_NAME: Record<
  string,
  { id: string; defaultCheckIntervalDays: number; defaultMaintenanceNotes: string }
> = {
  'Dýchací technika (IDP)': {
    id: 'cat-scba',
    defaultCheckIntervalDays: 30,
    defaultMaintenanceNotes:
      'Řád chemické služby (Pokyn GŘ HZS ČR č. 6/2017), ČSN EN 137 / ČSN EN 136, Lhůtník CHTS. Měsíční kontrola tlaku (min. 270 bar), pololetní zkušební stolice, roční výměna vzduchu a 5leté revize lahví i automatik.',
  },
  'Motorové pily a agregáty': {
    id: 'cat-chainsaw',
    defaultCheckIntervalDays: 30,
    defaultMaintenanceNotes:
      'Pokyn GŘ HZS ČR č. 11/2014, Řád strojní služby. Kontrola před a očištění po každém použití, pravidelný chod motoru 1x za 14–30 dní, pololetní prohlídka instruktorem MP a kontrola ochranných pomůcek.',
  },
  'Hasičské žebříky': {
    id: 'cat-ladders',
    defaultCheckIntervalDays: 365,
    defaultMaintenanceNotes:
      'Pokyn GŘ HZS ČR č. 62/2016 (Řád TS), ČSN EN 1147. Vizuální kontrola před vstupem, očištění po použití, roční technická prohlídka technikem TS a zatěžovací zkouška 1x za 2 roky.',
  },
  'Čerpací technika a stříkačky': {
    id: 'cat-pumps',
    defaultCheckIntervalDays: 30,
    defaultMaintenanceNotes:
      'Řád strojní služby, ČSN 33 1600 ed. 2, Lhůtník TP. Po použití vždy propláchnout a odvodnit, 1x za 30 dní zkušební chod motoru, 1x ročně servisní prohlídka a elektrorevize u 230 V kalových čerpadel.',
  },
  'Zdravotnické vybavení a AED': {
    id: 'cat-medical',
    defaultCheckIntervalDays: 7,
    defaultMaintenanceNotes:
      'Pokyn GŘ HZS ČR č. 62/2016, Lhůtník CHTS pol. 13, zákon č. 375/2022 Sb. Týdenní kontrola LED indikátoru AED, měsíční kontrola sady, čtvrtletní kontrola lékárny, BTK 1x za 1–2 roky a okamžité doplnění po použití.',
  },
  'Elektrocentrály a osvětlení': {
    id: 'cat-electrical',
    defaultCheckIntervalDays: 30,
    defaultMaintenanceNotes:
      'Řád strojní služby, ČSN 33 1600 ed. 2, Lhůtník CHTS. Měsíční zkušební běh elektrocentrály, ventilátoru a kontrola aku světlometů/svítilen, roční revize elektro revizním technikem.',
  },
  'Hadice a armatury': {
    id: 'cat-hoses',
    defaultCheckIntervalDays: 365,
    defaultMaintenanceNotes:
      'ČSN 80 8711, Pokyn 62/2016, Lhůtník TP. Po každém použití vyprat, vysušit a zkontrolovat těsnění spojek; 1x ročně tlakové a podtlakové zkoušky technikem technické služby.',
  },
  'Hasicí přístroje': {
    id: 'cat-extinguishers',
    defaultCheckIntervalDays: 30,
    defaultMaintenanceNotes:
      'Vyhláška č. 246/2001 Sb., Lhůtník CHTS pol. 12. Měsíční kontrola manometru a plomby, roční kontrola provozuschopnosti oprávněnou osobou (revizák HP) a 5letá tlaková zkouška nádoby.',
  },
  'Lana a vázací prostředky': {
    id: 'cat-ropes',
    defaultCheckIntervalDays: 365,
    defaultMaintenanceNotes:
      'Pokyn GŘ HZS ČR č. 62/2016, Lhůtník CHTS pol. 10, ČSN EN 12195-2. Hmatová a vizuální kontrola po každém použití se zápisem do deníku lana a roční odborná revize instruktorem lezecké přípravy.',
  },
  'Ochranné obleky a OOPP': {
    id: 'cat-ppe',
    defaultCheckIntervalDays: 180,
    defaultMaintenanceNotes:
      'Lhůtník CHTS pol. 7, ČSN EN 407. Kontrola celistvosti, švů a hermetických zipů před/po použití a 1x za 6 měsíců technikem CHS.',
  },
  'Ruční a bourací nářadí': {
    id: 'cat-tools',
    defaultCheckIntervalDays: 365,
    defaultMaintenanceNotes:
      'Lhůtník TP pol. 32, 39, 41, ČSN EN 60900, ČSN 38 9552. Očista a konzervace po použití a 1x ročně; u dielektrického nářadí do 1000 V elektrorevize 1x za 2 roky revizním technikem elektro.',
  },
};

function inferTaskKind(rule: JsdhoRawRule): 'check' | 'maintenance' {
  const text = `${rule.cinnost} ${rule.poznamka}`.toLowerCase();
  if (
    text.includes('údržba') ||
    text.includes('očištění') ||
    text.includes('očista') ||
    text.includes('mytí') ||
    text.includes('dezinfekce') ||
    text.includes('výměna') ||
    text.includes('tlaková zkouška') ||
    text.includes('zkouška průhybu') ||
    text.includes('proplach') ||
    text.includes('revize') ||
    text.includes('btk') ||
    text.includes('servisní prohlídka') ||
    text.includes('technická prohlídka')
  ) {
    return 'maintenance';
  }
  return 'check';
}

function inferAfterEachUsage(rule: JsdhoRawRule): boolean {
  const combined = `${rule.interval_popis} ${rule.cinnost}`.toLowerCase();
  return (
    combined.includes('po každém použití') ||
    combined.includes('před a po použití') ||
    combined.includes('po použití') ||
    combined.includes('po jakémkoliv použití')
  );
}

function ruleToTask(rule: JsdhoRawRule): PeriodicalCheckTask {
  const intervalDays = rule.perioda_dny;
  const afterEachUsage = inferAfterEachUsage(rule);
  const instructionParts = [
    rule.polozka,
    rule.predpis_norma ? `Předpis: ${rule.predpis_norma}` : '',
    rule.poznamka ? rule.poznamka : '',
  ].filter(Boolean);

  let intervalLabel = rule.interval_popis;
  if (intervalDays === 0) {
    if (rule.interval_popis.toLowerCase().includes('před a po')) {
      intervalLabel = 'Před použitím';
    } else if (!afterEachUsage) {
      intervalLabel = 'Před použitím';
    }
  }

  return {
    id: `jsdho-${rule.id.toLowerCase()}`,
    title: `${rule.id}: ${rule.cinnost}`,
    intervalDays,
    kind: inferTaskKind(rule),
    afterEachUsage,
    performedByRole: rule.provadi,
    intervalLabel,
    instructions: instructionParts.join(' · '),
  };
}

export function buildCategoriesFromJsdhoRules(rulesInput: JsdhoRawRule[]): EquipmentCategory[] {
  const grouped = new Map<string, JsdhoRawRule[]>();
  for (const rule of rulesInput) {
    const catName = rule.kategorie.trim();
    if (!catName) continue;
    const list = grouped.get(catName) ?? [];
    list.push(rule);
    grouped.set(catName, list);
  }

  const categories: EquipmentCategory[] = [];
  for (const [name, rules] of grouped.entries()) {
    const meta = CATEGORY_META_BY_NAME[name];
    const tasks = rules.map(ruleToTask);
    const positiveIntervals = tasks
      .map((t) => t.intervalDays)
      .filter((d) => d > 0)
      .sort((a, b) => a - b);

    categories.push({
      id:
        meta?.id ??
        `cat-${name
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')}`,
      name,
      defaultCheckIntervalDays: meta?.defaultCheckIntervalDays ?? positiveIntervals[0] ?? 30,
      defaultTasks: tasks,
      defaultMaintenanceNotes: meta?.defaultMaintenanceNotes ?? '',
    });
  }

  return categories;
}

export function buildDefaultCategoriesFromJsdho(): EquipmentCategory[] {
  return buildCategoriesFromJsdhoRules(JSDHO_PREDEFINED_RULES);
}
