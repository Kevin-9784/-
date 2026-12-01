/**
 * Country reference table.
 * Values are GAMEPLAY APPROXIMATIONS: population (millions, rounded), wealth index
 * (relative GDP-per-capita tier, 0.2..1.6), aviation market openness (0..1) and bloc membership.
 * They are not verified statistics and should be treated as estimates.
 */
export type RegionId =
  | 'NA' | 'CA' | 'SA' | 'EU' | 'ME' | 'AF' | 'SAS' | 'EAS' | 'SEA' | 'OC' | 'CIS';

export interface Country {
  code: string; name: string; region: RegionId; pop: number; wealth: number; open: number;
  /** Aviation bloc - members enjoy mutual traffic rights (e.g. the European single aviation market). */
  bloc?: 'EU';
  currency?: string;
}

export const REGIONS: Record<RegionId, { name: string; continent: string }> = {
  NA: { name: 'North America', continent: 'North America' },
  CA: { name: 'Central America & Caribbean', continent: 'North America' },
  SA: { name: 'South America', continent: 'South America' },
  EU: { name: 'Europe', continent: 'Europe' },
  ME: { name: 'Middle East', continent: 'Asia' },
  AF: { name: 'Africa', continent: 'Africa' },
  SAS: { name: 'South Asia', continent: 'Asia' },
  EAS: { name: 'East Asia', continent: 'Asia' },
  SEA: { name: 'Southeast Asia', continent: 'Asia' },
  OC: { name: 'Oceania', continent: 'Oceania' },
  CIS: { name: 'Russia & Central Asia', continent: 'Europe/Asia' },
};

