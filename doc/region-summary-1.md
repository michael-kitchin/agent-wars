# Agent Wars regional mode: map, economy and terrain tables

*The economy and side groups are generated from the packs and stored in each manifest. `npm run regional:economy -- --markdown` prints the current tables. The manifest is authoritative.*

## Context

- **Regional mode** restricts play to one UN subregion from the global game. Some subregions are split into two maps, and some are excluded. The human and the AI each pick a side group (a home region made of provinces). Everything else on the map is neutral territory, as in the global game.
- **Resolutions:** strategic hexes are H3 res2 or res3. Battles are always three levels down (res5 or res6). Each strategic hex has 343 tactical children (286 on an H3 pentagon). A battle also includes three rings of neighboring tactical cells. Margin cells whose strategic hex is not on the regional map are left out. Counts in the tables below are children of a strategic hex, not the battle footprint.
- **Rules:** the same as the global game, except for the per-map economy (Table 2), the 90% urban-cell home-loss knockout (80% on the global map), new battles that leave out margin cells past the map edge, and the strategic terrain and combat rules below (Table 3).
- **Build priority:** Strong tier first. **Eastern Asia is the recommended pilot**: res2/res5 is the smaller step from today, its stored economy scale is 1.617, it has the most terrain that slows armor, and naval, sealift and air all matter there.
- **Tiers** are a design judgment about how fun each map is likely to be. Strong maps have cities to fight over, terrain that channels movement, a land and sea mix, and sides small enough to win. Weak maps lack two or more of those.

## Table 1: Maps

Footprint targets are strategic hexes: the land, sea, and neutral-border counts each map was tuned toward, from `_targets(...)` in `scripts/regional_pipeline/region_catalog.py`. A shipped map's actual counts differ and are in its manifest under `footprint.actual`. Side-group entries are each group's share of the map's tactical urban cells, then its land hexes in parentheses. Size ratio is the largest group's land hexes divided by the smallest's. The urban column is an earlier estimate: total tactical urban cells / strategic hexes with at least one urban cell / median urban cells per producing hex. The economy uses the urban and producing counts stored in each manifest. Table 2 is that economy.

