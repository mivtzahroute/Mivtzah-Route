import { AccessDetailTag } from '../types/app';

export interface SampleAddressItem {
  label: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  contactName: string;
  phone: string;
  notes?: string;
  accessTag?: AccessDetailTag;
  gateCode?: string;
}

interface StreetCorridor {
  street: string;
  startNum: number;
  step: number;
  lat1: number;
  lng1: number;
  lat2: number;
  lng2: number;
}

// 25 real street corridors in Ashland, OR 97520 (20 addresses each = 500 total)
const ASHLAND_CORRIDORS: StreetCorridor[] = [
  { street: 'Siskiyou Blvd', startNum: 105, step: 95, lat1: 42.1938, lng1: -122.7072, lat2: 42.1774, lng2: -122.6712 },
  { street: 'E Main St', startNum: 40, step: 52, lat1: 42.1970, lng1: -122.7145, lat2: 42.1924, lng2: -122.6952 },
  { street: 'N Main St', startNum: 55, step: 64, lat1: 42.1973, lng1: -122.7155, lat2: 42.2082, lng2: -122.7302 },
  { street: 'Ashland St', startNum: 1020, step: 75, lat1: 42.1869, lng1: -122.6932, lat2: 42.1912, lng2: -122.6685 },
  { street: 'Lithia Way', startNum: 80, step: 36, lat1: 42.1982, lng1: -122.7140, lat2: 42.1950, lng2: -122.7032 },
  { street: 'B St', startNum: 110, step: 42, lat1: 42.1995, lng1: -122.7138, lat2: 42.1956, lng2: -122.6982 },
  { street: 'C St', startNum: 115, step: 38, lat1: 42.2004, lng1: -122.7128, lat2: 42.1966, lng2: -122.6988 },
  { street: 'Oak St', startNum: 120, step: 44, lat1: 42.1975, lng1: -122.7115, lat2: 42.2102, lng2: -122.7082 },
  { street: 'N Mountain Ave', startNum: 105, step: 48, lat1: 42.1924, lng1: -122.6974, lat2: 42.2076, lng2: -122.6948 },
  { street: 'S Mountain Ave', startNum: 110, step: 44, lat1: 42.1920, lng1: -122.6976, lat2: 42.1822, lng2: -122.7012 },
  { street: 'Walker Ave', startNum: 125, step: 48, lat1: 42.1862, lng1: -122.6908, lat2: 42.1778, lng2: -122.6948 },
  { street: 'Tolman Creek Rd', startNum: 210, step: 68, lat1: 42.1862, lng1: -122.6778, lat2: 42.1746, lng2: -122.6838 },
  { street: 'Wightman St', startNum: 130, step: 46, lat1: 42.1932, lng1: -122.6924, lat2: 42.1830, lng2: -122.6960 },
  { street: 'Normal Ave', startNum: 140, step: 45, lat1: 42.1956, lng1: -122.6876, lat2: 42.1852, lng2: -122.6902 },
  { street: 'Clay St', startNum: 150, step: 48, lat1: 42.1964, lng1: -122.6812, lat2: 42.1846, lng2: -122.6844 },
  { street: 'Iowa St', startNum: 210, step: 46, lat1: 42.1886, lng1: -122.7034, lat2: 42.1840, lng2: -122.6876 },
  { street: 'Indiana St', startNum: 220, step: 42, lat1: 42.1874, lng1: -122.7024, lat2: 42.1832, lng2: -122.6904 },
  { street: 'Hargadine St', startNum: 110, step: 38, lat1: 42.1950, lng1: -122.7136, lat2: 42.1912, lng2: -122.7042 },
  { street: 'Helman St', startNum: 120, step: 44, lat1: 42.1992, lng1: -122.7176, lat2: 42.2084, lng2: -122.7140 },
  { street: 'Nevada St', startNum: 130, step: 46, lat1: 42.2062, lng1: -122.7210, lat2: 42.2044, lng2: -122.7036 },
  { street: 'Hersey St', startNum: 140, step: 46, lat1: 42.2036, lng1: -122.7224, lat2: 42.2008, lng2: -122.7028 },
  { street: 'Granite St', startNum: 105, step: 40, lat1: 42.1966, lng1: -122.7186, lat2: 42.1876, lng2: -122.7236 },
  { street: 'Strawberry Ln', startNum: 115, step: 44, lat1: 42.1924, lng1: -122.7192, lat2: 42.1878, lng2: -122.7282 },
  { street: 'Terrace St', startNum: 120, step: 42, lat1: 42.1882, lng1: -122.7104, lat2: 42.1844, lng2: -122.6986 },
  { street: 'Bridge St', startNum: 105, step: 40, lat1: 42.1904, lng1: -122.7006, lat2: 42.1818, lng2: -122.7034 },
];