// code|name|region|pop|wealth|openness|bloc
const RAW = `US|United States|NA|335|1.5|0.8
CA|Canada|NA|40|1.3|0.75
MX|Mexico|CA|128|0.55|0.6
GT|Guatemala|CA|18|0.35|0.5
CR|Costa Rica|CA|5|0.55|0.6
PA|Panama|CA|4.4|0.65|0.75
CU|Cuba|CA|11|0.35|0.3
DO|Dominican Republic|CA|11|0.5|0.6
JM|Jamaica|CA|2.8|0.45|0.6
BS|Bahamas|CA|0.4|0.9|0.6
PR|Puerto Rico|NA|3.2|0.9|0.8
TT|Trinidad and Tobago|CA|1.4|0.6|0.5
SV|El Salvador|CA|6.3|0.35|0.5
HN|Honduras|CA|10|0.3|0.5
NI|Nicaragua|CA|7|0.25|0.4
AW|Aruba|CA|0.1|0.8|0.6
BB|Barbados|CA|0.3|0.7|0.6
BR|Brazil|SA|216|0.5|0.55
AR|Argentina|SA|46|0.55|0.5
CL|Chile|SA|19.6|0.65|0.75
CO|Colombia|SA|52|0.45|0.6
PE|Peru|SA|34|0.42|0.6
EC|Ecuador|SA|18|0.4|0.55
VE|Venezuela|SA|28|0.3|0.3
BO|Bolivia|SA|12|0.32|0.45
UY|Uruguay|SA|3.4|0.7|0.6
PY|Paraguay|SA|6.8|0.4|0.5
GB|United Kingdom|EU|68|1.25|0.75
IE|Ireland|EU|5.2|1.5|0.85|EU
FR|France|EU|68|1.2|0.75|EU
DE|Germany|EU|84|1.3|0.75|EU
NL|Netherlands|EU|17.9|1.35|0.8|EU
BE|Belgium|EU|11.7|1.25|0.8|EU
LU|Luxembourg|EU|0.66|1.6|0.85|EU
CH|Switzerland|EU|8.8|1.55|0.8|EU
AT|Austria|EU|9.1|1.3|0.8|EU
ES|Spain|EU|48|1.05|0.8|EU
PT|Portugal|EU|10.4|0.9|0.8|EU
IT|Italy|EU|59|1.1|0.75|EU
GR|Greece|EU|10.4|0.85|0.75|EU
CY|Cyprus|EU|1.3|0.95|0.8|EU
MT|Malta|EU|0.53|1.0|0.8|EU
DK|Denmark|EU|5.9|1.35|0.85|EU
SE|Sweden|EU|10.5|1.3|0.85|EU
NO|Norway|EU|5.5|1.5|0.8|EU
FI|Finland|EU|5.6|1.2|0.85|EU
IS|Iceland|EU|0.39|1.4|0.85|EU
PL|Poland|EU|37|0.85|0.8|EU
CZ|Czechia|EU|10.9|0.95|0.8|EU
SK|Slovakia|EU|5.4|0.85|0.8|EU
HU|Hungary|EU|9.6|0.8|0.8|EU
RO|Romania|EU|19|0.75|0.8|EU
BG|Bulgaria|EU|6.4|0.65|0.8|EU
HR|Croatia|EU|3.9|0.8|0.8|EU
SI|Slovenia|EU|2.1|0.95|0.8|EU
RS|Serbia|EU|6.6|0.55|0.65
BA|Bosnia and Herzegovina|EU|3.2|0.45|0.6
AL|Albania|EU|2.8|0.45|0.65
MK|North Macedonia|EU|1.8|0.45|0.65
ME|Montenegro|EU|0.62|0.55|0.65
EE|Estonia|EU|1.37|0.95|0.85|EU
LV|Latvia|EU|1.88|0.85|0.85|EU
LT|Lithuania|EU|2.8|0.9|0.85|EU
UA|Ukraine|EU|37|0.35|0.4
BY|Belarus|CIS|9.2|0.45|0.3
MD|Moldova|EU|2.5|0.4|0.55
TR|Turkey|ME|85|0.7|0.65
RU|Russia|CIS|144|0.6|0.35
KZ|Kazakhstan|CIS|19.8|0.6|0.5
UZ|Uzbekistan|CIS|36|0.3|0.45
GE|Georgia|CIS|3.7|0.5|0.7
AM|Armenia|CIS|2.8|0.5|0.6
AZ|Azerbaijan|CIS|10.1|0.5|0.5
KG|Kyrgyzstan|CIS|7|0.25|0.5
TJ|Tajikistan|CIS|10|0.2|0.4
TM|Turkmenistan|CIS|6.5|0.35|0.25
MN|Mongolia|EAS|3.4|0.4|0.5
AE|United Arab Emirates|ME|9.9|1.35|0.9
QA|Qatar|ME|2.7|1.5|0.85
SA|Saudi Arabia|ME|36|1.0|0.6
KW|Kuwait|ME|4.3|1.2|0.6
BH|Bahrain|ME|1.5|1.1|0.7
OM|Oman|ME|4.6|0.9|0.65
JO|Jordan|ME|11.3|0.45|0.65
LB|Lebanon|ME|5.4|0.4|0.55
IL|Israel|ME|9.8|1.2|0.65
IR|Iran|ME|89|0.45|0.25
IQ|Iraq|ME|45|0.4|0.35
SY|Syria|ME|23|0.2|0.15
YE|Yemen|ME|34|0.15|0.15
EG|Egypt|AF|112|0.4|0.55
MA|Morocco|AF|37|0.42|0.7
DZ|Algeria|AF|45|0.42|0.4
TN|Tunisia|AF|12|0.42|0.6
LY|Libya|AF|6.9|0.45|0.25
NG|Nigeria|AF|223|0.3|0.45
GH|Ghana|AF|34|0.35|0.55
SN|Senegal|AF|18|0.3|0.55
CI|Cote d'Ivoire|AF|29|0.35|0.55
KE|Kenya|AF|55|0.32|0.6
ET|Ethiopia|AF|126|0.25|0.55
TZ|Tanzania|AF|67|0.28|0.5
UG|Uganda|AF|48|0.25|0.5
RW|Rwanda|AF|14|0.25|0.65
ZA|South Africa|AF|60|0.55|0.6
NA|Namibia|AF|2.6|0.5|0.55
BW|Botswana|AF|2.6|0.55|0.55
ZM|Zambia|AF|20|0.28|0.5
ZW|Zimbabwe|AF|16|0.25|0.4
MZ|Mozambique|AF|33|0.2|0.45
AO|Angola|AF|36|0.35|0.4
CM|Cameroon|AF|28|0.28|0.45
CD|DR Congo|AF|102|0.18|0.35
SD|Sudan|AF|48|0.2|0.2
MU|Mauritius|AF|1.3|0.7|0.7
SC|Seychelles|AF|0.1|0.9|0.7
MG|Madagascar|AF|30|0.18|0.45
IN|India|SAS|1430|0.35|0.55
PK|Pakistan|SAS|240|0.28|0.45
BD|Bangladesh|SAS|172|0.3|0.45
LK|Sri Lanka|SAS|22|0.38|0.55
NP|Nepal|SAS|30|0.25|0.5
MV|Maldives|SAS|0.52|0.75|0.7
AF|Afghanistan|SAS|41|0.15|0.15
CN|China|EAS|1410|0.65|0.45
HK|Hong Kong|EAS|7.5|1.3|0.75
MO|Macau|EAS|0.7|1.2|0.7
TW|Taiwan|EAS|23.5|1.1|0.65
JP|Japan|EAS|124|1.15|0.65
KR|South Korea|EAS|51.7|1.1|0.65
KP|North Korea|EAS|26|0.15|0.05
SG|Singapore|SEA|5.9|1.55|0.9
MY|Malaysia|SEA|34|0.7|0.7
TH|Thailand|SEA|71|0.55|0.7
VN|Vietnam|SEA|99|0.42|0.6
ID|Indonesia|SEA|277|0.45|0.55
PH|Philippines|SEA|117|0.38|0.6
KH|Cambodia|SEA|17|0.28|0.6
LA|Laos|SEA|7.6|0.28|0.5
MM|Myanmar|SEA|54|0.22|0.35
BN|Brunei|SEA|0.45|1.1|0.65
AU|Australia|OC|26.6|1.35|0.75
NZ|New Zealand|OC|5.2|1.2|0.8
FJ|Fiji|OC|0.93|0.5|0.65
PG|Papua New Guinea|OC|10|0.25|0.45
PF|French Polynesia|OC|0.28|0.8|0.6
NC|New Caledonia|OC|0.27|0.85|0.6
GU|Guam|OC|0.17|0.9|0.75
GL|Greenland|EU|0.06|1.0|0.6`;

export const COUNTRIES: Record<string, Country> = {};
for (const line of RAW.split('\n')) {
  const [code, name, region, pop, wealth, open, bloc] = line.split('|');
  COUNTRIES[code] = {
    code, name, region: region as RegionId, pop: +pop, wealth: +wealth, open: +open,
    bloc: bloc === 'EU' ? 'EU' : undefined,
  };
}

export function countryName(code: string): string {
  return COUNTRIES[code]?.name ?? code;
}
export function regionOf(code: string): RegionId {
  return COUNTRIES[code]?.region ?? 'EU';
}