| ID | Tier | Map | Pair | Footprint target (hexes) | Origin units (units present) | Side groups: urban share (land hexes) | Size ratio | Urban cells / producing hexes / median |
|---|---|---|---|---|---|---|---|---|
| *global* | | *Global game* | *res1/res4* | *842, whole globe* | *Countries* | *UN subregions as home regions* | | *4,303 / 264 / 8 (game data)* |
| eastern-asia | Strong | Eastern Asia | res2/res5 | 216 land + 57 sea = **273** | Admin-1: China (31), Mongolia (22); Whole country: Hong Kong, Japan, Macao, North Korea, South Korea, Taiwan | Japan 27.7% (31); Korea, Manchuria & Inner Mongolia 21.4% (40); North China, the northwest & Mongolia 25.2% (66); South & east China, Taiwan (SECT) 25.6% (54) | 2.1 | 2,832 / 120 / 10.5 |
| western-europe | Strong | Western Europe | res3/res6 | 136 land + 38 sea + 91 neutral border = **265** | Admin-1: Austria (9), Germany (16); NE region: Belgium (3), France (13); Whole country: Liechtenstein, Luxembourg, Monaco, Netherlands, Switzerland | Southern & eastern Germany, Austria, Switzerland (SEGAS) 24.6% (30); Netherlands & northern Germany 24.2% (22); Southern France 23.8% (30); Northern France & Belgium 27.4% (35) | 1.6 | 4,323 / 94 / 32 |
| southern-europe | Strong | Southern Europe | res3/res6 | 189 land + 99 sea = **288** | Admin-1: Greece (14); NE region: Bosnia and Herz. (2), Italy (20), Portugal (6), Spain (18, autonomous communities by override); Whole country: Albania, Andorra, Croatia, Gibraltar, Kosovo, Montenegro, North Macedonia, San Marino, Serbia, Slovenia, Vatican | Portugal & western Spain 15.4% (38); Eastern Spain 16.4% (27); Northwestern Italy 18.4% (8); Venetia, the Balkans & Greece 19.8% (55); Southern Italy 14.7% (21); Central Italy 15.3% (15) | 6.9 | 3,203 / 98 / 17.5 |
| western-asia-north | Strong | Western Asia north | res3/res6 | 188 land + 39 sea + 50 neutral border = **277** | Admin-1: Georgia (12), Iraq (18), Syria (15), Turkey (81); NE region: Azerbaijan (10); Whole country: Armenia, Cyprus, Israel, Jordan, Kuwait, Lebanon, N. Cyprus, Palestine | Western Turkey 25.1% (39); Eastern Turkey & Caucasus 26.7% (53); Iraq & Kuwait 24.6% (36); Levant & Cyprus 23.6% (25) | 2.1 | 1,363 / 76 / 11 |
| southern-asia-west | Passable | Southern Asia west | res3/res6 | 297 land + 20 sea = **317** | Admin-1: Afghanistan (32), Iran (31), Pakistan (8) | Northern & western Iran (NWI) 31.6% (40); Southern & eastern Iran (SEI) 34.8% (103); Pakistan & Afghanistan 33.6% (117) | 2.9 | 2,301 / 102 / 14 |
| northern-america | Passable | Northern America, lower 48 + southern Canada | res2/res5 | 208 land + 79 sea = **287** | Admin-1: Canada (10), United States of America (49) | Northeast, Mid-Atlantic, Quebec & Maritimes 17.8% (43); South Atlantic 17.1% (12); South Central 18.9% (22); Great Lakes & Ontario 16.8% (20); Mountain, Plains & Prairies 15.4% (63); Pacific & British Columbia 14.0% (27) | 5.2 | 1,698 / 107 / 10 |
| southern-asia-east | Passable | Southern Asia east | res3/res6 | 352 land = **352** | Admin-1: Bangladesh (7), India (34), Nepal (14); NE region: Bhutan (4), Sri Lanka (9) | South India, Chhattisgarh & Sri Lanka 21.9% (86); North & East India, Bangladesh, Nepal, Bhutan (NEIBNB) 22.5% (104); West India 26.9% (48); Central India 28.6% (77) | 2.2 | 1,913 / 131 / 10 |
| central-asia | Passable | Central Asia | res3/res6 | 335 land + 9 sea = **344** | Admin-1: Kazakhstan (17), Kyrgyzstan (8), Tajikistan (5), Turkmenistan (5), Uzbekistan (13) | Kazakhstan & northern Kyrgyzstan 31.7% (201); Tashkent, Ferghana & Tajikistan 37.3% (22); Western Uzbekistan & Turkmenistan 31.0% (63) | 9.1 | 817 / 54 / 9 |
| central-america | Passable | Central America | res3/res6 | 276 land = **276** | Admin-1: Costa Rica (7), Mexico (32); Whole country: Belize, El Salvador, Guatemala, Honduras, Nicaragua, Panama | NW Mexico 25.4% (87); NE Mexico & the Bajio 20.7% (27); Central & western Mexico (CWM) 27.8% (23); Southern Mexico & the isthmus 26.1% (124) | 5.4 | 604 / 58 / 7 |
| northern-europe | Passable | Northern Europe, south of 67°N | res3/res6 | 243 land + 68 sea = **311** | Admin-1: Denmark (5), Finland (18), Lithuania (10), Norway (17), Sweden (21); NE region: Ireland (8), Latvia (5), United Kingdom (16); Whole country: Estonia, Faeroe Is., Guernsey, Isle of Man, Åland | Southern Britain 28.6% (19); Northern Britain & Ireland 31.9% (41); Nordic & Baltic 39.5% (208) | 10.9 | 1,439 / 53 / 20 |
| southern-africa | Passable | Southern Africa | res3/res6 | 237 land + 81 sea = **318** | Admin-1: Namibia (13), South Africa (9); Whole country: Botswana, Lesotho, eSwatini | Gauteng & Limpopo 29.2% (10); Highveld 28.8% (23); East 21.0% (30); Cape & neighbours 21.1% (156) | 15.6 | 576 / 43 / 8 |
| libya-egypt-sudan | Passable | Libya, Egypt, Sudan (desert trimmed) | res3/res6 | 262 land + 26 sea = **288** | Admin-1: Libya (22), Sudan (17); Whole country: Egypt | Libya 27.2% (95); Lower Egypt 37.3% (26); Upper Egypt & Sudan 35.4% (153) | 5.9 | 413 / 31 / 8 |
| maghreb | Passable | Maghreb | res3/res6 | 296 land + 30 sea = **326** | Admin-1: Morocco (16); Whole country: Algeria, Tunisia, W. Sahara | Morocco 37.8% (55); Tunisia & eastern Algeria 30.9% (25); Western & central Algeria (WCA) 31.3% (177) | 7.1 | 452 / 33 / 11 |
| west-africa-coast | Passable | West Africa coast | res3/res6 | 307 land + 43 sea = **350** | Admin-1: Côte d'Ivoire (19), Ghana (10), Nigeria (37), Senegal (14), Sierra Leone (4), Togo (5); NE region: Burkina Faso (13), Guinea (8), Guinea-Bissau (4); Whole country: Benin, Gambia, Liberia | Western Nigeria 27.8% (14); Northern & eastern Nigeria (NEN) 29.1% (69); Western Ghana to Senegal 19.4% (145); Ghana, Togo & Benin 23.7% (41) | 10.4 | 835 / 56 / 9.5 |
| eastern-europe | Weak | Eastern Europe (whole region) | res2/res5 | 308 land + 42 sea = **350** | Admin-1: Russia (85); Whole country: Belarus, Bulgaria, Czechia, Hungary, Moldova, Poland, Romania, Slovakia, Ukraine | Central & northwestern Russia (CNWR) 17.8% (42); Ukraine, Belarus, Moldova, Romania & Bulgaria 22.3% (15); Volga Russia 22.4% (16); Urals, Siberia & Far East 20.8% (183); Poland, Czechia, Slovakia & Hungary 16.6% (7) | 26.1 | 1,388 / 107 / 9 |
| south-america | Weak | South America | res2/res5 | 265 land + 78 sea = **343** | Admin-1: Argentina (24), Bolivia (9), Brazil (27); Whole country: Chile, Colombia, Ecuador, Falkland Is., Guyana, Paraguay, Peru, Suriname, Uruguay, Venezuela | Southeast Brazil 21.8% (17); Venezuela, Colombia, Ecuador & the Guianas 15.5% (49); Central & northern Brazil, Paraguay (CNBP) 19.8% (89); Argentina & Uruguay 23.8% (53); Chile, Bolivia & Peru 19.1% (51) | 5.2 | 720 / 115 / 4 |
| south-eastern-asia | Weak | South-Eastern Asia | res2/res5 | 143 land + 83 sea + 31 neutral border = **257** | NE region: Thailand (6); Whole country: Brunei, Cambodia, Indonesia, Laos, Malaysia, Myanmar, Philippines, Singapore, Timor-Leste, Vietnam | Central Thailand 28.1% (2); Myanmar, northern Thailand & Indochina 21.5% (25); Malaysia, southern Thailand, Brunei & the Philippines 27.4% (28); Indonesia & Timor-Leste 23.0% (75) | 37.5 | 247 / 38 / 3.5 |
| caribbean | Weak | Caribbean | res3/res6 | 120 land + 165 sea = **285** | Admin-1: Cuba (16); Whole country: Anguilla, Antigua and Barb., Bahamas, Barbados, British Virgin Is., Cayman Is., Dominica, Dominican Rep., Grenada, Haiti, Jamaica, Montserrat, Puerto Rico, Saint Lucia, Sint Maarten, St-Barthélemy, St-Martin, St. Kitts and Nevis, St. Vin. and Gren., Trinidad and Tobago, Turks and Caicos Is., U.S. Virgin Is. | Puerto Rico & the Leeward Islands 29.9% (13); Hispaniola 19.5% (21); Cuba, Jamaica & the Bahamas 20.8% (70); Southern Antilles & Trinidad 29.9% (18) | 5.4 | 110 / 15 / 5 |
| australia-nz | Weak | Australia & New Zealand | res2/res5 | 146 land + 148 sea = **294** | Admin-1: Australia (9); NE region: New Zealand (4) | Tasman (Victoria, Tasmania, NZ) (TVTNZ) 32.5% (20); New South Wales & ACT 27.4% (12); Queensland, NT, WA & SA 40.2% (106) | 8.8 | 189 / 33 / 3 |
| middle-africa-north | Weak | Middle Africa north | res3/res6 | 270 land + 17 sea = **287** | Admin-1: Cameroon (10), Central African Rep. (17), Chad (22), Gabon (9); Whole country: Eq. Guinea, São Tomé and Principe | Northern Cameroon & Chad 28.1% (107); Gabon, Equatorial Guinea & coastal Cameroon 24.6% (37); Central & western Cameroon (CWC) 25.4% (23); Central African Republic 21.9% (48) | 4.7 | 81 / 13 / 5 |
| middle-africa-south | Weak | Middle Africa south | res3/res6 | 340 land = **340** | Admin-1: Angola (18), Congo (12), Dem. Rep. Congo (11) | Katanga & Kasai 32.7% (55); Angola 30.9% (99); Northern & western DR Congo, Congo (NWDRCC) 36.4% (139) | 2.5 | 135 / 20 / 6 |
| southern-east-africa | Weak | Southern East Africa | res3/res6 | 256 land + 26 sea = **282** | Admin-1: Mozambique (10), Tanzania (30), Zambia (10), Zimbabwe (10); NE region: Malawi (5) | Zambia 25.0% (52); Tanzania 25.0% (73); Mozambique & Malawi 21.5% (76); Zimbabwe 28.5% (26) | 2.9 | 228 / 33 / 7 |
| horn-great-lakes | Weak | Horn & Great Lakes | res3/res6 | 345 land = **345** | Admin-1: Eritrea (6), Ethiopia (11), Kenya (8), S. Sudan (10), Somalia (13); NE region: Uganda (4); Whole country: Burundi, Djibouti, Rwanda, Somaliland | Eritrea, Tigray, Djibouti & the Somali lands 24.2% (135); Ethiopia 25.7% (57); Kenya 29.0% (46); Great Lakes & South Sudan 21.2% (72) | 2.9 | 162 / 23 / 6 |

