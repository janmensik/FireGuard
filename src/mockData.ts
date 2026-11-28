import { addDays, subDays } from 'date-fns';
import { Equipment, MaintenanceLog } from './types';

export function createInitialEquipment(): Equipment[] {
  const now = new Date();
  return [
    {
      id: 'A1B2C3',
      name: 'Dýchací přístroj Dräger PSS 4000 #12',
      type: 'Personal',
      lastCheckDate: subDays(now, 5).toISOString(),
      nextCheckDate: addDays(now, 25).toISOString(),
      maintenanceFrequency: 30,
      location: 'Skříňka č. 4 · Garáž',
      status: 'Good',
      notes: 'Tlaková láhev 300 bar plná, maska dezinfikována.',
      createdAt: subDays(now, 140).toISOString(),
    },
    {
      id: 'X9Y8Z7',
      name: 'Vyprošťovací nástroj Halligan',
      type: 'Tool',
      lastCheckDate: subDays(now, 45).toISOString(),
      nextCheckDate: subDays(now, 15).toISOString(),
      maintenanceFrequency: 30,
      location: 'CAS 20 · Levý boční prostor',
      status: 'Overdue',
      notes: 'Zkontrolovat ostří a držák v nástavbě.',
      createdAt: subDays(now, 220).toISOString(),
    },
    {
      id: 'M4N5O6',
      name: 'Čerpadlo CAS 20 Tatra',
      type: 'Vehicle',
      lastCheckDate: subDays(now, 5).toISOString(),
      nextCheckDate: addDays(now, 2).toISOString(),
      maintenanceFrequency: 7,
      location: 'CAS 20 · Stání 1',
      status: 'Needs Check',
      notes: 'Týdenní kondiční zkouška vývěvy a manometrů.',
      createdAt: subDays(now, 365).toISOString(),
    },
    {
      id: 'K7L8P2',
      name: 'Termokamera FLIR K55',
      type: 'Tool',
      lastCheckDate: subDays(now, 12).toISOString(),
      nextCheckDate: addDays(now, 18).toISOString(),
      maintenanceFrequency: 30,
      location: 'CAS 20 · Kabina velitele',
      status: 'Good',
      notes: 'Baterie v nabíjecím doku, optika čistá.',
      createdAt: subDays(now, 180).toISOString(),
    },
    {
      id: 'D3F9H1',
      name: 'Defibrilátor AED Zoll Plus',
      type: 'Medical',
      lastCheckDate: subDays(now, 28).toISOString(),
      nextCheckDate: addDays(now, 2).toISOString(),
      maintenanceFrequency: 30,
      location: 'RZA · Zdravotnický batoh',
      status: 'Needs Check',
      notes: 'Kontrola expirace elektrod a stavu indikátoru.',
      createdAt: subDays(now, 290).toISOString(),
    },
    {
      id: 'R6T2W8',
      name: 'Motorová pila Stihl MS 462',
      type: 'Tool',
      lastCheckDate: subDays(now, 3).toISOString(),
      nextCheckDate: addDays(now, 11).toISOString(),
      maintenanceFrequency: 14,
      location: 'CAS 20 · Pravý zadní prostor',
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
      notes: 'Po zásahu zjištěn poškozený zub řetězu. Objednán náhradní řetěz, pila vyžaduje servis před dalším použitím.',
      statusAfter: 'Needs Repair',
    },
    {
      id: 'log-105',
      equipmentId: 'A1B2C3',
      checkDate: subDays(now, 5).toISOString(),
      performedBy: 'Jan Menšík',
      notes: 'Zkouška těsnosti v normě, tlak 295 bar, plicní automatika bez závad.',
      statusAfter: 'Good',
    },
    {
      id: 'log-104',
      equipmentId: 'M4N5O6',
      checkDate: subDays(now, 5).toISOString(),
      performedBy: 'Petr Novotný',
      notes: 'Zkouška sání a přetlakového ventilu proběhla úspěšně, hladina oleje v pořádku.',
      statusAfter: 'Good',
    },
    {
      id: 'log-103',
      equipmentId: 'K7L8P2',
      checkDate: subDays(now, 12).toISOString(),
      performedBy: 'Lukáš Dvořák',
      notes: 'Obě baterie nabity na 100 %, obraz ostrý, krytka displeje nepoškozená.',
      statusAfter: 'Good',
    },
    {
      id: 'log-102',
      equipmentId: 'D3F9H1',
      checkDate: subDays(now, 28).toISOString(),
      performedBy: 'Petr Novotný',
      notes: 'Zelený indikátor připravenosti svítí, elektrody platné do 09/2027.',
      statusAfter: 'Good',
    },
    {
      id: 'log-101',
      equipmentId: 'X9Y8Z7',
      checkDate: subDays(now, 45).toISOString(),
      performedBy: 'Jan Menšík',
      notes: 'Očištěno a konzervováno po výcviku.',
      statusAfter: 'Good',
    },
  ];
}
