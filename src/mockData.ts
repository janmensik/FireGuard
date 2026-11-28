import { addDays, subDays } from 'date-fns';
import { buildDefaultCategoriesFromJsdho } from './data/jsdhoDefaults.ts';
import type {
  Equipment,
  EquipmentCategory,
  GlobalEquipmentModel,
  MaintenanceLog,
  PeriodicalCheckTask,
} from './types.ts';

export function createInitialCategories(): EquipmentCategory[] {
  return buildDefaultCategoriesFromJsdho();
}

function cloneCategoryTasks(
  categories: EquipmentCategory[],
  categoryId: string,
  prefix: string,
  onlyIds?: string[]
): PeriodicalCheckTask[] {
  const category = categories.find((c) => c.id === categoryId);
  if (!category) return [];
  const filtered = onlyIds
    ? category.defaultTasks.filter((t) => onlyIds.includes(t.id))
    : category.defaultTasks;
  return filtered.map((task, idx) => ({
    ...task,
    id: `${prefix}-${idx + 1}`,
  }));
}

export function createInitialModels(): GlobalEquipmentModel[] {
  const now = new Date();
  const created = subDays(now, 180).toISOString();
  const categories = createInitialCategories();

  return [
    {
      id: 'mod-drager-pss4000',
      categoryId: 'cat-scba',
      name: 'Dräger PSS 4000',
      manufacturer: 'Dräger',
      checkIntervalDays: 30,
      needsAdminReview: false,
      maintenanceNotes:
        'Kompozitní láhev 6,8 l / 300 bar + maska FPS 7000. Řád chemické služby (Pokyn GŘ HZS ČR č. 6/2017), Lhůtník CHTS.',
      periodicalChecks: cloneCategoryTasks(categories, 'cat-scba', 'm-drg'),
      createdAt: created,
      updatedAt: created,
    },
    {
      id: 'mod-stihl-ms462',
      categoryId: 'cat-chainsaw',
      name: 'Stihl MS 462',
      manufacturer: 'Stihl',
      checkIntervalDays: 30,
      needsAdminReview: false,
      maintenanceNotes:
        'Motorová řetězová pila pro těžké zásahy (lišta 45 cm). Pokyn GŘ HZS ČR č. 11/2014.',
      periodicalChecks: cloneCategoryTasks(categories, 'cat-chainsaw', 'm-ms462', [
        'jsdho-pil-01',
        'jsdho-pil-02',
        'jsdho-pil-03',
        'jsdho-pil-04',
        'jsdho-pil-08',
      ]),
      createdAt: created,
      updatedAt: created,
    },
    {
      id: 'mod-husq-550xp',
      categoryId: 'cat-chainsaw',
      name: 'Husqvarna 550 XP Mark II',
      manufacturer: 'Husqvarna',
      checkIntervalDays: 30,
      needsAdminReview: false,
      maintenanceNotes:
        'Univerzální zásahová řetězová pila (lišta 38 cm). Pokyn GŘ HZS ČR č. 11/2014.',
      periodicalChecks: cloneCategoryTasks(categories, 'cat-chainsaw', 'm-h550', [
        'jsdho-pil-01',
        'jsdho-pil-02',
        'jsdho-pil-03',
        'jsdho-pil-04',
        'jsdho-pil-08',
      ]),
      createdAt: created,
      updatedAt: created,
    },
    {
      id: 'mod-stihl-ts420',
      categoryId: 'cat-chainsaw',
      name: 'Stihl TS 420 (rozbrušovací pila)',
      manufacturer: 'Stihl',
      checkIntervalDays: 180,
      needsAdminReview: false,
      maintenanceNotes:
        'Kotoučová rozbrušovací pila (kotouč 350 mm). Kontrola kotouče a řemene dle Pokynu 11/2014.',
      periodicalChecks: cloneCategoryTasks(categories, 'cat-chainsaw', 'm-ts420', [
        'jsdho-pil-05',
        'jsdho-pil-06',
        'jsdho-pil-07',
        'jsdho-pil-08',
      ]),
      createdAt: created,
      updatedAt: created,
    },
    {
      id: 'mod-ladder-4d',
      categoryId: 'cat-ladders',
      name: 'Nastavovací žebřík 4-dílný Al (ČSN EN 1147)',
      manufacturer: 'Alve / Günzburger',
      checkIntervalDays: 365,
      needsAdminReview: false,
      maintenanceNotes:
        'ČSN EN 1147, Pokyn GŘ HZS ČR č. 62/2016 (Řád TS). Roční prohlídka technikem TS a zatěžovací zkouška 1x za 2 roky.',
      periodicalChecks: cloneCategoryTasks(categories, 'cat-ladders', 'm-zeb'),
      createdAt: created,
      updatedAt: created,
    },
    {
      id: 'mod-pump-floating',
      categoryId: 'cat-pumps',
      name: 'Čerpadlo plovoucí PH-Poseidon (min. 1000 l/min)',
      manufacturer: 'Pavliš a Hartmann',
      checkIntervalDays: 30,
      needsAdminReview: false,
      maintenanceNotes:
        'Řád strojní služby. Měsíční zkušební start, po použití propláchnout čistou vodou a odvodnit.',
      periodicalChecks: cloneCategoryTasks(categories, 'cat-pumps', 'm-plov', [
        'jsdho-cer-01',
        'jsdho-cer-02',
        'jsdho-cer-03',
        'jsdho-cer-04',
      ]),
      createdAt: created,
      updatedAt: created,
    },
    {
      id: 'mod-pump-submersible',
      categoryId: 'cat-pumps',
      name: 'Čerpadlo ponorné kalové 230 V (Mast TP 4-1)',
      manufacturer: 'MAST Pumpen',
      checkIntervalDays: 365,
      needsAdminReview: false,
      maintenanceNotes:
        'ČSN EN 60335, ČSN 33 1600 ed. 2. Kontrola kabelu IP44 před použitím, proplach po použití a roční elektrorevize.',
      periodicalChecks: cloneCategoryTasks(categories, 'cat-pumps', 'm-kal', [
        'jsdho-cer-05',
        'jsdho-cer-06',
        'jsdho-cer-07',
      ]),
      createdAt: created,
      updatedAt: created,
    },
    {
      id: 'mod-zoll-aed-plus',
      categoryId: 'cat-medical',
      name: 'Zoll AED Plus',
      manufacturer: 'ZOLL Medical',
      checkIntervalDays: 7,
      needsAdminReview: false,
      maintenanceNotes:
        'Týdenní kontrola LED indikátoru, měsíční kontrola sady a expirace, BTK 1x za 1–2 roky (zákon č. 375/2022 Sb.).',
      periodicalChecks: cloneCategoryTasks(categories, 'cat-medical', 'm-aed', [
        'jsdho-med-01',
        'jsdho-med-02',
        'jsdho-med-03',
        'jsdho-med-04',
        'jsdho-med-05',
      ]),
      createdAt: created,
      updatedAt: created,
    },
    {
      id: 'mod-med-backpack',
      categoryId: 'cat-medical',
      name: 'Zdravotnický batoh kat. 1 + páteřová deska',
      manufacturer: 'Spencer / Ego Zlín',
      checkIntervalDays: 90,
      needsAdminReview: false,
      maintenanceNotes:
        'Pokyn GŘ HZS ČR č. 62/2016, Lhůtník CHTS pol. 13. Doplnění po každém použití a čtvrtletní kontrola expirace.',
      periodicalChecks: cloneCategoryTasks(categories, 'cat-medical', 'm-bat', [
        'jsdho-med-06',
        'jsdho-med-07',
        'jsdho-med-08',
      ]),
      createdAt: created,
      updatedAt: created,
    },
    {
      id: 'mod-gen-honda',
      categoryId: 'cat-electrical',
      name: 'Elektrocentrála 230 V (Medved / Honda 3+ kVA)',
      manufacturer: 'Medved / Honda',
      checkIntervalDays: 30,
      needsAdminReview: false,
      maintenanceNotes:
        'Řád strojní služby, ČSN 33 1600 ed. 2. Měsíční zkušební běh v zátěži a roční elektrorevize.',
      periodicalChecks: cloneCategoryTasks(categories, 'cat-electrical', 'm-gen', [
        'jsdho-ele-01',
        'jsdho-ele-02',
        'jsdho-ele-03',
      ]),
      createdAt: created,
      updatedAt: created,
    },
    {
      id: 'mod-fan-ppv',
      categoryId: 'cat-electrical',
      name: 'Přetlakový ventilátor (min. 12 000 m³/h)',
      manufacturer: 'Papin / Rosenbauer',
      checkIntervalDays: 30,
      needsAdminReview: false,
      maintenanceNotes:
        'Kontrola koše a oběžného kola před a po použití, měsíční zkušební chod motoru.',
      periodicalChecks: cloneCategoryTasks(categories, 'cat-electrical', 'm-fan', [
        'jsdho-ele-04',
        'jsdho-ele-05',
      ]),
      createdAt: created,
      updatedAt: created,
    },
    {
      id: 'mod-hose-set',
      categoryId: 'cat-hoses',
      name: 'Hadice požární izolované B75 / C52 / D25',
      manufacturer: 'Technolen / Pavliš a Hartmann',
      checkIntervalDays: 365,
      needsAdminReview: false,
      maintenanceNotes:
        'ČSN 80 8711, Pokyn 62/2016, Lhůtník TP pol. 10. Po použití vyprat a usušit, 1x ročně tlaková zkouška.',
      periodicalChecks: cloneCategoryTasks(categories, 'cat-hoses', 'm-had', [
        'jsdho-had-04',
        'jsdho-had-05',
      ]),
      createdAt: created,
      updatedAt: created,
    },
    {
      id: 'mod-extinguisher-pg6',
      categoryId: 'cat-extinguishers',
      name: 'Hasicí přístroj práškový 34A/183B (PG6)',
      manufacturer: 'Tepostop / Červinka',
      checkIntervalDays: 30,
      needsAdminReview: false,
      maintenanceNotes:
        'Vyhláška č. 246/2001 Sb., Lhůtník CHTS pol. 12. Měsíční kontrola manometru a plomby, roční revize HP a 5letá tlaková zkouška.',
      periodicalChecks: cloneCategoryTasks(categories, 'cat-extinguishers', 'm-has'),
      createdAt: created,
      updatedAt: created,
    },
    {
      id: 'mod-rope-static',
      categoryId: 'cat-ropes',
      name: 'Lano nízkoprůtažné s opláštěným jádrem (30m / 60m)',
      manufacturer: 'Tendon / Lanex',
      checkIntervalDays: 365,
      needsAdminReview: false,
      maintenanceNotes:
        'Pokyn GŘ HZS ČR č. 62/2016, Lhůtník CHTS pol. 10. Kontrola po každém rozvinutí a roční revize instruktorem lezecké přípravy.',
      periodicalChecks: cloneCategoryTasks(categories, 'cat-ropes', 'm-lan', [
        'jsdho-lan-01',
        'jsdho-lan-02',
      ]),
      createdAt: created,
      updatedAt: created,
    },
    {
      id: 'mod-ppe-3b',
      categoryId: 'cat-ppe',
      name: 'Oděv ochranný protichemický typ 3B',
      manufacturer: 'DuPont / Dräger',
      checkIntervalDays: 180,
      needsAdminReview: false,
      maintenanceNotes:
        'Lhůtník CHTS pol. 7. Vizuální kontrola celistvosti, rukavic, holínek a hermetického zipu po použití a 1x za 6 měsíců.',
      periodicalChecks: cloneCategoryTasks(categories, 'cat-ppe', 'm-oop', ['jsdho-oop-01']),
      createdAt: created,
      updatedAt: created,
    },
    {
      id: 'mod-halligan-vrvn',
      categoryId: 'cat-tools',
      name: 'Nástroj vyprošťovací ruční VRVN 1 / Halligan',
      manufacturer: 'Paratech / Hooligan',
      checkIntervalDays: 365,
      needsAdminReview: false,
      maintenanceNotes:
        'Lhůtník TP pol. 41. Očista, konzervace břitů a kontrola svarů po použití a 1x ročně.',
      periodicalChecks: cloneCategoryTasks(categories, 'cat-tools', 'm-nar', ['jsdho-nar-01']),
      createdAt: created,
      updatedAt: created,
    },
  ];
}

