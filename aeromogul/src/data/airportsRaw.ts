/**
 * Airport reference data.
 * Columns: IATA|ICAO|Name|City|Country|Lat|Lon|UTC offset (standard time, DST ignored)|
 *          Annual passengers (millions, approx.)|Longest runway (m, approx.)|Cargo (kt/yr, approx., optional)|Flags
 * Flags: H = hot/high-altitude airport (reduced takeoff performance), Q = night curfew / strict noise rules,
 *        C = major cargo hub.
 * All numbers are rounded approximations compiled for gameplay and are NOT verified operational data.
 */
export const AIRPORTS_RAW = `ATL|KATL|Hartsfield-Jackson Atlanta Intl|Atlanta|US|33.64|-84.43|-5|104|3776|650|
DFW|KDFW|Dallas/Fort Worth Intl|Dallas|US|32.90|-97.04|-6|81|4085|800|
DEN|KDEN|Denver Intl|Denver|US|39.86|-104.67|-7|78|4877|300|H
ORD|KORD|Chicago O'Hare Intl|Chicago|US|41.98|-87.90|-6|80|3962|1900|
LAX|KLAX|Los Angeles Intl|Los Angeles|US|33.94|-118.41|-8|75|3685|2400|
JFK|KJFK|John F. Kennedy Intl|New York|US|40.64|-73.78|-5|62|4423|1400|
LAS|KLAS|Harry Reid Intl|Las Vegas|US|36.08|-115.15|-8|57|4423|120|
MCO|KMCO|Orlando Intl|Orlando|US|28.43|-81.31|-5|57|3659|200|
MIA|KMIA|Miami Intl|Miami|US|25.79|-80.29|-5|52|3962|2700|
CLT|KCLT|Charlotte Douglas Intl|Charlotte|US|35.21|-80.94|-5|53|3048|200|
SEA|KSEA|Seattle-Tacoma Intl|Seattle|US|47.45|-122.31|-8|51|3627|450|
PHX|KPHX|Phoenix Sky Harbor Intl|Phoenix|US|33.43|-112.01|-7|49|3502|250|
EWR|KEWR|Newark Liberty Intl|Newark|US|40.69|-74.17|-5|49|3353|800|
SFO|KSFO|San Francisco Intl|San Francisco|US|37.62|-122.38|-8|50|3618|550|
IAH|KIAH|George Bush Intercontinental|Houston|US|29.98|-95.34|-6|46|3658|500|
BOS|KBOS|Boston Logan Intl|Boston|US|42.36|-71.01|-5|40|3073|300|
FLL|KFLL|Fort Lauderdale-Hollywood Intl|Fort Lauderdale|US|26.07|-80.15|-5|35|2743|100|
MSP|KMSP|Minneapolis-Saint Paul Intl|Minneapolis|US|44.88|-93.22|-6|37|3355|200|
LGA|KLGA|LaGuardia|New York|US|40.78|-73.87|-5|33|2134||
DTW|KDTW|Detroit Metropolitan|Detroit|US|42.21|-83.35|-5|32|3659|200|
PHL|KPHL|Philadelphia Intl|Philadelphia|US|39.87|-75.24|-5|30|3658|500|
SLC|KSLC|Salt Lake City Intl|Salt Lake City|US|40.79|-111.98|-7|27|3658|300|
BWI|KBWI|Baltimore/Washington Intl|Baltimore|US|39.18|-76.67|-5|26|3201|250|
DCA|KDCA|Ronald Reagan Washington National|Washington|US|38.85|-77.04|-5|25|2094||Q
IAD|KIAD|Washington Dulles Intl|Washington|US|38.95|-77.46|-5|24|3505|300|
SAN|KSAN|San Diego Intl|San Diego|US|32.73|-117.19|-8|24|2865|150|Q
MDW|KMDW|Chicago Midway|Chicago|US|41.79|-87.75|-6|20|1993||
TPA|KTPA|Tampa Intl|Tampa|US|27.98|-82.53|-5|24|3353|100|
BNA|KBNA|Nashville Intl|Nashville|US|36.12|-86.68|-6|23|3363|100|
AUS|KAUS|Austin-Bergstrom Intl|Austin|US|30.19|-97.67|-6|22|3733|150|
HNL|PHNL|Daniel K. Inouye Intl|Honolulu|US|21.32|-157.92|-10|21|3753|400|
DAL|KDAL|Dallas Love Field|Dallas|US|32.85|-96.85|-6|17|2683||
PDX|KPDX|Portland Intl|Portland|US|45.59|-122.60|-8|19|3353|250|
STL|KSTL|St. Louis Lambert Intl|St. Louis|US|38.75|-90.37|-6|15|3359|100|
HOU|KHOU|William P. Hobby|Houston|US|29.65|-95.28|-6|14|2316||
RDU|KRDU|Raleigh-Durham Intl|Raleigh|US|35.88|-78.79|-5|14|3200|80|
SJC|KSJC|San Jose Mineta Intl|San Jose|US|37.36|-121.93|-8|11|3353||
MSY|KMSY|Louis Armstrong New Orleans Intl|New Orleans|US|29.99|-90.26|-6|13|3080|50|
SMF|KSMF|Sacramento Intl|Sacramento|US|38.70|-121.59|-8|13|2621||
OAK|KOAK|Oakland Intl|Oakland|US|37.72|-122.22|-8|11|3048|600|
SAT|KSAT|San Antonio Intl|San Antonio|US|29.53|-98.47|-6|10|2591|120|
SNA|KSNA|John Wayne|Santa Ana|US|33.68|-117.87|-8|11|1739||Q
MCI|KMCI|Kansas City Intl|Kansas City|US|39.30|-94.71|-6|11|3292|100|
CLE|KCLE|Cleveland Hopkins Intl|Cleveland|US|41.41|-81.85|-5|10|3034|50|
IND|KIND|Indianapolis Intl|Indianapolis|US|39.72|-86.29|-5|9|3414|1100|C
PIT|KPIT|Pittsburgh Intl|Pittsburgh|US|40.49|-80.23|-5|9.5|3505|80|
CMH|KCMH|John Glenn Columbus Intl|Columbus|US|40.00|-82.89|-5|8.5|3078||
CVG|KCVG|Cincinnati/Northern Kentucky Intl|Cincinnati|US|39.05|-84.67|-5|8.5|3658|1500|C
SDF|KSDF|Louisville Muhammad Ali Intl|Louisville|US|38.17|-85.74|-5|4|3627|3000|C
MEM|KMEM|Memphis Intl|Memphis|US|35.04|-89.98|-6|4.5|3389|4000|C
ANC|PANC|Ted Stevens Anchorage Intl|Anchorage|US|61.17|-149.99|-9|5.5|3780|3100|C
OGG|PHOG|Kahului|Maui|US|20.90|-156.43|-10|7.5|2134||
JAX|KJAX|Jacksonville Intl|Jacksonville|US|30.49|-81.69|-5|7|3048||
RSW|KRSW|Southwest Florida Intl|Fort Myers|US|26.54|-81.76|-5|10|3658||
PBI|KPBI|Palm Beach Intl|West Palm Beach|US|26.68|-80.10|-5|7.5|3048||
ABQ|KABQ|Albuquerque Intl Sunport|Albuquerque|US|35.04|-106.61|-7|5|4204||H
BUF|KBUF|Buffalo Niagara Intl|Buffalo|US|42.94|-78.73|-5|5|2654||
BDL|KBDL|Bradley Intl|Hartford|US|41.94|-72.68|-5|6.5|2873||
OMA|KOMA|Eppley Airfield|Omaha|US|41.30|-95.89|-6|5|2896||
MKE|KMKE|Milwaukee Mitchell Intl|Milwaukee|US|42.95|-87.90|-6|6|2939||
ONT|KONT|Ontario Intl|Ontario|US|34.06|-117.60|-8|6|3719|800|
BOI|KBOI|Boise|Boise|US|43.56|-116.22|-7|4.5|3048||
ELP|KELP|El Paso Intl|El Paso|US|31.81|-106.38|-7|4|3663||
TUS|KTUS|Tucson Intl|Tucson|US|32.12|-110.94|-7|4|3348||
RNO|KRNO|Reno-Tahoe Intl|Reno|US|39.50|-119.77|-8|4.5|3353||H
OKC|KOKC|Will Rogers World|Oklahoma City|US|35.39|-97.60|-6|4.5|2988||
CHS|KCHS|Charleston Intl|Charleston|US|32.90|-80.04|-5|6|2743||
SAV|KSAV|Savannah/Hilton Head Intl|Savannah|US|32.13|-81.20|-5|3.5|2896||
RIC|KRIC|Richmond Intl|Richmond|US|37.51|-77.32|-5|4.2|2743||
ORF|KORF|Norfolk Intl|Norfolk|US|36.89|-76.20|-5|4.2|2743||
BHM|KBHM|Birmingham-Shuttlesworth Intl|Birmingham|US|33.56|-86.75|-6|3|3658||
LIT|KLIT|Clinton National|Little Rock|US|34.73|-92.22|-6|2.2|2530||
DSM|KDSM|Des Moines Intl|Des Moines|US|41.53|-93.66|-6|3|2743||
GEG|KGEG|Spokane Intl|Spokane|US|47.62|-117.53|-8|4|3353||
FAI|PAFA|Fairbanks Intl|Fairbanks|US|64.82|-147.86|-9|1.1|3870||
JNU|PAJN|Juneau Intl|Juneau|US|58.35|-134.58|-9|0.8|2655||
KOA|PHKO|Ellison Onizuka Kona Intl|Kona|US|19.74|-156.05|-10|3.5|3353||
LIH|PHLI|Lihue|Lihue|US|21.98|-159.34|-10|3.3|1983||
EGE|KEGE|Eagle County Regional|Vail|US|39.64|-106.92|-7|0.5|2743||H
ASE|KASE|Aspen/Pitkin County|Aspen|US|39.22|-106.87|-7|0.7|2442||HQ
JAC|KJAC|Jackson Hole|Jackson|US|43.61|-110.74|-7|0.9|1920||H
BZN|KBZN|Bozeman Yellowstone Intl|Bozeman|US|45.78|-111.15|-7|1.2|2743||H
SJU|TJSJ|Luis Munoz Marin Intl|San Juan|PR|18.44|-66.00|-4|12|3170|200|
GUM|PGUM|Antonio B. Won Pat Intl|Guam|GU|13.48|144.80|10|3|3054||
YYZ|CYYZ|Toronto Pearson Intl|Toronto|CA|43.68|-79.63|-5|45|3389|500|
YVR|CYVR|Vancouver Intl|Vancouver|CA|49.19|-123.18|-8|26|3505|300|
YUL|CYUL|Montreal-Trudeau Intl|Montreal|CA|45.47|-73.74|-5|21|3353|200|
YYC|CYYC|Calgary Intl|Calgary|CA|51.13|-114.01|-7|18|4267|150|H
YEG|CYEG|Edmonton Intl|Edmonton|CA|53.31|-113.58|-7|8|3353|100|
YOW|CYOW|Ottawa Macdonald-Cartier Intl|Ottawa|CA|45.32|-75.67|-5|5|3200||
YWG|CYWG|Winnipeg Richardson Intl|Winnipeg|CA|49.91|-97.24|-6|4.5|3353|150|
YHZ|CYHZ|Halifax Stanfield Intl|Halifax|CA|44.88|-63.51|-4|4|3200||
YQB|CYQB|Quebec City Jean Lesage Intl|Quebec City|CA|46.79|-71.39|-5|1.8|2743||
YYJ|CYYJ|Victoria Intl|Victoria|CA|48.65|-123.43|-8|2|2134||
YXE|CYXE|Saskatoon Intl|Saskatoon|CA|52.17|-106.70|-6|1.4|2530||
YYT|CYYT|St. John's Intl|St. John's|CA|47.62|-52.75|-3.5|1.5|2591||
YLW|CYLW|Kelowna Intl|Kelowna|CA|49.96|-119.38|-8|2|2713||
YXY|CYXY|Erik Nielsen Whitehorse Intl|Whitehorse|CA|60.71|-135.07|-8|0.35|2896||
YZF|CYZF|Yellowknife|Yellowknife|CA|62.46|-114.44|-7|0.25|2286||
YFB|CYFB|Iqaluit|Iqaluit|CA|63.76|-68.56|-5|0.15|2621||
MEX|MMMX|Mexico City Intl|Mexico City|MX|19.44|-99.07|-6|48|3963|500|H
CUN|MMUN|Cancun Intl|Cancun|MX|21.04|-86.87|-5|30|3500||
GDL|MMGL|Guadalajara Intl|Guadalajara|MX|20.52|-103.31|-6|17|4000|150|H
MTY|MMMY|Monterrey Intl|Monterrey|MX|25.78|-100.11|-6|12|3000|100|
TIJ|MMTJ|Tijuana Intl|Tijuana|MX|32.54|-116.97|-8|12|2960||
SJD|MMSD|Los Cabos Intl|San Jose del Cabo|MX|23.15|-109.72|-7|7|3000||
PVR|MMPR|Puerto Vallarta Intl|Puerto Vallarta|MX|20.68|-105.25|-6|6|3100||
NLU|MMSM|Felipe Angeles Intl|Mexico City|MX|19.74|-99.02|-6|6|4500||H
MID|MMMD|Merida Intl|Merida|MX|20.94|-89.66|-6|3|3200||
OAX|MMOX|Oaxaca Intl|Oaxaca|MX|17.00|-96.73|-6|1.5|2450||H
HMO|MMHO|Hermosillo Intl|Hermosillo|MX|29.10|-111.05|-7|2.3|2300||
GUA|MGGT|La Aurora Intl|Guatemala City|GT|14.58|-90.53|-6|3|2987||H
SAL|MSLP|El Salvador Intl|San Salvador|SV|13.44|-89.06|-6|3.5|3200||
SAP|MHLM|Ramon Villeda Morales Intl|San Pedro Sula|HN|15.45|-87.92|-6|1.2|2804||
MGA|MNMG|Augusto C. Sandino Intl|Managua|NI|12.14|-86.17|-6|1.2|2442||
SJO|MROC|Juan Santamaria Intl|San Jose|CR|9.99|-84.21|-6|6|3012||
LIR|MRLB|Guanacaste Intl|Liberia|CR|10.59|-85.54|-6|1.6|2750||
PTY|MPTO|Tocumen Intl|Panama City|PA|9.07|-79.38|-5|18|3050|150|
HAV|MUHA|Jose Marti Intl|Havana|CU|22.99|-82.41|-5|4|4000||
VRA|MUVR|Juan Gualberto Gomez|Varadero|CU|23.03|-81.44|-5|1.5|3500||
PUJ|MDPC|Punta Cana Intl|Punta Cana|DO|18.57|-68.36|-4|9|3100||
SDQ|MDSD|Las Americas Intl|Santo Domingo|DO|18.43|-69.67|-4|4.5|3355||
MBJ|MKJS|Sangster Intl|Montego Bay|JM|18.50|-77.91|-5|4.5|2653||
KIN|MKJP|Norman Manley Intl|Kingston|JM|17.94|-76.79|-5|1.6|2716||
NAS|MYNN|Lynden Pindling Intl|Nassau|BS|25.04|-77.47|-5|4|3358||
POS|TTPP|Piarco Intl|Port of Spain|TT|10.60|-61.34|-4|2.5|3200||
AUA|TNCA|Queen Beatrix Intl|Oranjestad|AW|12.50|-70.02|-4|2.8|2800||
BGI|TBPB|Grantley Adams Intl|Bridgetown|BB|13.07|-59.49|-4|2.2|3353||
GRU|SBGR|Sao Paulo-Guarulhos Intl|Sao Paulo|BR|-23.43|-46.47|-3|41|3700|600|
CGH|SBSP|Sao Paulo-Congonhas|Sao Paulo|BR|-23.63|-46.66|-3|22|1940||Q
GIG|SBGL|Rio de Janeiro-Galeao Intl|Rio de Janeiro|BR|-22.81|-43.25|-3|14|4000|100|
SDU|SBRJ|Santos Dumont|Rio de Janeiro|BR|-22.91|-43.16|-3|9|1323||Q
BSB|SBBR|Brasilia Intl|Brasilia|BR|-15.87|-47.92|-3|15|3300|50|H
CNF|SBCF|Belo Horizonte-Confins Intl|Belo Horizonte|BR|-19.62|-43.97|-3|11|3600|50|
VCP|SBKP|Viracopos Intl|Campinas|BR|-23.01|-47.13|-3|11|3240|250|
REC|SBRF|Recife Guararapes Intl|Recife|BR|-8.13|-34.92|-3|9|3007||
POA|SBPA|Porto Alegre Salgado Filho|Porto Alegre|BR|-29.99|-51.17|-3|7|3200||
SSA|SBSV|Salvador Intl|Salvador|BR|-12.91|-38.33|-3|7.5|3003||
FOR|SBFZ|Fortaleza Pinto Martins Intl|Fortaleza|BR|-3.78|-38.53|-3|6.5|2755||
CWB|SBCT|Curitiba Afonso Pena Intl|Curitiba|BR|-25.53|-49.18|-3|6|2218||
FLN|SBFL|Florianopolis Intl|Florianopolis|BR|-27.67|-48.55|-3|4|2400||
BEL|SBBE|Belem Val de Cans Intl|Belem|BR|-1.38|-48.48|-3|3.5|2800||
MAO|SBEG|Manaus Eduardo Gomes Intl|Manaus|BR|-3.04|-60.05|-4|3|2700|150|
NAT|SBSG|Natal Intl|Natal|BR|-5.77|-35.37|-3|2.5|3000||
GYN|SBGO|Goiania Santa Genoveva|Goiania|BR|-16.63|-49.22|-3|3|2500||
IGU|SBFI|Foz do Iguacu Intl|Foz do Iguacu|BR|-25.60|-54.49|-3|2.4|2195||
EZE|SAEZ|Ministro Pistarini Intl|Buenos Aires|AR|-34.82|-58.54|-3|11|3300|200|
AEP|SABE|Aeroparque Jorge Newbery|Buenos Aires|AR|-34.56|-58.42|-3|14|2700||
COR|SACO|Cordoba Ingeniero Taravella|Cordoba|AR|-31.32|-64.21|-3|3|3200||
MDZ|SAME|Mendoza El Plumerillo|Mendoza|AR|-32.83|-68.79|-3|2|2835||
BRC|SAZS|San Carlos de Bariloche|Bariloche|AR|-41.15|-71.16|-3|1.8|2348||
IGR|SARI|Cataratas del Iguazu Intl|Puerto Iguazu|AR|-25.74|-54.47|-3|1.2|3300||
USH|SAWH|Ushuaia Malvinas Argentinas Intl|Ushuaia|AR|-54.84|-68.30|-3|0.9|2800||
SCL|SCEL|Santiago Arturo Merino Benitez Intl|Santiago|CL|-33.39|-70.79|-4|25|3800|350|
PMC|SCTE|El Tepual|Puerto Montt|CL|-41.44|-73.09|-4|2|2600||
ANF|SCFA|Andres Sabella|Antofagasta|CL|-23.44|-70.45|-4|2.2|2600||
PUQ|SCCI|Carlos Ibanez del Campo|Punta Arenas|CL|-53.00|-70.85|-4|1|2790||
IPC|SCIP|Mataveri Intl|Easter Island|CL|-27.16|-109.42|-6|0.15|3318||
BOG|SKBO|El Dorado Intl|Bogota|CO|4.70|-74.15|-5|36|3800|700|H
MDE|SKRG|Jose Maria Cordova Intl|Medellin|CO|6.16|-75.42|-5|11|3500|100|H
CLO|SKCL|Alfonso Bonilla Aragon Intl|Cali|CO|3.54|-76.38|-5|6|3000||
CTG|SKCG|Rafael Nunez Intl|Cartagena|CO|10.44|-75.51|-5|7|2600||
BAQ|SKBQ|Ernesto Cortissoz Intl|Barranquilla|CO|10.89|-74.78|-5|3|3000||
LIM|SPJC|Jorge Chavez Intl|Lima|PE|-12.02|-77.11|-5|24|3507|300|
CUZ|SPZO|Alejandro Velasco Astete Intl|Cusco|PE|-13.54|-71.94|-5|3.5|3400||HQ
AQP|SPQU|Rodriguez Ballon Intl|Arequipa|PE|-16.34|-71.58|-5|2|2980||H
UIO|SEQM|Mariscal Sucre Intl|Quito|EC|-0.13|-78.36|-5|5|4100|100|H
GYE|SEGU|Jose Joaquin de Olmedo Intl|Guayaquil|EC|-2.16|-79.88|-5|4|2790||
GPS|SEGS|Seymour Airport|Galapagos|EC|-0.45|-90.27|-6|0.4|2400||
CCS|SVMI|Simon Bolivar Intl|Caracas|VE|10.60|-66.99|-4|3|3500||
LPB|SLLP|El Alto Intl|La Paz|BO|-16.51|-68.19|-4|3|4000||H
VVI|SLVR|Viru Viru Intl|Santa Cruz|BO|-17.64|-63.14|-4|2.5|3500||
MVD|SUMU|Carrasco Intl|Montevideo|UY|-34.84|-56.03|-3|2|3200||
ASU|SGAS|Silvio Pettirossi Intl|Asuncion|PY|-25.24|-57.52|-4|1.2|3353||
LHR|EGLL|London Heathrow|London|GB|51.47|-0.45|0|79|3902|1500|Q
LGW|EGKK|London Gatwick|London|GB|51.15|-0.19|0|42|3316|100|
STN|EGSS|London Stansted|London|GB|51.89|0.24|0|28|3048|250|
LTN|EGGW|London Luton|London|GB|51.87|-0.37|0|16|2160||
LCY|EGLC|London City|London|GB|51.50|0.05|0|3.5|1508||Q
MAN|EGCC|Manchester|Manchester|GB|53.36|-2.27|0|28|3048|100|
BHX|EGBB|Birmingham|Birmingham|GB|52.45|-1.75|0|11.5|3052||
EDI|EGPH|Edinburgh|Edinburgh|GB|55.95|-3.37|0|14.4|2556||
GLA|EGPF|Glasgow|Glasgow|GB|55.87|-4.43|0|7.4|2665||
BRS|EGGD|Bristol|Bristol|GB|51.38|-2.72|0|8.9|2011||
NCL|EGNT|Newcastle Intl|Newcastle|GB|55.04|-1.69|0|4.8|2329||
LPL|EGGP|Liverpool John Lennon|Liverpool|GB|53.33|-2.85|0|4.2|2286||
EMA|EGNX|East Midlands|Nottingham|GB|52.83|-1.33|0|4|2893|350|
BFS|EGAA|Belfast Intl|Belfast|GB|54.66|-6.22|0|5.5|2780||
ABZ|EGPD|Aberdeen|Aberdeen|GB|57.20|-2.20|0|2.7|1953||
INV|EGPE|Inverness|Inverness|GB|57.54|-4.05|0|0.9|1887||
KOI|EGPA|Kirkwall|Kirkwall|GB|58.96|-2.90|0|0.2|1429||
JER|EGJJ|Jersey|Jersey|GB|49.21|-2.20|0|1.5|1706||
DUB|EIDW|Dublin|Dublin|IE|53.42|-6.27|0|33|3110|150|
SNN|EINN|Shannon|Shannon|IE|52.70|-8.92|0|1.9|3199||
ORK|EICK|Cork|Cork|IE|51.84|-8.49|0|3|2133||
CDG|LFPG|Paris Charles de Gaulle|Paris|FR|49.01|2.55|1|70|4215|2000|
ORY|LFPO|Paris Orly|Paris|FR|48.72|2.38|1|33|3650||Q
NCE|LFMN|Nice Cote d'Azur|Nice|FR|43.66|7.22|1|14.8|2960||
LYS|LFLL|Lyon-Saint Exupery|Lyon|FR|45.73|5.08|1|10|4000||
MRS|LFML|Marseille Provence|Marseille|FR|43.44|5.22|1|10|3500||
TLS|LFBO|Toulouse-Blagnac|Toulouse|FR|43.63|1.37|1|7.5|3500||
BOD|LFBD|Bordeaux-Merignac|Bordeaux|FR|44.83|-0.72|1|6.5|3100||
NTE|LFRS|Nantes Atlantique|Nantes|FR|47.15|-1.61|1|7|2900||
BVA|LFOB|Paris Beauvais|Beauvais|FR|49.45|2.11|1|5.5|2430||
MPL|LFMT|Montpellier Mediterranee|Montpellier|FR|43.58|3.96|1|2|2600||
BIQ|LFBZ|Biarritz Pays Basque|Biarritz|FR|43.47|-1.52|1|1.3|2250||
AJA|LFKJ|Ajaccio Napoleon Bonaparte|Ajaccio|FR|41.92|8.80|1|1.6|2408||
FRA|EDDF|Frankfurt am Main|Frankfurt|DE|50.03|8.57|1|62|4000|2000|Q
MUC|EDDM|Munich|Munich|DE|48.35|11.79|1|41|4000|300|
BER|EDDB|Berlin Brandenburg|Berlin|DE|52.37|13.50|1|25|4000||
DUS|EDDL|Dusseldorf|Dusseldorf|DE|51.29|6.77|1|20|3000||Q
HAM|EDDH|Hamburg|Hamburg|DE|53.63|9.99|1|14|3666||
CGN|EDDK|Cologne Bonn|Cologne|DE|50.87|7.14|1|11|3815|900|C
STR|EDDS|Stuttgart|Stuttgart|DE|48.69|9.22|1|9|3345||
HAJ|EDDV|Hannover|Hannover|DE|52.46|9.69|1|5|3800||
NUE|EDDN|Nuremberg|Nuremberg|DE|49.50|11.08|1|3.5|2700||
LEJ|EDDP|Leipzig/Halle|Leipzig|DE|51.42|12.24|1|2.5|3600|1400|C
BRE|EDDW|Bremen|Bremen|DE|53.05|8.79|1|2.2|2040||
AMS|EHAM|Amsterdam Schiphol|Amsterdam|NL|52.31|4.76|1|62|3800|1500|
EIN|EHEH|Eindhoven|Eindhoven|NL|51.45|5.37|1|6.8|3000||
RTM|EHRD|Rotterdam The Hague|Rotterdam|NL|51.96|4.44|1|2|2200||
BRU|EBBR|Brussels|Brussels|BE|50.90|4.48|1|26|3638|700|
CRL|EBCI|Brussels South Charleroi|Charleroi|BE|50.46|4.45|1|9.5|3200||
LGG|EBLG|Liege|Liege|BE|50.64|5.44|1|0.3|3690|1100|C
LUX|ELLX|Luxembourg Findel|Luxembourg|LU|49.63|6.21|1|5|4000|950|C
ZRH|LSZH|Zurich|Zurich|CH|47.46|8.55|1|31|3700|400|Q
GVA|LSGG|Geneva|Geneva|CH|46.24|6.11|1|17.5|3900||
BSL|LFSB|EuroAirport Basel-Mulhouse|Basel|CH|47.59|7.53|1|8.5|3900|100|
VIE|LOWW|Vienna Intl|Vienna|AT|48.11|16.57|1|30|3600|250|
SZG|LOWS|Salzburg|Salzburg|AT|47.79|13.00|1|1.8|2750||
INN|LOWI|Innsbruck|Innsbruck|AT|47.26|11.34|1|1.1|2000||
MAD|LEMD|Adolfo Suarez Madrid-Barajas|Madrid|ES|40.47|-3.56|1|60|4349|600|
BCN|LEBL|Barcelona-El Prat|Barcelona|ES|41.30|2.08|1|50|3352|180|
PMI|LEPA|Palma de Mallorca|Palma|ES|39.55|2.74|1|31|3270||
AGP|LEMG|Malaga-Costa del Sol|Malaga|ES|36.67|-4.50|1|22|3200||
ALC|LEAL|Alicante-Elche|Alicante|ES|38.28|-0.56|1|16|3000||
LPA|GCLP|Gran Canaria|Las Palmas|ES|27.93|-15.39|0|14|3100||
TFS|GCTS|Tenerife South|Tenerife|ES|28.04|-16.57|0|12|3200||
TFN|GCXO|Tenerife North|Tenerife|ES|28.48|-16.34|0|6|3400||
IBZ|LEIB|Ibiza|Ibiza|ES|38.87|1.37|1|8.5|2800||
VLC|LEVC|Valencia|Valencia|ES|39.49|-0.48|1|10|3215||
SVQ|LEZL|Seville|Seville|ES|37.42|-5.90|1|9|3360||
BIO|LEBB|Bilbao|Bilbao|ES|43.30|-2.91|1|6|2600||
ACE|GCRR|Lanzarote|Arrecife|ES|28.95|-13.61|0|8|2400||
FUE|GCFV|Fuerteventura|Puerto del Rosario|ES|28.45|-13.86|0|7|3400||
MAH|LEMH|Menorca|Mahon|ES|39.86|4.22|1|3.8|2550||
SCQ|LEST|Santiago de Compostela|Santiago de Compostela|ES|42.90|-8.42|1|3|3200||
LIS|LPPT|Lisbon Humberto Delgado|Lisbon|PT|38.77|-9.13|0|33|3805|150|Q
OPO|LPPR|Porto Francisco Sa Carneiro|Porto|PT|41.25|-8.68|0|15|3480||
FAO|LPFR|Faro|Faro|PT|37.01|-7.97|0|9.6|2490||
FNC|LPMA|Madeira Cristiano Ronaldo|Funchal|PT|32.70|-16.77|0|4.5|2781||
PDL|LPPD|Ponta Delgada Joao Paulo II|Ponta Delgada|PT|37.74|-25.70|-1|2.5|2565||
FCO|LIRF|Rome Fiumicino|Rome|IT|41.80|12.25|1|40|3900|200|
MXP|LIMC|Milan Malpensa|Milan|IT|45.63|8.72|1|26|3920|700|
LIN|LIML|Milan Linate|Milan|IT|45.45|9.28|1|10|2442||Q
BGY|LIME|Milan Bergamo|Bergamo|IT|45.67|9.70|1|16|2934|100|
VCE|LIPZ|Venice Marco Polo|Venice|IT|45.51|12.35|1|11|3300||
NAP|LIRN|Naples Intl|Naples|IT|40.88|14.29|1|12|2628||
CTA|LICC|Catania-Fontanarossa|Catania|IT|37.47|15.07|1|12|2436||
BLQ|LIPE|Bologna Guglielmo Marconi|Bologna|IT|44.53|11.29|1|10|2803||
PMO|LICJ|Palermo Falcone-Borsellino|Palermo|IT|38.18|13.10|1|8|3326||
BRI|LIBD|Bari Karol Wojtyla|Bari|IT|41.14|16.76|1|6|3000||
CAG|LIEE|Cagliari Elmas|Cagliari|IT|39.25|9.06|1|5|2803||
PSA|LIRP|Pisa Galileo Galilei|Pisa|IT|43.68|10.39|1|5|2993||
FLR|LIRQ|Florence Peretola|Florence|IT|43.81|11.20|1|3|1688||Q
TRN|LIMF|Turin|Turin|IT|45.20|7.65|1|4.5|3300||
OLB|LIEO|Olbia Costa Smeralda|Olbia|IT|40.90|9.52|1|3.2|2745||
ATH|LGAV|Athens Intl|Athens|GR|37.94|23.94|2|28|4000|90|
SKG|LGTS|Thessaloniki Makedonia|Thessaloniki|GR|40.52|22.97|2|7|3440||
HER|LGIR|Heraklion Nikos Kazantzakis|Heraklion|GR|35.34|25.18|2|9|2714||
RHO|LGRP|Rhodes Diagoras|Rhodes|GR|36.41|28.09|2|6|3305||
CFU|LGKR|Corfu Ioannis Kapodistrias|Corfu|GR|39.60|19.91|2|3.5|2375||
JTR|LGSR|Santorini|Santorini|GR|36.40|25.48|2|3|2125||
JMK|LGMK|Mykonos|Mykonos|GR|37.44|25.35|2|1.5|1902||
CHQ|LGSA|Chania|Chania|GR|35.53|24.15|2|4|3347||
KGS|LGKO|Kos Hippocrates|Kos|GR|36.79|27.09|2|3|2390||
LCA|LCLK|Larnaca Intl|Larnaca|CY|34.88|33.62|2|9|2980||
PFO|LCPH|Paphos Intl|Paphos|CY|34.72|32.49|2|3|2700||
MLA|LMML|Malta Intl|Malta|MT|35.86|14.48|1|8|3544||
CPH|EKCH|Copenhagen Kastrup|Copenhagen|DK|55.62|12.66|1|30|3600|300|
BLL|EKBI|Billund|Billund|DK|55.74|9.15|1|3.5|3100||
AAL|EKYT|Aalborg|Aalborg|DK|57.09|9.85|1|1.5|2650||
ARN|ESSA|Stockholm Arlanda|Stockholm|SE|59.65|17.92|1|25|3301|150|
GOT|ESGG|Gothenburg Landvetter|Gothenburg|SE|57.66|12.28|1|6|3299||
BMA|ESSB|Stockholm Bromma|Stockholm|SE|59.35|17.94|1|2|1668||Q
MMX|ESMS|Malmo|Malmo|SE|55.54|13.37|1|2|2800||
LLA|ESPA|Lulea|Lulea|SE|65.54|22.12|1|1.2|3350||
KRN|ESNQ|Kiruna|Kiruna|SE|67.82|20.34|1|0.3|2502||
OSL|ENGM|Oslo Gardermoen|Oslo|NO|60.19|11.10|1|28|3600|150|
BGO|ENBR|Bergen Flesland|Bergen|NO|60.29|5.22|1|6.5|2990||
TRD|ENVA|Trondheim Vaernes|Trondheim|NO|63.46|10.92|1|4.5|2999||
SVG|ENZV|Stavanger Sola|Stavanger|NO|58.88|5.64|1|4|2556||
TOS|ENTC|Tromso Langnes|Tromso|NO|69.68|18.92|1|2.2|2447||
BOO|ENBO|Bodo|Bodo|NO|67.27|14.37|1|1.8|2794||
LYR|ENSB|Svalbard Longyear|Longyearbyen|NO|78.25|15.47|1|0.2|2483||
HEL|EFHK|Helsinki-Vantaa|Helsinki|FI|60.32|24.96|2|21|3440|200|
OUL|EFOU|Oulu|Oulu|FI|64.93|25.35|2|1|2500||
RVN|EFRO|Rovaniemi|Rovaniemi|FI|66.56|25.83|2|0.7|3000||
KEF|BIKF|Keflavik Intl|Reykjavik|IS|63.99|-22.62|0|8|3065||
WAW|EPWA|Warsaw Chopin|Warsaw|PL|52.17|20.97|1|18|3690|120|
KRK|EPKK|Krakow John Paul II|Krakow|PL|50.08|19.78|1|9|2550||
GDN|EPGD|Gdansk Lech Walesa|Gdansk|PL|54.38|18.47|1|6|2800||
KTW|EPKT|Katowice|Katowice|PL|50.47|19.08|1|6|3200||
WRO|EPWR|Wroclaw|Wroclaw|PL|51.10|16.89|1|4|2503||
POZ|EPPO|Poznan-Lawica|Poznan|PL|52.42|16.83|1|3|2504||
PRG|LKPR|Vaclav Havel Prague|Prague|CZ|50.10|14.26|1|14|3715|80|
BTS|LZIB|Bratislava M. R. Stefanik|Bratislava|SK|48.17|17.21|1|2.3|3190||
BUD|LHBP|Budapest Ferenc Liszt|Budapest|HU|47.44|19.26|1|17|3707|170|
OTP|LROP|Bucharest Henri Coanda|Bucharest|RO|44.57|26.08|2|15|3500||
CLJ|LRCL|Cluj-Napoca|Cluj-Napoca|RO|46.79|23.69|2|3|3500||
SOF|LBSF|Sofia|Sofia|BG|42.70|23.41|2|7|3600||
VAR|LBWN|Varna|Varna|BG|43.23|27.83|2|2.3|2500||
BOJ|LBBG|Burgas|Burgas|BG|42.57|27.52|2|3.5|3200||
ZAG|LDZA|Zagreb Franjo Tudman|Zagreb|HR|45.74|16.07|1|4|3252||
SPU|LDSP|Split|Split|HR|43.54|16.30|1|4|2550||
DBV|LDDU|Dubrovnik|Dubrovnik|HR|42.56|18.27|1|2.8|3300||
LJU|LJLJ|Ljubljana Joze Pucnik|Ljubljana|SI|46.22|14.46|1|1.4|3300||
BEG|LYBE|Belgrade Nikola Tesla|Belgrade|RS|44.82|20.31|1|8|3400||
SJJ|LQSA|Sarajevo Intl|Sarajevo|BA|43.82|18.33|1|1.6|2600||
TIA|LATI|Tirana Intl|Tirana|AL|41.41|19.72|1|10|3000||
SKP|LWSK|Skopje Intl|Skopje|MK|41.96|21.62|1|3|2950||
TGD|LYPG|Podgorica|Podgorica|ME|42.36|19.25|1|1.5|2500||
TLL|EETN|Tallinn Lennart Meri|Tallinn|EE|59.41|24.83|2|3.2|3480||
RIX|EVRA|Riga Intl|Riga|LV|56.92|23.97|2|7|3200||
VNO|EYVI|Vilnius Intl|Vilnius|LT|54.63|25.29|2|5|2515||
KBP|UKBB|Kyiv Boryspil Intl|Kyiv|UA|50.35|30.89|2|15|4000|80|
LWO|UKLL|Lviv Danylo Halytskyi|Lviv|UA|49.81|23.96|2|2.5|3305||
ODS|UKOO|Odesa Intl|Odesa|UA|46.43|30.68|2|1.5|2800||
MSQ|UMMS|Minsk National|Minsk|BY|53.88|28.03|3|4.5|3640||
KIV|LUKK|Chisinau Intl|Chisinau|MD|46.93|28.93|2|4|3590||
IST|LTFM|Istanbul|Istanbul|TR|41.26|28.74|3|76|4100|1800|
SAW|LTFJ|Istanbul Sabiha Gokcen|Istanbul|TR|40.90|29.31|3|41|3000|80|
AYT|LTAI|Antalya|Antalya|TR|36.90|30.80|3|38|3400||
ESB|LTAC|Ankara Esenboga|Ankara|TR|40.13|33.00|3|14|3750||H
ADB|LTBJ|Izmir Adnan Menderes|Izmir|TR|38.29|27.16|3|12|3240||
DLM|LTBS|Dalaman|Dalaman|TR|36.71|28.79|3|6|3000||
BJV|LTFE|Milas-Bodrum|Bodrum|TR|37.25|27.66|3|4.5|3000||
TZX|LTCG|Trabzon|Trabzon|TR|40.99|39.79|3|3|2640||
ASR|LTAU|Kayseri Erkilet|Kayseri|TR|38.77|35.50|3|2.5|3048||H
GZT|LTAJ|Gaziantep Oguzeli|Gaziantep|TR|36.95|37.48|3|2.5|3000||
SVO|UUEE|Moscow Sheremetyevo|Moscow|RU|55.97|37.41|3|39|3700|350|
DME|UUDD|Moscow Domodedovo|Moscow|RU|55.41|37.91|3|20|3794|150|
VKO|UUWW|Moscow Vnukovo|Moscow|RU|55.60|37.27|3|19|3060||
LED|ULLI|St Petersburg Pulkovo|St Petersburg|RU|59.80|30.26|3|21|3780|100|
AER|URSS|Sochi Intl|Sochi|RU|43.45|39.96|3|10|2890||
SVX|USSS|Yekaterinburg Koltsovo|Yekaterinburg|RU|56.74|60.80|5|7|3025||
OVB|UNNT|Novosibirsk Tolmachevo|Novosibirsk|RU|55.01|82.65|7|7|3600|100|
KZN|UWKD|Kazan Intl|Kazan|RU|55.61|49.28|3|5|3750||
KRR|URKK|Krasnodar Pashkovsky|Krasnodar|RU|45.03|39.17|3|4|3000||
KJA|UNKL|Krasnoyarsk Yemelyanovo|Krasnoyarsk|RU|56.17|92.49|7|3|3700|150|
IKT|UIII|Irkutsk Intl|Irkutsk|RU|52.27|104.39|8|2.5|3565||
VVO|UHWW|Vladivostok Intl|Vladivostok|RU|43.40|132.15|10|2.5|3500||
KHV|UHHH|Khabarovsk Novy|Khabarovsk|RU|48.53|135.19|10|2|3501||
KGD|UMKK|Kaliningrad Khrabrovo|Kaliningrad|RU|54.89|20.59|2|2|2500||
MRV|URMM|Mineralnye Vody|Mineralnye Vody|RU|44.23|43.08|3|2.5|3900||
UFA|UWUU|Ufa Intl|Ufa|RU|54.56|55.87|5|3.5|3760||
GOJ|UWGG|Nizhny Novgorod Strigino|Nizhny Novgorod|RU|56.23|43.78|3|1.5|2810||
PKC|UHPP|Petropavlovsk-Kamchatsky Yelizovo|Petropavlovsk-Kamchatsky|RU|53.17|158.45|12|0.8|3400||
YKS|UEEE|Yakutsk|Yakutsk|RU|62.09|129.77|9|1.2|3400||
MMK|ULMM|Murmansk|Murmansk|RU|68.78|32.75|3|1|2500||
ALA|UAAA|Almaty Intl|Almaty|KZ|43.35|77.04|5|10|4400|100|
NQZ|UACC|Astana Nursultan Nazarbayev Intl|Astana|KZ|51.02|71.47|5|6|3500||
CIT|UAII|Shymkent Intl|Shymkent|KZ|42.36|69.48|5|1.5|3300||
TAS|UTTT|Tashkent Islam Karimov Intl|Tashkent|UZ|41.26|69.28|5|7|4000|80|
SKD|UTSS|Samarkand Intl|Samarkand|UZ|39.70|66.98|5|1|3100||
TBS|UGTB|Tbilisi Intl|Tbilisi|GE|41.67|44.95|4|4.5|3000||
KUT|UGKO|Kutaisi David the Builder|Kutaisi|GE|42.18|42.48|4|1.5|2500||
BUS|UGSB|Batumi Intl|Batumi|GE|41.61|41.60|4|1|2500||
EVN|UDYZ|Yerevan Zvartnots Intl|Yerevan|AM|40.15|44.40|4|5|3850||
GYD|UBBB|Baku Heydar Aliyev Intl|Baku|AZ|40.47|50.05|4|6|4000|150|
FRU|UCFM|Manas Intl|Bishkek|KG|43.06|74.48|6|3|4200||
DYU|UTDD|Dushanbe Intl|Dushanbe|TJ|38.54|68.83|5|1.5|3100||
ASB|UTAA|Ashgabat Intl|Ashgabat|TM|37.99|58.36|5|1.5|3800||
ULN|ZMCK|Chinggis Khaan Intl|Ulaanbaatar|MN|47.65|106.82|8|2|3600||H
DXB|OMDB|Dubai Intl|Dubai|AE|25.25|55.36|4|87|4447|2000|
DWC|OMDW|Al Maktoum Intl|Dubai|AE|24.90|55.16|4|1|4500|800|C
AUH|OMAA|Zayed Intl|Abu Dhabi|AE|24.43|54.65|4|23|4100|650|
SHJ|OMSJ|Sharjah Intl|Sharjah|AE|25.33|55.52|4|15|4060|200|
DOH|OTHH|Hamad Intl|Doha|QA|25.27|51.61|3|46|4850|2300|
RUH|OERK|King Khalid Intl|Riyadh|SA|24.96|46.70|3|35|4205|300|
JED|OEJN|King Abdulaziz Intl|Jeddah|SA|21.68|39.16|3|45|4000|250|
DMM|OEDF|King Fahd Intl|Dammam|SA|26.47|49.80|3|11|4000|100|
MED|OEMA|Prince Mohammad bin Abdulaziz|Medina|SA|24.55|39.70|3|9|4000||
AHB|OEAB|Abha Intl|Abha|SA|18.24|42.66|3|3|3350||H
KWI|OKKK|Kuwait Intl|Kuwait City|KW|29.24|47.97|3|15|4400|200|
BAH|OBBI|Bahrain Intl|Manama|BH|26.27|50.63|3|9|3956|300|
MCT|OOMS|Muscat Intl|Muscat|OM|23.59|58.28|4|13|4000|150|
SLL|OOSA|Salalah|Salalah|OM|17.04|54.09|4|1.5|4000||
AMM|OJAI|Queen Alia Intl|Amman|JO|31.72|35.99|3|9|3660|100|
AQJ|OJAQ|King Hussein Intl|Aqaba|JO|29.61|35.02|3|0.4|3000||
BEY|OLBA|Beirut Rafic Hariri Intl|Beirut|LB|33.82|35.49|2|7|3800|80|
TLV|LLBG|Ben Gurion|Tel Aviv|IL|32.01|34.89|2|21|3657|300|
ETM|LLER|Ramon|Eilat|IL|29.72|35.01|2|0.3|3600||
IKA|OIIE|Imam Khomeini Intl|Tehran|IR|35.42|51.15|3.5|9|4249|100|H
THR|OIII|Mehrabad Intl|Tehran|IR|35.69|51.31|3.5|16|3992||H
MHD|OIMM|Mashhad Shahid Hasheminejad|Mashhad|IR|36.24|59.64|3.5|9|3926||
SYZ|OISS|Shiraz Shahid Dastghaib|Shiraz|IR|29.54|52.59|3.5|4.5|4300||H
BGW|ORBI|Baghdad Intl|Baghdad|IQ|33.26|44.23|3|4|4000||
EBL|ORER|Erbil Intl|Erbil|IQ|36.24|43.96|3|1.5|4800||
BSR|ORMM|Basra Intl|Basra|IQ|30.55|47.66|3|1.5|4000||
NJF|ORNI|Al Najaf Intl|Najaf|IQ|31.99|44.40|3|2|3000||
DAM|OSDI|Damascus Intl|Damascus|SY|33.41|36.51|3|1.5|3600||
SAH|OYSN|Sanaa Intl|Sanaa|YE|15.48|44.22|3|0.3|3252||H
CAI|HECA|Cairo Intl|Cairo|EG|30.12|31.41|2|26|4000|400|
HRG|HEGN|Hurghada Intl|Hurghada|EG|27.18|33.80|2|10|4000||
SSH|HESH|Sharm el-Sheikh Intl|Sharm el-Sheikh|EG|27.98|34.39|2|6|3081||
LXR|HELX|Luxor Intl|Luxor|EG|25.67|32.71|2|1.5|3000||
HBE|HEBA|Borg El Arab|Alexandria|EG|30.92|29.70|2|2.5|3400||
CMN|GMMN|Mohammed V Intl|Casablanca|MA|33.37|-7.59|0|11|3720|60|
RAK|GMMX|Marrakesh Menara|Marrakesh|MA|31.61|-8.04|0|9|3100||
AGA|GMAD|Agadir Al Massira|Agadir|MA|30.33|-9.41|0|3|3200||
TNG|GMTT|Tangier Ibn Battouta|Tangier|MA|35.73|-5.92|0|2|3500||
FEZ|GMFF|Fes-Saiss|Fes|MA|33.93|-4.98|0|2|3200||
ALG|DAAG|Houari Boumediene|Algiers|DZ|36.69|3.22|1|8|3500||
ORN|DAOO|Oran Es Senia|Oran|DZ|35.62|-0.62|1|2|3060||
TUN|DTTA|Tunis-Carthage|Tunis|TN|36.85|10.23|1|5|3200||
DJE|DTTJ|Djerba-Zarzis|Djerba|TN|33.88|10.78|1|2|3100||
NBE|DTNH|Enfidha-Hammamet|Enfidha|TN|36.08|10.44|1|1.5|3300||
MJI|HLLM|Mitiga Intl|Tripoli|LY|32.89|13.28|2|2|3350||
LOS|DNMM|Murtala Muhammed Intl|Lagos|NG|6.58|3.32|1|8|3900|100|
ABV|DNAA|Nnamdi Azikiwe Intl|Abuja|NG|9.01|7.26|1|5|3610||
PHC|DNPO|Port Harcourt Intl|Port Harcourt|NG|5.02|6.95|1|1.5|3000||
KAN|DNKN|Mallam Aminu Kano Intl|Kano|NG|12.05|8.52|1|1|3300||
ACC|DGAA|Kotoka Intl|Accra|GH|5.61|-0.17|0|3|3403|50|
DSS|GOBD|Blaise Diagne Intl|Dakar|SN|14.67|-17.07|0|2.5|3500||
ABJ|DIAP|Felix Houphouet-Boigny Intl|Abidjan|CI|5.26|-3.93|0|2.5|3000||
NBO|HKJK|Jomo Kenyatta Intl|Nairobi|KE|-1.32|36.93|3|9|4117|350|H
MBA|HKMO|Moi Intl|Mombasa|KE|-4.03|39.59|3|1.5|3350||
ADD|HAAB|Addis Ababa Bole Intl|Addis Ababa|ET|8.98|38.80|3|13|3800|700|H
DAR|HTDA|Julius Nyerere Intl|Dar es Salaam|TZ|-6.88|39.20|3|3|3000||
JRO|HTKJ|Kilimanjaro Intl|Kilimanjaro|TZ|-3.43|37.07|3|1|3600||
ZNZ|HTZA|Abeid Amani Karume Intl|Zanzibar|TZ|-6.22|39.22|3|1.5|3007||
EBB|HUEN|Entebbe Intl|Entebbe|UG|0.04|32.44|3|2|3658||
KGL|HRYR|Kigali Intl|Kigali|RW|-1.97|30.14|2|1|3500||H
JNB|FAOR|O. R. Tambo Intl|Johannesburg|ZA|-26.14|28.25|2|21|4418|350|H
CPT|FACT|Cape Town Intl|Cape Town|ZA|-33.97|18.60|2|11|3201|50|
DUR|FALE|King Shaka Intl|Durban|ZA|-29.61|31.12|2|6|3700||
PLZ|FAPE|Chief Dawid Stuurman Intl|Gqeberha|ZA|-33.98|25.61|2|1.5|1980||
WDH|FYWH|Hosea Kutako Intl|Windhoek|NA|-22.48|17.47|2|1|4532||H
GBE|FBSK|Sir Seretse Khama Intl|Gaborone|BW|-24.56|25.92|2|0.6|3000||
LUN|FLKK|Kenneth Kaunda Intl|Lusaka|ZM|-15.33|28.45|2|1.5|3962||H
VFA|FVFA|Victoria Falls|Victoria Falls|ZW|-18.10|25.84|2|0.5|4000||
HRE|FVRG|Robert Gabriel Mugabe Intl|Harare|ZW|-17.93|31.09|2|1|4725||H
MPM|FQMA|Maputo Intl|Maputo|MZ|-25.92|32.57|2|1|3660||
LAD|FNLU|Quatro de Fevereiro|Luanda|AO|-8.86|13.23|1|2|3700||
DLA|FKKD|Douala Intl|Douala|CM|4.01|9.72|1|1.2|2850||
FIH|FZAA|N'djili Intl|Kinshasa|CD|-4.39|15.44|1|1.2|4700||
KRT|HSSK|Khartoum Intl|Khartoum|SD|15.59|32.55|2|1|2980||
MRU|FIMP|Sir Seewoosagur Ramgoolam Intl|Mauritius|MU|-20.43|57.68|4|4|3370||
SEZ|FSIA|Seychelles Intl|Mahe|SC|-4.67|55.52|4|1|2987||
TNR|FMMI|Ivato Intl|Antananarivo|MG|-18.80|47.48|3|1.2|3100||H
DEL|VIDP|Indira Gandhi Intl|Delhi|IN|28.56|77.10|5.5|74|4430|1200|
BOM|VABB|Chhatrapati Shivaji Maharaj Intl|Mumbai|IN|19.09|72.87|5.5|52|3445|900|
BLR|VOBL|Kempegowda Intl|Bengaluru|IN|13.20|77.71|5.5|38|4000|400|
MAA|VOMM|Chennai Intl|Chennai|IN|12.99|80.17|5.5|22|3658|400|
HYD|VOHS|Rajiv Gandhi Intl|Hyderabad|IN|17.24|78.43|5.5|25|4260|150|
CCU|VECC|Netaji Subhas Chandra Bose Intl|Kolkata|IN|22.65|88.45|5.5|21|3627|150|
COK|VOCI|Cochin Intl|Kochi|IN|10.15|76.40|5.5|11|3400||
AMD|VAAH|Sardar Vallabhbhai Patel Intl|Ahmedabad|IN|23.07|72.63|5.5|11|3505||
GOI|VOGO|Goa Dabolim|Goa|IN|15.38|73.83|5.5|8|3458||
GOX|VOGA|Manohar Intl|Goa|IN|15.73|73.86|5.5|4|3750||
PNQ|VAPO|Pune|Pune|IN|18.58|73.92|5.5|9|2535||
JAI|VIJP|Jaipur Intl|Jaipur|IN|26.82|75.81|5.5|5.5|3400||
LKO|VILK|Chaudhary Charan Singh Intl|Lucknow|IN|26.76|80.89|5.5|6|2744||
TRV|VOTV|Thiruvananthapuram Intl|Thiruvananthapuram|IN|8.48|76.92|5.5|4.5|3398||
GAU|VEGT|Lokpriya Gopinath Bordoloi Intl|Guwahati|IN|26.11|91.59|5.5|6|3110||
SXR|VISR|Srinagar|Srinagar|IN|33.99|74.77|5.5|4|3685||H
IXC|VICG|Chandigarh Intl|Chandigarh|IN|30.67|76.79|5.5|3.5|2786||
PAT|VEPT|Jay Prakash Narayan Intl|Patna|IN|25.59|85.09|5.5|4|2072||
BBI|VEBS|Biju Patnaik Intl|Bhubaneswar|IN|20.24|85.82|5.5|4.5|2743||
IXB|VEBD|Bagdogra|Siliguri|IN|26.68|88.33|5.5|3|2754||
VNS|VEBN|Lal Bahadur Shastri Intl|Varanasi|IN|25.45|82.86|5.5|3|2745||
KHI|OPKC|Jinnah Intl|Karachi|PK|24.91|67.16|5|7|3400|80|
LHE|OPLA|Allama Iqbal Intl|Lahore|PK|31.52|74.40|5|6|3360||
ISB|OPIS|Islamabad Intl|Islamabad|PK|33.55|72.84|5|5|3600||
PEW|OPPS|Bacha Khan Intl|Peshawar|PK|33.99|71.51|5|1.5|2743||
DAC|VGHS|Hazrat Shahjalal Intl|Dhaka|BD|23.84|90.40|6|11|3200|200|
CGP|VGEG|Shah Amanat Intl|Chittagong|BD|22.25|91.81|6|2|2940||
CMB|VCBI|Bandaranaike Intl|Colombo|LK|7.18|79.88|5.5|9|3350|150|
KTM|VNKT|Tribhuvan Intl|Kathmandu|NP|27.70|85.36|5.75|7|3050||HQ
MLE|VRMM|Velana Intl|Male|MV|4.19|73.53|5|4|3400||
KBL|OAKB|Kabul Intl|Kabul|AF|34.57|69.21|4.5|1|3500||H
PEK|ZBAA|Beijing Capital Intl|Beijing|CN|40.08|116.58|8|53|3800|1300|
PKX|ZBAD|Beijing Daxing Intl|Beijing|CN|39.51|116.41|8|48|3800|300|
PVG|ZSPD|Shanghai Pudong Intl|Shanghai|CN|31.14|121.81|8|55|4000|3500|
SHA|ZSSS|Shanghai Hongqiao Intl|Shanghai|CN|31.20|121.34|8|43|3400|300|
CAN|ZGGG|Guangzhou Baiyun Intl|Guangzhou|CN|23.39|113.30|8|63|3800|2000|
SZX|ZGSZ|Shenzhen Bao'an Intl|Shenzhen|CN|22.64|113.81|8|52|3800|1500|
CTU|ZUUU|Chengdu Shuangliu Intl|Chengdu|CN|30.58|103.95|8|30|3600|500|
TFU|ZUTF|Chengdu Tianfu Intl|Chengdu|CN|30.31|104.44|8|45|4000|200|
CKG|ZUCK|Chongqing Jiangbei Intl|Chongqing|CN|29.72|106.64|8|45|3800|400|
KMG|ZPPP|Kunming Changshui Intl|Kunming|CN|25.10|102.93|8|47|4500|400|H
XIY|ZLXY|Xi'an Xianyang Intl|Xi'an|CN|34.45|108.75|8|41|3800|300|
HGH|ZSHC|Hangzhou Xiaoshan Intl|Hangzhou|CN|30.23|120.43|8|41|3600|800|
NKG|ZSNJ|Nanjing Lukou Intl|Nanjing|CN|31.74|118.86|8|30|3600|400|
WUH|ZHHH|Wuhan Tianhe Intl|Wuhan|CN|30.78|114.21|8|26|3600|200|
CSX|ZGHA|Changsha Huanghua Intl|Changsha|CN|28.19|113.22|8|27|3800|200|
XMN|ZSAM|Xiamen Gaoqi Intl|Xiamen|CN|24.54|118.13|8|27|3400|300|
TAO|ZSQD|Qingdao Jiaodong Intl|Qingdao|CN|36.36|120.09|8|26|3600|250|
HAK|ZJHK|Haikou Meilan Intl|Haikou|CN|19.93|110.46|8|24|3600||
SYX|ZJSY|Sanya Phoenix Intl|Sanya|CN|18.30|109.41|8|20|3400||
URC|ZWWW|Urumqi Diwopu Intl|Urumqi|CN|43.91|87.47|8|25|3600|150|
TSN|ZBTJ|Tianjin Binhai Intl|Tianjin|CN|39.12|117.35|8|21|3600|200|
SHE|ZYTX|Shenyang Taoxian Intl|Shenyang|CN|41.64|123.48|8|21|3200|150|
DLC|ZYTL|Dalian Zhoushuizi Intl|Dalian|CN|38.97|121.54|8|19|3300|150|
HRB|ZYHB|Harbin Taiping Intl|Harbin|CN|45.62|126.25|8|21|3200||
CGO|ZHCC|Zhengzhou Xinzheng Intl|Zhengzhou|CN|34.52|113.84|8|29|3600|700|
TNA|ZSJN|Jinan Yaoqiang Intl|Jinan|CN|36.86|117.22|8|17|3600||
FOC|ZSFZ|Fuzhou Changle Intl|Fuzhou|CN|25.94|119.66|8|15|3600||
NNG|ZGNN|Nanning Wuxu Intl|Nanning|CN|22.61|108.17|8|17|3200||
KWE|ZUGY|Guiyang Longdongbao Intl|Guiyang|CN|26.54|106.80|8|23|4000||H
LHW|ZLLL|Lanzhou Zhongchuan Intl|Lanzhou|CN|36.52|103.62|8|15|3600||H
LXA|ZULS|Lhasa Gonggar|Lhasa|CN|29.30|90.91|8|5|4000||H
KWL|ZGKL|Guilin Liangjiang Intl|Guilin|CN|25.22|110.04|8|9|3200||
HKG|VHHH|Hong Kong Intl|Hong Kong|HK|22.31|113.91|8|60|3800|4300|
MFM|VMMC|Macau Intl|Macau|MO|22.15|113.59|8|7|3360||
TPE|RCTP|Taiwan Taoyuan Intl|Taipei|TW|25.08|121.23|8|46|3800|2200|
TSA|RCSS|Taipei Songshan|Taipei|TW|25.07|121.55|8|6|2605||Q
KHH|RCKH|Kaohsiung Intl|Kaohsiung|TW|22.58|120.35|8|6.5|3150||
RMQ|RCMQ|Taichung Intl|Taichung|TW|24.26|120.62|8|2.5|3659||
HND|RJTT|Tokyo Haneda|Tokyo|JP|35.55|139.78|9|87|3360|1300|
NRT|RJAA|Tokyo Narita Intl|Tokyo|JP|35.77|140.39|9|40|4000|2000|Q
KIX|RJBB|Kansai Intl|Osaka|JP|34.43|135.24|9|30|4000|800|
ITM|RJOO|Osaka Itami|Osaka|JP|34.79|135.44|9|16|3000||Q
NGO|RJGG|Chubu Centrair Intl|Nagoya|JP|34.86|136.81|9|12|3500|150|
CTS|RJCC|New Chitose|Sapporo|JP|42.78|141.69|9|24|3000|200|
FUK|RJFF|Fukuoka|Fukuoka|JP|33.59|130.45|9|25|2800|250|Q
OKA|ROAH|Naha|Okinawa|JP|26.20|127.65|9|21|3000|300|
KOJ|RJFK|Kagoshima|Kagoshima|JP|31.80|130.72|9|5.5|3000||
HIJ|RJOA|Hiroshima|Hiroshima|JP|34.44|132.92|9|3|3000||
SDJ|RJSS|Sendai|Sendai|JP|38.14|140.92|9|3.5|3000||
KMJ|RJFT|Kumamoto|Kumamoto|JP|32.84|130.86|9|3.5|3000||
ISG|ROIG|New Ishigaki|Ishigaki|JP|24.40|124.24|9|2.5|2000||
ICN|RKSI|Incheon Intl|Seoul|KR|37.46|126.44|9|71|4000|2900|
GMP|RKSS|Gimpo Intl|Seoul|KR|37.56|126.80|9|24|3600||Q
CJU|RKPC|Jeju Intl|Jeju|KR|33.51|126.49|9|29|3180||
PUS|RKPK|Gimhae Intl|Busan|KR|35.18|128.94|9|16|3200||Q
TAE|RKTN|Daegu Intl|Daegu|KR|35.89|128.66|9|3.5|2755||
CJJ|RKTU|Cheongju Intl|Cheongju|KR|36.72|127.50|9|3|2744||
FNJ|ZKPY|Pyongyang Sunan Intl|Pyongyang|KP|39.22|125.67|9|0.1|3800||
SIN|WSSS|Singapore Changi|Singapore|SG|1.36|103.99|8|68|4000|2000|
KUL|WMKK|Kuala Lumpur Intl|Kuala Lumpur|MY|2.75|101.71|8|57|4124|700|
SZB|WMSA|Subang Sultan Abdul Aziz Shah|Kuala Lumpur|MY|3.13|101.55|8|1.5|3780||
PEN|WMKP|Penang Intl|Penang|MY|5.30|100.28|8|8|3352|150|
BKI|WBKK|Kota Kinabalu Intl|Kota Kinabalu|MY|5.94|116.05|8|9|3780||
KCH|WBGG|Kuching Intl|Kuching|MY|1.48|110.35|8|5.5|3780||
LGK|WMKL|Langkawi Intl|Langkawi|MY|6.33|99.73|8|2.5|3810||
JHB|WMKJ|Senai Intl|Johor Bahru|MY|1.64|103.67|8|4|3800||
BKK|VTBS|Suvarnabhumi|Bangkok|TH|13.69|100.75|7|65|4000|1300|
DMK|VTBD|Don Mueang Intl|Bangkok|TH|13.91|100.61|7|38|3700||
HKT|VTSP|Phuket Intl|Phuket|TH|8.11|98.31|7|18|3000||
CNX|VTCC|Chiang Mai Intl|Chiang Mai|TH|18.77|98.96|7|10|3100||
USM|VTSM|Samui|Koh Samui|TH|9.55|100.06|7|2.5|2060||
KBV|VTSG|Krabi Intl|Krabi|TH|8.10|98.99|7|4|3000||
HDY|VTSS|Hat Yai Intl|Hat Yai|TH|6.93|100.39|7|4|3050||
SGN|VVTS|Tan Son Nhat Intl|Ho Chi Minh City|VN|10.82|106.65|7|40|3800|600|
HAN|VVNB|Noi Bai Intl|Hanoi|VN|21.22|105.81|7|29|3800|700|
DAD|VVDN|Da Nang Intl|Da Nang|VN|16.04|108.20|7|15|3048||
CXR|VVCR|Cam Ranh Intl|Nha Trang|VN|11.99|109.22|7|9|3048||
PQC|VVPQ|Phu Quoc Intl|Phu Quoc|VN|10.17|103.99|7|5|3000||
HPH|VVCI|Cat Bi Intl|Haiphong|VN|20.82|106.72|7|3|3050||
CGK|WIII|Soekarno-Hatta Intl|Jakarta|ID|-6.13|106.66|7|60|3660|700|
HLP|WIHH|Halim Perdanakusuma|Jakarta|ID|-6.27|106.89|7|5|3000||
DPS|WADD|I Gusti Ngurah Rai Intl|Denpasar|ID|-8.75|115.17|8|23|3000|80|
SUB|WARR|Juanda Intl|Surabaya|ID|-7.38|112.79|7|17|3000|100|
UPG|WAAA|Sultan Hasanuddin Intl|Makassar|ID|-5.06|119.55|8|12|3100||
KNO|WIMM|Kualanamu Intl|Medan|ID|3.64|98.89|7|9|3750||
YIA|WAHI|Yogyakarta Intl|Yogyakarta|ID|-7.90|110.06|7|5|3250||
BPN|WALL|Sultan Aji Muhammad Sulaiman|Balikpapan|ID|-1.27|116.89|8|7|2500||
LOP|WADL|Lombok Intl|Lombok|ID|-8.76|116.28|8|3.5|2750||
DJJ|WAJJ|Sentani Intl|Jayapura|ID|-2.58|140.52|9|1.5|3000||
MNL|RPLL|Ninoy Aquino Intl|Manila|PH|14.51|121.02|8|50|3737|700|
CEB|RPVM|Mactan-Cebu Intl|Cebu|PH|10.31|123.98|8|12|3310||
CRK|RPLC|Clark Intl|Angeles|PH|15.19|120.56|8|2.5|3200||
DVO|RPMD|Francisco Bangoy Intl|Davao|PH|7.13|125.65|8|4|3000||
MPH|RPVE|Godofredo P. Ramos|Boracay|PH|11.92|121.95|8|2|950||
PNH|VDTI|Phnom Penh Techo Intl|Phnom Penh|KH|11.36|104.92|7|5|4000||
REP|VDSA|Siem Reap-Angkor Intl|Siem Reap|KH|13.37|104.22|7|2|3600||
VTE|VLVT|Wattay Intl|Vientiane|LA|17.99|102.56|7|2|3000||
RGN|VYYY|Yangon Intl|Yangon|MM|16.91|96.13|6.5|6|3415||
MDL|VYMD|Mandalay Intl|Mandalay|MM|21.70|95.98|6.5|1.5|4267||
BWN|WBSB|Brunei Intl|Bandar Seri Begawan|BN|4.94|114.93|8|2|3658||
SYD|YSSY|Sydney Kingsford Smith|Sydney|AU|-33.95|151.18|10|41|3962|500|Q
MEL|YMML|Melbourne Tullamarine|Melbourne|AU|-37.67|144.84|10|35|3657|300|
BNE|YBBN|Brisbane|Brisbane|AU|-27.38|153.12|10|23|3560|150|
PER|YPPH|Perth|Perth|AU|-31.94|115.97|8|15|3444|100|
ADL|YPAD|Adelaide|Adelaide|AU|-34.95|138.53|9.5|8|3100||Q
OOL|YBCG|Gold Coast|Gold Coast|AU|-28.16|153.50|10|6|2492||
CNS|YBCS|Cairns|Cairns|AU|-16.88|145.75|10|5|3156||
CBR|YSCB|Canberra|Canberra|AU|-35.31|149.19|10|3|3283||
HBA|YMHB|Hobart|Hobart|AU|-42.84|147.51|10|2.8|2700||
DRW|YPDN|Darwin Intl|Darwin|AU|-12.41|130.88|9.5|2|3354||
TSV|YBTL|Townsville|Townsville|AU|-19.25|146.77|10|1.6|2438||
AYQ|YAYE|Ayers Rock|Uluru|AU|-25.19|130.98|9.5|0.3|2600||
BME|YBRM|Broome Intl|Broome|AU|-17.95|122.23|8|0.4|2459||
ASP|YBAS|Alice Springs|Alice Springs|AU|-23.81|133.90|9.5|0.5|2438||
AKL|NZAA|Auckland|Auckland|NZ|-37.01|174.79|12|21|3635|200|
CHC|NZCH|Christchurch|Christchurch|NZ|-43.49|172.53|12|6.5|3288||
WLG|NZWN|Wellington|Wellington|NZ|-41.33|174.81|12|6|2081||
ZQN|NZQN|Queenstown|Queenstown|NZ|-45.02|168.74|12|2.3|1891||Q
NAN|NFFN|Nadi Intl|Nadi|FJ|-17.76|177.44|12|2.5|3273||
POM|AYPY|Jacksons Intl|Port Moresby|PG|-9.44|147.22|10|1.5|3200||
PPT|NTAA|Faa'a Intl|Papeete|PF|-17.56|-149.61|-10|1.5|3420||
NOU|NWWW|La Tontouta Intl|Noumea|NC|-22.01|166.21|11|0.5|3250||
SFJ|BGSF|Kangerlussuaq|Kangerlussuaq|GL|67.01|-50.71|-2|0.1|2810||
GOH|BGGH|Nuuk|Nuuk|GL|64.19|-51.68|-2|0.2|2200||`;
