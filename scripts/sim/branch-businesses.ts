/**
 * Enterprises with production sites, their own shops and large wholesale buyers
 * — used by scripts/simulate-branches.ts. Every enterprise is a different line of
 * business; all names are fictional.
 */
export type BranchDef = { name: string; kind: "production" | "trade" | "warehouse" };
/** [name, unit, cost per unit, min stock] */
export type RawDef = [string, string, number, number];
export type ProductDef = {
  name: string;
  unit: string;
  /** shop price */
  price: number;
  /** wholesale discount, 0.12 = 12 % below the shop price */
  disc: number;
  /** [raw index, quantity per unit] */
  recipe: [number, number][];
  /** units made per production run (per day) */
  make: [number, number];
};
export type BuyerDef = {
  name: string;
  /** credit limit in base currency */
  limit: number;
  /** payment term, days */
  term: number;
  /** order size in units of one product */
  order: [number, number];
  /** pays on time / ~20 days late / pays rarely and partly */
  pays: "on_time" | "late" | "bad";
  /** invoices issued in this currency (base currency when omitted) */
  currency?: string;
  /** share of the order paid up front */
  prepay?: number;
};
export type StaffDef = [string, string, "monthly" | "daily", number, number];

export type Enterprise = {
  name: string;
  sector: string;
  base: string;
  branches: BranchDef[];
  raw: RawDef[];
  products: ProductDef[];
  buyers: BuyerDef[];
  /** retail receipts per shop per day and units per receipt line */
  receipts: [number, number];
  lineQty: [number, number];
  /** wholesale orders per day */
  orders: [number, number];
  /** monthly rent per branch, base currency */
  rent: number;
  staff: StaffDef[];
};

const P = (name: string, unit: string, price: number, disc: number, recipe: [number, number][], make: [number, number]): ProductDef => ({
  name, unit, price, disc, recipe, make,
});

