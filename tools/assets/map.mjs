// Draws the system map that hangs in the cars, from scratch: our own layout, land shapes and lettering.
// Which stations exist, what they are called and which routes stop there comes from lines.json (MTA open GTFS data);
// where they sit on the sheet is laid out by hand below, so that Manhattan is wide enough to read.
// Run from a folder with playwright-core and sharp: node map.mjs <lines.json> <out folder>
// Writes map.webp and map.json (where each stop is, as fractions of the sheet, for "you are here").
import fs from 'fs';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
const [, , LINES, OUT = '.'] = process.argv;
const W = 2600,
  H = 3000;

// R red, G green, P purple, B blue, O orange, Y yellow, I lime, J brown, C grey (L), S shuttle grey, N navy
const COL = {
  R: '#d8232f', G: '#0a9150', P: '#9a3aa0', B: '#0d5fc4', O: '#ee6b14', Y: '#f5bb1d',
  I: '#7cb02f', J: '#8d5b34', C: '#8a9095', S: '#8a9095', N: '#173a8c',
};
const OF = {
  1: 'R', 2: 'R', 3: 'R', 4: 'G', 5: 'G', 6: 'G', '6X': 'G', 7: 'P', '7X': 'P', A: 'B', C: 'B', E: 'B', B: 'O', D: 'O',
  F: 'O', FX: 'O', M: 'O', G: 'I', J: 'J', Z: 'J', L: 'C', N: 'Y', Q: 'Y', R: 'Y', W: 'Y', GS: 'S', FS: 'S', H: 'S', SI: 'N',
};
// Stops drawn as one because the lines cross there.
const SAME = {
  423: '232', 235: 'D24', 112: 'A09', R31: 'D24', D20: 'A32', D13: 'A12', R33: 'F23', N04: 'B16', L10: 'G29', M08: 'L17', R11: '629', 125: 'A24',
  L01: 'A31', L02: 'D19', L03: '635', D21: '637', F11: '630', 723: '631', A38: '229', M18: 'F15', R17: 'D17', Q01: 'R23',
  R29: 'A41', L22: 'A51', S01: 'A45', S04: '239', G14: '710', R09: '718',
};
// Other free transfers, drawn as a bar between the two dots.
const LINK = ['127-725', '725-R16', 'R16-902', '127-A27', '132-D19', '222-415', '228-E01', 'E01-R25', '228-A36', '229-418',
  '418-M22', '232-R28', '254-L26', '414-D11', '631-901', '635-R20', '639-M20', '639-R23', '640-M21', '719-F09', '719-G22',
  '724-D16', 'A51-J27', '142-R27', 'B08-629'];
