/** Fictional names used for AI airlines, alliances and staff. Any resemblance to real companies is unintended. */
export interface AiAirlineTemplate {
  name: string; iata: string; icao: string; hub: string; country: string;
  personality: AiPersonality; primary: string; secondary: string; slogan: string;
}
export type AiPersonality =
  | 'lowcost' | 'premium' | 'regional' | 'aggressive' | 'conservative' | 'cargo' | 'leisure' | 'national';

export const AI_AIRLINE_TEMPLATES: AiAirlineTemplate[] = [
  { name: 'Atlantica Airways', iata: 'AQ', icao: 'ATQ', hub: 'JFK', country: 'US', personality: 'national', primary: '#1d4ed8', secondary: '#f8fafc', slogan: 'Across the Atlantic and beyond' },
  { name: 'Prairie Jet', iata: 'PJ', icao: 'PRJ', hub: 'DFW', country: 'US', personality: 'lowcost', primary: '#f97316', secondary: '#111827', slogan: 'Fly more, pay less' },
  { name: 'Pacific Crest', iata: 'PZ', icao: 'PCZ', hub: 'SFO', country: 'US', personality: 'premium', primary: '#0f766e', secondary: '#e2e8f0', slogan: 'Elevated travel' },
  { name: 'Northern Maple Air', iata: 'NM', icao: 'NMA', hub: 'YYZ', country: 'CA', personality: 'national', primary: '#b91c1c', secondary: '#ffffff', slogan: 'Coast to coast' },
  { name: 'EuroSwift', iata: 'ES', icao: 'ESW', hub: 'BER', country: 'DE', personality: 'lowcost', primary: '#facc15', secondary: '#1e293b', slogan: 'Europe for everyone' },
  { name: 'Lumiere Aviation', iata: 'LU', icao: 'LMV', hub: 'CDG', country: 'FR', personality: 'premium', primary: '#312e81', secondary: '#fcd34d', slogan: "L'art du voyage" },
  { name: 'Albion Skies', iata: 'AB', icao: 'ALB', hub: 'LHR', country: 'GB', personality: 'national', primary: '#1e3a8a', secondary: '#dc2626', slogan: 'Proudly connecting the world' },
  { name: 'Iberia Sol Charter', iata: 'IS', icao: 'ISC', hub: 'PMI', country: 'ES', personality: 'leisure', primary: '#fb923c', secondary: '#0ea5e9', slogan: 'Your holiday starts here' },
  { name: 'Nordwind Regional', iata: 'NW', icao: 'NWR', hub: 'OSL', country: 'NO', personality: 'regional', primary: '#0284c7', secondary: '#f1f5f9', slogan: 'Closer to home' },
  { name: 'Falcon Gulf Airways', iata: 'FG', icao: 'FGA', hub: 'DXB', country: 'AE', personality: 'aggressive', primary: '#a16207', secondary: '#f8fafc', slogan: 'The world through our hub' },
  { name: 'Silk Route Air', iata: 'SR', icao: 'SRA', hub: 'IST', country: 'TR', personality: 'aggressive', primary: '#be123c', secondary: '#fef3c7', slogan: 'Where continents meet' },
  { name: 'Lotus Orient', iata: 'LO', icao: 'LOR', hub: 'SIN', country: 'SG', personality: 'premium', primary: '#7e22ce', secondary: '#fde68a', slogan: 'Grace in every journey' },
  { name: 'Jade Dragon Airlines', iata: 'JD', icao: 'JDR', hub: 'PVG', country: 'CN', personality: 'national', primary: '#15803d', secondary: '#fef9c3', slogan: 'Connecting a continent' },
  { name: 'Sakura Wings', iata: 'SW', icao: 'SKW', hub: 'HND', country: 'JP', personality: 'conservative', primary: '#db2777', secondary: '#ffffff', slogan: 'Precision in the sky' },
  { name: 'Hanbit Air', iata: 'HB', icao: 'HBT', hub: 'ICN', country: 'KR', personality: 'national', primary: '#0369a1', secondary: '#e0f2fe', slogan: 'Bright skies ahead' },
  { name: 'Bharat Skyways', iata: 'BS', icao: 'BSK', hub: 'DEL', country: 'IN', personality: 'lowcost', primary: '#ea580c', secondary: '#166534', slogan: 'A billion journeys' },
  { name: 'Southern Cross Airlines', iata: 'SC', icao: 'SCX', hub: 'SYD', country: 'AU', personality: 'national', primary: '#991b1b', secondary: '#fef2f2', slogan: 'Spirit of the south' },
  { name: 'Andes Condor', iata: 'AC', icao: 'ACD', hub: 'BOG', country: 'CO', personality: 'regional', primary: '#16a34a', secondary: '#fde047', slogan: 'Above the mountains' },
  { name: 'Carioca Linhas Aereas', iata: 'CL', icao: 'CLA', hub: 'GRU', country: 'BR', personality: 'lowcost', primary: '#22c55e', secondary: '#1e40af', slogan: 'Voe com alegria' },
  { name: 'Savanna Air', iata: 'SV', icao: 'SVN', hub: 'ADD', country: 'ET', personality: 'aggressive', primary: '#65a30d', secondary: '#fef08a', slogan: "Africa's gateway" },
  { name: 'Kalahari Express', iata: 'KE', icao: 'KXP', hub: 'JNB', country: 'ZA', personality: 'regional', primary: '#c2410c', secondary: '#fafaf9', slogan: 'Southern hospitality' },
  { name: 'Global Freight Lines', iata: 'GF', icao: 'GFL', hub: 'MEM', country: 'US', personality: 'cargo', primary: '#4b5563', secondary: '#f59e0b', slogan: 'Delivered, worldwide' },
  { name: 'Orient Cargo Express', iata: 'OC', icao: 'OCX', hub: 'HKG', country: 'HK', personality: 'cargo', primary: '#0f172a', secondary: '#38bdf8', slogan: 'Asia moves with us' },
  { name: 'Aztec Air', iata: 'AZ', icao: 'AZT', hub: 'MEX', country: 'MX', personality: 'leisure', primary: '#0e7490', secondary: '#fbbf24', slogan: 'Sol y cielo' },
];

