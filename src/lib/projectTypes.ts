import { ProjectTypePreset } from '../types/app';

export const BUILTIN_PROJECT_TYPES: ProjectTypePreset[] = [
  {
    id: 'teffilin',
    name: 'Teffilin',
    description: 'Daily Teffilin outreach, pair inspections, and wrapping tracking.',
    personStatuses: [
      'Wrapped Teffilin',
      'Already Wrapped Today',
      'Owns Kosher Pair',
      'Needs Teffilin Check',
      'Come Back Later',
      'Declined',
      'Moved',
    ],
    customFields: [
      { id: 'has_own_pair', label: 'Has Own Pair', type: 'select', options: ['Yes', 'No', 'Needs Check'] },
      { id: 'pair_checked', label: 'Parshiyos / Straps Checked', type: 'boolean' },
      { id: 'preferred_time', label: 'Best Time to Visit', type: 'text' },
    ],
  },
  {
    id: 'menorah',
    name: 'Chanukah Menorah',
    description: 'Chanukah Menorah kits, candle packs, and family lighting visits.',
    personStatuses: [
      'Menorah & Candles Given',
      'Candles Only Given',
      'Left by Door',
      'Already Has Menorah',
      'Come Back Later',
      'Moved',
    ],
    customFields: [
      { id: 'kit_type', label: 'Kit Type', type: 'select', options: ['Tin Menorah + Candles', 'Glass / Oil Set', 'Electric Menorah', 'Candles Only'] },
      { id: 'kits_count', label: 'Kits Given', type: 'number' },
      { id: 'lit_together', label: 'Lit Menorah Together', type: 'boolean' },
    ],
  },
  {
    id: 'mezuzah',
    name: 'Mezuzah',
    description: 'Mezuzah affixing, doorpost counts, and kosher scroll checks.',
    personStatuses: [
      'Mezuzah Affixed',
      'Checked & Kosher',
      'Needs More Mezuzot',
      'Left by Door',
      'Come Back Later',
      'Moved',
    ],
    customFields: [
      { id: 'doorposts_affixed', label: 'Mezuzot Affixed', type: 'number' },
      { id: 'doorposts_needed', label: 'Additional Scrolls Needed', type: 'number' },
      { id: 'scroll_status', label: 'Existing Scrolls', type: 'select', options: ['Kosher', 'Sent for Check', 'Needs Replacement', 'None'] },
    ],
  },
  {
    id: 'matzah',
    name: 'Passover Shmurah Matzah',
    description: 'Passover Shmurah Matzah box delivery and Seder guide distribution.',
    personStatuses: [
      'Matzah Delivered',
      'Left by Door',
      'Come Back Later',
      'Picked Up Already',
      'Moved',
    ],
    customFields: [
      { id: 'boxes_delivered', label: 'Shmurah Boxes Delivered', type: 'number' },
      { id: 'matzah_variety', label: 'Variety', type: 'select', options: ['Hand-Baked Wheat', 'Hand-Baked Spelt', 'Machine Matzah', 'Gluten-Free Oat'] },
      { id: 'haggadah_included', label: 'Seder Guide Included', type: 'boolean' },
    ],
  },
  {
    id: 'purim',
    name: 'Purim (Mishloach Manos & Megillah)',
    description: 'Purim gift baskets, Megillah readings, and Matanos LaEvyonim stops.',
    personStatuses: [
      'Basket Given & Heard Megillah',
      'Mishloach Manos Given',
      'Left by Door',
      'Needs Megillah Reading',
      'Come Back Later',
      'Moved',
    ],
    customFields: [
      { id: 'baskets_given', label: 'Baskets Delivered', type: 'number' },
      { id: 'megillah_heard', label: 'Heard Megillah', type: 'boolean' },
      { id: 'matanos_given', label: 'Gave Tzedakah / Matanos', type: 'boolean' },
    ],
  },
  {
    id: 'sukkot',
    name: 'Sukkot (Lulav & Esrog)',
    description: 'Four Species shaking visits, Sukkah invites, and holiday joy.',
    personStatuses: [
      'Shook Lulav & Esrog',
      'Visited Sukkah',
      'Owns Set',
      'Come Back Later',
      'Moved',
    ],
    customFields: [
      { id: 'shook_lulav', label: 'Shook Lulav & Esrog', type: 'boolean' },
      { id: 'people_reached', label: 'People Reached at Stop', type: 'number' },
      { id: 'sukkah_invite', label: 'Invited to Sukkah', type: 'boolean' },
    ],
  },
  {
    id: 'rosh_hashana',
    name: 'Rosh Hashanah Package',
    description: 'Holiday packages with honey, Machzor, and Shofar blowing stops.',
    personStatuses: [
      'Package Delivered & Shofar Blown',
      'Package Delivered',
      'Left by Door',
      'Come Back Later',
      'Moved',
    ],
    customFields: [
      { id: 'packages_count', label: 'Packages Delivered', type: 'number' },
      { id: 'shofar_blown', label: 'Shofar Blown at Visit', type: 'boolean' },
      { id: 'package_items', label: 'Items Included', type: 'select', options: ['Honey + Calendar + Guide', 'Full Holiday Kit', 'Machzor Loan'] },
    ],
  },
  {
    id: 'shavuot',
    name: 'Shavuot (Dairy & 10 Commandments)',
    description: 'Cheesecake deliveries, Shavuot invites, and family Ten Commandments outreach.',
    personStatuses: [
      'Cheesecake / Kit Delivered',
      'RSVP Confirmed',
      'Left by Door',
      'Come Back Later',
      'Moved',
    ],
    customFields: [
      { id: 'cheesecakes_given', label: 'Cheesecakes / Kits Given', type: 'number' },
      { id: 'attending_reading', label: 'Attending 10 Commandments', type: 'boolean' },
    ],
  },
  {
    id: 'shabbat_candles',
    name: 'Shabbat Candles & Kits',
    description: 'Weekly Neshek candle kits, Challah, and Shabbat outreach.',
    personStatuses: [
      'Candles Delivered',
      'Left by Door',
      'Come Back Later',
      'Moved',
    ],
    customFields: [
      { id: 'candle_packs', label: 'Candle Packs', type: 'number' },
      { id: 'challah_included', label: 'Challah Included', type: 'boolean' },
    ],
  },
  {
    id: 'challah_meals',
    name: 'Challah & Shabbat Meals',
    description: 'Fresh Shabbat meal packages, Challah drops, and home hospitality deliveries.',
    personStatuses: [
      'Meal Delivered',
      'Left by Door',
      'Dietary Request Updated',
      'Come Back Later',
      'Moved',
    ],
    customFields: [
      { id: 'meals_count', label: 'Meals Delivered', type: 'number' },
      { id: 'challah_count', label: 'Challahs Included', type: 'number' },
      { id: 'dietary_note', label: 'Dietary Preference', type: 'select', options: ['Standard', 'Gluten-Free', 'Vegetarian', 'Low Sodium'] },
    ],
  },
  {
    id: 'bikur_cholim',
    name: 'Bikur Cholim & Senior Visits',
    description: 'Homebound, hospital, and senior visitation with warmth and follow-up.',
    personStatuses: [
      'Visited & Spoke',
      'Left Care Package',
      'Resting / Try Later',
      'Needs Follow-Up Visit',
      'Discharged / Moved',
    ],
    customFields: [
      { id: 'care_package', label: 'Care Package Given', type: 'boolean' },
      { id: 'visit_minutes', label: 'Visit Length (min)', type: 'number' },
      { id: 'followup_needed', label: 'Needs Follow-Up', type: 'boolean' },
    ],
  },
  {
    id: 'tzedakah_pushka',
    name: 'Tzedakah Pushka Route',
    description: 'Distribute new charity boxes and collect/empty existing pushkas.',
    personStatuses: [
      'Pushka Emptied',
      'New Pushka Given',
      'Not Full Yet',
      'Come Back Later',
      'Moved',
    ],
    customFields: [
      { id: 'pushka_emptied', label: 'Pushka Emptied', type: 'boolean' },
      { id: 'new_box_left', label: 'New Pushka Placed', type: 'boolean' },
      { id: 'amount_collected', label: 'Est. Amount ($)', type: 'number' },
    ],
  },
  {
    id: 'jewish_books',
    name: 'Jewish Books & Tanya Campaign',
    description: 'Distribute Siddurim, Chumashim, Tanyas, and Jewish home library books.',
    personStatuses: [
      'Book Delivered',
      'Requested Specific Book',
      'Left by Door',
      'Come Back Later',
      'Moved',
    ],
    customFields: [
      { id: 'book_type', label: 'Book Given', type: 'select', options: ['Tanya', 'Siddur', 'Chumash', 'Kids Book', 'Torah Guide'] },
      { id: 'books_count', label: 'Quantity Given', type: 'number' },
    ],
  },
  {
    id: 'campus_outreach',
    name: 'Campus & Student Outreach',
    description: 'Dorm drops, Shabbat dinner invites, and student check-ins.',
    personStatuses: [
      'Met Student',
      'Left Dorm Package',
      'RSVP for Shabbat',
      'Come Back Later',
      'Graduated / Moved',
    ],
    customFields: [
      { id: 'shabbat_rsvp', label: 'RSVP for Shabbat Dinner', type: 'boolean' },
      { id: 'care_pack_given', label: 'Student Pack Given', type: 'boolean' },
    ],
  },
  {
    id: 'event_invites',
    name: 'Community Event & Flyer Drop',
    description: 'Door-to-door invitations, holiday calendars, and community announcements.',
    personStatuses: [
      'Spoke & Invited',
      'Left Flyer / Calendar',
      'Interested in Attending',
      'Come Back Later',
      'Moved',
    ],
    customFields: [
      { id: 'calendar_left', label: 'Calendar / Invite Left', type: 'boolean' },
      { id: 'rsvp_count', label: 'Interested Guests', type: 'number' },
    ],
  },
  {
    id: 'general',
    name: 'General Route Project',
    description: 'Standard delivery or outreach route with flexible person status.',
    personStatuses: [
      'Completed',
      'Left by Door',
      'Come Back Later',
      'Moved',
    ],
    customFields: [
      { id: 'package_count', label: 'Items / Packages', type: 'number' },
      { id: 'recipient_note', label: 'Recipient Detail', type: 'text' },
    ],
  },
];

export function getDefaultProjectType(): ProjectTypePreset {
  return BUILTIN_PROJECT_TYPES[0];
}