// Geometry: "stop@x,y" pins a stop, "@x,y" is a bend, a bare stop is spaced evenly between the pins around it.
// Lanes run left to right for somebody travelling down the list.
const G = (lanes, s) => ({ lanes: [...lanes], s: s.trim().split(/\s+/) });
const CH = {
  r1n: G('R', '101@800,95 103 104 106@800,240 107@800,298 108 109 110 111@800,490 @800,500 A09@745,555 @650,650 113@630,670 @620,680 114@620,720 115@620,762 116@620,810 117@620,855 118@620,895 119@620,936 120@620,985'),
  r1m: G('R', '120@620,985 121@620,1035 122@620,1080 123@620,1122 @620,1130 124@655,1165 @700,1210 A24@740,1210 @770,1210 126@825,1265 @870,1310 127@870,1365 128@870,1440 129@870,1490 130@870,1535 131@870,1577 132@870,1620 133@870,1690 134@870,1765 135@870,1855 136@870,1890 137@870,1925'),
  r1s: G('R', '137@870,1925 138@870,1985 139@870,2035 @870,2055 142@925,2110'),
  r3n: G('R', '301@930,655 302@930,697 224@930,740 225@930,810 226@930,855 227@930,895 @930,915 @885,960 @645,960 120@620,985'),
  r2x: G('R', '222@1130,690 @1040,690 @990,740 224@930,740'),
  r23: G('R', '137@870,1925 @895,1950 228@950,1950 @1105,1950 229@1140,1985 230@1140,2030 @1140,2040 @1165,2065 @1290,2065 231@1330,2105 @1348,2123 @1348,2173 232@1390,2215'),
  ep: G('RG', '232@1390,2215 @1425,2250 233@1440,2250 234@1532,2250 @1550,2250 D24@1590,2250 236@1680,2250 237@1770,2250 238@1860,2250 239@1950,2250 248 249 250@2130,2250'),
  nl: G('R', '250@2130,2250 @2150,2250 251@2195,2295 @2215,2315 252 253 254@2300,2315 255 256 257@2410,2315'),
  nos: G('RG', '239@1950,2250 @1970,2250 241 242 243 @2130,2410 244@2130,2445 245 246 247@2130,2565'),
  g4: G('G', '401@1080,110 402 405 406 407 408 409 410 411 412 413 414@1080,625 415@1080,690 @1080,700 416@1130,750 @1190,810 621@1240,810'),
  g5x: G('G', '222@1130,690 416@1130,750'),
  gr: G('GR', '213@1600,480 214 215 216 217 218 @1390,690 219 220 221@1240,690 222@1130,690'),
  r2n: G('R', '201@1600,80 204 205 206 207 208 209 210 211 212 213@1600,480'),
  g5n: G('G', '501@1810,190 502 503 504 @1810,310 505 @1640,480 213@1600,480'),
  g6: G('G', '601@2040,290 @1990,290 602 603 604 606 607 608 609 610 611 612 613 614 615 616 @1520,760 617 618 619@1330,760 @1290,760 621@1240,810'),
  lex: G('G', '621@1240,810 622@1240,855 623@1240,898 624@1240,940 625@1240,985 626@1240,1038 627@1240,1085 628@1240,1130 629@1240,1210 630@1240,1275 631@1240,1385 632@1240,1445 633@1240,1490 634@1240,1535 635@1240,1620 636@1240,1695 637@1240,1770 638@1240,1812 639@1240,1855 640@1240,1915 @1240,1945 418@1200,1985 419@1200,2030 @1200,2045 420@1165,2080 @1165,2150 @1230,2215 232@1390,2215'),
  bn: G('B', 'A02@745,300 A03 A05 A06 A07 A09@745,555 A10 A11 A12@745,700'),
  cpw: G('OB', 'A12@745,700 A14@745,755 A15@745,810 A16@745,855 A17@745,895 A18@745,933 A19@745,990 A20@745,1035 A21@745,1080 A22@745,1122 A24@740,1210'),
  con: G('O', 'D01@1190,150 D03 D04 D05 D06 D07 D08 D09 D10@1190,560 @1190,570 @1135,625 D11@1120,625 D12@860,625 @820,625 A12@745,700'),
  bd: G('O', 'A24@740,1210 @805,1275'),
  e8: G('B', 'A25@740,1305 @770,1275 @805,1275'),
  m53: G('BO', '@805,1275 D14@900,1275 @1010,1275'),
  bd6: G('O', '@1010,1275 @1060,1325 D15@1060,1328'),
  e53a: G('B', '@1010,1275 @1100,1275'),
  f53: G('O', 'D15@1060,1328 @1060,1315 @1100,1275'),
  e53: G('OB', '@1100,1275 F12@1140,1275 630@1240,1275 @1420,1275 @1490,1345 F09@1555,1345 @1610,1345'),
  r60: G('Y', '@1545,1290 @1555,1290 @1610,1345'),
  qb: G('YOB', '@1610,1345 G21@1700,1345 @1708,1345 @1828,1225 G20@1845,1225 G19 G18 G16 G15@2045,1225 @2055,1225 710@2120,1290 G13 G12 G11 G10 G09 G08@2320,1490'),
  qb2: G('OB', 'G08@2320,1490 F07 F06@2390,1560'),
  fj: G('O', 'F06@2390,1560 @2420,1560 F05 F04 F03 F02 @2540,1440 F01@2540,1405'),
  ej: G('B', 'F06@2390,1560 @2470,1640 G07@2470,1655 @2470,1700 G06@2490,1720 G05@2550,1720'),
  jj: G('J', 'J27@2215,2020 @2250,2020 J24 J23 J22 J21 @2405,1865 J20 J19 J17 J16 J15 J14 @2405,1785 J13 J12 @2470,1720 G06@2490,1720 G05@2550,1720'),
  c8: G('B', 'A24@740,1210 A25@740,1305 A27@740,1365 A28@740,1440 A30@740,1535 A31@740,1620 @740,1630 @780,1670 @970,1670 @1000,1700'),
  w4: G('OB', '@1000,1700 A32@1000,1720 @1000,1737'),
  b8s: G('B', '@1000,1737 A33@1000,1812 A34@1000,1855 A36@1000,1915'),
  wtc: G('B', 'A36@1000,1915 E01@1000,1990'),
  ful: G('B', 'A36@1000,1915 @1000,1935 @1050,1985 229@1140,1985 @1300,1985 A40@1395,2080 @1455,2140 A41@1480,2140 @1505,2140 @1550,2185 A42@1560,2185 @1610,2185 A43@1645,2150 @1675,2120 A44@1770,2120 A45@1950,2120 A46 A47 A48 A49 A50 A51@2215,2120 @2310,2120 A52 A53 A54 A55 @2370,2060 A57 A59 A60 A61@2470,2060'),
  lef: G('B', 'A61@2470,2060 @2490,2060 A63 A64 @2560,1990 A65@2560,1950'),
  rock: G('B', 'A61@2470,2060 @2485,2060 @2510,2085 H02@2510,2130 H03@2510,2195 @2510,2370 H04@2440,2440 @2400,2480 @2400,2585'),
  far: G('B', '@2400,2585 @2435,2620 H06 H07 H08 @2495,2620 H09 H10 @2560,2555 H11@2560,2490'),
  rp: G('S', 'H04@2440,2440 @2400,2480 @2400,2585 @2355,2630 H12@2345,2630 H13 H14 H15@2205,2630'),
  six: G('O', 'D15@1060,1328 D16@1060,1385 D17@1060,1440 D18@1060,1535 D19@1060,1620 @1060,1640 @1000,1700'),
  hou: G('O', '@1000,1737 @1033,1770 637@1240,1770 @1290,1770'),
  f2: G('O', '@1290,1770 F14@1370,1770 @1430,1770 @1480,1820 F15@1480,1820 F16@1480,1890 F18@1480,2045 A41@1480,2140 @1480,2262'),
  gra: G('O', '@1290,1770 D22@1370,1850 @1400,1880'),
  nq: G('Y', 'R23@1120,1855 @1120,1863 @1137,1880 @1400,1880'),
  mb: G('OY', '@1400,1880 @1590,2070 R30@1590,2100 D24@1590,2250'),
  rj: G('Y', 'A41@1480,2140 @1505,2140 @1545,2100 R30@1590,2100'),
  f63: G('O', 'D15@1060,1328 B10@1060,1242 @1060,1195 @1085,1170'),
  q57: G('Y', 'R14@960,1210 @1000,1170 @1085,1170'),
  t63: G('YO', '@1085,1170 B08@1320,1170 @1340,1170'),
  q2: G('Y', '@1340,1170 @1380,1130 Q03@1380,1115 Q04@1380,1038 Q05@1380,985'),
  m63: G('O', '@1340,1170 B06@1480,1170 B04@1575,1170 @1773,1170 @1828,1225'),
  n60: G('Y', 'R14@960,1210 R13@1120,1210 629@1240,1210 @1440,1210 @1520,1290 718@1640,1290'),
  n6x: G('Y', '629@1240,1210 @1440,1210 @1520,1290 @1545,1290'),
  ast: G('Y', '718@1640,1290 R08 R06 R05 R04 R03 R01@1640,935'),
  bway: G('Y', 'R14@960,1210 R15@960,1318 @960,1325 R16@920,1365 @920,1400 @960,1440 D17@1060,1440 @1090,1440 R18@1140,1490 @1180,1530 R19@1180,1542 R20@1180,1620 @1180,1640 R21@1158,1662 @1120,1700 R22@1120,1812 R23@1120,1855 R24@1120,1912 @1120,1945 R25@1047,2018 @1020,2045 R26@1020,2060 R27@1020,2110 @1020,2118 @1037,2135 @1300,2135 @1335,2170 R28@1390,2170 @1425,2170 @1455,2140 A41@1480,2140'),
  p7: G('P', '701@2430,950 @2430,980 702 705 706 707 708 709 710@2120,1290 711 712 713 714 715 716 718@1640,1290 @1640,1390 719@1600,1430 @1590,1440 720@1575,1455 @1560,1470 721@1520,1470 @1430,1470 @1345,1385 631@1240,1385 724@1115,1385 725@895,1385 @665,1385 @640,1410 726@640,1450'),
  gs: G('S', '901@1212,1352 902@945,1352'),
  l14: G('C', 'A31@740,1620 D19@1060,1620 635@1240,1620 L05@1315,1620 L06@1395,1620 @1480,1620 @1550,1690 L08@1577,1690 G29@1650,1690 L11 L12 L13 L14 L15@1870,1690 @1890,1690 L16@1935,1735 L17@1980,1780 L19 L20 L21 @2215,2015 J27@2215,2020 A51@2215,2120 @2220,2135 L24@2258,2173 @2290,2205 L25@2290,2222 L26@2290,2278 L27@2290,2355 L28 L29@2290,2450'),
  gx: G('I', 'G22@1650,1470 G24@1650,1518 G26@1650,1570 G28@1650,1628 G29@1650,1690 G30@1650,1768 G31@1650,1870 @1650,1880 G32@1700,1930 @1770,2000 G33@1770,2012 @1770,2030 @1745,2055 G34@1728,2055 G35@1685,2055 @1680,2055 G36@1625,2110 A42@1560,2185 @1550,2185 @1480,2255 @1480,2262'),
  cul: G('OI', '@1480,2262 F20@1480,2298 F21@1480,2333 F22@1480,2368 @1510,2400 F23@1590,2400 F24@1655,2400 @1665,2400 F25@1715,2450 @1745,2480 F26@1800,2480 @1860,2480 @1900,2520 F27@1900,2528'),
  cul2: G('O', 'F27@1900,2528 F29 F30 F31 F32 F33 F34 F35 F36 F38@1900,2820 @1900,2832 F39@1874,2858 D42@1845,2887'),
  cone: G('OY', 'D42@1845,2887 D43@1760,2887'),
  wil: G('OJ', 'F15@1480,1820 M16@1580,1820 M14@1635,1820 M13@1700,1820 M12@1760,1880 M11@1820,1940'),
  jb: G('J', 'M11@1820,1940 J31 J30 @1900,2020 J29 J28 J27@2215,2020'),
  jm: G('J', 'F15@1480,1820 M19@1400,1820 @1335,1820 M20@1300,1855 @1290,1865 M21@1290,1915 @1290,1955 M22@1260,1985 M23@1260,2035'),
  rid: G('O', 'M01@2160,1600 M04 M05 M06 L17@1980,1780 M09 M10 M11@1820,1940'),
  bri: G('OY', 'D24@1590,2250 @1590,2265 @1630,2305 D25@1690,2305 @1930,2305 D26@2000,2375 @2030,2405 D27@2030,2410 D28 D29 D30 D31 D32 D33 D34 D35 D37 D38 D39@2030,2820 @2030,2835 @1978,2887 D40@1965,2887'),
  oce: G('Y', 'D40@1965,2887 D41@1905,2887 D42@1845,2887'),
  fs: G('S', 'A45@1950,2120 S03@1950,2190 239@1950,2250 @1950,2283 @2000,2333 D26@2000,2375'),
  av4: G('OY', 'D24@1590,2250 R32@1590,2325 F23@1590,2400 R34@1590,2438 R35@1590,2474 R36@1590,2510'),
  av4s: G('Y', 'R36@1590,2510 R39@1590,2546 R40@1590,2582 R41@1590,2620'),
  bay: G('Y', 'R41@1590,2620 @1590,2640 @1540,2690 R42@1540,2705 R43 R44 R45@1540,2840'),
  wst: G('O', 'R36@1590,2510 B12 B13 B14 B15 B16@1740,2660 @1705,2695 B17 B18 B19 B20 B21 B22 B23 @1705,2832 @1760,2887 D43@1760,2887'),
  sea: G('Y', 'R41@1590,2620 @1630,2660 N02 N03 B16@1740,2660 @1772,2660 @1800,2688 N05 N06 N07 N08 N09 N10 @1800,2847 D43@1760,2887'),
  sir: G('N', 'S31@470,2250 S30 S29 S28 @470,2370 S27 S26 S25 S24 S23 S22 S21 S20 S19 S18 S17 S16 S15 @160,2680 S14 S13 S11 @160,2800 S09@120,2840'),
};
// One colour's journey over those pieces, so its line is drawn unbroken. "-x" runs a piece backwards.
const RUNS = [
  ['N', 'sir'], ['S', 'rp'], ['S', 'fs'], ['S', 'gs'], ['C', 'l14'], ['I', 'gx cul'],
  ['J', 'jj2 jb2 wil2 jm'],
  ['B', 'e8 m53 e53a e53 qb qb2 ej'], ['B', 'bn cpw c8 w4 b8s ful rock far'], ['B', 'ful0 lef'], ['B', 'b8s wtc'],
  ['Y', 'ast2 n602 bway rj mb1 av4 av4s bay'], ['Y', 'n6x r60 qb'], ['Y', 'q22 t632 q572'], ['Y', 'nq mb bri oce cone'], ['Y', 'sea'],
  ['O', 'con cpw bd m53 bd6 six w4 hou gra mb av4 wst'], ['O', 'f53 e53 qb qb2 fj'], ['O', 'f63 t63 m63'], ['O', 'hou f2 cul cul2 cone'],
  ['O', 'mb bri'], ['O', 'rid wilr'],
  ['P', 'p7'], ['G', 'g4'], ['G', 'g5n gr g5x'], ['G', 'g6 lex ep'], ['G', 'ep nos'],
  ['R', 'r2n gr r2x'], ['R', 'r1n r1m r1s'], ['R', 'r3n'], ['R', 'r1m r23 ep nl'], ['R', 'ep nos'],
];