export const ENTERPRISES: Enterprise[] = [
  {
    name: "Oq Non Kombinati",
    sector: "Non va pishiriqlar",
    base: "UZS",
    branches: [
      { name: "Non sexi (Chilonzor)", kind: "production" },
      { name: "Do'kon — Chorsu", kind: "trade" },
      { name: "Do'kon — Yunusobod", kind: "trade" },
      { name: "Do'kon — Sergeli", kind: "trade" },
    ],
    raw: [["Un (oliy nav)", "kg", 6200, 400], ["Xamirturush", "kg", 38000, 10], ["Shakar", "kg", 13500, 50], ["O'simlik yog'i", "l", 21000, 40]],
    products: [
      P("Patir non", "dona", 6000, 0.15, [[0, 0.3], [1, 0.004], [3, 0.01]], [700, 900]),
      P("Buxanka", "dona", 4500, 0.15, [[0, 0.45], [1, 0.005]], [400, 550]),
      P("Bulochka", "dona", 3000, 0.18, [[0, 0.08], [2, 0.015], [3, 0.008]], [500, 700]),
    ],
    buyers: [
      { name: "Baraka supermarketlar tarmog'i", limit: 60_000_000, term: 14, order: [250, 450], pays: "on_time" },
      { name: "Maktab oshxonalari birlashmasi", limit: 25_000_000, term: 30, order: [150, 300], pays: "late" },
      { name: "Yo'lbo'yi kafelar", limit: 6_000_000, term: 7, order: [60, 120], pays: "bad" },
    ],
    receipts: [25, 40], lineQty: [1, 4], orders: [1, 3], rent: 9_000_000,
    staff: [["Xolmatov Anvar", "Novvoy", "daily", 220_000, 0], ["Rasulova Dilnoza", "Xamirchi", "daily", 180_000, 0], ["Karimov Sardor", "Sotuvchi", "monthly", 4_200_000, 1], ["Nazarova Gulnora", "Sotuvchi", "monthly", 4_200_000, 2], ["Tursunov Bekzod", "Sotuvchi", "monthly", 4_000_000, 3], ["Qodirov Aziz", "Direktor", "monthly", 12_000_000, 0]],
  },
  {
    name: "Toza Sut Zavodi",
    sector: "Sut mahsulotlari",
    base: "UZS",
    branches: [
      { name: "Sut zavodi (Qibray)", kind: "production" },
      { name: "Sovutgichli ombor", kind: "warehouse" },
      { name: "Firma do'koni — Mirobod", kind: "trade" },
      { name: "Firma do'koni — Olmazor", kind: "trade" },
    ],
    raw: [["Xom sut", "l", 5200, 1500], ["Zakvaska", "kg", 95000, 5], ["Qadoq (paket)", "dona", 450, 3000], ["Tuz", "kg", 2500, 20]],
    products: [
      P("Sut 1 l (3.2%)", "dona", 13000, 0.12, [[0, 1.05], [2, 1]], [900, 1200]),
      P("Kefir 1 l", "dona", 14500, 0.12, [[0, 1.05], [1, 0.002], [2, 1]], [500, 700]),
      P("Pishloq (brinza)", "kg", 78000, 0.1, [[0, 7], [1, 0.01], [3, 0.05]], [40, 60]),
    ],
    buyers: [
      { name: "Oila market — ulgurji", limit: 120_000_000, term: 10, order: [300, 600], pays: "on_time" },
      { name: "Bolalar bog'chalari kombinati", limit: 40_000_000, term: 30, order: [150, 300], pays: "late" },
      { name: "Shahar kafelari uyushmasi", limit: 15_000_000, term: 7, order: [80, 150], pays: "on_time", prepay: 0.3 },
    ],
    receipts: [20, 35], lineQty: [1, 3], orders: [1, 3], rent: 14_000_000,
    staff: [["Islomov Jamshid", "Texnolog", "monthly", 9_000_000, 0], ["Yusupova Malika", "Operator", "daily", 200_000, 0], ["Ergashev Ulug'bek", "Omborchi", "monthly", 5_500_000, 1], ["Hamidova Zarina", "Sotuvchi", "monthly", 4_300_000, 2], ["Abdullayev Otabek", "Sotuvchi", "monthly", 4_300_000, 3]],
  },
  {
    name: "Shirin Qandolat Fabrikasi",
    sector: "Qandolat",
    base: "UZS",
    branches: [
      { name: "Qandolat sexi", kind: "production" },
      { name: "Qandolat do'koni — Markaz", kind: "trade" },
      { name: "Qandolat do'koni — Samarqand darvoza", kind: "trade" },
    ],
    raw: [["Un", "kg", 6400, 200], ["Shakar", "kg", 13500, 200], ["Kakao", "kg", 145000, 20], ["Sariyog'", "kg", 98000, 40], ["Tuxum", "dona", 1400, 1500]],
    products: [
      P("Napoleon torti", "dona", 145000, 0.12, [[0, 0.6], [1, 0.4], [3, 0.35], [4, 6]], [25, 40]),
      P("Pechenye assorti", "kg", 52000, 0.15, [[0, 0.55], [1, 0.25], [3, 0.12], [4, 2]], [120, 180]),
      P("Shokoladli keks", "dona", 9000, 0.18, [[0, 0.06], [1, 0.03], [2, 0.008], [4, 0.5]], [400, 600]),
    ],
    buyers: [
      { name: "Bayram to'yxonalari", limit: 50_000_000, term: 21, order: [10, 25], pays: "late" },
      { name: "Kofe-xaus tarmog'i", limit: 30_000_000, term: 14, order: [150, 300], pays: "on_time" },
      { name: "Viloyat ulgurji bazasi", limit: 20_000_000, term: 30, order: [60, 120], pays: "bad" },
    ],
    receipts: [15, 30], lineQty: [1, 3], orders: [1, 2], rent: 10_000_000,
    staff: [["Sobirova Nilufar", "Qandolatchi", "monthly", 7_500_000, 0], ["Ahmedov Rustam", "Pishiruvchi", "daily", 210_000, 0], ["Umarova Feruza", "Sotuvchi", "monthly", 4_500_000, 1], ["Jo'rayev Sanjar", "Sotuvchi", "monthly", 4_500_000, 2]],
  },
  {
    name: "Mevali Sharbat MChJ",
    sector: "Sharbat quyish",
    base: "UZS",
    branches: [
      { name: "Quyish liniyasi (Parkent)", kind: "production" },
      { name: "Distribyutsiya ombori", kind: "warehouse" },
      { name: "Savdo nuqtasi — Bozor", kind: "trade" },
    ],
    raw: [["Olma konsentrati", "kg", 24000, 300], ["Shisha 1 l", "dona", 1900, 2000], ["Qopqoq", "dona", 250, 3000], ["Shakar", "kg", 13500, 100]],
    products: [
      P("Olma sharbati 1 l", "dona", 17000, 0.2, [[0, 0.22], [1, 1], [2, 1], [3, 0.04]], [1200, 1600]),
      P("Nektar 1 l", "dona", 15000, 0.2, [[0, 0.15], [1, 1], [2, 1], [3, 0.06]], [700, 1000]),
    ],
    buyers: [
      { name: "Respublika ulgurji savdo uyi", limit: 180_000_000, term: 21, order: [600, 1200], pays: "on_time" },
      { name: "Yo'l bo'yi zapravkalar tarmog'i", limit: 35_000_000, term: 14, order: [200, 400], pays: "late" },
      { name: "Andijon distribyutori", limit: 50_000_000, term: 30, order: [300, 600], pays: "bad" },
    ],
    receipts: [15, 25], lineQty: [2, 6], orders: [1, 3], rent: 12_000_000,
    staff: [["Mirzayev Davron", "Liniya operatori", "daily", 230_000, 0], ["Saidova Kamola", "Laborant", "monthly", 6_000_000, 0], ["Haydarov Elyor", "Logist", "monthly", 7_000_000, 1], ["Po'latova Shahnoza", "Sotuvchi", "monthly", 4_000_000, 2]],
  },
  {
    name: "Chinor Mebel Fabrikasi",
    sector: "Korpus mebel",
    base: "UZS",
    branches: [
      { name: "Mebel sexi (Yangiyo'l)", kind: "production" },
      { name: "Tayyor mahsulot ombori", kind: "warehouse" },
      { name: "Shou-rum — Buyuk Ipak yo'li", kind: "trade" },
      { name: "Shou-rum — Qo'yliq", kind: "trade" },
    ],
    raw: [["LDSP plita", "list", 410000, 60], ["Kromka", "m", 2600, 2000], ["Furnitura to'plami", "to'plam", 85000, 100], ["Oyna", "m²", 160000, 30]],
    products: [
      P("Shkaf-kupe 2 m", "dona", 6_900_000, 0.12, [[0, 6], [1, 35], [2, 2], [3, 2]], [4, 7]),
      P("Ofis stoli", "dona", 1_650_000, 0.15, [[0, 1.5], [1, 9], [2, 1]], [12, 20]),
      P("Kitob javoni", "dona", 1_100_000, 0.15, [[0, 1.2], [1, 8], [2, 0.5]], [10, 16]),
    ],
    buyers: [
      { name: "Silk Road mehmonxonalar guruhi", limit: 300_000_000, term: 45, order: [10, 25], pays: "on_time", prepay: 0.3 },
      { name: "Biznes-markaz quruvchisi", limit: 150_000_000, term: 30, order: [15, 30], pays: "late" },
      { name: "Viloyat mebel do'konlari", limit: 60_000_000, term: 21, order: [5, 12], pays: "bad" },
    ],
    receipts: [1, 4], lineQty: [1, 2], orders: [0, 2], rent: 18_000_000,
    staff: [["Normatov Shavkat", "Usta", "monthly", 9_500_000, 0], ["Valiyev Laziz", "Yig'uvchi", "daily", 260_000, 0], ["Ortiqov Ravshan", "Omborchi", "monthly", 5_500_000, 1], ["Qurbonova Madina", "Dizayner-sotuvchi", "monthly", 6_500_000, 2], ["Xasanov Doniyor", "Sotuvchi", "monthly", 6_000_000, 3]],
  },
  {
    name: "Charm Poyabzal Ishlab Chiqarish",
    sector: "Poyabzal",
    base: "UZS",
    branches: [
      { name: "Poyabzal sexi (Namangan)", kind: "production" },
      { name: "Brend do'kon — Toshkent", kind: "trade" },
      { name: "Brend do'kon — Namangan", kind: "trade" },
    ],
    raw: [["Tabiiy charm", "dm²", 1900, 3000], ["Taglik", "juft", 42000, 200], ["Yelim", "kg", 68000, 20], ["Ip va tugma", "to'plam", 3500, 300]],
    products: [
      P("Erkaklar tufli", "juft", 690000, 0.18, [[0, 28], [1, 1], [2, 0.04], [3, 1]], [25, 40]),
      P("Ayollar botinkasi", "juft", 820000, 0.18, [[0, 34], [1, 1], [2, 0.05], [3, 1]], [20, 30]),
      P("Bolalar sandali", "juft", 260000, 0.2, [[0, 12], [1, 1], [2, 0.02], [3, 1]], [30, 50]),
    ],
    buyers: [
      { name: "Moda savdo markazi", limit: 80_000_000, term: 30, order: [20, 50], pays: "on_time" },
      { name: "Qozog'iston distribyutori (USD)", limit: 120_000_000, term: 45, order: [40, 80], pays: "late", currency: "USD" },
      { name: "Bozor ulgurjichisi", limit: 15_000_000, term: 14, order: [10, 25], pays: "bad" },
    ],
    receipts: [4, 10], lineQty: [1, 2], orders: [0, 2], rent: 11_000_000,
    staff: [["Mamatov Ilhom", "Bichuvchi", "daily", 240_000, 0], ["Yo'ldosheva Sevara", "Tikuvchi", "daily", 200_000, 0], ["Rahimov Farrux", "Sotuvchi", "monthly", 5_000_000, 1], ["Sultonova Iroda", "Sotuvchi", "monthly", 4_500_000, 2]],
  },
  {
    name: "Ipak Libos Tekstil",
    sector: "Tikuvchilik (kiyim)",
    base: "UZS",
    branches: [
      { name: "Tikuv fabrikasi (Marg'ilon)", kind: "production" },
      { name: "Markaziy ombor", kind: "warehouse" },
      { name: "Kiyim do'koni — Farg'ona", kind: "trade" },
      { name: "Kiyim do'koni — Toshkent City", kind: "trade" },
    ],
    raw: [["Paxta mato", "m", 24000, 1500], ["Atlas mato", "m", 58000, 300], ["Ip", "g'altak", 9000, 300], ["Tugma/zamok", "to'plam", 2500, 2000]],
    products: [
      P("Erkaklar ko'ylagi", "dona", 210000, 0.25, [[0, 1.8], [2, 0.15], [3, 1]], [120, 180]),
      P("Atlas ko'ylak", "dona", 480000, 0.2, [[1, 3.2], [2, 0.2], [3, 1]], [40, 70]),
      P("Bolalar futbolkasi", "dona", 75000, 0.25, [[0, 0.7], [2, 0.08]], [200, 300]),
    ],
    buyers: [
      { name: "Rossiya importyori (USD)", limit: 400_000_000, term: 60, order: [300, 600], pays: "on_time", currency: "USD", prepay: 0.2 },
      { name: "Maktab formasi tenderi", limit: 120_000_000, term: 30, order: [200, 400], pays: "late" },
      { name: "Kichik butiklar tarmog'i", limit: 25_000_000, term: 21, order: [40, 90], pays: "bad" },
    ],
    receipts: [8, 18], lineQty: [1, 3], orders: [1, 2], rent: 16_000_000,
    staff: [["Toshmatova Muqaddas", "Tikuvchi", "daily", 190_000, 0], ["Nurmatova Oysha", "Tikuvchi", "daily", 190_000, 0], ["Xudoyberdiyev Alisher", "Texnolog", "monthly", 8_000_000, 0], ["G'aniyev Bobur", "Omborchi", "monthly", 5_000_000, 1], ["Ismoilova Lola", "Sotuvchi", "monthly", 4_500_000, 2], ["Qosimov Javohir", "Sotuvchi", "monthly", 5_000_000, 3]],
  },
  {
    name: "Halol Go'sht Kombinati",
    sector: "Go'sht mahsulotlari",
    base: "UZS",
    branches: [
      { name: "Kolbasa sexi", kind: "production" },
      { name: "Go'sht do'koni — Bodomzor", kind: "trade" },
      { name: "Go'sht do'koni — Qoraqamish", kind: "trade" },
      { name: "Go'sht do'koni — Beruniy", kind: "trade" },
    ],
    raw: [["Mol go'shti", "kg", 92000, 300], ["Tovuq go'shti", "kg", 36000, 300], ["Ziravorlar", "kg", 75000, 15], ["Qobiq (obolochka)", "m", 1800, 2000]],
    products: [
      P("Doktorskaya kolbasa", "kg", 98000, 0.12, [[0, 0.55], [1, 0.4], [2, 0.02], [3, 3]], [120, 180]),
      P("Tovuq sosiskasi", "kg", 58000, 0.15, [[1, 0.95], [2, 0.02], [3, 8]], [150, 220]),
      P("Qazi", "kg", 240000, 0.1, [[0, 1.7], [2, 0.04], [3, 1.5]], [20, 35]),
    ],
    buyers: [
      { name: "Gipermarket ulgurji bo'limi", limit: 150_000_000, term: 14, order: [80, 160], pays: "on_time" },
      { name: "Restoranlar xoldingi", limit: 70_000_000, term: 21, order: [30, 70], pays: "late" },
      { name: "Fast-fud nuqtalari", limit: 12_000_000, term: 7, order: [20, 40], pays: "bad" },
    ],
    receipts: [15, 30], lineQty: [1, 3], orders: [1, 2], rent: 12_000_000,
    staff: [["Raximov Akmal", "Qassob", "monthly", 7_000_000, 0], ["To'xtayev Sherzod", "Operator", "daily", 210_000, 0], ["Aliyeva Nodira", "Sotuvchi", "monthly", 4_500_000, 1], ["Begmatov Islom", "Sotuvchi", "monthly", 4_500_000, 2], ["Salimova Ra'no", "Sotuvchi", "monthly", 4_300_000, 3]],
  },
  {
    name: "Polimer Idish Zavodi",
    sector: "Plastik idishlar",
    base: "UZS",
    branches: [
      { name: "Quyish sexi (Chirchiq)", kind: "production" },
      { name: "Ulgurji ombor", kind: "warehouse" },
      { name: "Savdo nuqtasi — Abu Saxiy", kind: "trade" },
    ],
    raw: [["Polipropilen granula", "kg", 17500, 1000], ["Bo'yoq konsentrati", "kg", 62000, 30], ["Karton quti", "dona", 4200, 300]],
    products: [
      P("Chelak 10 l", "dona", 28000, 0.22, [[0, 0.65], [1, 0.006], [2, 0.05]], [600, 900]),
      P("Oziq-ovqat konteyneri 1 l", "dona", 6500, 0.25, [[0, 0.09], [2, 0.01]], [2000, 3000]),
      P("Tog'ora 40 l", "dona", 65000, 0.2, [[0, 1.6], [1, 0.012], [2, 0.1]], [150, 250]),
    ],
    buyers: [
      { name: "Xo'jalik mollari ulgurji bazasi", limit: 140_000_000, term: 21, order: [800, 1800], pays: "on_time" },
      { name: "Oziq-ovqat ishlab chiqaruvchilar", limit: 60_000_000, term: 30, order: [1000, 2500], pays: "late" },
      { name: "Qishloq do'konlari agenti", limit: 10_000_000, term: 14, order: [100, 300], pays: "bad" },
    ],
    receipts: [10, 20], lineQty: [2, 10], orders: [1, 3], rent: 13_000_000,
    staff: [["Ochilov Mansur", "Termoplast operatori", "daily", 230_000, 0], ["Eshonqulov Diyor", "Sozlovchi", "monthly", 8_500_000, 0], ["Musayeva Gulchehra", "Omborchi", "monthly", 5_000_000, 1], ["Ro'ziyev Asror", "Sotuvchi", "monthly", 4_200_000, 2]],
  },
  {
    name: "Rang-Barang Bo'yoq Kimyo",
    sector: "Lak-bo'yoq",
    base: "UZS",
    branches: [
      { name: "Bo'yoq zavodi", kind: "production" },
      { name: "Qurilish do'koni — Sebzor", kind: "trade" },
      { name: "Qurilish do'koni — Kuyluk", kind: "trade" },
    ],
    raw: [["Titan dioksidi", "kg", 34000, 300], ["Akril bog'lovchi", "kg", 27000, 400], ["Pigment", "kg", 88000, 40], ["Chelak 10 l (bo'sh)", "dona", 9500, 300]],
    products: [
      P("Emulsion bo'yoq 10 l", "dona", 245000, 0.15, [[0, 2.2], [1, 3.5], [2, 0.15], [3, 1]], [120, 180]),
      P("Fasad bo'yog'i 10 l", "dona", 360000, 0.15, [[0, 2.8], [1, 5.5], [2, 0.25], [3, 1]], [60, 100]),
    ],
    buyers: [
      { name: "Qurilish trest №3", limit: 200_000_000, term: 30, order: [80, 200], pays: "on_time" },
      { name: "Ta'mirlash kompaniyalari", limit: 50_000_000, term: 21, order: [30, 70], pays: "late" },
      { name: "Bozor rastalari", limit: 8_000_000, term: 7, order: [10, 25], pays: "bad" },
    ],
    receipts: [5, 12], lineQty: [1, 4], orders: [1, 2], rent: 11_000_000,
    staff: [["Davlatov Furqat", "Kimyogar", "monthly", 9_000_000, 0], ["Xoliqov Abror", "Aralashtiruvchi", "daily", 220_000, 0], ["Botirova Mohira", "Sotuvchi", "monthly", 4_500_000, 1], ["Yoqubov Nodir", "Sotuvchi", "monthly", 4_500_000, 2]],
  },
  {
    name: "Mustahkam Qurilish Bloklari",
    sector: "Beton bloklar",
    base: "UZS",
    branches: [
      { name: "Blok sexi (Zangiota)", kind: "production" },
      { name: "Savdo maydoni — Halqa yo'li", kind: "trade" },
      { name: "Savdo maydoni — Chirchiq", kind: "trade" },
    ],
    raw: [["Sement M400", "tonna", 1_150_000, 30], ["Qum", "m³", 120000, 80], ["Shag'al", "m³", 160000, 60], ["Plastifikator", "l", 18000, 100]],
    products: [
      P("Penoblok 600×300×200", "dona", 14500, 0.12, [[0, 0.008], [1, 0.02], [3, 0.03]], [2500, 3500]),
      P("Trotuar plitkasi", "m²", 78000, 0.15, [[0, 0.025], [1, 0.03], [2, 0.03], [3, 0.1]], [300, 450]),
      P("Bordyur", "dona", 42000, 0.15, [[0, 0.015], [1, 0.02], [2, 0.025]], [400, 600]),
    ],
    buyers: [
      { name: "Yangi Shahar quruvchilari", limit: 250_000_000, term: 30, order: [3000, 6000], pays: "on_time", prepay: 0.2 },
      { name: "Hokimiyat obodonlashtirish dasturi", limit: 120_000_000, term: 45, order: [200, 500], pays: "late" },
      { name: "Xususiy uy quruvchilar brigadasi", limit: 12_000_000, term: 14, order: [400, 900], pays: "bad" },
    ],
    receipts: [4, 10], lineQty: [20, 120], orders: [1, 2], rent: 9_000_000,
    staff: [["Normurodov Zafar", "Sex boshlig'i", "monthly", 9_000_000, 0], ["Sharipov Mirjalol", "Ishchi", "daily", 200_000, 0], ["Tog'ayev Sardor", "Ishchi", "daily", 200_000, 0], ["Hakimov Behruz", "Sotuv menejeri", "monthly", 6_000_000, 1], ["Rajabov Komil", "Sotuv menejeri", "monthly", 6_000_000, 2]],
  },
  {
    name: "Samarqand Choy Qadoqlash",
    sector: "Choy qadoqlash va eksport",
    base: "UZS",
    branches: [
      { name: "Qadoqlash sexi (Samarqand)", kind: "production" },
      { name: "Eksport ombori", kind: "warehouse" },
      { name: "Choyxona-do'kon — Registon", kind: "trade" },
    ],
    raw: [["Ko'k choy (quruq)", "kg", 54000, 300], ["Qora choy (quruq)", "kg", 62000, 300], ["Qadoq qutisi", "dona", 1800, 3000], ["Folga paket", "dona", 600, 5000]],
    products: [
      P("Ko'k choy 250 g", "dona", 32000, 0.2, [[0, 0.255], [2, 1], [3, 1]], [500, 800]),
      P("Qora choy 250 g", "dona", 35000, 0.2, [[1, 0.255], [2, 1], [3, 1]], [400, 700]),
    ],
    buyers: [
      { name: "Almaty choy distribyutori (USD)", limit: 220_000_000, term: 45, order: [600, 1200], pays: "on_time", currency: "USD" },
      { name: "Bishkek savdo uyi (USD)", limit: 90_000_000, term: 30, order: [300, 600], pays: "late", currency: "USD" },
      { name: "Mahalliy choyxonalar", limit: 10_000_000, term: 14, order: [40, 100], pays: "bad" },
    ],
    receipts: [10, 20], lineQty: [1, 4], orders: [1, 2], rent: 8_000_000,
    staff: [["Usmonov Bahodir", "Qadoqlovchi", "daily", 180_000, 0], ["Ibragimova Shoira", "Sifat nazoratchisi", "monthly", 6_500_000, 0], ["Mahmudov Oybek", "Eksport menejeri", "monthly", 9_000_000, 1], ["Tilavova Nigora", "Sotuvchi", "monthly", 4_000_000, 2]],
  },
];
