/**
 * Aircraft type database.
 * Specifications are APPROXIMATE public-domain style figures rounded for gameplay
 * (typical seating, approximate range at typical payload, approximate block fuel burn, market prices).
 * They are not verified manufacturer data. Fictional game aircraft are clearly labelled.
 */
export type AircraftCategory =
  | 'turboprop' | 'regional' | 'narrowbody' | 'widebody' | 'jumbo' | 'freighter' | 'bizjet' | 'supersonic';
export type AircraftStatus =
  | 'in_service' | 'announced' | 'development' | 'concept' | 'discontinued' | 'fictional';

export interface AircraftType {
  id: string;
  manufacturer: string;
  model: string;
  /** Pilot type-rating family. */
  family: string;
  category: AircraftCategory;
  status: AircraftStatus;
  /** First year the type can be delivered (for development/concept types). */
  entryYear: number;
  /** Last year new aircraft can be ordered (production end). Undefined = still in production. */
  productionEnd?: number;
  seatsTypical: number;
  /** Max certified seats (all-economy high density). 0 for pure freighters. */
  seatsMax: number;
  /** Lower-deck (belly) cargo for passenger types, tonnes. */
  bellyCargoT: number;
  /** Main deck payload for freighters, tonnes. */
  freighterPayloadT: number;
  rangeKm: number;
  cruiseKmh: number;
  /** Average fuel burn in cruise, kg per hour (approx.). */
  fuelBurnKgH: number;
  fuelCapacityKg: number;
  mtowT: number;
  mlwT: number;
  oewT: number;
  engines: number;
  engineType: 'turboprop' | 'turbofan' | 'hydrogen-electric';
  engineModel: string;
  /** Takeoff field length at MTOW, ISA sea level (m). */
  takeoffM: number;
  landingM: number;
  /** Market price for a new aircraft, million USD (approx., after typical discounts). */
  priceM: number;
  /** Monthly lease rate for a new aircraft, thousand USD. */
  leaseK: number;
  /** Direct maintenance cost per block hour (USD) for a new aircraft. */
  maintPerHour: number;
  /** Base technical dispatch reliability (0..1). */
  reliability: number;
  /** Months from order to delivery when the production line is not congested. */
  deliveryMonths: number;
  /** ICAO aerodrome reference code letter (wingspan class). */
  code: 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
  /** Noise standard: 3 = Chapter 3, 4 = Chapter 4, 14 = Chapter 14 (quietest). */
  noise: 3 | 4 | 14;
  cabinCrewPer: number;
  /** Countries/blocs in which the type is certified. Undefined = worldwide. */
  certifiedIn?: string[];
  notes?: string;
  /** Research required before ordering (fictional/future tech). */
  requiresTech?: string;
}