const LAND = {
  nj: [[-9, -9], [610, -9], [600, 240], [520, 430], [455, 700], [455, 1480], [400, 1900], [330, 2040], [200, 2110], [-9, 2130]],
  man: [[700, 268], [845, 268], [868, 340], [858, 480], [980, 605], [980, 705], [1085, 800], [1200, 795], [1300, 860], [1425, 915], [1430, 1180], [1420, 1520], [1450, 1650], [1512, 1750], [1512, 1900], [1420, 1945], [1325, 2000], [1290, 2085], [1185, 2115], [1080, 2150], [920, 2150], [810, 2070], [795, 1880], [770, 1710], [630, 1570], [575, 1400], [560, 1000], [555, 700], [625, 560], [685, 420]],
  bx: [[690, -9], [690, 205], [860, 232], [893, 330], [884, 470], [1010, 592], [1010, 692], [1105, 772], [1215, 760], [1320, 812], [1500, 812], [1640, 765], [1725, 690], [1860, 640], [1900, 540], [2020, 480], [2060, 400], [2130, 330], [2120, 160], [2210, -9]],
  li: [[1530, 1040], [1575, 950], [1660, 880], [1790, 900], [1860, 990], [1990, 1000], [2060, 945], [2190, 945], [2270, 1070], [2335, 960], [2330, 860], [2480, 800], [2609, 790], [2609, 2300], [2560, 2262], [2475, 2262], [2445, 2370], [2370, 2400], [2345, 2500], [2250, 2540], [2210, 2590], [2150, 2690], [2120, 2790], [2085, 2850], [2075, 2930], [1690, 2940], [1640, 2905], [1500, 2895], [1480, 2700], [1490, 2560], [1400, 2470], [1375, 2330], [1325, 2240], [1315, 2110], [1400, 2025], [1445, 2005], [1535, 2005], [1572, 1960], [1550, 1890], [1545, 1690], [1590, 1560], [1575, 1510], [1490, 1500], [1495, 1300]],
  rock: [[2609, 2400], [2530, 2440], [2500, 2560], [2420, 2585], [2300, 2600], [2170, 2650], [2090, 2745], [2110, 2765], [2300, 2700], [2480, 2675], [2609, 2630]],
  bc: [[2425, 2405], [2465, 2415], [2470, 2465], [2420, 2510], [2380, 2490], [2385, 2440]],
  si: [[380, 2225], [480, 2195], [535, 2290], [525, 2420], [420, 2570], [260, 2760], [130, 2900], [50, 2900], [60, 2780], [125, 2600], [110, 2420], [210, 2270]],
  ri: [[1475, 1075], [1488, 1075], [1490, 1290], [1477, 1290]],
  wards: [[1420, 835], [1500, 850], [1510, 960], [1470, 1020], [1445, 950]],
  rik: [[1820, 790], [1890, 770], [1920, 820], [1850, 850]],
  gov: [[1080, 2205], [1130, 2195], [1140, 2235], [1090, 2255]],
  city: [[2150, 400], [2180, 390], [2190, 470], [2165, 480]],
};
const PARK = {
  'Central Park': [[785, 912], [1060, 912], [1060, 1155], [785, 1155]],
  'Van Cortlandt Park': [[830, 20], [1020, 20], [1020, 150], [830, 190]],
  'Bronx Park': [[1330, 300], [1560, 250], [1560, 440], [1380, 520]],
  'Pelham Bay Park': [[1930, 20], [2120, 20], [2110, 230], [1960, 240]],
  'Flushing Meadows': [[2330, 1130], [2440, 1050], [2490, 1240], [2430, 1400], [2370, 1390]],
  'Forest Park': [[2120, 1750], [2250, 1660], [2360, 1730], [2350, 1800], [2200, 1860]],
  gr3: [[1770, 2330], [1925, 2330], [1985, 2400], [1930, 2450], [1800, 2450], [1740, 2390]],
  gr2: [[2220, 2580], [2260, 2550], [2330, 2510], [2290, 2430], [2200, 2470]],
  gr4: [[1625, 2430], [1690, 2470], [1740, 2510], [1720, 2580], [1625, 2490]],
  gr1: [[250, 2440], [330, 2380], [390, 2450], [300, 2540], [220, 2560]],
};
const TXT = [
  // text, x, y, size, letter spacing, angle, kind
  ['MANHATTAN', 1010, 1035, 0, 0, 0, 'none'],
  ['THE BRONX', 1385, 205, 46, 6, 0, 'boro'], ['QUEENS', 1900, 1480, 60, 12, 0, 'boro'], ['BROOKLYN', 2290, 1990, 0, 0, 0, 'none'],
  ['BROOKLYN', 1660, 2010, 0, 0, 0, 'none'], ['MANHATTAN', 505, 1130, 46, 12, -90, 'water2'], ['BROOKLYN', 2270, 2420, 0, 6, 0, 'none'],
  ['STATEN ISLAND', 215, 2360, 34, 4, 0, 'boro'], ['NEW JERSEY', 230, 1740, 32, 7, 0, 'boro2'],
  ['Hudson River', 540, 760, 30, 5, -78, 'water'], ['East River', 1545, 1590, 24, 3, -60, 'water'], ['Upper Bay', 760, 2330, 40, 7, 0, 'water'],
  ['Atlantic Ocean', 2290, 2860, 40, 7, 0, 'water'], ['Jamaica Bay', 2390, 2330, 0, 3, 0, 'none'], ['Long Island Sound', 2370, 640, 36, 5, -38, 'water'],
  ['Lower Bay', 860, 2790, 40, 7, 0, 'water'], ['Harlem River', 940, 545, 0, 1, 45, 'none'],
  ['LaGuardia', 2095, 990, 21, 0, 0, 'air'], ['JFK Airport', 2553, 2195, 21, 0, -90, 'air'],
];