export const ALLIANCE_TEMPLATES = [
  { id: 'aurora', name: 'Aurora Alliance', color: '#38bdf8', minReputation: 55, minFleet: 10, annualFeeM: 2.0 },
  { id: 'meridian', name: 'Meridian Group', color: '#f472b6', minReputation: 50, minFleet: 8, annualFeeM: 1.5 },
  { id: 'polaris', name: 'Polaris Network', color: '#a3e635', minReputation: 45, minFleet: 5, annualFeeM: 1.0 },
];

export const FIRST_NAMES = ['Alex', 'Maria', 'James', 'Yuki', 'Priya', 'Lars', 'Sofia', 'Omar', 'Chen', 'Amara', 'Lucas', 'Elena', 'Kwame', 'Ingrid', 'Rafael', 'Mei', 'Daniel', 'Aisha', 'Tomas', 'Hana', 'Victor', 'Leila', 'Noah', 'Camille', 'Ravi', 'Freya', 'Mateo', 'Zara', 'Hiro', 'Nadia'];
export const LAST_NAMES = ['Walker', 'Fischer', 'Tanaka', 'Sharma', 'Lindqvist', 'Rossi', 'Haddad', 'Wang', 'Okafor', 'Silva', 'Petrova', 'Mensah', 'Berg', 'Moreau', 'Kim', 'Novak', 'Costa', 'Ibrahim', 'Jensen', 'Garcia', 'Nakamura', 'Clarke', 'Kowalski', 'Reyes', 'Dubois', 'Singh', 'Larsen', 'Ortega', 'Sato', 'Mahmoud'];

/** Civil aircraft registration prefixes (nationality marks). */
export const REG_PREFIX: Record<string, string> = {
  US: 'N', CA: 'C-', MX: 'XA-', BR: 'PR-', AR: 'LV-', CL: 'CC-', CO: 'HK-', PE: 'OB-', GB: 'G-', IE: 'EI-', FR: 'F-',
  DE: 'D-', NL: 'PH-', BE: 'OO-', CH: 'HB-', AT: 'OE-', ES: 'EC-', PT: 'CS-', IT: 'I-', GR: 'SX-', DK: 'OY-', SE: 'SE-',
  NO: 'LN-', FI: 'OH-', IS: 'TF-', PL: 'SP-', CZ: 'OK-', HU: 'HA-', RO: 'YR-', TR: 'TC-', RU: 'RA-', AE: 'A6-', QA: 'A7-',
  SA: 'HZ-', IL: '4X-', EG: 'SU-', MA: 'CN-', ZA: 'ZS-', KE: '5Y-', ET: 'ET-', NG: '5N-', IN: 'VT-', PK: 'AP-', CN: 'B-',
  HK: 'B-H', TW: 'B-', JP: 'JA', KR: 'HL', SG: '9V-', MY: '9M-', TH: 'HS-', VN: 'VN-', ID: 'PK-', PH: 'RP-C', AU: 'VH-', NZ: 'ZK-',
};