// id|manufacturer|model|family|category|status|entry|prodEnd|seatsTyp|seatsMax|belly|freight|range|cruise|burn|fuelCap|mtow|mlw|oew|engines|engType|engModel|toM|ldgM|price|lease|maint|rel|deliv|code|noise
const RAW = `C208|Cessna|208B Grand Caravan EX|C208|turboprop|in_service|2013||12|14|0.3|0|1700|340|190|1500|3.99|3.9|2.4|1|turboprop|PT6A-140|700|500|2.7|25|180|0.992|8|B|14
DHC6|De Havilland Canada|DHC-6 Twin Otter 400|DHC6|turboprop|in_service|2010||19|19|0.2|0|1480|337|300|1450|5.67|5.58|3.4|2|turboprop|PT6A-34|370|320|7.5|60|260|0.99|12|B|14
AT46|ATR|ATR 42-600|ATR|turboprop|in_service|2012||48|50|0.6|0|1300|535|600|4500|18.6|18.3|11.6|2|turboprop|PW127M|1165|1126|18|130|340|0.989|18|C|14
AT76|ATR|ATR 72-600|ATR|turboprop|in_service|2011||70|78|1.0|0|1400|510|750|5000|23|22.35|13.5|2|turboprop|PW127M|1367|915|25|180|400|0.99|18|C|14
AT7F|ATR|ATR 72-600F|ATR|freighter|in_service|2021||0|0|0|8.6|1500|510|760|5000|23|22.35|12.9|2|turboprop|PW127M|1400|950|26|190|540|0.99|20|C|14
DH8D|De Havilland Canada|Dash 8-400|DHC8|turboprop|discontinued|2000|2023|78|90|1.2|0|2000|667|1050|5300|29.6|28|17.1|2|turboprop|PW150A|1425|1290|30|190|640|0.987|0|C|4
E175|Embraer|E175|EJET|regional|in_service|2005||76|88|1.5|0|3700|829|1650|9400|38.8|34|21.9|2|turbofan|CF34-8E|2244|1260|30|210|680|0.993|20|C|4
E190|Embraer|E190|EJET|regional|discontinued|2005|2020|100|114|2.0|0|4500|829|2100|13000|51.8|44|28|2|turbofan|CF34-10E|2050|1300|28|190|760|0.991|0|C|4
E290|Embraer|E190-E2|E2|regional|in_service|2018||104|114|2.5|0|5300|833|1850|13500|56.4|49|33|2|turbofan|PW1900G|1650|1300|37|250|700|0.992|24|C|14
E295|Embraer|E195-E2|E2|regional|in_service|2019||132|146|3.0|0|4800|833|2000|13600|61.5|54|35.7|2|turbofan|PW1900G|1970|1450|42|290|740|0.992|24|C|14
CRJ9|Bombardier|CRJ900|CRJ|regional|discontinued|2003|2020|76|90|1.4|0|2950|830|1600|8800|38.3|34|21.4|2|turbofan|CF34-8C5|1950|1600|12|110|720|0.988|0|C|4
C909|COMAC|C909 (ARJ21-700)|C909|regional|in_service|2016||90|95|1.5|0|2200|828|1750|10000|43.5|40.5|25|2|turbofan|CF34-10A|1700|1550|30|200|820|0.982|24|C|4|CN
BCS1|Airbus|A220-100|A220|narrowbody|in_service|2016||116|135|2.5|0|6390|829|1900|21500|63.1|52.6|35.2|2|turbofan|PW1500G|1463|1350|34|240|720|0.99|30|C|14
BCS3|Airbus|A220-300|A220|narrowbody|in_service|2016||140|160|3.5|0|6297|829|2100|21500|70.9|61|37.1|2|turbofan|PW1500G|1890|1494|39|275|760|0.99|30|C|14
A19N|Airbus|A319neo|A320|narrowbody|in_service|2019||140|160|3.0|0|6850|828|2200|23860|75.5|63.9|43|2|turbofan|CFM LEAP-1A / PW1100G|2000|1500|45|300|800|0.994|36|C|14
A20N|Airbus|A320neo|A320|narrowbody|in_service|2016||165|194|3.5|0|6300|828|2350|23860|79|67.4|44.5|2|turbofan|CFM LEAP-1A / PW1100G|1950|1500|52|360|830|0.994|48|C|14
A21N|Airbus|A321neo|A320|narrowbody|in_service|2017||200|244|4.0|0|7400|828|2650|32940|97|79.2|50.5|2|turbofan|CFM LEAP-1A / PW1100G|2300|1600|60|420|880|0.993|60|C|14
A21X|Airbus|A321XLR|A320|narrowbody|in_service|2024||190|220|3.0|0|8700|828|2700|39000|101|79.2|51.5|2|turbofan|CFM LEAP-1A / PW1100G|2400|1650|67|460|900|0.992|60|C|14
A320|Airbus|A320ceo|A320|narrowbody|discontinued|1988|2021|165|186|3.5|0|5700|828|2600|24210|78|66|42.6|2|turbofan|CFM56-5B / V2500|2100|1500|30|200|900|0.993|0|C|4
B738|Boeing|737-800|B737|narrowbody|discontinued|1998|2020|168|189|4.0|0|5400|842|2500|20900|79|66.4|41.4|2|turbofan|CFM56-7B|2300|1630|28|190|880|0.993|0|C|4
B38M|Boeing|737 MAX 8|B737|narrowbody|in_service|2017||172|210|4.0|0|6500|839|2250|20730|82.2|69.3|45.1|2|turbofan|CFM LEAP-1B|2500|1650|52|350|820|0.991|48|C|14
B3XM|Boeing|737 MAX 10|B737|narrowbody|development|2027||204|230|4.5|0|5740|839|2450|20730|89.8|74.8|50.8|2|turbofan|CFM LEAP-1B|2700|1750|58|400|860|0.99|48|C|14
C919|COMAC|C919|C919|narrowbody|in_service|2023||158|192|3.5|0|4075|834|2400|19560|72.5|66.6|42|2|turbofan|CFM LEAP-1C|2200|1600|55|330|880|0.985|36|C|14|CN
B752|Boeing|757-200|B757|narrowbody|discontinued|1983|2004|200|239|6.0|0|7200|850|3200|33000|115.7|89.8|58|2|turbofan|RB211-535 / PW2000|2100|1550|10|110|1250|0.988|0|D|4
B763|Boeing|767-300ER|B767|widebody|discontinued|1988|2014|218|290|12|0|11000|851|4800|73400|186.9|145.1|90|2|turbofan|CF6-80C2 / PW4000|2650|1600|25|240|1700|0.987|0|D|4
A333|Airbus|A330-300|A330|widebody|discontinued|1994|2022|290|440|18|0|11750|871|5700|97530|242|187|129|2|turbofan|Trent 700 / CF6-80E|2770|1750|60|420|1850|0.99|0|E|4
A339|Airbus|A330-900|A330|widebody|in_service|2018||287|460|18|0|13300|871|5400|111272|251|191|135|2|turbofan|Trent 7000|2770|1800|120|850|1700|0.988|48|E|14
A359|Airbus|A350-900|A350|widebody|in_service|2015||315|440|20|0|15000|903|5800|141000|283|207|142|2|turbofan|Trent XWB-84|2600|1900|145|1050|1750|0.993|60|E|14
A35K|Airbus|A350-1000|A350|widebody|in_service|2018||369|480|24|0|16100|903|6700|159000|319|236|155|2|turbofan|Trent XWB-97|2750|2000|165|1200|1900|0.992|60|E|14
B788|Boeing|787-8|B787|widebody|in_service|2011||248|359|16|0|13530|903|4900|101000|228|172|119.9|2|turbofan|GEnx-1B / Trent 1000|2600|1700|120|850|1550|0.99|48|E|14
B789|Boeing|787-9|B787|widebody|in_service|2014||296|406|20|0|14010|903|5400|101500|254|192.8|128.8|2|turbofan|GEnx-1B / Trent 1000|2800|1800|140|1000|1650|0.99|48|E|14
B78X|Boeing|787-10|B787|widebody|in_service|2018||336|440|22|0|11910|903|5900|101500|254|201.8|135.5|2|turbofan|GEnx-1B / Trent 1000|2900|1900|155|1100|1750|0.99|48|E|14
B77L|Boeing|777-200LR|B777|widebody|discontinued|2006|2020|317|440|22|0|15840|892|7500|145000|347.5|223|145|2|turbofan|GE90-110B|3200|1850|60|450|2300|0.991|0|E|4
B77W|Boeing|777-300ER|B777|widebody|discontinued|2004|2023|396|550|28|0|13650|892|7800|145000|351.5|251.3|167.8|2|turbofan|GE90-115B|3050|2000|90|650|2400|0.992|0|E|4
B779|Boeing|777-9|B777|jumbo|development|2027||426|515|30|0|13500|905|8000|158000|351.5|255|181|2|turbofan|GE9X|3100|2100|210|1500|2300|0.988|60|F|14
B744|Boeing|747-400|B747|jumbo|discontinued|1989|2009|416|524|25|0|13450|913|10500|174000|396.9|285.8|178.8|4|turbofan|CF6-80C2 / PW4056 / RB211|3300|2100|8|90|3600|0.983|0|E|4
B748|Boeing|747-8 Intercontinental|B747|jumbo|discontinued|2012|2017|467|605|30|0|14310|914|10000|194000|447.7|312|220|4|turbofan|GEnx-2B|3100|2250|120|850|3400|0.986|0|F|4
A388|Airbus|A380-800|A380|jumbo|discontinued|2007|2021|555|853|30|0|14800|903|12000|253983|575|394|285|4|turbofan|Trent 900 / GP7200|3000|2100|110|900|4200|0.985|0|F|4
B38F|Boeing|737-800BCF (converted)|B737|freighter|in_service|2018||0|0|0|23.9|3750|842|2550|20900|79|66.4|39|2|turbofan|CFM56-7B|2300|1630|24|180|900|0.99|10|C|4
B75F|Boeing|757-200PCF (converted)|B757|freighter|in_service|2001||0|0|0|39|5000|850|3300|33000|115.7|95.3|52|2|turbofan|RB211-535|2200|1600|16|150|1300|0.987|10|D|4
B76F|Boeing|767-300F|B767|freighter|in_service|1995|2027|0|0|0|52.4|6025|851|5000|73400|186.9|147.9|86|2|turbofan|CF6-80C2|2700|1700|110|800|1750|0.989|36|D|4
A332F|Airbus|A330-200F|A330|freighter|discontinued|2010|2020|0|0|0|70|7400|871|5600|97530|233|182|109|2|turbofan|Trent 700|2800|1800|55|400|1850|0.989|0|E|4
B77F|Boeing|777F|B777|freighter|in_service|2009|2028|0|0|0|102|9070|896|7600|145000|347.8|260.8|144|2|turbofan|GE90-110B|3050|2100|185|1300|2400|0.991|36|E|4
B748F|Boeing|747-8F|B747|freighter|discontinued|2011|2023|0|0|0|137.7|8130|908|10200|226000|447.7|346|197|4|turbofan|GEnx-2B|3100|2250|150|1050|3400|0.986|0|F|4
A35F|Airbus|A350F|A350|freighter|development|2027||0|0|0|111|8700|903|7000|141000|319|256|146|2|turbofan|Trent XWB-97|2800|2000|200|1400|2000|0.99|48|E|14
B778F|Boeing|777-8F|B777|freighter|development|2028||0|0|0|112|8170|905|7900|158000|365|270|160|2|turbofan|GE9X|3100|2150|215|1500|2300|0.988|60|E|14
E35L|Embraer|Phenom 300E|PHENOM|bizjet|in_service|2018||8|10|0.1|0|3650|830|450|2400|8.15|7.65|5.4|2|turbofan|PW535E1|970|900|10.5|90|420|0.993|12|B|14
CL35|Bombardier|Challenger 350|CL350|bizjet|in_service|2014||10|10|0.2|0|5900|850|700|6600|18.4|15.4|11|2|turbofan|HTF7350|1470|740|27|210|620|0.993|12|B|14
GLF6|Gulfstream|G650ER|G650|bizjet|in_service|2014||16|19|0.5|0|13890|904|1500|20400|47.6|38.4|25.1|2|turbofan|BR725|1920|980|68|520|1100|0.994|18|C|14
GL7T|Bombardier|Global 7500|GLOBAL|bizjet|in_service|2018||17|19|0.5|0|14260|904|1600|26000|52.2|42|28|2|turbofan|GE Passport|1768|724|78|600|1200|0.994|18|C|14
A20J|Airbus|ACJ320neo (VIP)|A320|bizjet|in_service|2019||25|32|1.5|0|11100|828|2400|38000|79|67.4|45|2|turbofan|CFM LEAP-1A|2100|1500|115|850|1000|0.994|30|C|14
OVRT|Boom Supersonic|Overture|OVERTURE|supersonic|development|2030||64|80|0|0|7870|1800|8500|60000|190|130|90|4|turbofan|Symphony|3000|2000|200|1600|4200|0.97|60|D|4|||supersonic_ops
H70F|Meridian Aero (fictional)|M-70H Hydrogen-Electric (Fictional)|H70|turboprop|fictional|2032||70|76|0.8|0|1000|500|0|0|24|23|16|2|hydrogen-electric|Fuel-cell electric (fictional)|1400|1000|38|260|600|0.985|36|C|14|||hydrogen_ops`;

