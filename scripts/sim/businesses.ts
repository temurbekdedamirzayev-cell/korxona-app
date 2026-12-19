/**
 * 50 distinct business profiles used by scripts/simulate-businesses.ts to
 * exercise every module of the platform with very different data shapes:
 * manufacturing, food, retail, wholesale, services, agriculture, import/export,
 * six base currencies, fractional units (kg, l, m², g), daily/monthly staff.
 *
 * Prices are in the company's base currency unless `buyCur` / `sellCur` say otherwise.
 */

/** [name, unit, price, minStock] */
export type Raw = [string, string, number, number];
/** recipe line: [raw index, quantity per one unit of output] */
export type Recipe = [number, number][];
export type Good =
  | { name: string; unit: string; price: number; recipe: Recipe; make: [number, number] }
  | { name: string; unit: string; price: number; cost: number };
/** [description, min, max] — service income per occurrence */
export type Service = [string, number, number];
/** [name, position, salary type, amount] */
export type Staff = [string, string, "monthly" | "daily", number];

export type Business = {
  name: string;
  sector: string;
  base: string;
  /** monthly rent — also scales all other expenses and opening balances */
  rent: number;
  raw?: Raw[];
  goods?: Good[];
  /** sales per day [min, max] */
  salesPerDay?: [number, number];
  /** quantity per sale line [min, max] */
  lineQty?: [number, number];
  services?: Service[];
  /** service operations per day [min, max] */
  servicesPerDay?: [number, number];
  /** extra foreign-currency account */
  fx?: string;
  /** purchases invoiced in this currency (import) */
  buyCur?: string;
  /** sales invoiced in this currency (export) */
  sellCur?: string;
  staff: Staff[];
  /** typical expense descriptions (auto-categorised by keywords) */
  spend: string[];
  /** natural-language command a user would type in Telegram / AI chat */
  say: string;
};

const M = 1_000_000;