## Table 2: Unit economy

Costs are in production points. A hex earns one point per turn for each intact urban cell it contains. Minimums and the Advanced threshold count urban cells in a single strategic hex. These rows are the manifest economy. The global row's older columns are unchanged. Missile is ten times that row's infantry cost. A fortification costs that same infantry cost (`fortificationCostPerCell`, times `FORTIFICATION_COST_INFANTRY_MULTIPLIER`). A Credits item costs that row's infantry price (`creditsItemCost()`) and yields 20 credits (`CREDITS_PER_ITEM`) on every map, so mercenary fees and upkeep (`mercenaryReferenceCost`) are the same on every map. Raise capacity uses the row's unit prices (`unitCostFor`). Range is hex steps.

`compute_missile_range_hexes` in `scripts/regional_pipeline/missile_reach.py` picks each regional range so an Advanced hex covers about `GLOBAL_MISSILE_COVERAGE_SHARE` (0.553) of that map's land, the share a global range of 12 covers. By kilometre reach those ranges fall in the SRBM, MRBM, IRBM, or ICBM band: up to 1,000 km, up to 3,000 km, up to 5,500 km, and beyond.

| Map | Infantry | Armor | Naval | Air | Missile | Range | Minimums | Advanced | Strike | Scale |
|---|---|---|---|---|---|---|---|---|---|---|
| global | 20 | 40 | 100 | 60 | 200 | 12 | 2/5/10 | 21 | 9 | 1.000 |
| western_europe | 60 | 120 | 300 | 180 | 600 | 5 | 7/17/31 | 59 | 26 | 2.907 |
| southern_europe | 40 | 80 | 200 | 120 | 400 | 9 | 5/12/19 | 41 | 19 | 2.087 |
| northern_europe | 25 | 50 | 125 | 75 | 250 | 13 | 3/6/11 | 26 | 11 | 1.234 |
| eastern_europe | 17 | 34 | 85 | 51 | 170 | 14 | 3/6/10 | 15 | 8 | 0.844 |
| northern_america | 20 | 40 | 100 | 60 | 200 | 8 | 2/6/11 | 20 | 9 | 1.000 |
| central_america | 11 | 22 | 55 | 33 | 110 | 11 | 3/5/7 | 9 | 5 | 0.571 |
| caribbean | 12 | 24 | 60 | 36 | 120 | 10 | 3/5/6 | 12 | 5 | 0.597 |
| south_america | 10 | 20 | 50 | 30 | 100 | 10 | 2/4/6 | 9 | 4 | 0.487 |
| maghreb | 19 | 38 | 95 | 57 | 190 | 10 | 4/7/10 | 21 | 9 | 0.960 |
| libya_egypt_sudan | 14 | 28 | 70 | 42 | 140 | 12 | 2/5/6 | 15 | 6 | 0.690 |
| west_africa_coast | 16 | 32 | 80 | 48 | 160 | 10 | 2/5/9 | 15 | 7 | 0.783 |
| middle_africa_north | 9 | 18 | 45 | 27 | 90 | 9 | 3/4/5 | 8 | 4 | 0.427 |
| middle_africa_south | 8 | 16 | 40 | 24 | 80 | 10 | 2/4/5 | 6 | 4 | 0.390 |
| horn_and_great_lakes | 11 | 22 | 55 | 33 | 110 | 10 | 3/6/8 | 10 | 5 | 0.573 |
| southern_east_africa | 10 | 20 | 50 | 30 | 100 | 8 | 3/4/6 | 9 | 4 | 0.497 |
| southern_africa | 17 | 34 | 85 | 51 | 170 | 8 | 3/6/9 | 13 | 8 | 0.846 |
| western_asia_north | 20 | 40 | 100 | 60 | 200 | 8 | 3/7/12 | 19 | 10 | 1.069 |
| central_asia | 18 | 36 | 90 | 54 | 180 | 9 | 3/5/10 | 15 | 8 | 0.877 |
| southern_asia_west | 35 | 70 | 175 | 105 | 350 | 11 | 6/10/19 | 34 | 16 | 1.727 |
| southern_asia_east | 20 | 40 | 100 | 60 | 200 | 10 | 3/8/11 | 18 | 9 | 0.976 |
| eastern_asia | 30 | 60 | 150 | 90 | 300 | 7 | 3/9/16 | 36 | 15 | 1.617 |
| south_eastern_asia | 9 | 18 | 45 | 27 | 90 | 7 | 2/3/5 | 7 | 4 | 0.427 |
| australia_new_zealand | 9 | 18 | 45 | 27 | 90 | 8 | 2/3/5 | 10 | 4 | 0.446 |