const NOTES: Record<string, string> = {
  DH8D: 'Production paused by the manufacturer; available on the used market only.',
  C909: 'Certified for operation by Chinese carriers in this game (certification modelled as country-limited).',
  C919: 'Certified for operation by Chinese carriers in this game (certification modelled as country-limited).',
  B3XM: 'Under development / awaiting certification. Entry year is a game estimate.',
  B779: 'Under development (777X). Entry year is a game estimate.',
  A35F: 'Under development. Entry year is a game estimate.',
  B778F: 'Under development. Entry year is a game estimate.',
  OVRT: 'Supersonic airliner under development; specifications are targets, not demonstrated performance. Supersonic cruise only over water - effective block speed is reduced on overland routes.',
  H70F: 'FICTIONAL GAME AIRCRAFT. A plausible hydrogen-electric regional turboprop concept for gameplay. Zero CO2 in operation; energy cost modelled per flight hour. Requires research.',
  A388: 'Production ended; available on the used market only.',
  B744: 'Production ended; available on the used market only.',
};

export const AIRCRAFT_TYPES: Record<string, AircraftType> = {};
export const AIRCRAFT_LIST: AircraftType[] = [];

for (const line of RAW.split('\n')) {
  const p = line.split('|');
  const t: AircraftType = {
    id: p[0], manufacturer: p[1], model: p[2], family: p[3], category: p[4] as AircraftCategory,
    status: p[5] as AircraftStatus, entryYear: +p[6], productionEnd: p[7] ? +p[7] : undefined,
    seatsTypical: +p[8], seatsMax: +p[9], bellyCargoT: +p[10], freighterPayloadT: +p[11],
    rangeKm: +p[12], cruiseKmh: +p[13], fuelBurnKgH: +p[14], fuelCapacityKg: +p[15],
    mtowT: +p[16], mlwT: +p[17], oewT: +p[18], engines: +p[19], engineType: p[20] as AircraftType['engineType'],
    engineModel: p[21], takeoffM: +p[22], landingM: +p[23], priceM: +p[24], leaseK: +p[25],
    maintPerHour: +p[26], reliability: +p[27], deliveryMonths: +p[28], code: p[29] as AircraftType['code'],
    noise: +p[30] as 3 | 4 | 14, cabinCrewPer: 50,
    certifiedIn: p[31] ? p[31].split(',') : undefined,
    requiresTech: p[33] || undefined,
    notes: NOTES[p[0]],
  };
  if (t.category === 'bizjet') t.cabinCrewPer = 12;
  AIRCRAFT_TYPES[t.id] = t;
  AIRCRAFT_LIST.push(t);
}

export function isFreighter(t: AircraftType): boolean {
  return t.category === 'freighter';
}

export const STATUS_LABEL: Record<AircraftStatus, string> = {
  in_service: 'In service',
  announced: 'Announced',
  development: 'Under development',
  concept: 'Concept',
  discontinued: 'Production ended',
  fictional: 'Fictional game aircraft',
};

/** Minimum turnaround in minutes by category (before research bonuses). */
export const MIN_TURNAROUND: Record<AircraftCategory, number> = {
  turboprop: 25, regional: 30, narrowbody: 40, widebody: 80, jumbo: 100, freighter: 70, bizjet: 30, supersonic: 75,
};