export const BUSINESSES: Business[] = [
  {
    name: "«Tandir» non sexi", sector: "Nonvoyxona", base: "UZS", rent: 6 * M,
    raw: [["Un (1-nav)", "kg", 6500, 150], ["Xamirturush", "kg", 38000, 3], ["Tuz", "kg", 3000, 5], ["Kunjut", "kg", 45000, 3]],
    goods: [
      { name: "Patir non", unit: "dona", price: 6000, recipe: [[0, 0.35], [1, 0.005], [2, 0.006], [3, 0.01]], make: [120, 260] },
      { name: "Obi non", unit: "dona", price: 4000, recipe: [[0, 0.25], [1, 0.004], [2, 0.005]], make: [200, 400] },
    ],
    salesPerDay: [4, 8], lineQty: [20, 60],
    staff: [["Rustam Qobilov", "Novvoy", "daily", 180000], ["Anvar To'xtayev", "Novvoy yordamchisi", "daily", 120000], ["Gulnora Ergasheva", "Kassir", "monthly", 3500000]],
    spend: ["gaz to'lovi", "elektr", "dostavka benzin", "tozalash vositalari"], say: "chiqim 350 000 gaz",
  },
  {
    name: "«Ipak Yo'li» tikuvchilik", sector: "Tikuvchilik sexi", base: "UZS", rent: 9 * M,
    raw: [["Paxta mato", "m", 32000, 200], ["Ip", "g'altak", 9000, 50], ["Tugma", "dona", 400, 500], ["Zamok", "dona", 2500, 200]],
    goods: [
      { name: "Erkaklar ko'ylagi", unit: "dona", price: 185000, recipe: [[0, 1.8], [1, 0.3], [2, 8]], make: [20, 45] },
      { name: "Bolalar shimi", unit: "dona", price: 95000, recipe: [[0, 0.9], [1, 0.2], [3, 1]], make: [25, 60] },
      { name: "Ish kombinezoni", unit: "dona", price: 240000, recipe: [[0, 3.2], [1, 0.5], [2, 6], [3, 1]], make: [8, 20] },
    ],
    salesPerDay: [1, 4], lineQty: [5, 25],
    staff: [["Zulfiya Hasanova", "Bichuvchi", "monthly", 5500000], ["Dilfuza Karimova", "Tikuvchi", "daily", 170000], ["Nodira Saidova", "Tikuvchi", "daily", 170000], ["Shuhrat Aliev", "Sex boshlig'i", "monthly", 8000000]],
    spend: ["elektr energiya", "tikuv mashinasi ta'miri xizmat", "reklama instagram", "kanstovarlar"], say: "chiqim 1.2 mln mato tashish dostavka",
  },
  {
    name: "«OknaPro» plastik rom zavodi", sector: "PVX eshik-deraza", base: "UZS", rent: 15 * M,
    raw: [["PVX profil", "m", 48000, 300], ["Shisha paket", "m²", 210000, 40], ["Furnitura", "to'plam", 165000, 30], ["Germetik", "tuba", 28000, 40]],
    goods: [
      { name: "Deraza 1200×1400", unit: "dona", price: 2100000, recipe: [[0, 5.2], [1, 1.68], [2, 1], [3, 0.5]], make: [4, 12] },
      { name: "Balkon eshigi", unit: "dona", price: 2900000, recipe: [[0, 6.6], [1, 1.5], [2, 1], [3, 0.6]], make: [2, 6] },
    ],
    salesPerDay: [1, 3], lineQty: [1, 4],
    staff: [["Javlon Murodov", "Montajchi", "daily", 250000], ["Ulug'bek Sobirov", "Operator", "monthly", 7000000], ["Kamola Yo'ldosheva", "Menejer", "monthly", 6000000]],
    spend: ["elektr", "o'lchov uchun taksi", "target reklama", "ofis ijara"], say: "kirim 4.2 mln deraza o'rnatish xizmati",
  },
  {
    name: "«Shifo-Farm» dorixona", sector: "Dorixona", base: "UZS", rent: 7 * M,
    goods: [
      { name: "Paratsetamol 500mg", unit: "quti", price: 9000, cost: 6200 },
      { name: "Ibuprofen 400mg", unit: "quti", price: 21000, cost: 15500 },
      { name: "Vitamin C", unit: "quti", price: 32000, cost: 22000 },
      { name: "Tibbiy niqob", unit: "o'ram", price: 15000, cost: 9000 },
      { name: "Bint steril", unit: "dona", price: 6000, cost: 3500 },
      { name: "Insulin (sovutgich)", unit: "flakon", price: 185000, cost: 150000 },
    ],
    salesPerDay: [15, 35], lineQty: [1, 3],
    staff: [["Malika Rasulova", "Provizor", "monthly", 6000000], ["Sevara Tursunova", "Farmatsevt", "monthly", 4500000]],
    spend: ["elektr sovutgich", "kassa apparati xizmat", "soliq qqs"], say: "chiqim 120 000 internet",
  },
  {
    name: "«AquaShine» avtoyuvish", sector: "Avtoyuvish", base: "UZS", rent: 5 * M,
    raw: [["Avtoshampun", "l", 42000, 20], ["Vosk", "l", 95000, 5], ["Mikrofibra", "dona", 18000, 20]],
    services: [["Kuzov yuvish", 50000, 70000], ["Kompleks yuvish", 120000, 180000], ["Salon kimyoviy tozalash", 450000, 900000]],
    servicesPerDay: [15, 40],
    goods: [{ name: "Avtomobil xushbo'yi", unit: "dona", price: 25000, cost: 12000 }],
    salesPerDay: [1, 5], lineQty: [1, 2],
    staff: [["Bobur Ismoilov", "Yuvuvchi", "daily", 150000], ["Sherzod Qodirov", "Yuvuvchi", "daily", 150000], ["Akmal Rahimov", "Administrator", "monthly", 4500000]],
    spend: ["suv to'lovi", "elektr", "nasos ta'miri xizmat"], say: "kirim 900 000 salon tozalash xizmat",
  },
  {
    name: "CodeBridge Software LLC", sector: "IT autsorsing", base: "USD", rent: 2500, fx: "UZS",
    services: [["Web development (hourly)", 600, 2400], ["Mobile app milestone", 3000, 9000], ["Support retainer", 800, 1500]],
    servicesPerDay: [0, 2],
    staff: [["Timur Abdullaev", "Senior developer", "monthly", 3500], ["Aziza Nurmatova", "QA engineer", "monthly", 1600], ["Islom Raximov", "Junior developer", "monthly", 900]],
    spend: ["office rent", "internet", "aws hosting service", "linkedin marketing"], say: "income 1500$ website service",
  },
  {
    name: "«Qurilish Bozori» savdo", sector: "Qurilish mollari", base: "UZS", rent: 12 * M,
    goods: [
      { name: "Sement M400 (50kg)", unit: "qop", price: 68000, cost: 55000 },
      { name: "Armatura 12mm", unit: "tonna", price: 9800000, cost: 8900000 },
      { name: "G'isht", unit: "dona", price: 1200, cost: 900 },
      { name: "Gipsokarton list", unit: "list", price: 72000, cost: 58000 },
      { name: "Bo'yoq emulsiya 20kg", unit: "chelak", price: 310000, cost: 240000 },
    ],
    salesPerDay: [5, 14], lineQty: [1, 40],
    staff: [["Farhod Yuldashev", "Sotuvchi", "monthly", 5000000], ["Doniyor Hakimov", "Yuk ortuvchi", "daily", 160000], ["Otabek Nazarov", "Haydovchi", "daily", 200000]],
    spend: ["yoqilg'i benzin", "ombor ijara", "elektr"], say: "chiqim 800 ming benzin",
  },
  {
    name: "«Samarqand Darvoza» restorani", sector: "Restoran", base: "UZS", rent: 20 * M,
    raw: [["Mol go'shti", "kg", 105000, 20], ["Guruch (devzira)", "kg", 28000, 25], ["Sabzi", "kg", 5000, 30], ["O'simlik yog'i", "l", 22000, 15], ["Un", "kg", 6500, 20]],
    goods: [
      { name: "To'y oshi", unit: "porsiya", price: 45000, recipe: [[0, 0.12], [1, 0.15], [2, 0.12], [3, 0.04]], make: [60, 140] },
      { name: "Manti", unit: "porsiya", price: 38000, recipe: [[0, 0.15], [4, 0.1], [3, 0.01]], make: [40, 90] },
      { name: "Shashlik", unit: "six", price: 22000, recipe: [[0, 0.1]], make: [80, 180] },
    ],
    salesPerDay: [25, 60], lineQty: [1, 6],
    staff: [["Ilhom Oshpaz", "Bosh oshpaz", "monthly", 9000000], ["Sanjar Mahmudov", "Ofitsiant", "daily", 140000], ["Laylo Usmonova", "Ofitsiant", "daily", 140000], ["Botir Hamroyev", "Kassir", "monthly", 4500000]],
    spend: ["gaz", "elektr energiya", "tozalash vositalari", "reklama smm"], say: "расход 2.5 млн газ",
  },
  {
    name: "«Halol Go'sht» kombinati", sector: "Go'sht qayta ishlash", base: "UZS", rent: 18 * M,
    raw: [["Tirik qoramol (tana vazni)", "kg", 52000, 500], ["Ziravorlar", "kg", 60000, 10], ["Qobiq (obolochka)", "m", 3500, 300]],
    goods: [
      { name: "Kolbasa «Doktorskaya»", unit: "kg", price: 98000, recipe: [[0, 1.4], [1, 0.02], [2, 3]], make: [80, 200] },
      { name: "Qiyma", unit: "kg", price: 115000, recipe: [[0, 1.6]], make: [100, 250] },
      { name: "Sosiska", unit: "kg", price: 72000, recipe: [[0, 1.1], [1, 0.03], [2, 12]], make: [60, 150] },
    ],
    salesPerDay: [3, 8], lineQty: [10, 60],
    staff: [["Nurbek Safarov", "Texnolog", "monthly", 9500000], ["Hamid Ergashev", "Qassob", "daily", 230000], ["Odil Tojiyev", "Qassob", "daily", 230000], ["Mohira Xolmatova", "Laborant", "monthly", 5000000]],
    spend: ["sovutgich elektr", "veterinar xizmat", "refrijerator dostavka", "soliq"], say: "chiqim 3 mln veterinar xizmati",
  },
  {
    name: "«Oq Sut» sut zavodi", sector: "Sut mahsulotlari", base: "UZS", rent: 14 * M,
    raw: [["Xom sut", "l", 5200, 1000], ["Zakvaska", "kg", 180000, 2], ["Qadoq (paket)", "dona", 350, 3000]],
    goods: [
      { name: "Sut 3.2% (1 l)", unit: "dona", price: 11000, recipe: [[0, 1.02], [2, 1]], make: [600, 1200] },
      { name: "Qatiq 0.5 l", unit: "dona", price: 7500, recipe: [[0, 0.52], [1, 0.0005], [2, 1]], make: [400, 900] },
      { name: "Suzma", unit: "kg", price: 42000, recipe: [[0, 4.2], [1, 0.002]], make: [40, 120] },
    ],
    salesPerDay: [4, 10], lineQty: [40, 200],
    staff: [["Shavkat Bozorov", "Texnolog", "monthly", 8500000], ["Zarina Odilova", "Operator", "daily", 190000], ["Jahongir Aminov", "Haydovchi-ekspeditor", "daily", 210000]],
    spend: ["elektr", "refrijerator yoqilg'i", "laboratoriya tahlil xizmat"], say: "chiqim 650 000 benzin",
  },
  {
    name: "«Yashil Vodiy» issiqxona", sector: "Issiqxona (pomidor)", base: "UZS", rent: 4 * M,
    raw: [["Ko'chat", "dona", 2500, 500], ["Mineral o'g'it", "kg", 9000, 200], ["Tomchilatib sug'orish shlangi", "m", 1800, 500]],
    goods: [
      { name: "Pomidor (1-nav)", unit: "kg", price: 14000, recipe: [[0, 0.05], [1, 0.08], [2, 0.05]], make: [300, 900] },
      { name: "Bodring", unit: "kg", price: 9000, recipe: [[0, 0.04], [1, 0.06], [2, 0.04]], make: [200, 600] },
    ],
    salesPerDay: [2, 6], lineQty: [50, 300],
    staff: [["Ergash Bobo", "Agronom", "monthly", 6000000], ["Mavluda Opa", "Terimchi", "daily", 110000], ["Sobir Aka", "Terimchi", "daily", 110000]],
    spend: ["gaz isitish", "suv nasos elektr", "dostavka bozor"], say: "kirim 6 mln pomidor bozor",
  },
  {
    name: "«Paxtakor Tekstil» yigiruv", sector: "Ip yigirish", base: "UZS", rent: 40 * M, fx: "USD", sellCur: "USD",
    raw: [["Paxta tolasi", "tonna", 21500000, 20], ["Qadoq bobina", "dona", 1500, 2000]],
    goods: [{ name: "Paxta ipi Ne 30/1", unit: "tonna", price: 2950, recipe: [[0, 1.12], [1, 60]], make: [3, 9] }],
    salesPerDay: [0, 2], lineQty: [5, 20],
    staff: [["Abdulla Karimov", "Bosh muhandis", "monthly", 14000000], ["Sarvar Usmonov", "Operator", "daily", 220000], ["Kamol Ahmedov", "Operator", "daily", 220000], ["Feruza Ismoilova", "Sifat nazoratchisi", "monthly", 7000000]],
    spend: ["elektr energiya", "texnik xizmat", "soliq qqs", "eksport bojxona xizmat"], say: "chiqim 25 mln elektr",
  },
  {
    name: "«Qizil G'isht» zavodi", sector: "G'isht ishlab chiqarish", base: "UZS", rent: 10 * M,
    raw: [["Loy", "m³", 45000, 200], ["Qum", "m³", 60000, 50], ["Ko'mir", "tonna", 1300000, 20]],
    goods: [{ name: "Pishiq g'isht", unit: "ming dona", price: 1150000, recipe: [[0, 2.1], [1, 0.4], [2, 0.32]], make: [20, 45] }],
    salesPerDay: [1, 4], lineQty: [3, 15],
    staff: [["Mirzo Tursunov", "Pech ustasi", "monthly", 8000000], ["Qahramon Ali", "Ishchi", "daily", 170000], ["Sardor Vali", "Ishchi", "daily", 170000], ["Bahodir Eshmatov", "Ekskavatorchi", "daily", 260000]],
    spend: ["dizel yoqilg'i", "elektr", "texnika ta'mir xizmat"], say: "chiqim 4 mln dizel yoqilg'i",
  },
  {
    name: "«Mustahkam» beton qorish", sector: "Tayyor beton", base: "UZS", rent: 8 * M,
    raw: [["Sement", "tonna", 1100000, 60], ["Shag'al", "m³", 120000, 150], ["Qum", "m³", 70000, 100], ["Plastifikator", "l", 24000, 100]],
    goods: [
      { name: "Beton M300", unit: "m³", price: 820000, recipe: [[0, 0.33], [1, 0.8], [2, 0.45], [3, 1.5]], make: [60, 160] },
      { name: "Beton M200", unit: "m³", price: 690000, recipe: [[0, 0.26], [1, 0.82], [2, 0.5], [3, 1]], make: [40, 120] },
    ],
    salesPerDay: [2, 6], lineQty: [8, 40],
    staff: [["Erkin Sobirov", "Operator RBU", "monthly", 7500000], ["Nodir Haydovchi", "Mikser haydovchisi", "daily", 280000], ["Akrom Haydovchi", "Mikser haydovchisi", "daily", 280000]],
    spend: ["dizel benzin", "laboratoriya xizmat", "elektr"], say: "kirim 16.4 mln beton yetkazib berish xizmat",
  },
  {
    name: "«TransCargo» yuk tashish", sector: "Logistika", base: "UZS", rent: 6 * M, fx: "USD",
    services: [["Toshkent–Moskva reys", 28 * M, 42 * M], ["Shahar ichi yetkazish", 600000, 2 * M], ["Ombor xizmati", 1.5 * M, 4 * M]],
    servicesPerDay: [1, 4],
    staff: [["Shokir Haydovchi", "Fura haydovchisi", "monthly", 12000000], ["Alisher Haydovchi", "Fura haydovchisi", "monthly", 12000000], ["Dilshod Dispetcher", "Dispetcher", "monthly", 6000000]],
    spend: ["dizel yoqilg'i", "yo'l to'lovi", "shina ta'mir xizmat", "sug'urta"], say: "chiqim 300$ yo'l to'lovi",
  },
  {
    name: "EuroVoyage Tour GmbH", sector: "Turoperator", base: "EUR", rent: 1800, fx: "UZS",
    services: [["Samarkand–Bukhara 7 days tour", 1200, 2600], ["Visa support service", 60, 120], ["Hotel booking commission", 80, 300]],
    servicesPerDay: [1, 3],
    staff: [["Kristina Weber", "Tour manager", "monthly", 2800], ["Bekzod Guide", "Guide", "daily", 70], ["Nilufar Guide", "Guide", "daily", 70]],
    spend: ["office rent", "google ads marketing", "transport bus rental", "internet"], say: "expense 450 eur marketing ads",
  },
  {
    name: "«Bilim Nuri» o'quv markazi", sector: "O'quv markazi", base: "UZS", rent: 8 * M,
    services: [["IELTS kursi (oylik to'lov)", 700000, 900000], ["Matematika kursi", 450000, 550000], ["Bolalar ingliz tili", 400000, 500000]],
    servicesPerDay: [3, 12],
    goods: [{ name: "Darslik to'plami", unit: "dona", price: 120000, cost: 70000 }],
    salesPerDay: [0, 3], lineQty: [1, 2],
    staff: [["Mr. Jamshid", "IELTS o'qituvchi", "monthly", 9000000], ["Saida Ustoz", "Matematika o'qituvchi", "monthly", 6000000], ["Oydin Admin", "Administrator", "monthly", 3500000]],
    spend: ["reklama target", "kanstovarlar", "elektr internet"], say: "kirim 850 000 ielts kursi xizmat",
  },
  {
    name: "«Oq Tabassum» stomatologiya", sector: "Stomatologiya", base: "UZS", rent: 11 * M,
    raw: [["Plomba materiali", "shprits", 140000, 10], ["Anestetik", "ampula", 12000, 50], ["Bir martalik to'plam", "dona", 9000, 100]],
    services: [["Karies davolash", 350000, 650000], ["Tish tozalash", 250000, 400000], ["Implant o'rnatish", 6 * M, 9 * M]],
    servicesPerDay: [6, 15],
    staff: [["Dr. Rustamova", "Stomatolog", "monthly", 15000000], ["Dr. Nazarov", "Ortoped", "monthly", 14000000], ["Ra'no Hamshira", "Assistent", "monthly", 4500000]],
    spend: ["sterilizatsiya xizmat", "elektr", "reklama instagram", "soliq"], say: "kirim 7 mln implant xizmati",
  },
  {
    name: "«Malika» go'zallik saloni", sector: "Go'zallik saloni", base: "UZS", rent: 6 * M,
    services: [["Soch turmagi", 80000, 250000], ["Manikyur", 90000, 160000], ["Kosmetolog muolajasi", 250000, 600000]],
    servicesPerDay: [8, 20],
    goods: [{ name: "Professional shampun", unit: "dona", price: 145000, cost: 95000 }, { name: "Soch bo'yog'i", unit: "dona", price: 85000, cost: 52000 }],
    salesPerDay: [1, 4], lineQty: [1, 2],
    staff: [["Dilnoza Master", "Sartarosh", "daily", 200000], ["Shahnoza Master", "Manikyur ustasi", "daily", 180000], ["Kamila Admin", "Administrator", "monthly", 3800000]],
    spend: ["elektr suv", "reklama smm", "tozalash vositalari"], say: "kirim 450 ming soch xizmat",
  },
  {
    name: "«Atlet» fitness klubi", sector: "Fitnes klub", base: "UZS", rent: 22 * M,
    services: [["Oylik abonement", 450000, 650000], ["Shaxsiy trener mashg'uloti", 150000, 250000], ["Bir martalik tashrif", 50000, 60000]],
    servicesPerDay: [8, 25],
    goods: [{ name: "Protein kokteyl", unit: "porsiya", price: 35000, cost: 18000 }, { name: "Suv 0.5 l", unit: "dona", price: 5000, cost: 2200 }],
    salesPerDay: [5, 20], lineQty: [1, 3],
    staff: [["Sherzod Trener", "Trener", "monthly", 7000000], ["Madina Trener", "Fitnes instruktor", "monthly", 6000000], ["Azamat Admin", "Administrator", "monthly", 4000000]],
    spend: ["elektr konditsioner", "trenajyor ta'miri xizmat", "reklama", "suv"], say: "kirim 600 000 abonement",
  },
  {
    name: "«Registon Palace» mehmonxonasi", sector: "Mehmonxona", base: "UZS", rent: 30 * M, fx: "USD",
    services: [["Standart xona (sutka)", 650000, 850000], ["Lyuks xona (sutka)", 1.4 * M, 2 * M], ["Konferens-zal ijarasi", 3 * M, 6 * M]],
    servicesPerDay: [8, 22],
    goods: [{ name: "Minibar ichimlik", unit: "dona", price: 25000, cost: 11000 }],
    salesPerDay: [3, 10], lineQty: [1, 4],
    staff: [["Bahrom Menejer", "Bosh menejer", "monthly", 12000000], ["Zilola Resepshn", "Resepshn", "monthly", 5000000], ["Gavhar Xizmatchi", "Farrosh", "daily", 130000], ["Nargiza Xizmatchi", "Farrosh", "daily", 130000]],
    spend: ["elektr gaz", "kir yuvish xizmat", "booking komissiya marketing", "soliq"], say: "chiqim 150$ booking reklama",
  },
  {
    name: "«MobiMarket» telefonlar do'koni", sector: "Mobil telefonlar", base: "UZS", rent: 9 * M, fx: "USD", buyCur: "USD",
    goods: [
      { name: "Smartfon A55 128GB", unit: "dona", price: 4900000, cost: 330 },
      { name: "Smartfon Note 13 256GB", unit: "dona", price: 3600000, cost: 240 },
      { name: "Simsiz quloqchin", unit: "dona", price: 450000, cost: 22 },
      { name: "Himoya oynasi", unit: "dona", price: 50000, cost: 1.2 },
    ],
    salesPerDay: [3, 10], lineQty: [1, 2],
    staff: [["Javohir Sotuvchi", "Sotuvchi-konsultant", "monthly", 4500000], ["Muxlisa Kassir", "Kassir", "monthly", 3800000]],
    spend: ["reklama instagram", "elektr", "terminal xizmat haqi"], say: "chiqim 50$ reklama",
  },
  {
    name: "«Kitobxon» kitob do'koni", sector: "Kitob do'koni", base: "UZS", rent: 4 * M,
    goods: [
      { name: "O'tkan kunlar", unit: "dona", price: 65000, cost: 42000 },
      { name: "Bolalar ertaklari", unit: "dona", price: 48000, cost: 30000 },
      { name: "Ingliz tili lug'ati", unit: "dona", price: 120000, cost: 82000 },
      { name: "Daftar 96 varaq", unit: "dona", price: 9000, cost: 5200 },
    ],
    salesPerDay: [6, 18], lineQty: [1, 3],
    staff: [["Shoira Sotuvchi", "Sotuvchi", "monthly", 3800000]],
    spend: ["elektr", "kitob yetkazish dostavka", "reklama"], say: "chiqim 90 000 internet",
  },
  {
    name: "«Lola» gul do'koni", sector: "Gullar", base: "UZS", rent: 3.5 * M,
    goods: [
      { name: "Atirgul (Gollandiya)", unit: "dona", price: 18000, cost: 9500 },
      { name: "Lola", unit: "dona", price: 12000, cost: 6000 },
      { name: "Guldasta «Bahor»", unit: "dona", price: 350000, cost: 190000 },
    ],
    salesPerDay: [4, 14], lineQty: [1, 25],
    staff: [["Lola Florist", "Florist", "monthly", 4000000], ["Kurer Ali", "Kurer", "daily", 120000]],
    spend: ["yetkazish taksi", "elektr sovutgich", "qadoq qog'ozi kanstovar"], say: "kirim 1.5 mln guldasta",
  },
  {
    name: "«MotorDoc» avtoservis", sector: "Avtoservis", base: "UZS", rent: 7 * M,
    goods: [
      { name: "Motor moyi 5W-30 (4 l)", unit: "kanistra", price: 420000, cost: 330000 },
      { name: "Moy filtri", unit: "dona", price: 65000, cost: 42000 },
      { name: "Tormoz kolodkasi", unit: "to'plam", price: 280000, cost: 190000 },
    ],
    salesPerDay: [2, 7], lineQty: [1, 2],
    services: [["Moy almashtirish", 80000, 120000], ["Diagnostika", 150000, 300000], ["Dvigatel kapital ta'miri", 4 * M, 8 * M]],
    servicesPerDay: [3, 10],
    staff: [["Usta Rahmon", "Motorist", "monthly", 9000000], ["Usta Hasan", "Elektrik", "daily", 250000], ["Shogird Bekzod", "Shogird", "daily", 100000]],
    spend: ["elektr", "kompressor ta'miri xizmat", "chiqindi moy utilizatsiya xizmat"], say: "kirim 5 mln kapital ta'mir xizmat",
  },
  {
    name: "«Shirin Lahza» qandolatchilik", sector: "Qandolatchilik", base: "UZS", rent: 8 * M,
    raw: [["Un", "kg", 7000, 80], ["Shakar", "kg", 13000, 60], ["Sariyog'", "kg", 95000, 20], ["Tuxum", "dona", 1500, 600], ["Kakao", "kg", 120000, 5]],
    goods: [
      { name: "«Napoleon» torti", unit: "dona", price: 220000, recipe: [[0, 0.6], [1, 0.4], [2, 0.35], [3, 6]], make: [6, 15] },
      { name: "Shokoladli pirojniy", unit: "dona", price: 18000, recipe: [[0, 0.04], [1, 0.03], [2, 0.015], [3, 0.5], [4, 0.01]], make: [80, 200] },
      { name: "Pechenye", unit: "kg", price: 65000, recipe: [[0, 0.55], [1, 0.25], [2, 0.18], [3, 3]], make: [15, 40] },
    ],
    salesPerDay: [6, 15], lineQty: [1, 12],
    staff: [["Muhabbat Qandolatchi", "Qandolatchi", "monthly", 7000000], ["Zebo Yordamchi", "Yordamchi", "daily", 130000], ["Kurer Sanjar", "Kurer", "daily", 120000]],
    spend: ["gaz elektr", "qadoq qutilari kanstovar", "reklama smm"], say: "chiqim 270 ming taksi dostavka",
  },
  {
    name: "«Choyxona Import» ulgurji", sector: "Choy-qahva importi", base: "UZS", rent: 9 * M, fx: "USD", buyCur: "USD",
    goods: [
      { name: "Hind qora choyi (100 kg qop)", unit: "qop", price: 9800000, cost: 640 },
      { name: "Xitoy ko'k choyi (kg)", unit: "kg", price: 145000, cost: 9.2 },
      { name: "Qahva donasi Arabica (kg)", unit: "kg", price: 320000, cost: 19.5 },
    ],
    salesPerDay: [1, 5], lineQty: [1, 40],
    staff: [["Nodirbek Menejer", "Savdo menejeri", "monthly", 8000000], ["Omborchi Toshpo'lat", "Omborchi", "monthly", 4500000]],
    spend: ["bojxona xizmat", "ombor ijara", "yuk tashish dostavka", "soliq"], say: "chiqim 900$ bojxona xizmat",
  },
  {
    name: "«Qadam» poyabzal fabrikasi", sector: "Poyabzal", base: "UZS", rent: 12 * M,
    raw: [["Charm", "dm²", 4200, 3000], ["Taglik", "juft", 28000, 200], ["Yelim", "kg", 55000, 20], ["Ip (kapron)", "g'altak", 12000, 30]],
    goods: [
      { name: "Erkaklar tufli", unit: "juft", price: 520000, recipe: [[0, 22], [1, 1], [2, 0.08], [3, 0.05]], make: [20, 45] },
      { name: "Ayollar etik", unit: "juft", price: 780000, recipe: [[0, 38], [1, 1], [2, 0.12], [3, 0.08]], make: [10, 25] },
    ],
    salesPerDay: [1, 4], lineQty: [5, 20],
    staff: [["Usta Odil", "Bichuvchi", "monthly", 7500000], ["Usta Nurali", "Yig'uvchi", "daily", 210000], ["Usta Jamol", "Yig'uvchi", "daily", 210000]],
    spend: ["elektr", "uskunalar ta'mir xizmat", "reklama"], say: "chiqim 1.8 mln elektr",
  },
  {
    name: "«Xorazm Naqsh» gilam to'quvchilik", sector: "Gilamdo'zlik", base: "UZS", rent: 5 * M,
    raw: [["Jun ip", "kg", 140000, 60], ["Paxta asos ip", "kg", 45000, 30], ["Tabiiy bo'yoq", "kg", 210000, 5]],
    goods: [{ name: "Qo'lda to'qilgan gilam", unit: "m²", price: 3200000, recipe: [[0, 2.6], [1, 0.8], [2, 0.12]], make: [1, 3] }],
    salesPerDay: [0, 2], lineQty: [2, 12],
    staff: [["Gulbahor Usta", "To'quvchi", "monthly", 5000000], ["Oysha Usta", "To'quvchi", "monthly", 5000000], ["Hilola Shogird", "Shogird", "daily", 90000]],
    spend: ["elektr", "ko'rgazma marketing", "pochta dostavka"], say: "kirim 1200$ gilam turistga",
  },
  {
    name: "«Sof Tabiat» sovun ishlab chiqarish", sector: "Kosmetika (sovun)", base: "UZS", rent: 5 * M,
    raw: [["Kokos yog'i", "kg", 52000, 40], ["Ishqor (NaOH)", "kg", 18000, 15], ["Efir moyi", "ml", 900, 2000], ["Qadoq qutisi", "dona", 1200, 1000]],
    goods: [
      { name: "Lavandali sovun 100g", unit: "dona", price: 28000, recipe: [[0, 0.075], [1, 0.012], [2, 2], [3, 1]], make: [150, 400] },
      { name: "Shampun-bar 80g", unit: "dona", price: 35000, recipe: [[0, 0.06], [1, 0.01], [2, 3], [3, 1]], make: [80, 220] },
    ],
    salesPerDay: [3, 9], lineQty: [5, 60],
    staff: [["Iroda Texnolog", "Texnolog", "monthly", 6000000], ["Sabina Qadoqlovchi", "Qadoqlovchi", "daily", 120000]],
    spend: ["elektr", "sertifikatlash xizmat", "reklama instagram"], say: "chiqim 2 mln sertifikat xizmat",
  },
  {
    name: "«Chashma» ichimlik suvi", sector: "Suv quyish", base: "UZS", rent: 7 * M,
    raw: [["Preforma 19 l", "dona", 14000, 300], ["Qopqoq", "dona", 600, 2000], ["Filtr kartriji", "dona", 350000, 4], ["Preforma 1.5 l", "dona", 900, 5000]],
    goods: [
      { name: "Suv 19 l", unit: "baklashka", price: 18000, recipe: [[0, 0.05], [1, 1], [2, 0.002]], make: [200, 500] },
      { name: "Suv 1.5 l (6 dona)", unit: "blok", price: 21000, recipe: [[3, 6], [1, 6], [2, 0.001]], make: [150, 400] },
    ],
    salesPerDay: [5, 15], lineQty: [5, 60],
    staff: [["Ikrom Operator", "Operator", "monthly", 5500000], ["Haydovchi Murod", "Yetkazuvchi", "daily", 180000], ["Haydovchi Aziz", "Yetkazuvchi", "daily", 180000]],
    spend: ["elektr", "suv tahlili laboratoriya xizmat", "benzin dostavka"], say: "chiqim 540 000 benzin",
  },
  {
    name: "«Bol Ari» asalarichilik", sector: "Asalarichilik", base: "UZS", rent: 1.5 * M,
    raw: [["Shisha banka 1 kg", "dona", 4000, 200], ["Qand (ari ozuqasi)", "kg", 13000, 50]],
    goods: [{ name: "Tog' asali", unit: "kg", price: 150000, recipe: [[0, 1], [1, 0.4]], make: [10, 40] }],
    salesPerDay: [1, 6], lineQty: [1, 8],
    staff: [["Asalarichi Normat", "Asalarichi", "monthly", 4000000]],
    spend: ["benzin", "veterinar dori xizmat"], say: "kirim 750 ming asal",
  },
  {
    name: "«Oltin Baliq» baliqchilik xo'jaligi", sector: "Baliqchilik", base: "UZS", rent: 3 * M,
    raw: [["Baliq yemi (granula)", "kg", 11000, 1000], ["Chavaqa (malyok)", "dona", 900, 2000]],
    goods: [
      { name: "Zog'ora baliq", unit: "kg", price: 38000, recipe: [[0, 1.6], [1, 0.8]], make: [150, 400] },
      { name: "Oq amur", unit: "kg", price: 45000, recipe: [[0, 1.8], [1, 0.7]], make: [80, 200] },
    ],
    salesPerDay: [2, 6], lineQty: [20, 150],
    staff: [["Baliqchi Erkin", "Baliqchi", "daily", 150000], ["Baliqchi Hamdam", "Baliqchi", "daily", 150000], ["Qorovul Usmon", "Qorovul", "monthly", 2500000]],
    spend: ["nasos elektr", "suv ijara", "benzin"], say: "chiqim 5 mln yem dostavka",
  },
  {
    name: "«Parranda Plus» tuxum fabrikasi", sector: "Parrandachilik", base: "UZS", rent: 9 * M,
    raw: [["Kombikorm", "kg", 6200, 5000], ["Vitamin premiks", "kg", 48000, 50], ["Lotok (30 talik)", "dona", 900, 3000]],
    goods: [{ name: "Tovuq tuxumi (lotok 30)", unit: "lotok", price: 42000, recipe: [[0, 3.6], [1, 0.03], [2, 1]], make: [300, 650] }],
    salesPerDay: [4, 10], lineQty: [20, 120],
    staff: [["Zootexnik Bahrom", "Zootexnik", "monthly", 8000000], ["Ishchi Sobir", "Parrandachi", "daily", 150000], ["Ishchi Nodira", "Saralovchi", "daily", 140000]],
    spend: ["elektr ventilyatsiya", "veterinar xizmat", "gaz isitish"], say: "chiqim 1.4 mln veterinar xizmat",
  },
  {
    name: "«PrintMaster» matbaa", sector: "Bosmaxona", base: "UZS", rent: 9 * M,
    raw: [["Qog'oz A4 80g", "pachka", 52000, 100], ["Kartrij toner", "dona", 650000, 4], ["Ofset bo'yoq", "kg", 160000, 10]],
    goods: [
      { name: "Vizitka (100 dona)", unit: "to'plam", price: 60000, recipe: [[0, 0.02], [1, 0.002]], make: [30, 90] },
      { name: "Buklet A4 (1000 dona)", unit: "tiraj", price: 2600000, recipe: [[0, 4], [2, 1.2]], make: [1, 5] },
    ],
    salesPerDay: [2, 8], lineQty: [1, 20],
    services: [["Dizayn xizmati", 200000, 1500000]], servicesPerDay: [0, 3],
    staff: [["Dizayner Saida", "Dizayner", "monthly", 7000000], ["Pechatnik Rahim", "Pechatnik", "monthly", 6500000]],
    spend: ["elektr", "stanok ta'miri xizmat", "kanstovarlar"], say: "kirim 1.2 mln dizayn xizmat",
  },
  {
    name: "«Kreativ Media» reklama agentligi", sector: "Reklama agentligi", base: "UZS", rent: 10 * M, fx: "USD",
    services: [["SMM paket (oylik)", 4 * M, 9 * M], ["Video rolik", 6 * M, 18 * M], ["Billbord joylashtirish", 8 * M, 20 * M]],
    servicesPerDay: [0, 3],
    staff: [["Art-direktor Lobar", "Art-direktor", "monthly", 14000000], ["SMM Jasur", "SMM menejer", "monthly", 7000000], ["Videograf Timur", "Videograf", "daily", 400000]],
    spend: ["meta reklama byudjeti", "dasturiy ta'minot obuna xizmat", "internet", "taksi"], say: "chiqim 600$ meta reklama",
  },
  {
    name: "«Pravo Konsalt» yuridik firma", sector: "Yuridik konsalting", base: "RUB", rent: 180000, fx: "UZS",
    services: [["Konsultatsiya yurista", 5000, 15000], ["Ro'yxatdan o'tkazish xizmati (OOO)", 25000, 45000], ["Arbitraj ishini olib borish", 120000, 350000]],
    servicesPerDay: [1, 5],
    staff: [["Ivan Petrov", "Advokat", "monthly", 180000], ["Olga Smirnova", "Yurist", "monthly", 120000], ["Anna Sekretar", "Pomoshnik", "monthly", 60000]],
    spend: ["аренда офиса", "интернет", "реклама яндекс", "налог"], say: "расход 15000 аренда",
  },
  {
    name: "«Toza Kiyim» kir yuvish xizmati", sector: "Kir yuvish / ximchistka", base: "UZS", rent: 4 * M,
    raw: [["Kir yuvish kukuni", "kg", 26000, 30], ["Yumshatgich", "l", 21000, 20], ["Paket (qadoq)", "dona", 300, 500]],
    services: [["Kir yuvish (kg)", 15000, 60000], ["Ximchistka kostyum", 90000, 150000], ["Gilam yuvish (m²)", 120000, 400000]],
    servicesPerDay: [10, 30],
    staff: [["Operator Mahliyo", "Operator", "daily", 140000], ["Haydovchi Ravshan", "Yetkazuvchi", "daily", 160000]],
    spend: ["suv", "elektr", "mashina ta'miri xizmat", "benzin"], say: "kirim 300 000 gilam yuvish xizmat",
  },
  {
    name: "«Fix-It» elektronika ta'miri", sector: "Elektronika ta'miri", base: "UZS", rent: 3 * M,
    goods: [{ name: "Displey moduli", unit: "dona", price: 950000, cost: 620000 }, { name: "Akkumulyator", unit: "dona", price: 320000, cost: 190000 }, { name: "Zaryadlash porti", unit: "dona", price: 120000, cost: 45000 }],
    salesPerDay: [1, 5], lineQty: [1, 1],
    services: [["Ekran almashtirish ishi", 150000, 300000], ["Noutbuk tozalash", 200000, 350000], ["Platani ta'mirlash", 300000, 900000]],
    servicesPerDay: [2, 8],
    staff: [["Usta Bekmurod", "Ta'mirlash ustasi", "monthly", 7000000], ["Usta Farruh", "Ta'mirlash ustasi", "daily", 220000]],
    spend: ["elektr", "lehim stantsiyasi kanstovar", "reklama olx"], say: "kirim 250 ming ekran xizmat",
  },
  {
    name: "«AgroTexnika Ijara»", sector: "Qishloq xo'jaligi texnikasi ijarasi", base: "UZS", rent: 4 * M,
    services: [["Traktor ijarasi (smena)", 1.2 * M, 2 * M], ["Kombayn ijarasi (gektar)", 450000, 700000], ["Yer haydash xizmati", 600000, 1.1 * M]],
    servicesPerDay: [1, 5],
    staff: [["Mexanizator Qurbon", "Mexanizator", "daily", 250000], ["Mexanizator Toir", "Mexanizator", "daily", 250000], ["Hisobchi Gulshan", "Hisobchi", "monthly", 4000000]],
    spend: ["dizel yoqilg'i", "ehtiyot qism ta'mir xizmat", "sug'urta"], say: "chiqim 3.5 mln dizel",
  },
  {
    name: "Almaty Realty Group", sector: "Ko'chmas mulk agentligi", base: "KZT", rent: 650000, fx: "USD",
    services: [["Комиссия за продажу квартиры", 450000, 1800000], ["Аренда: комиссия", 120000, 300000], ["Оценка недвижимости услуга", 60000, 150000]],
    servicesPerDay: [0, 3],
    staff: [["Айгерим Риелтор", "Риелтор", "monthly", 450000], ["Данияр Риелтор", "Риелтор", "monthly", 450000], ["Сауле Офис", "Офис-менеджер", "monthly", 300000]],
    spend: ["аренда офиса", "реклама krisha.kz", "такси", "интернет"], say: "доход 900000 комиссия услуги",
  },
  {
    name: "«Zargar» zargarlik ustaxonasi", sector: "Zargarlik", base: "UZS", rent: 6 * M, fx: "USD", buyCur: "USD",
    raw: [["Oltin 585", "g", 58, 100], ["Kumush 925", "g", 1.1, 500], ["Fianit tosh", "dona", 0.8, 200]],
    goods: [
      { name: "Oltin uzuk", unit: "dona", price: 4200000, recipe: [[0, 3.8], [2, 3]], make: [2, 6] },
      { name: "Kumush sirg'a", unit: "juft", price: 380000, recipe: [[1, 6.5], [2, 2]], make: [5, 15] },
    ],
    salesPerDay: [0, 4], lineQty: [1, 2],
    staff: [["Zargar Ahmad", "Zargar", "monthly", 9000000], ["Sotuvchi Nigora", "Sotuvchi", "monthly", 4000000]],
    spend: ["qo'riqlash xizmat", "elektr", "reklama"], say: "chiqim 2.5 mln qo'riqlash xizmati",
  },
  {
    name: "«Metall Konstruksiya» payvandlash sexi", sector: "Metall konstruksiyalar", base: "UZS", rent: 8 * M,
    raw: [["Profil truba 40×40", "m", 32000, 500], ["List metall 2mm", "kg", 14500, 800], ["Elektrod", "kg", 38000, 30], ["Gruntovka", "l", 35000, 30]],
    goods: [
      { name: "Darvoza (temir)", unit: "dona", price: 6500000, recipe: [[0, 42], [1, 120], [2, 3], [3, 4]], make: [1, 3] },
      { name: "Panjara (m²)", unit: "m²", price: 420000, recipe: [[0, 6], [2, 0.3], [3, 0.4]], make: [10, 30] },
    ],
    salesPerDay: [0, 3], lineQty: [1, 15],
    staff: [["Payvandchi Hamza", "Payvandchi", "daily", 280000], ["Payvandchi Oybek", "Payvandchi", "daily", 280000], ["Bo'yoqchi Nurik", "Bo'yoqchi", "daily", 200000]],
    spend: ["elektr energiya", "kislorod gaz", "dostavka manipulyator"], say: "chiqim 900 ming kislorod",
  },
  {
    name: "«PlastiKo» plastik idishlar zavodi", sector: "Plastmassa", base: "UZS", rent: 13 * M, fx: "USD", buyCur: "USD",
    raw: [["Polipropilen granula", "kg", 1.35, 2000], ["Bo'yoq kontsentrati", "kg", 6.5, 50]],
    goods: [
      { name: "Chelak 10 l", unit: "dona", price: 26000, recipe: [[0, 0.62], [1, 0.006]], make: [300, 800] },
      { name: "Bir martalik idish (1000 dona)", unit: "karobka", price: 140000, recipe: [[0, 4.5], [1, 0.03]], make: [40, 110] },
    ],
    salesPerDay: [2, 7], lineQty: [20, 200],
    staff: [["Operator Sunnat", "Termoplastavtomat operatori", "daily", 210000], ["Operator Diyor", "Termoplastavtomat operatori", "daily", 210000], ["Muhandis Rustam", "Muhandis", "monthly", 9000000]],
    spend: ["elektr energiya", "press-forma ta'miri xizmat", "dostavka"], say: "chiqim 15 mln elektr",
  },
  {
    name: "Dubai Dry Fruits Trading", sector: "Quruq meva eksporti", base: "AED", rent: 9000, fx: "UZS", buyCur: "UZS",
    goods: [
      { name: "Mayiz (sabza) kg", unit: "kg", price: 14, cost: 28000 },
      { name: "O'rik qoqi kg", unit: "kg", price: 19, cost: 41000 },
      { name: "Yong'oq mag'zi kg", unit: "kg", price: 38, cost: 85000 },
    ],
    salesPerDay: [1, 4], lineQty: [100, 600],
    staff: [["Ahmed Manager", "Trade manager", "monthly", 14000], ["Sanjar Logist", "Logistics", "monthly", 8000]],
    spend: ["warehouse rent", "customs service", "transport delivery", "marketing"], say: "expense 2500 aed customs service",
  },
  {
    name: "«Quvonch» bolalar bog'chasi", sector: "Xususiy bog'cha", base: "UZS", rent: 12 * M,
    services: [["Oylik to'lov (to'liq kun)", 1.6 * M, 2.2 * M], ["Qo'shimcha to'garak", 250000, 400000]],
    servicesPerDay: [1, 6],
    staff: [["Tarbiyachi Muqaddas", "Tarbiyachi", "monthly", 5000000], ["Tarbiyachi Shoira", "Tarbiyachi", "monthly", 5000000], ["Oshpaz Saodat", "Oshpaz", "monthly", 4000000], ["Hamshira Dildora", "Hamshira", "monthly", 4200000]],
    spend: ["oziq-ovqat bozor", "elektr gaz", "o'yinchoqlar kanstovar", "tozalash vositalari"], say: "chiqim 2.3 mln oziq-ovqat",
  },
  {
    name: "«AvtoDetal» ehtiyot qismlar ulgurji", sector: "Avto ehtiyot qismlar", base: "UZS", rent: 11 * M, fx: "CNY", buyCur: "CNY",
    goods: [
      { name: "Amortizator (Cobalt)", unit: "dona", price: 450000, cost: 150 },
      { name: "Fara (Nexia 3)", unit: "dona", price: 680000, cost: 230 },
      { name: "Svecha to'plami", unit: "to'plam", price: 120000, cost: 32 },
      { name: "Tormoz diski", unit: "dona", price: 390000, cost: 128 },
    ],
    salesPerDay: [3, 9], lineQty: [1, 20],
    staff: [["Menejer Elyor", "Savdo menejeri", "monthly", 7500000], ["Omborchi Jasur", "Omborchi", "monthly", 4500000], ["Yuklovchi Ilyos", "Yuklovchi", "daily", 150000]],
    spend: ["bojxona xizmat", "ombor ijara", "yuk tashish dostavka"], say: "chiqim 4.5 mln bojxona",
  },
  {
    name: "«CyberZone» kompyuter klubi", sector: "Kiberklub", base: "UZS", rent: 7 * M,
    services: [["Soatbay o'yin", 15000, 40000], ["VIP xona (3 soat)", 120000, 180000], ["Turnir ishtirok badali", 50000, 100000]],
    servicesPerDay: [15, 45],
    goods: [{ name: "Energetik ichimlik", unit: "dona", price: 15000, cost: 9000 }, { name: "Chips", unit: "dona", price: 12000, cost: 7000 }],
    salesPerDay: [8, 25], lineQty: [1, 3],
    staff: [["Admin Shoxrux", "Administrator", "daily", 150000], ["Admin Anvar", "Administrator", "daily", 150000]],
    spend: ["elektr energiya", "internet", "kompyuter ta'miri xizmat"], say: "chiqim 3 mln elektr",
  },
  {
    name: "«LabTest» tibbiy laboratoriya", sector: "Tibbiy laboratoriya", base: "UZS", rent: 10 * M,
    raw: [["Reagent to'plami", "test", 18000, 300], ["Probirka", "dona", 1200, 1000], ["Qo'lqop", "juft", 900, 1000]],
    services: [["Umumiy qon tahlili", 60000, 90000], ["Bioximik tahlil", 150000, 350000], ["PCR test", 250000, 400000]],
    servicesPerDay: [15, 45],
    staff: [["Laborant Diyora", "Laborant", "monthly", 6500000], ["Laborant Sherali", "Laborant", "monthly", 6500000], ["Shifokor Aliyeva", "Shifokor-laborant", "monthly", 11000000]],
    spend: ["elektr", "utilizatsiya xizmat", "reklama", "soliq"], say: "kirim 380 ming pcr test xizmat",
  },
  {
    name: "«Sun Energy» quyosh panellari o'rnatish", sector: "Quyosh energetikasi", base: "UZS", rent: 7 * M, fx: "USD", buyCur: "USD",
    goods: [
      { name: "Quyosh paneli 550W", unit: "dona", price: 1900000, cost: 105 },
      { name: "Gibrid invertor 5 kW", unit: "dona", price: 9500000, cost: 520 },
      { name: "Akkumulyator 5 kWh LiFePO4", unit: "dona", price: 16000000, cost: 950 },
    ],
    salesPerDay: [0, 3], lineQty: [1, 12],
    services: [["Montaj xizmati", 2 * M, 8 * M]], servicesPerDay: [0, 2],
    staff: [["Muhandis Baxtiyor", "Muhandis", "monthly", 11000000], ["Montajchi Sultonali", "Montajchi", "daily", 300000], ["Montajchi Laziz", "Montajchi", "daily", 300000]],
    spend: ["benzin", "montaj asboblari kanstovar", "reklama"], say: "kirim 6 mln montaj xizmati",
  },
];