## Table 3: Strategic terrain and combat

Hits are air-strike hits on urban cells. The average side is the map's land hexes and urban cells divided by its number of side groups. Land that slows armor is the share of land hexes that are rugged, arctic or city hexes (defined under Rules). The terrain-mix column gives the share of land hexes that are mostly forest, mostly desert, or have shoreline wetlands as their main kind.

| ID | Map | Urban cells destroyed per hit | Hits to level: median city / average side | Average side (land hexes) | Land that slows armor | Rugged land | City hexes | Forest / desert / wetland-main | What shapes it |
|---|---|---|---|---|---|---|---|---|---|
| *global* | *Global game* | *3* | *2.7 / 35 (median home region; range 0–283)* | *22 (median home region; range 11–69)* | | *8%* | *6* | | |
| eastern-asia | Eastern Asia | 4 | 2.6 / 142 | 43 | 39% | 37% | 10 | 21% / 16% / 8% | Western plateau and ranges, mountainous Japan and Korea, many big metros; naval straits |
| western-europe | Western Europe | 10 | 3.2 / 108 | 34 | 27% | 17% | 14 | 18% / 0% / 14% | Alps and uplands; most city hexes of any map |
| southern-europe | Southern Europe | 7 | 2.5 / 114 | 47 | 29% | 26% | 10 | 12% / 0% / 25% | Alps, Apennines, Pyrenees, Balkan ranges; the Mediterranean |
| western-asia-north | Western Asia north | 4 | 2.8 / 85 | 47 | 29% | 28% | 1 | 3% / 34% / 16% | Anatolian and Caucasus ranges around the Mesopotamian plain |
| southern-asia-west | Southern Asia west | 5 | 2.8 / 153 | 99 | 32% | 31% | 4 | 0% / 45% / 5% | Zagros, Elburz, Hindu Kush; almost no sea |
| northern-america | Northern America, lower 48 + southern Canada | 3 | 3.3 / 94 | 35 | 14% | 14% | 1 | 30% / 0% / 24% | Rockies, Appalachians; mostly open land war |
| southern-asia-east | Southern Asia east | 3 | 3.3 / 159 | 88 | 20% | 20% | 1 | 14% / 3% / 11% | Himalayan edge, highland interior; the Arabian Sea and Bay of Bengal on either coast |
| central-asia | Central Asia | 3 | 3.0 / 68 | 84 | 16% | 15% | 1 | 1% / 52% / 7% | Tian Shan and Pamirs east, desert west; Caspian only |
| central-america | Central America | 2 | 3.5 / 76 | 69 | 26% | 26% | 0 | 28% / 0% / 25% | Mexican sierras, the isthmus spine; Pacific, Gulf and Caribbean coasts |
| northern-europe | Northern Europe, south of 67°N | 6 | 3.3 / 80 | 81 | 6% | 5% | 3 | 14% / 0% / 49% | The sea; flat land; shoreline wetlands on half its hexes |
| southern-africa | Southern Africa | 3 | 2.7 / 48 | 59 | 7% | 7% | 1 | 16% / 9% / 5% | Open highveld; Gauteng as the fortress objective |
| libya-egypt-sudan | Libya, Egypt, Sudan (desert trimmed) | 3 | 2.7 / 46 | 87 | 1% | 1% | 0 | 3% / 64% / 8% | Desert, the coast road and the Nile |
| maghreb | Maghreb | 3 | 3.7 / 50 | 99 | 4% | 4% | 0 | 0% / 81% / 5% | Desert; the Atlas barely registers |
| west-africa-coast | West Africa coast | 3 | 3.2 / 70 | 77 | 2% | 2% | 0 | 42% / 1% / 10% | Forest and coast |
| eastern-europe | Eastern Europe (whole region) | 3 | 3.0 / 93 | 62 | 13% | 13% | 0 | 37% / 4% / 16% | Mostly plain; Carpathians, Caucasus, Urals; Siberia is filler |
| south-america | South America | 1 | 4.0 / 144 | 53 | 13% | 13% | 0 | 47% / 2% / 12% | The Andes; the Amazon stays open to armor |
| south-eastern-asia | South-Eastern Asia | 1 | 3.5 / 49 | 29 | 15% | 15% | 0 | 21% / 0% / 28% | Mountainous mainland; islands and water |
| caribbean | Caribbean | 2 | 2.5 / 11 | 24 | 3% | 3% | 0 | 0% / 0% / 26% | The sea; tiny economy |
| australia-nz | Australia & New Zealand | 1 | 3.0 / 47 | 36 | 3% | 3% | 0 | 10% / 31% / 14% | Sea and desert; coasts far apart |
| middle-africa-north | Middle Africa north | 1 | 5.0 / 20 | 68 | 4% | 4% | 0 | 55% / 23% / 2% | Forest and Sahel; thin economy |
| middle-africa-south | Middle Africa south | 2 | 3.0 / 22 | 113 | 4% | 4% | 0 | 89% / 0% / 6% | Forest; the Atlantic coast; thin economy |
| southern-east-africa | Southern East Africa | 2 | 3.5 / 28 | 64 | 3% | 3% | 0 | 72% / 0% / 11% | Woodland; thin economy |
| horn-great-lakes | Horn & Great Lakes | 2 | 3.0 / 20 | 86 | 14% | 14% | 0 | 23% / 17% / 11% | Ethiopian Highlands and the Rift; Red Sea and Indian Ocean coasts through Bab-el-Mandeb; thin economy |