const FIRST_NAMES = [
  'David', 'Sarah', 'Daniel', 'Rachel', 'Michael', 'Hannah', 'Jonathan', 'Miriam',
  'Benjamin', 'Rebecca', 'Samuel', 'Leah', 'Aaron', 'Naomi', 'Joshua', 'Esther',
  'Jacob', 'Abigail', 'Noah', 'Tamar', 'Eli', 'Maya', 'Adam', 'Deborah', 'Avi',
];

const LAST_NAMES = [
  'Cohen', 'Levy', 'Goldstein', 'Rosenberg', 'Friedman', 'Shapiro', 'Katz', 'Stein',
  'Klein', 'Schwartz', 'Weiss', 'Rubin', 'Kaplan', 'Berger', 'Greenberg', 'Miller',
  'Stern', 'Silverman', 'Berman', 'Geller', 'Mendelsohn', 'Hoffman', 'Gordon', 'Adler',
  'Rosen', 'Finkelstein', 'Zuckerman', 'Marcus', 'Horowitz', 'Segal', 'Newman', 'Roth',
];

const SAMPLE_NOTES = [
  'Ring side bell if no answer at front door.',
  'Prefers Friday afternoon visits before 3pm.',
  'Friendly household — ask for family at main entrance.',
  'Corner house with cedar fence.',
  'Park along the curb near the oak tree.',
];

export const ASHLAND_SAMPLE_LIST_NAME = 'Ashland, OR Sample (500)';

export function generateAshlandSampleAddresses(): SampleAddressItem[] {
  const results: SampleAddressItem[] = [];
  const perStreet = 20; // 25 streets * 20 = 500 addresses

  for (let sIdx = 0; sIdx < ASHLAND_CORRIDORS.length; sIdx++) {
    const c = ASHLAND_CORRIDORS[sIdx];
    const dLat = c.lat2 - c.lat1;
    const dLng = c.lng2 - c.lng1;
    const len = Math.hypot(dLat, dLng) || 1;
    // Perpendicular unit vector for alternating odd/even sides of the street
    const perpLat = -dLng / len;
    const perpLng = dLat / len;

    for (let i = 0; i < perStreet; i++) {
      const globalIdx = sIdx * perStreet + i;
      const t = (i + 0.5) / perStreet;
      const side = i % 2 === 0 ? 1 : -1;
      const houseNum = c.startNum + i * c.step + (i % 2 === 0 ? 0 : 1);

      // ~22 meters off the street centerline so pins sit neatly on alternating parcels
      const offset = 0.00022 * side;
      const lat = Number((c.lat1 + dLat * t + perpLat * offset).toFixed(6));
      const lng = Number((c.lng1 + dLng * t + perpLng * offset).toFixed(6));

      const first = FIRST_NAMES[(globalIdx * 7 + sIdx) % FIRST_NAMES.length];
      const last = LAST_NAMES[(globalIdx * 11 + i * 3) % LAST_NAMES.length];
      const contactName = `${first} ${last}`;
      const label = `${last} Family (${first})`;
      const formattedAddress = `${houseNum} ${c.street}, Ashland, OR 97520`;

      const phoneSuffix = String(1000 + ((globalIdx * 37 + 143) % 8999)).padStart(4, '0');
      const phone = `541-555-${phoneSuffix}`;

      let accessTag: AccessDetailTag | undefined;
      let gateCode: string | undefined;
      if (globalIdx % 11 === 0) {
        accessTag = 'locked_gate';
        gateCode = String(1200 + ((globalIdx * 53) % 8700));
      } else if (globalIdx % 17 === 0) {
        accessTag = 'buzzer';
        gateCode = String(10 + (globalIdx % 89));
      } else if (globalIdx % 23 === 0) {
        accessTag = 'backhouse';
      }

      const notes =
        globalIdx % 5 === 0 ? SAMPLE_NOTES[globalIdx % SAMPLE_NOTES.length] : undefined;

      results.push({
        label,
        formattedAddress,
        lat,
        lng,
        contactName,
        phone,
        ...(notes ? { notes } : {}),
        ...(accessTag ? { accessTag } : {}),
        ...(gateCode ? { gateCode } : {}),
      });
    }
  }

  return results;
}