async function draw(D) {
  const { W, H, COL, OF, SAME, LINK, CH, RUNS, LAND, PARK, TXT, data, FORCE } = D;
  await document.fonts.ready;
  const cv = Object.assign(document.createElement('canvas'), { width: W, height: H });
  document.body.append(cv);
  const g = cv.getContext('2d');
  const F = 'Inter, sans-serif';
  const key = (s) => SAME[s] || s;
  // lay the stops out along each piece
  const pos = {}, laneAt = {}, order = {};
  for (const [name, c] of Object.entries(CH)) {
    const it = c.s.map((t) => { const [id, p] = t.split('@'); return { id, p: p && p.split(',').map(Number) }; });
    const pts = it.filter((x) => x.p), poly = pts.map((x) => x.p), cum = [0];
    for (let i = 1; i < poly.length; i++) cum.push(cum[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]));
    const at = (d) => { let i = 1; while (i < cum.length - 1 && cum[i] < d) i++; const u = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1), a = poly[i - 1], b = poly[i]; return { p: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], i }; };
    let k = -1;
    it.forEach((x) => { if (x.p) x.d = cum[++k]; });
    const st = it.filter((x) => x.id);
    for (let i = 0; i < st.length; i++) if (st[i].d === undefined) { let j = i; while (st[j].d === undefined) j++; const a = st[i - 1]?.d || 0; for (let m = i; m < j; m++) st[m].d = a + ((st[j].d - a) * (m - i + 1)) / (j - i + 1); }
    c.poly = poly; c.st = st;
    st.forEach((x) => {
      const q = at(x.d), a = poly[q.i - 1], b = poly[q.i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      pos[x.id] ||= q.p;
      (laneAt[x.id] ||= []).push({ c, n: [-(b[1] - a[1]) / l, (b[0] - a[0]) / l] });
    });
  }
  const PITCH = 15, LWD = 13;
  // aliases so a run can go backwards, or over part of a piece
  const rev = (n, lanes) => ({ lanes: lanes || [...CH[n].lanes].reverse(), poly: [...CH[n].poly].reverse() });
  Object.assign(CH, {
    jj2: rev('jj'), jb2: rev('jb'), wil2: rev('wil'), wilr: rev('wil'), ast2: rev('ast'), n602: rev('n60'), q22: rev('q2'), t632: rev('t63'), q572: rev('q57'),
    ful0: { lanes: ['B'], poly: CH.ful.poly.slice(-2) }, mb1: { lanes: CH.mb.lanes, poly: CH.mb.poly.slice(-2) },
  });
  const isect = (p, d, q, e) => { const k = d[0] * e[1] - d[1] * e[0]; const t = ((q[0] - p[0]) * e[1] - (q[1] - p[1]) * e[0]) / k; return [p[0] + d[0] * t, p[1] + d[1] * t]; };
  const paths = RUNS.map(([col, names]) => {
    const seg = [];
    for (const n of names.split(' ')) {
      const c = CH[n], i = c.lanes.indexOf(col), o = (i - (c.lanes.length - 1) / 2) * PITCH;
      if (i < 0) throw new Error(n + ' has no ' + col);
      for (let k = 1; k < c.poly.length; k++) {
        const a = c.poly[k - 1], b = c.poly[k], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (l < 1) continue;
        const d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], N = [-d[1], d[0]];
        seg.push({ a: [a[0] + N[0] * o, a[1] + N[1] * o], b: [b[0] + N[0] * o, b[1] + N[1] * o], d, l, raw: a });
      }
    }
    const P = [seg[0].a];
    for (let k = 1; k < seg.length; k++) {
      const s = seg[k - 1], t = seg[k], cr = s.d[0] * t.d[1] - s.d[1] * t.d[0], dot = s.d[0] * t.d[0] + s.d[1] * t.d[1];
      if (Math.abs(cr) > 0.2) P.push(isect(s.b, s.d, t.a, t.d));
      else if (dot > 0 && Math.hypot(s.b[0] - t.a[0], s.b[1] - t.a[1]) > 1) P.push([s.b[0] - s.d[0] * 10, s.b[1] - s.d[1] * 10], [t.a[0] + t.d[0] * 10, t.a[1] + t.d[1] * 10]);
      else if (dot < 0) P.push(s.b, t.a);
    }
    P.push(seg.at(-1).b);
    return { col, P };
  });
  const trace = (c, P, R = 26) => {
    c.beginPath(); c.moveTo(...P[0]);
    for (let i = 1; i < P.length - 1; i++) {
      const a = P[i - 1], b = P[i], d = P[i + 1], r = Math.min(R, Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.49, Math.hypot(d[0] - b[0], d[1] - b[1]) * 0.49);
      c.arcTo(...b, ...d, r * (Math.abs((b[0]-a[0])*(d[1]-b[1])-(b[1]-a[1])*(d[0]-b[0])) < 1 ? 0 : 1));
    }
    c.lineTo(...P.at(-1));
  };
  const blob = (P, r = 34) => { g.beginPath(); const n = P.length; const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; g.moveTo(...m(P[n - 1], P[0])); for (let i = 0; i < n; i++) { const e = m(P[i], P[(i + 1) % n]); const l = Math.min(Math.hypot(P[i][0]-P[(i+n-1)%n][0],P[i][1]-P[(i+n-1)%n][1]),Math.hypot(P[i][0]-P[(i+1)%n][0],P[i][1]-P[(i+1)%n][1]))/2; g.arcTo(...P[i], ...e, Math.min(r, l * 0.8)); g.lineTo(...e); } g.closePath(); };

  // ---- ground
  g.fillStyle = '#a9cfe3'; g.fillRect(0, 0, W, H);
  g.lineJoin = 'round';
  for (const [w, c] of [[34, 'rgba(255,255,255,.16)'], [16, 'rgba(255,255,255,.26)']]) { g.lineWidth = w; g.strokeStyle = c; for (const p of Object.values(LAND)) { blob(p); g.stroke(); } }
  for (const [k, p] of Object.entries(LAND)) { blob(p, k === 'ri' ? 6 : 34); g.fillStyle = k === 'nj' ? '#e3e2da' : k === 'man' ? '#fbf6e6' : '#f5f0de'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#8fb4c6'; g.stroke(); }
  g.fillStyle = '#c3dfa9'; for (const p of Object.values(PARK)) { blob(p, 22); g.fill(); }
  // borough line between Brooklyn and Queens
  g.setLineDash([3, 11]); g.lineCap = 'round'; g.lineWidth = 4; g.strokeStyle = '#b9b19a'; g.beginPath(); g.moveTo(1580, 1548); g.lineTo(1760, 1560); g.lineTo(1920, 1640); g.lineTo(2110, 1880); g.lineTo(2330, 1950); g.lineTo(2425, 2020); g.lineTo(2440, 2260); g.stroke(); g.setLineDash([]);
  const text = (t, x, y, size, sp, ang, fill, font) => { g.save(); g.translate(x, y); g.rotate((ang * Math.PI) / 180); g.font = font(size); g.letterSpacing = sp + 'px'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fill; g.fillText(t, 0, 0); g.restore(); };
  const mask = Object.assign(document.createElement('canvas'), { width: W, height: H }), m = mask.getContext('2d', { willReadFrequently: true });
  const hold = (x, y, w, h) => { m.fillStyle = '#f00'; m.fillRect(x, y, w, h); };
  for (const [t, x, y, s, sp, a, k] of TXT) {
    if (k === 'none') continue;
    text(t, x, y, s, sp, a, { boro: '#a59d86', boro2: '#aeaa9c', water: '#6f9fb9', water2: '#6f9fb9', air: '#7a7a70' }[k], (z) => `${k.startsWith('boro') || k === 'water2' ? 800 : k === 'air' ? 600 : 'italic 500'} ${z}px ${F}`);
    if (a === 0) { g.font = `800 ${s}px ${F}`; const w = g.measureText(t).width + sp * t.length; m.globalAlpha = 0.4; hold(x - w / 2, y - s * 0.45, w, s * 0.9); m.globalAlpha = 1; }
  }
  g.fillStyle = '#5f8a48';
  for (const [k, p] of Object.entries(PARK)) if (!k.startsWith('gr')) {
    const cx = p.reduce((a, q) => a + q[0], 0) / p.length, cy = p.reduce((a, q) => a + q[1], 0) / p.length, off = { 'Forest Park': [0, 0], 'Marine Park': [0, 0], 'Van Cortlandt Park': [0, 0], 'Pelham Bay Park': [-3, 0], 'Bronx Park': [20, 0], 'Green-Wood': [0, 0] }[k] || [0, 0];
    const L = k.split(' '); m.globalAlpha = 0.4; hold(cx + off[0] - 45, cy + off[1] - L.length * 13, 90, L.length * 26); m.globalAlpha = 1; L.forEach((w, i) => text(w, cx + off[0], cy + off[1] + (i - (L.length - 1) / 2) * 26, k === 'Central Park' ? 30 : 21, 0, 0, '#5f8a48', (z) => `italic 600 ${z}px ${F}`));
  }

  // ---- which routes stop where
  const serves = {}, skips = {};
  for (const r of data.routes) { const c = OF[r.id]; for (const p of r.p) for (const s of p.s) { const k = key(s); ((serves[k] ||= {})[c] ||= new Set()).add(r.id); } }
  // a stop is an express stop if a train of the same colour passes a neighbouring one without stopping
  const express = new Set();
  const seqs = {};
  for (const r of data.routes) (seqs[OF[r.id]] ||= []).push(...r.p.filter((p) => p.n > 5).map((p) => ({ r: r.id, s: p.s.map(key) })));
  for (const L of Object.values(seqs)) for (const a of L) for (const b of L) if (a.r !== b.r) for (let i = 1; i < a.s.length; i++) {
    const u = b.s.indexOf(a.s[i - 1]), v = b.s.indexOf(a.s[i]);
    if (u >= 0 && v >= 0 && Math.abs(u - v) > 1) { express.add(a.s[i - 1]); express.add(a.s[i]); }
  }
  const ends = new Set(data.routes.flatMap((r) => r.p.filter((p) => p.n > 5).flatMap((p) => [key(p.s[0]), key(p.s.at(-1))])));

  // ---- lines
  g.lineJoin = 'round'; g.lineCap = 'butt';
  for (const { P } of paths) { trace(g, P); g.lineWidth = LWD + 6; g.strokeStyle = 'rgba(255,253,244,.95)'; g.stroke(); }
  for (const { col, P } of paths) { trace(g, P); g.lineWidth = LWD; g.strokeStyle = COL[col]; g.stroke(); trace(m, P); m.lineWidth = LWD + 4; m.strokeStyle = '#f00'; m.stroke(); }
  // ferry
  g.setLineDash([10, 9]); g.lineWidth = 3; g.strokeStyle = '#5d8ea9'; g.beginPath(); g.moveTo(915, 2150); g.lineTo(870, 2220); g.lineTo(640, 2285); g.lineTo(490, 2250); g.stroke(); g.setLineDash([]);
  text('Staten Island Ferry (free)', 690, 2247, 18, 0, -15, '#3f7490', (z) => `italic 600 ${z}px ${F}`);

  // ---- transfers and dots
  const big = new Set([...new Set(Object.values(SAME))]);
  const capsule = (a, b, r, fill) => { g.lineCap = 'round'; g.lineWidth = r * 2; g.strokeStyle = fill; g.beginPath(); g.moveTo(...a); g.lineTo(b[0] + 0.01, b[1]); g.stroke(); };
  const links = LINK.map((l) => l.split('-').map((s) => pos[key(s)]));
  LINK.forEach((l) => l.split('-').some((s) => !pos[key(s)]) && console.log('>no place for ' + l));
  links.forEach(([a, b]) => capsule(a, b, 7, '#16181b'));
  const marks = {};
  for (const [id, q] of Object.entries(pos)) {
    const sv = serves[id]; if (!sv) { console.log('>no service ' + id); continue; }
    const dots = [];
    for (const e of laneAt[id]) e.c.lanes.forEach((c, i) => { if (sv[c]) { const o = (i - (e.c.lanes.length - 1) / 2) * PITCH; dots.push([q[0] + e.n[0] * o, q[1] + e.n[1] * o]); } });
    let span = [q, q], best = 0; for (const a of dots) for (const b of dots) { const l = Math.hypot(a[0] - b[0], a[1] - b[1]); if (l > best) { best = l; span = [a, b]; } }
    if (!best && dots.length) span = [dots[0], dots[0]];
    const kind = big.has(id) || links.some((l) => l.includes(q)) ? 'x' : express.has(id) || ends.has(id) ? 'e' : 'l';
    marks[id] = { span, kind };
    m.lineCap = 'round'; m.lineWidth = 26; m.strokeStyle = '#f00'; m.beginPath(); m.moveTo(...span[0]); m.lineTo(span[1][0] + 0.01, span[1][1]); m.stroke();
    if (kind === 'x') { capsule(...span, 12.5, '#16181b'); capsule(...span, 9, '#fff'); }
    else if (kind === 'e') { capsule(...span, 9.6, '#16181b'); capsule(...span, 6.6, '#fff'); }
    else capsule(...span, 5.6, '#16181b');
  }
  links.forEach(([a, b]) => { capsule(a, b, 3.6, '#fff'); m.lineWidth = 14; m.beginPath(); m.moveTo(...a); m.lineTo(...b); m.stroke(); });

  // ---- title and key
  const roundBox = (x, y, w, h, r, f) => { g.fillStyle = f; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  roundBox(0, 0, 520, 250, [0, 0, 26, 0], '#15181d'); hold(0, 0, 540, 262);
  g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff'; g.font = `800 82px ${F}`; g.letterSpacing = '-3px'; g.fillText('Subway', 38, 104); g.fillText('Map', 38, 186); g.letterSpacing = '0px';
  g.font = `500 21px ${F}`; g.fillStyle = '#c9ccd1'; g.fillText('New York City, all lines, all stops', 40, 224);
  ['R', 'G', 'P', 'B', 'O', 'Y', 'I', 'J', 'C'].forEach((c, i) => { g.fillStyle = COL[c]; g.fillRect((i * 520) / 9, 250, 520 / 9 + 1, 12); });
  const bullet = (x, y, r, id) => { const R = data.routes.find((q) => q.id === id), ex = /X$/.test(id); g.save(); g.translate(x, y); g.fillStyle = COL[OF[id]]; g.beginPath(); if (ex) { g.moveTo(0, -r * 1.2); g.lineTo(r * 1.2, 0); g.lineTo(0, r * 1.2); g.lineTo(-r * 1.2, 0); } else g.arc(0, 0, r, 0, 7); g.fill(); g.fillStyle = OF[id] === 'Y' ? '#111' : '#fff'; const n = id === 'SI' ? 'SIR' : R.name.replace('X', ''); g.font = `700 ${r * (n.length > 1 ? 0.86 : 1.35)}px ${F}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText(n, 0, r * (n.length > 1 ? 0.32 : 0.49)); g.restore(); };
  roundBox(24, 300, 400, 1276, 14, 'rgba(255,255,255,.82)'); hold(24, 300, 400, 1276);
  let y = 346; g.fillStyle = '#16181b'; g.font = `800 28px ${F}`; g.fillText('Where the lines go', 44, y); y += 22;
  const names = { GS: ['Times Sq', 'Grand Central'], FS: ['Franklin Av', 'Prospect Park'], H: ['Broad Channel', 'Rockaway Park'], SI: ['St George', 'Tottenville'] };
  for (const id of ['1', '2', '3', '4', '5', '6', '7', 'A', 'C', 'E', 'B', 'D', 'F', 'M', 'G', 'J', 'Z', 'L', 'N', 'Q', 'R', 'W', 'GS', 'FS', 'H', 'SI']) {
    const r = data.routes.find((q) => q.id === id), far = (d) => r.p.filter((p) => p.dir === d).sort((a, b) => b.s.length - a.s.length)[0].to;
    const [a, b] = names[id] || [far('0'), far('1')].map((t) => t.replace(/ ?-.*(Blvd|Pkwy)$/, '').split('-')[0].replace('Brooklyn Bridge', 'Brooklyn Bridge'));
    y += 36; bullet(62, y - 7, 15, id); g.fillStyle = '#16181b'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; let z = 19; do { g.font = `500 ${z}px ${F}`; z -= 0.5; } while (g.measureText(a + ' – ' + b).width > 318); g.fillText(a + ' – ' + b, 90, y);
  }
  y += 30; g.fillStyle = '#c9c6ba'; g.fillRect(44, y - 8, 360, 2); y += 30;
  const row = (f, t, s) => { f(66, y - 7); g.fillStyle = '#16181b'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.font = `600 19px ${F}`; g.fillText(t, 104, y); if (s) { y += 23; g.font = `400 16px ${F}`; g.fillStyle = '#4b4e52'; g.fillText(s, 104, y); } y += 34; };
  const ln = (c, x, yy) => { g.lineCap = 'butt'; g.lineWidth = 13; g.strokeStyle = COL[c]; g.beginPath(); g.moveTo(x - 24, yy); g.lineTo(x + 24, yy); g.stroke(); };
  row((x, v) => { ln('R', x, v); capsule([x, v], [x, v], 5.6, '#16181b'); }, 'Local stop', 'Express trains pass it');
  row((x, v) => { ln('R', x, v); capsule([x, v], [x, v], 9.6, '#16181b'); capsule([x, v], [x, v], 6.6, '#fff'); }, 'Express stop or end of the line', 'Local and express trains stop');
  row((x, v) => { capsule([x - 14, v], [x + 14, v], 7, '#16181b'); for (const q of [-14, 14]) { capsule([x + q, v], [x + q, v], 11.5, '#16181b'); capsule([x + q, v], [x + q, v], 8.3, '#fff'); } capsule([x - 14, v], [x + 14, v], 3.4, '#fff'); }, 'Free transfer');
  row((x, v) => { g.font = `800 17px ${F}`; g.fillStyle = '#16181b'; g.textAlign = 'center'; g.fillText('A C', x, v + 6); }, 'Trains that stop here by day');
  console.log('>legend ends ' + y);
  g.font = `500 16px ${F}`; g.fillStyle = '#5d5b52'; g.textAlign = 'left';
  ['Not to scale: Manhattan is drawn wide so', 'you can read it, and up is not quite north.', 'Late at night and at weekends trains change.', 'Read the posters and listen to the crew.'].forEach((t, i) => g.fillText(t, 40, 1832 + i * 24)); hold(30, 1810, 380, 110);
  g.font = `500 15px ${F}`; g.fillStyle = '#4f7c94'; ['An original drawing made for this game. It is not an MTA map.', 'Stations and routes from the MTA’s open timetable data.'].forEach((t, i) => g.fillText(t, 700, 2955 + i * 20)); hold(690, 2935, 470, 50);

  // ---- station names
  const names2 = {}; for (const [id, v] of Object.entries(data.stops)) (names2[key(id)] ||= []).push(v.n);
  const complex = {}; const root = (k) => (complex[k] ? root(complex[k]) : k);
  LINK.forEach((l) => { const [a, b] = l.split('-').map((s) => root(key(s))); if (a !== b) complex[b] = a; });
  const short = { 'Jamaica Center-York College': 'Jamaica Center', 'Coney Island-Stillwell Av': 'Coney Island-Stillwell Av', '42 St-Port Authority Bus Terminal': '42 St-Port Authority', 'Prospect Park': 'Prospect Park', 'Broadway-Lafayette St': 'Broadway-Lafayette', '81 St-Museum of Natural History': '81 St-Museum' , 'Sutphin Blvd-Archer Av-JFK Airport': 'Sutphin Blvd-JFK AirTrain','Lexington Av/63 St':'Lexington Av/63 St','President St-Medgar Evers College':'President St','Franklin Av-Medgar Evers College':'Franklin Av','W 4 St-Wash Sq':'W 4 St-Wash Sq'};
  const sortR = (a) => [...a].filter((r) => !/X$/.test(r)).map((r) => ({ GS: 'S', FS: 'S', H: 'S', SI: '' })[r] ?? r).sort((x, y) => (x > y ? 1 : -1));
  const jobs = [], seen = {};
  for (const id of Object.keys(marks)) {
    const rt = sortR(new Set(Object.values(serves[id]).flatMap((s) => [...s]))).join(' ');
    const list = [...new Set(names2[id])].map((n) => short[n] || n);
    // one label per name in a complex
    const R = root(id);
    let use = list.filter((n) => !(seen[R + n] && seen[R + n].rt.push(rt)));
    if (FORCE[id]?.skip) use = [];
    if (!use.length) continue;
    const nm = use.sort((a, b) => b.length - a.length)[0];
    const j = { id, nm, rt: [rt], extra: use.slice(1) }; seen[R + nm] = j; jobs.push(j);
  }
  const FS_ = 19;
  for (const j of jobs) {
    j.kind = marks[j.id].kind; j.size = (j.kind === 'x' ? 20.5 : 19) + (FORCE[j.id]?.big || 0); j.w8 = j.kind === 'l' ? 500 : 700;
    j.rts = [...new Set(j.rt.join(' ').split(' '))].filter(Boolean).sort().join(' ');
    let L = [j.nm]; if (j.nm.length > 15 && j.nm.includes('-')) { const i = j.nm.indexOf('-'); L = [j.nm.slice(0, i), j.nm.slice(i + 1)]; } else if (j.nm.length > 17 && j.nm.includes(' ')) { const w = j.nm.split(' '); const c = Math.ceil(w.length / 2); L = [w.slice(0, c).join(' '), w.slice(c).join(' ')]; }
    if (FORCE[j.id]?.one) L = [j.nm]; if (FORCE[j.id]?.L) L = FORCE[j.id].L;
    j.L = L; g.font = `${j.w8} ${j.size}px ${F}`; j.ws = L.map((t) => g.measureText(t).width); g.font = `800 ${j.size * 0.74}px ${F}`; j.rw = j.rts ? g.measureText(j.rts).width + 7 : 0;
    // routes sit after the last line, or below when long
    j.under = j.rts.length > 9; if (j.under) { j.w = Math.max(...j.ws, j.rw); j.h = (L.length + 0.85) * j.size * 1.04; } else { j.w = Math.max(...j.ws.slice(0, -1), j.ws.at(-1) + j.rw); j.h = L.length * j.size * 1.04; }
  }
  const px = m.getImageData(0, 0, W, H).data, occ = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) occ[i] = px[i * 4 + 3] > 200 ? 2 : px[i * 4 + 3] > 60 ? 1 : 0;
  const LW = Math.ceil(W / 4), lab = new Uint16Array(LW * Math.ceil(H / 4)), li = (x, y) => (y >> 2) * LW + (x >> 2);
  const cands = (j) => {
    const { span } = marks[j.id], xs = [span[0][0], span[1][0]], ys = [span[0][1], span[1][1]], x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, r = 14, s = Math.SQRT1_2;
    const c = [
      ['r', x1 + r, cy, 0, 0, 'l', 0], ['l', x0 - r, cy, 0, 0, 'r', 0.5],
      ['rd', x1 + r - 3, cy + j.h * 0.34, 0, 0, 'l', 2], ['ru', x1 + r - 3, cy - j.h * 0.34, 0, 0, 'l', 2], ['ld', x0 - r + 3, cy + j.h * 0.34, 0, 0, 'r', 2.5], ['lu', x0 - r + 3, cy - j.h * 0.34, 0, 0, 'r', 2.5],
      ['t', cx, y0 - r - j.h / 2 + 3, 0, 0, 'c', 3], ['b', cx, y1 + r + j.h / 2 - 3, 0, 0, 'c', 3],
      ['ne', cx + 9, y0 - 12, -45, 0, 'l', 4], ['sw', cx - 9, y1 + 12, -45, 0, 'r', 5], ['se', cx + 9, y1 + 12, 45, 0, 'l', 6], ['nw', cx - 9, y0 - 12, 45, 0, 'r', 7],
      ['br', x1 + 5, y1 + r + j.h / 2 - 3, 0, 0, 'l', 4], ['bl', x0 - 5, y1 + r + j.h / 2 - 3, 0, 0, 'r', 4], ['tr', x1 + 5, y0 - r - j.h / 2 + 3, 0, 0, 'l', 4], ['tl', x0 - 5, y0 - r - j.h / 2 + 3, 0, 0, 'r', 4],
    ];
    for (const [k, dx, dy, a, al, b] of [['ne', 9, -12, -30, 'l', 4.5], ['se', 9, 12, 30, 'l', 6.5], ['sw', -9, 12, -30, 'r', 5.5], ['nw', -9, -12, 30, 'r', 7.5]]) c.push([k, cx + dx + Math.sign(dx) * 3, cy + dy + (y1 - y0) / 2 * Math.sign(dy), a, 0, al, b]);
    for (const [k, x, al, b] of [['r', x1 + r, 'l', 5], ['l', x0 - r, 'r', 5.5]]) for (const d of [-1, 1]) c.push([k, x - (al === 'l' ? 4 : -4), cy + d * j.h * 0.6, 0, 0, al, b]);
    for (const [k, y, b] of [['t', y0 - r - j.h / 2 + 3, 6], ['b', y1 + r + j.h / 2 - 3, 6]]) for (const d of [-0.25, 0.25]) c.push([k, cx + d * j.w, y, 0, 0, 'c', b]);
    return c.map(([k, x, y, a, , al, bias]) => ({ k, x, y, a: (a * Math.PI) / 180, al, bias }));
  };
  const each = (j, c, f, pad = 0) => { const C = Math.cos(c.a), S = Math.sin(c.a), u0 = (c.al === 'l' ? 0 : c.al === 'r' ? -j.w : -j.w / 2) - pad, v0 = -j.h / 2 - pad; for (let u = u0; u <= u0 + j.w + pad * 2; u += 3) for (let v = v0; v <= v0 + j.h + pad * 2; v += 3) { const x = (c.x + u * C - v * S) | 0, y = (c.y + u * S + v * C) | 0; f(x, y); } };
  const cost = (j, c) => { let k = 0, n = 0; each(j, c, (x, y) => { n++; if (x < 8 || y < 8 || x >= W - 8 || y >= H - 8) k += 8; else { const o = occ[y * W + x]; k += o === 2 ? 3 : o * 0.7; if (lab[li(x, y)]) k += 9; } }); const want = FORCE[j.id]?.k; return (k / (j.h / 3)) * 3 + c.bias + (want ? (want === c.k ? -500 : 0) : 0); };
  const put = (j, c, v) => each(j, c, (x, y) => { if (x >= 0 && y >= 0 && x < W && y < H) lab[li(x, y)] += v; });
  const spread = (j) => cands(j).map((c) => cost(j, c)).sort((a, b) => a - b);
  jobs.forEach((j) => { const s = spread(j); j.pri = s[2] - s[0]; });
  jobs.sort((a, b) => (b.kind === 'x') - (a.kind === 'x') || b.pri - a.pri);
  // settle the names by annealing: each in turn takes its best side, with a little less chance every round
  let seed = 7; const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const j of jobs) { j.C = cands(j).map((c) => ({ c, base: 0 })); }
  let best = Infinity;
  const total = () => { let t = 0; for (const j of jobs) { put(j, j.c, -1); t += cost(j, j.c); put(j, j.c, 1); } return t; };
  const N = D.quick ? 40 : 260;
  for (let pass = 0; pass < N; pass++) {
    const T = pass > N - 6 ? 0 : 26 * (1 - pass / N) ** 2;
    for (const j of jobs) { if (j.c) put(j, j.c, -1); let b = null; for (const { c } of j.C) { const k = cost(j, c) + rand() * T; if (!b || k < b.v) b = { v: k, c }; } j.c = b.c; j.v = b.v; put(j, j.c, 1); }
    if (pass > N * 0.6) { const t = total(); if (t < best) { best = t; for (const j of jobs) j.keep = j.c; } }
  }
  for (const j of jobs) { put(j, j.c, -1); j.c = j.keep; put(j, j.c, 1); }
  for (const j of jobs) { put(j, j.c, -1); j.v = cost(j, j.c); put(j, j.c, 1); }
  console.log('>total ' + best.toFixed(0));
  const bad = [];
  const fx = FORCE;
  for (const j of jobs) {
    if (j.v > 9) bad.push(`${j.id} ${j.nm} ${j.c.k} ${j.v.toFixed(0)}`);
    const c = j.c, [dx, dy] = fx[j.id]?.d || [0, 0]; g.save(); g.translate(c.x + dx, c.y + dy); g.rotate(c.a); g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.letterSpacing = '0px'; g.lineJoin = 'round';
    const lh = j.size * 1.04, top = -j.h / 2;
    for (const st of [1, 0]) j.L.forEach((t, i) => {
      const last = i === j.L.length - 1, w = j.ws[i] + (last && !j.under ? j.rw : 0), x = c.al === 'l' ? 0 : c.al === 'r' ? -w : -w / 2, yy = top + lh * (i + 0.8);
      const p = (T, X, Y) => { if (st) { g.lineWidth = 5; g.strokeStyle = 'rgba(251,246,230,.88)'; g.strokeText(T, X, Y); } else { g.fillStyle = '#14161a'; g.fillText(T, X, Y); } };
      g.font = `${j.w8} ${j.size}px ${F}`; p(t, x, yy);
      if (last && j.rts) { g.font = `800 ${j.size * 0.74}px ${F}`; if (j.under) p(j.rts, c.al === 'l' ? 0 : c.al === 'r' ? -j.rw + 7 : (-j.rw + 7) / 2, yy + lh * 0.82); else p(j.rts, x + j.ws[i] + 7, yy); }
    });
    g.restore();
  }
  console.log('>labels ' + jobs.length + ' poor: ' + bad.join(' | '));
  // bullets where a line ends
  const E = {}; for (const r of data.routes) { if (/X$/.test(r.id)) continue; for (const p of r.p) if (p.n > 20 || r.id === 'Z') (E[key(p.s.at(-1))] ||= new Set()).add(r.id); }
  const O2 = new Uint8Array(W * H); // keep the bullets off the names
  for (const [id, s] of Object.entries(E)) {
    const { span } = marks[id], R = 15, n = s.size, off = fx[id]?.e; const q = [(span[0][0] + span[1][0]) / 2, (span[0][1] + span[1][1]) / 2];
    let b = null; for (let a = 0; a < 16; a++) for (const d of [34, 46, 60, 80]) for (const v of [0, 1]) { const t = (a * Math.PI) / 8, x = q[0] + Math.cos(t) * (d + (v ? 0 : (n - 1) * 16 * Math.abs(Math.cos(t)))), yy = q[1] + Math.sin(t) * (d + (v ? (n - 1) * 16 * Math.abs(Math.sin(t)) : 0)); let k = d; for (let i = 0; i < n; i++) { const X = x + (v ? 0 : (i - (n - 1) / 2) * 33), Y = yy + (v ? (i - (n - 1) / 2) * 33 : 0); for (let u = -18; u <= 18; u += 4) for (let w = -18; w <= 18; w += 4) { const xx = (X + u) | 0, zz = (Y + w) | 0; if (xx < 4 || zz < 4 || xx > W - 4 || zz > H - 4) k += 9; else k += (occ[zz * W + xx] === 2 ? 2 : 0) + (lab[li(xx, zz)] ? 2 : 0) + O2[zz * W + xx] * 3; } } if (!b || k < b.k) b = { k, x, y: yy, v }; }
    [...s].forEach((r, i) => { const X = b.x + (b.v ? 0 : (i - (n - 1) / 2) * 33), Y = b.y + (b.v ? (i - (n - 1) / 2) * 33 : 0); capsule([X, Y], [X, Y], R + 3, '#fffdf4'); bullet(X, Y, R, r); for (let u = -18; u <= 18; u++) for (let w = -18; w <= 18; w++) O2[((Y + w) | 0) * W + ((X + u) | 0)] = 1; });
  }
  g.strokeStyle = '#15181d'; g.lineWidth = 6; g.strokeRect(3, 3, W - 6, H - 6);
  const out = {}; for (const id of Object.keys(data.stops)) { const k = key(id), q = marks[k]; if (!q) { console.log('>missing ' + id); continue; } out[id] = [+((q.span[0][0] + q.span[1][0]) / 2 / W).toFixed(4), +((q.span[0][1] + q.span[1][1]) / 2 / H).toFixed(4)]; }
  // each route's own path, for lighting up the line you are on
  const proj = (P, q) => { let b = { d: 1e9 }; for (let i = 1; i < P.length; i++) { const [x, y] = P[i - 1], u = P[i][0] - x, v = P[i][1] - y, t = Math.max(0, Math.min(1, ((q[0] - x) * u + (q[1] - y) * v) / (u * u + v * v || 1))), d = Math.hypot(x + u * t - q[0], y + v * t - q[1]); if (d < b.d) b = { d, i, t, p: [x + u * t, y + v * t] }; } return b; };
  const lines = {};
  for (const r of data.routes) {
    const L = [];
    const done = new Set();
    for (const p of r.p) {
      const S = p.s.map(key), l = [];
      for (let k = 1; k < S.length; k++) {
        const e = [S[k - 1], S[k]].sort().join(), A = pos[S[k - 1]], B = pos[S[k]]; if (done.has(e)) { if (l.length) L.push(l.splice(0)); continue; } done.add(e);
        let best = null; for (const q of paths) if (q.col === OF[r.id]) { const a = proj(q.P, A), b = proj(q.P, B); if (Math.max(a.d, b.d) > 24) continue; const f = a.i + a.t <= b.i + b.t, mid = f ? q.P.slice(a.i, b.i) : q.P.slice(b.i, a.i).reverse(), s = [a.p, ...mid, b.p]; let len = 0; for (let i = 1; i < s.length; i++) len += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]); if (!best || len < best.len) best = { len, s }; }
        if (!best) console.log('>no path ' + r.id + ' ' + e); (l.length ? l.push(...best?.s.slice(1) || [B]) : l.push(...(best?.s || [A, B])));
      }
      if (l.length) L.push(l);
    }
    lines[r.id] = L.map((l) => l.filter((p, i) => !i || Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) > 2).map((p) => p.map(Math.round)).flat());
  }
  return { out: { size: [W, H], stops: out, lines }, png: cv.toDataURL('image/png') };
}
// Hand corrections to the automatic lettering: k = side, L = how to split it, skip = no name.
const FORCE = JSON.parse(fs.existsSync(new URL('./map-labels.json', import.meta.url)) ? fs.readFileSync(new URL('./map-labels.json', import.meta.url)) : '{}');
const data = JSON.parse(fs.readFileSync(LINES));
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage();
p.on('console', (m) => m.text().startsWith('>') && console.log(m.text().slice(1)));
await p.setContent('<body style="margin:0;font-family:Inter">.<b>.</b><i>.</i></body>');
const r = await p.evaluate(`(${draw})(${JSON.stringify({ W, H, COL, OF, SAME, LINK, CH, RUNS, LAND, PARK, TXT, data, FORCE })})`);
await b.close();
const png = Buffer.from(r.png.split(',')[1], 'base64');
fs.writeFileSync(OUT + '/map.png', png);
await sharp(png).webp({ quality: 78, effort: 6, smartSubsample: true }).toFile(OUT + '/map.webp');
fs.writeFileSync(OUT + '/map.json', JSON.stringify(r.out));
console.log('map.webp', fs.statSync(OUT + '/map.webp').size, 'map.json', fs.statSync(OUT + '/map.json').size);