## Rules these tables assume

**Economy (Table 2)**
- One cost scale per map applies to all five units, which keeps the global price ratio of 1:2:5:3:10 (infantry : armor : naval : air : missile).
- Build minimums (armor, air, naval) and the Advanced tech threshold are set per map so that the same share of producing hexes qualifies as in the global game. Naval still needs a seaport with water or coast in or next to its hex, and air an airport.
- Tech tier still comes from the generated urban count of a unit's birth hex.

**Air strikes on cities**
- Urban cells destroyed per strategic air-strike hit = max(1, round(9 × scale)), with half-up rounding. The global map destroys 9. The pipeline writes these integers into each manifest's `economy` block. Table 3 above still shows the earlier estimates, which used a global hit of 3.
- Hits on infrastructure in battles stay at one cell.

**Strategic movement**
- Armor that enters a rugged, arctic or city hex ends its move there. A longer route continues on the next turn, and the turn count includes that halt. Infantry and naval movement are unchanged.
- **Rugged:** at least half the hex's land cells pass the existing mountain test (TRI ≥ 24, or slope ≥ 5 with elevation_max ≥ 700), regardless of land cover.
- **Arctic:** at least half its land cells are arctic.
- **City:** at least 86 of 343 tactical cells are urban in the generated data, so bombing doesn't remove the status.
- Weather and terrain slowing don't stack.
- There is no forest movement rule: forest is the majority on 42–89% of hexes on several maps, so it would slow armor almost everywhere there.