export function createInitialEquipment(): Equipment[] {
  const now = new Date();
  return [
    {
      id: 'A1B2C3',
      name: 'Dräger PSS 4000 #12',
      categoryId: 'cat-scba',
      modelId: 'mod-drager-pss4000',
      lastCheckDate: subDays(now, 5).toISOString(),
      nextCheckDate: addDays(now, 25).toISOString(),
      maintenanceFrequency: 30,
      location: 'Skříňka č. 4 · Garáž',
      status: 'Good',
      notes: 'Tlaková láhev 300 bar plná, maska dezinfikována.',
      createdAt: subDays(now, 140).toISOString(),
    },
    {
      id: 'Z4B8L1',
      name: 'Nastavovací žebřík 4-dílný #1',
      categoryId: 'cat-ladders',
      modelId: 'mod-ladder-4d',
      lastCheckDate: subDays(now, 380).toISOString(),
      nextCheckDate: subDays(now, 15).toISOString(),
      maintenanceFrequency: 365,
      location: 'CAS 30R · Střešní nástavba',
      status: 'Overdue',
      notes: 'Nutná roční technická prohlídka technikem TS a zápis do evidenčního listu.',
      createdAt: subDays(now, 420).toISOString(),
    },
    {
      id: 'M4N5O6',
      name: 'Čerpadlo plovoucí PH-Poseidon #1',
      categoryId: 'cat-pumps',
      modelId: 'mod-pump-floating',
      lastCheckDate: subDays(now, 28).toISOString(),
      nextCheckDate: addDays(now, 2).toISOString(),
      maintenanceFrequency: 30,
      location: 'CAS 30R · Pravá zadní skříň',
      status: 'Needs Check',
      notes: 'Měsíční zkušební protočení a nastartování motoru.',
      createdAt: subDays(now, 365).toISOString(),
    },
    {
      id: 'E7G3K2',
      name: 'Elektrocentrála 230 V #1',
      categoryId: 'cat-electrical',
      modelId: 'mod-gen-honda',
      lastCheckDate: subDays(now, 8).toISOString(),
      nextCheckDate: addDays(now, 22).toISOString(),
      maintenanceFrequency: 30,
      location: 'CAS 30R · Levá zadní skříň',
      status: 'Good',
      notes: 'Zkušební běh v zátěži a kontrola proudového chrániče v pořádku.',
      createdAt: subDays(now, 260).toISOString(),
    },
    {
      id: 'D3F9H1',
      name: 'Defibrilátor Zoll AED Plus',
      categoryId: 'cat-medical',
      modelId: 'mod-zoll-aed-plus',
      lastCheckDate: subDays(now, 5).toISOString(),
      nextCheckDate: addDays(now, 2).toISOString(),
      maintenanceFrequency: 7,
      location: 'CAS 30R · Kabina velitele',
      status: 'Needs Check',
      notes: 'Týdenní kontrola stavového indikátoru a expirace elektrod.',
      createdAt: subDays(now, 290).toISOString(),
    },
    {
      id: 'R6T2W8',
      name: 'Stihl MS 462 #1',
      categoryId: 'cat-chainsaw',
      modelId: 'mod-stihl-ms462',
      lastCheckDate: subDays(now, 3).toISOString(),
      nextCheckDate: addDays(now, 27).toISOString(),
      maintenanceFrequency: 30,
      location: 'CAS 30R · Pravý střední prostor',
      status: 'Needs Repair',
      notes: 'Tupý řetěz po posledním zásahu u popadaných stromů — nutná výměna.',
      createdAt: subDays(now, 310).toISOString(),
    },
  ];
}