**Strategic cover**
- Keep the current cover by terrain kind (forest 2/1, mountain 2/0, wetlands 1/0 against ground and naval fire / air).
- Add urban cover for city hexes (2/1) and mountain cover for rugged hexes (2/0). Where more than one applies, the larger value in each column wins, as for battle cells.

**Neutral border hexes** (every map can have them)
- They can be entered and held, but they produce nothing and can't host air or naval bases.

**Unchanged:** ranges, vision, strike and ferry radii (all in hex steps), weather, and sub-unit counts. A new battle leaves out margin cells whose strategic hex is off the regional map. A battle already underway keeps the cells it started with.

The movement and cover rules barely affect the global game (8% of res1 land hexes are rugged and 6 are city hexes), so they can apply to both modes and keep one rulebook.

## Method

- **Land footprint:** strategic hexes that contain a res4 land cell of a country in the region (or of the map's listed countries).
  - Islands within about 300 km of the main cluster are kept (a gap of 2 hexes at res2, 4 at res3). Other clusters are kept only if they hold at least 5% of the region's urban cells.
  - **Sea** is water within the map's kilometre reach, plus at least two rings of water around member land. That halo also covers a non-member island smaller than one strategic hex. It does not cover a larger landmass. The Caspian is included. A neutral-border hex keeps that role.
  - **Neutral border** is other land within 2 rings (Western Europe) or 1 ring (Western Asia north, South-Eastern Asia). On every map, foreign land that covers at most half a hex and that the fill below reaches is also a neutral border, as is foreign land in a hole the map surrounds or on a naval passage.
  - **Fill:** after those roles and the one-piece repair below, `footprint_fill.py` repeats a round until nothing joins. A hex within 4 grid steps of member land with at least 3 neighbors on the map joins: water and minor islands as sea, member land outside the centroid window as land, and foreign land covering at most half the hex as a neutral border. Then any hole of at most 7 hexes that the map surrounds joins whole, trimmed desert included. The constants are `FILL_MIN_MAP_NEIGHBORS`, `FILL_MAX_RINGS_FROM_MEMBER_LAND`, `FOREIGN_FILL_MAX_LAND_SHARE`, and `ENCLOSED_HOLE_MAX_CELLS`. Larger trimmed areas stay off the map.
  - **Naval passages:** `naval_passage_catalog.py` names the straits and canals that must carry ships, as waypoints. Every hex on the path joins the map, and the manifest lists them under `naval_passages`. The game stores a passage hex as coastal unless it is water or coastal (`storedKindWithNavalPassage`). Passages: Strait of Gibraltar (Maghreb, Southern Europe), Strait of Hormuz (Southern Asia west), Bab-el-Mandeb (Horn & Great Lakes), Suez Canal (Libya, Egypt, Sudan), Bosporus and Dardanelles (Western Asia north), Panama Canal (South America), Hudson Strait (Northern America), Danish Straits and St George's Channel (Western Europe). The one-piece repair runs again after the fill and the passages, and classification fails if it drops a passage hex. `regional:check` fails a pack whose passage does not join the seas at its two ends (`passage_results` in `scripts/regional_pipeline/sea_bodies.py`).
  - **One piece:** units never leave the footprint, so every map must be one connected set of hexes. A cut-off piece with member land is joined by the water, minor-island, or desert-trimmed member-land hexes on the shortest chains to the rest of the map. A cut-off piece with no member land is dropped. `regional:check` fails on a split map (`scripts/regional_pipeline/footprint_connectivity.py`).
- **Clips:**
  - Northern America drops Greenland, Bermuda, Saint Pierre and Miquelon, Alaska, Hawaii, Yukon, the Northwest Territories and Nunavut.
  - Northern Europe keeps hexes whose center is at or below 67°N.
  - Libya–Egypt–Sudan keeps land within 1 hex of a hex containing a populated place or any urban area.
- **Split maps** (country lists):
  - Maghreb = Morocco, Western Sahara, Algeria, Tunisia.
  - Libya–Egypt–Sudan = those three.
  - West Africa coast = Senegal, Gambia, Guinea-Bissau, Guinea, Sierra Leone, Liberia, Côte d'Ivoire, Ghana, Togo, Benin, Nigeria, Burkina Faso.
  - Middle Africa north = Cameroon, Chad, Central African Republic, Gabon, Equatorial Guinea, São Tomé and Príncipe.
  - Middle Africa south = DR Congo, Congo, Angola.
  - Horn & Great Lakes = Ethiopia, Eritrea, Djibouti, Somalia, Somaliland, Kenya, Uganda, South Sudan, Rwanda, Burundi.
  - Southern East Africa = Tanzania, Mozambique, Malawi, Zambia, Zimbabwe (Madagascar left out).
  - Western Asia north = Turkey, Georgia, Armenia, Azerbaijan, Syria, Lebanon, Israel, Palestine, Jordan, Iraq, Kuwait, Cyprus.
  - Southern Asia west = Iran, Afghanistan, Pakistan.
  - Southern Asia east = India, Bangladesh, Nepal, Bhutan, Sri Lanka.
- **Origin units:** for each country, the finest of Natural Earth admin-1, the NE admin-1 `region` field, or the whole country whose median area is at least half a strategic hex (43,400 km² at res2, 6,200 km² at res3).
  - Spain is overridden to its autonomous communities, which have flags.
  - Counts are the units present in the map.
  - Origin units give new units their name and flag, and the existing origin bonus keys on them in regional mode.
  - Where no flag exists, use the country flag plus the NE `postal` code. The naming pipeline needs `iso_3166_2` added to its state rows.
- **Side groups:** Table 1 lists each group's share of the map's tactical urban cells and its land hexes. Membership is the assignment in `scripts/regional_pipeline/side_group_catalog.py`. A group's share must stay within ±25% of an equal share of that map, and `regional:check` enforces it.
- **Urban cells:** Natural Earth 10m urban areas with scalerank ≤ 5 (the game's current rule), using H3 `overlap` containment at the map's tactical resolution, counted per strategic hex.
  - Run at res4, this method finds 4,304 urban cells against the game's 4,303, with the same distribution (median 8 vs 8, 90th percentile 46 vs 45.7). Ratios therefore use the same method on both sides.
- **Global baseline (same method, res1/res4):** 264 producing hexes, median 8.
  - Share of producing hexes with at least 2 / 5 / 10 / 21 urban cells: 89% / 62% / 44% / 24%.
  - Geometric-mean urban cells of hexes able to build infantry / armor / air / naval: 7.75 / 9.88 / 17.16 / 25.43.
- **Scale:** the geometric mean of four ratios, each being the geometric-mean urban count of the regional hexes able to build a unit type (at the regional thresholds) over the global equivalent.
  - Infantry = 20 × scale, rounded to the nearest 5 when 20 or more, and to the nearest whole number below 20.
  - Armor, naval and air are 2×, 5× and 3× infantry.
  - Thresholds are the integers whose qualifying share is closest to the global shares above.
- **Terrain shares:** estimated from the res4 cells under each strategic hex (7 per res3 hex, 49 per res2 hex), using the game's classifier thresholds. Recompute them from res5/res6 cells.
- **Reference implementation:** `regional_tables_reference.py`, delivered with this file. Set `AW_GENERATED_DIR` to the folder holding `terrain_res4_naming.json` and `terrain_res4_metadata.json`, and `AW_NE_DIR` to the Natural Earth folder. It needs Python with h3 ≥ 4.1, pyshp, shapely, pyproj and dbfread.

## Open issues for planning (most important first)

1. **Side-group balance.** Option (a) was adopted. A home is lost when other sides and Neutral hold at least 90% of its generated urban cells (`REGIONAL_HOME_CONTROL_WIN_MIN_URBAN_SHARE`; 80% in 3.6.0 and 3.6.1, 90% from 3.3.0 through 3.5.0, and 75% before that). The groups themselves now pass ±25% of an equal urban share, and `regional:check` enforces that.
2. **An every-hex home loss is slow** on maps whose homes are large. The 90% urban-cell share in issue 1 is the home-loss rule. Table 1 lists each group's current land-hex count.
3. **Shoreline "wetlands".** The classifier labels any land cell touching water on one or two edges as wetlands. It's the main kind on up to 49% of a map's hexes (Northern Europe), and armor can't enter wetland cells in battles. Fix the classification before regional battles.
4. **The classifier checks forest before mountain**, so forested ranges count as forest in battles. That covers 60% of rugged cells in the Rockies, 57% in the Alps and 100% in the Appalachians, and armor pays the forest cost there instead of being blocked. This applies to both modes.
5. **Urban data quality.** The scalerank ≤ 5 filter drops 68% of India's and 79% of Bangladesh's urban res4 cells, and Cuba has 3 urban cells at any scalerank. An earlier res4 count put the UK at 52% of Northern Europe's urban cells with the filter and 27% without. The live groups are in Table 1, and they use this filter. EarthEnv consensus class 9 (urban/built-up, 1 km) is already on disk and worth comparing.
6. **Naval and air minimums** were matched across all producing hexes. Ports and airports haven't been counted at the regional resolutions.
7. **One price scale per map** means thinner maps build infantry faster and fleets slower than the global game. An earlier estimate put that at 13–36% faster for infantry and 10–31% slower for fleets. Per-unit scales would fix build times but distort relative prices.
8. **Small samples.** The Advanced share lands at 15% (Middle Africa north) and 30% (Middle Africa south) instead of 21–27% on the other maps. Middle Africa north's strike size is the integer stored in that map's manifest.
9. **EarthEnv 1 km topography** for res6 maps. Five-kilometre grids give 2–3 pixels per res6 cell. Pack loading, per-map resolutions, and the neutral-border rule are in the engine.
10. **Data volume:** 8,302 strategic hexes and about 2.85 million tactical cells across all 23 maps, roughly 9× today's res4 data. No single map exceeds about 209,000 tactical cells (Central America).

## Excluded regions

- Melanesia (almost no urban data), Micronesia and Polynesia (under 250 hexes even with three rings of sea), Antarctica, and the open-ocean group.
- The Sahel (Mauritania, Mali, Niger): it fits at 350 land hexes, but its urban economy is near zero.
- Optional second maps: Arabia (Saudi Arabia, Yemen, Oman, the Gulf states; 294 land hexes at res3).
- Madagascar is left out of Southern East Africa: adding it and the Mozambique Channel takes that map to 402 hexes.