export function createInitialLogs(): MaintenanceLog[] {
  const now = new Date();
  return [
    {
      id: 'log-106',
      equipmentId: 'R6T2W8',
      checkDate: subDays(now, 3).toISOString(),
      performedBy: 'Jan Menšík',
      notes:
        'Po zásahu zjištěn poškozený zub řetězu. Objednán náhradní řetěz, pila vyžaduje servis před dalším použitím.',
      statusAfter: 'Needs Repair',
      completedTasks: [
        'PIL-02: Očištění pily a žeber válce, pročištění drážky lišty a mazacího otvoru, naostření řetězu, vyprání vzduchového filtru',
        'PIL-03: Pravidelné nastartování a funkční zkouška motoru v chodu (kontrola mazání řetězu, volnoběhu, reakce brzdy)',
      ],
    },
    {
      id: 'log-105',
      equipmentId: 'A1B2C3',
      checkDate: subDays(now, 5).toISOString(),
      performedBy: 'Jan Menšík',
      notes: 'Zkouška těsnosti v normě, tlak 295 bar, plicní automatika bez závad.',
      statusAfter: 'Good',
      completedTasks: [
        'IDP-03: Pohotovostní kontrola: tlak v láhvi nesmí klesnout pod 90 % jmenovitého tlaku (min. 270 bar u 300bar láhve)',
      ],
    },
    {
      id: 'log-104',
      equipmentId: 'E7G3K2',
      checkDate: subDays(now, 8).toISOString(),
      performedBy: 'Petr Novotný',
      notes: 'Zkušební běh pod zátěží 15 min, napětí 231 V, izolační stav v pořádku.',
      statusAfter: 'Good',
      completedTasks: [
        'ELE-02: Zkušební běh v zátěži (zahřátí, kontrola výstupního napětí, test měřiče izolačního stavu / chrániče)',
      ],
    },
    {
      id: 'log-102',
      equipmentId: 'D3F9H1',
      checkDate: subDays(now, 5).toISOString(),
      performedBy: 'Petr Novotný',
      notes: 'Zelený indikátor připravenosti bliká OK, elektrody platné do 09/2027.',
      statusAfter: 'Good',
      completedTasks: [
        'MED-01: Vizuální kontrola indikátoru provozuschopnosti (zelená blikající LED kontrolka / symbol OK)',
        'MED-02: Kontrola neporušenosti vakuového obalu elektrod, expirace gelu elektrod, přítomnosti holítka, nůžek, rukavic',
      ],
    },
    {
      id: 'log-101',
      equipmentId: 'Z4B8L1',
      checkDate: subDays(now, 380).toISOString(),
      performedBy: 'Jan Menšík',
      notes: 'Roční prohlídka technikem TS a zápis do evidenčního listu bez závad.',
      statusAfter: 'Good',
      completedTasks: [
        'ZEB-03: Odborná technická prohlídka: detailní kontrola spojů příčlí, lan, kladek a blokovacích prvků',
      ],
    },
  ];
}
