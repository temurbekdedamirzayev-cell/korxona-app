# 50 ta biznes yo'nalishi bo'yicha sinov hisoboti

Sana: 2026-12-20 · Har bir korxona uchun 60 kunlik operatsiyalar · Skript: `scripts/simulate-businesses.ts`

Har bir korxona alohida tenant sifatida yaratildi va platformaning o'sha servis qatlami orqali (UI, Telegram va AI ishlatadigan) ishladi:
xarid, ishlab chiqarish, savdo (naqd/nasiya, valyutada), xizmat daromadlari, xarajatlar, kassa↔bank o'tkazmalari, valyuta konvertatsiyasi,
avanslar, oylik va kunbay ish haqi, qarzlarni undirish. So'ng har bir korxona invariantlar, salbiy testlar va RLS izolyatsiyasi bilan tekshirildi.

**Natija:** 50/50 korxona barcha tekshiruvlardan o'tdi · 1178/1178 tekshiruv muvaffaqiyatli.

**Jami operatsiyalar:** 14914 savdo · 583 xarid · 2224 ishlab chiqarish · 12201 xizmat daromadi · 1218 xarajat · 475 o'tkazma · 142 avans · 150 ish haqi vedomosti (100 to'langan) · 861 qarz to'lovi.

## Korxonalar

| # | Korxona | Yo'nalish | Valyuta | Savdo | Xarid | Ishlab chiq. | Xizmat | Daromad | Sof foyda | Ombor | Pul (kassa+bank) | Tekshiruv |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | «Tandir» non sexi | Nonvoyxona | UZS | 346 | 15 | 96 | 0 | 80.5 mln UZS | -2.5 mln UZS | 21.3 mln UZS | 169.9 mln UZS | ✅ 24/24 |
| 2 | «Ipak Yo'li» tikuvchilik | Tikuvchilik sexi | UZS | 148 | 22 | 153 | 0 | 431.5 mln UZS | 183.5 mln UZS | 108.6 mln UZS | 361.6 mln UZS | ✅ 24/24 |
| 3 | «OknaPro» plastik rom zavodi | PVX eshik-deraza | UZS | 115 | 12 | 98 | 0 | 762.9 mln UZS | 408.6 mln UZS | 271.3 mln UZS | 605.8 mln UZS | ✅ 24/24 |
| 4 | «Shifo-Farm» dorixona | Dorixona | UZS | 1479 | 28 | 0 | 0 | 165.6 mln UZS | -9.1 mln UZS | 15.5 mln UZS | 211.5 mln UZS | ✅ 24/24 |
| 5 | «AquaShine» avtoyuvish | Avtoyuvish | UZS | 159 | 6 | 0 | 1587 | 474.0 mln UZS | 427.7 mln UZS | 535.1 ming UZS | 590.5 mln UZS | ✅ 24/24 |
| 6 | CodeBridge Software LLC | IT autsorsing | USD + UZS | 0 | 0 | 0 | 69 | 228.2 ming USD | 204.6 ming USD | 0 USD | 310.9 ming USD | ✅ 22/22 |
| 7 | «Qurilish Bozori» savdo | Qurilish mollari | UZS | 560 | 30 | 0 | 0 | 29.74 mlrd UZS | 2.65 mlrd UZS | 3.17 mlrd UZS | 11.09 mlrd UZS | ✅ 24/24 |
| 8 | «Samarqand Darvoza» restorani | Restoran | UZS | 2569 | 21 | 158 | 0 | 373.0 mln UZS | 93.1 mln UZS | 101.2 mln UZS | 689.8 mln UZS | ✅ 24/24 |
| 9 | «Halol Go'sht» kombinati | Go'sht qayta ishlash | UZS | 324 | 16 | 157 | 0 | 1.32 mlrd UZS | -50.9 mln UZS | 754.0 mln UZS | 414.0 mln UZS | ✅ 24/24 |
| 10 | «Oq Sut» sut zavodi | Sut mahsulotlari | UZS | 350 | 14 | 156 | 0 | 530.8 mln UZS | 181.7 mln UZS | 279.4 mln UZS | 407.9 mln UZS | ✅ 24/24 |
| 11 | «Yashil Vodiy» issiqxona | Issiqxona (pomidor) | UZS | 238 | 8 | 101 | 0 | 527.3 mln UZS | 454.2 mln UZS | 8.8 mln UZS | 564.1 mln UZS | ✅ 24/24 |
| 12 | «Paxtakor Tekstil» yigiruv | Ip yigirish | UZS + USD | 41 | 8 | 49 | 0 | 10.83 mlrd UZS | 3.70 mlrd UZS | 901.4 mln UZS | 9.81 mlrd UZS | ✅ 24/24 |
| 13 | «Qizil G'isht» zavodi | G'isht ishlab chiqarish | UZS | 152 | 7 | 48 | 0 | 1.52 mlrd UZS | 722.5 mln UZS | 123.2 mln UZS | 910.3 mln UZS | ✅ 24/24 |
| 14 | «Mustahkam» beton qorish | Tayyor beton | UZS | 231 | 11 | 96 | 0 | 4.90 mlrd UZS | 1.67 mlrd UZS | 1.97 mlrd UZS | 911.4 mln UZS | ✅ 24/24 |
| 15 | «TransCargo» yuk tashish | Logistika | UZS + USD | 0 | 0 | 0 | 150 | 1.90 mlrd UZS | 1.82 mlrd UZS | 0 UZS | 2.07 mlrd UZS | ✅ 22/22 |
| 16 | EuroVoyage Tour GmbH | Turoperator | EUR + UZS | 0 | 0 | 0 | 123 | 91.3 ming EUR | 70.7 ming EUR | 0 EUR | 147.7 ming EUR | ✅ 22/22 |
| 17 | «Bilim Nuri» o'quv markazi | O'quv markazi | UZS | 87 | 7 | 0 | 468 | 296.1 mln UZS | 212.7 mln UZS | 1.9 mln UZS | 470.0 mln UZS | ✅ 24/24 |
| 18 | «Oq Tabassum» stomatologiya | Stomatologiya | UZS | 0 | 0 | 0 | 639 | 1.82 mlrd UZS | 1.71 mlrd UZS | 0 UZS | 2.06 mlrd UZS | ✅ 22/22 |
| 19 | «Malika» go'zallik saloni | Go'zallik saloni | UZS | 138 | 13 | 0 | 807 | 221.9 mln UZS | 152.5 mln UZS | 3.0 mln UZS | 348.8 mln UZS | ✅ 24/24 |
| 20 | «Atlet» fitness klubi | Fitnes klub | UZS | 751 | 12 | 0 | 996 | 302.8 mln UZS | 161.6 mln UZS | 1.6 mln UZS | 881.6 mln UZS | ✅ 24/24 |
| 21 | «Registon Palace» mehmonxonasi | Mehmonxona | UZS + USD | 422 | 7 | 0 | 933 | 2.23 mlrd UZS | 2.03 mlrd UZS | 1.4 mln UZS | 3.31 mlrd UZS | ✅ 24/24 |
| 22 | «MobiMarket» telefonlar do'koni | Mobil telefonlar | UZS + USD | 402 | 21 | 0 | 0 | 1.60 mlrd UZS | 211.7 mln UZS | 126.1 mln UZS | 602.9 mln UZS | ✅ 24/24 |
| 23 | «Kitobxon» kitob do'koni | Kitob do'koni | UZS | 753 | 25 | 0 | 0 | 114.7 mln UZS | 12.9 mln UZS | 9.8 mln UZS | 132.2 mln UZS | ✅ 24/24 |
| 24 | «Lola» gul do'koni | Gullar | UZS | 539 | 19 | 0 | 0 | 981.3 mln UZS | 421.4 mln UZS | 57.7 mln UZS | 509.5 mln UZS | ✅ 24/24 |
| 25 | «MotorDoc» avtoservis | Avtoservis | UZS | 249 | 16 | 0 | 405 | 974.4 mln UZS | 826.5 mln UZS | 13.4 mln UZS | 1.04 mlrd UZS | ✅ 24/24 |
| 26 | «Shirin Lahza» qandolatchilik | Qandolatchilik | UZS | 510 | 20 | 150 | 0 | 242.8 mln UZS | 106.8 mln UZS | 26.1 mln UZS | 339.6 mln UZS | ✅ 24/24 |
| 27 | «Choyxona Import» ulgurji | Choy-qahva importi | UZS + USD | 175 | 20 | 0 | 0 | 13.48 mlrd UZS | 2.39 mlrd UZS | 1.61 mlrd UZS | 2.28 mlrd UZS | ✅ 24/24 |
| 28 | «Qadam» poyabzal fabrikasi | Poyabzal | UZS | 132 | 17 | 97 | 0 | 1.19 mlrd UZS | 812.7 mln UZS | 115.2 mln UZS | 1.05 mlrd UZS | ✅ 24/24 |
| 29 | «Xorazm Naqsh» gilam to'quvchilik | Gilamdo'zlik | UZS | 28 | 8 | 49 | 0 | 316.1 mln UZS | 229.2 mln UZS | 6.2 mln UZS | 370.8 mln UZS | ✅ 24/24 |
| 30 | «Sof Tabiat» sovun ishlab chiqarish | Kosmetika (sovun) | UZS | 330 | 9 | 103 | 0 | 390.1 mln UZS | 262.2 mln UZS | 96.8 mln UZS | 322.7 mln UZS | ✅ 24/24 |
| 31 | «Chashma» ichimlik suvi | Suv quyish | UZS | 553 | 20 | 102 | 0 | 398.0 mln UZS | 221.0 mln UZS | 58.1 mln UZS | 387.0 mln UZS | ✅ 24/24 |
| 32 | «Bol Ari» asalarichilik | Asalarichilik | UZS | 210 | 8 | 50 | 0 | 141.1 mln UZS | 118.9 mln UZS | 3.9 mln UZS | 158.3 mln UZS | ✅ 24/24 |
| 33 | «Oltin Baliq» baliqchilik xo'jaligi | Baliqchilik | UZS | 210 | 9 | 99 | 0 | 751.5 mln UZS | 364.3 mln UZS | 77.9 mln UZS | 427.5 mln UZS | ✅ 24/24 |
| 34 | «Parranda Plus» tuxum fabrikasi | Parrandachilik | UZS | 355 | 8 | 51 | 0 | 974.2 mln UZS | 338.6 mln UZS | 66.1 mln UZS | 530.5 mln UZS | ✅ 24/24 |
| 35 | «PrintMaster» matbaa | Bosmaxona | UZS | 219 | 17 | 104 | 89 | 552.5 mln UZS | 429.6 mln UZS | 11.8 mln UZS | 712.5 mln UZS | ✅ 24/24 |
| 36 | «Kreativ Media» reklama agentligi | Reklama agentligi | UZS + USD | 0 | 0 | 0 | 80 | 915.1 mln UZS | 807.5 mln UZS | 0 UZS | 1.23 mlrd UZS | ✅ 22/22 |
| 37 | «Pravo Konsalt» yuridik firma | Yuridik konsalting | RUB + UZS | 0 | 0 | 0 | 180 | 17.8 mln RUB | 16.2 mln RUB | 0 RUB | 23.9 mln RUB | ✅ 22/22 |
| 38 | «Toza Kiyim» kir yuvish xizmati | Kir yuvish / ximchistka | UZS | 0 | 0 | 0 | 1174 | 163.2 mln UZS | 134.4 mln UZS | 0 UZS | 266.4 mln UZS | ✅ 22/22 |
| 39 | «Fix-It» elektronika ta'miri | Elektronika ta'miri | UZS | 171 | 17 | 0 | 303 | 199.7 mln UZS | 105.7 mln UZS | 8.4 mln UZS | 192.6 mln UZS | ✅ 24/24 |
| 40 | «AgroTexnika Ijara» | Qishloq xo'jaligi texnikasi ijarasi | UZS | 0 | 0 | 0 | 184 | 178.2 mln UZS | 130.9 mln UZS | 0 UZS | 261.7 mln UZS | ✅ 22/22 |
| 41 | Almaty Realty Group | Ko'chmas mulk agentligi | KZT + USD | 0 | 0 | 0 | 95 | 47.8 mln KZT | 43.1 mln KZT | 0 KZT | 70.7 mln KZT | ✅ 22/22 |
| 42 | «Zargar» zargarlik ustaxonasi | Zargarlik | UZS + USD | 127 | 21 | 103 | 0 | 477.5 mln UZS | 111.6 mln UZS | 451.8 mln UZS | 144.2 mln UZS | ✅ 24/24 |
| 43 | «Metall Konstruksiya» payvandlash sexi | Metall konstruksiyalar | UZS | 75 | 14 | 103 | 0 | 810.9 mln UZS | 328.1 mln UZS | 182.5 mln UZS | 475.9 mln UZS | ✅ 24/24 |
| 44 | «PlastiKo» plastik idishlar zavodi | Plastmassa | UZS + USD | 201 | 8 | 101 | 0 | 982.3 mln UZS | 381.4 mln UZS | 164.6 mln UZS | 837.1 mln UZS | ✅ 24/24 |
| 45 | Dubai Dry Fruits Trading | Quruq meva eksporti | AED + UZS | 154 | 19 | 0 | 0 | 1.5 mln AED | 454.1 ming AED | 149.5 ming AED | 720.3 ming AED | ✅ 24/24 |
| 46 | «Quvonch» bolalar bog'chasi | Xususiy bog'cha | UZS | 0 | 0 | 0 | 217 | 242.0 mln UZS | 152.9 mln UZS | 0 UZS | 546.1 mln UZS | ✅ 22/22 |
| 47 | «AvtoDetal» ehtiyot qismlar ulgurji | Avto ehtiyot qismlar | UZS + CNY | 364 | 22 | 0 | 0 | 1.75 mlrd UZS | 660.5 mln UZS | 105.9 mln UZS | 1.00 mlrd UZS | ✅ 24/24 |
| 48 | «CyberZone» kompyuter klubi | Kiberklub | UZS | 945 | 11 | 0 | 1901 | 188.1 mln UZS | 128.1 mln UZS | 1.9 mln UZS | 356.0 mln UZS | ✅ 24/24 |
| 49 | «LabTest» tibbiy laboratoriya | Tibbiy laboratoriya | UZS | 0 | 0 | 0 | 1742 | 379.0 mln UZS | 292.4 mln UZS | 0 UZS | 618.5 mln UZS | ✅ 22/22 |
| 50 | «Sun Energy» quyosh panellari o'rnatish | Quyosh energetikasi | UZS + USD | 102 | 17 | 0 | 59 | 7.00 mlrd UZS | 2.03 mlrd UZS | 550.4 mln UZS | 1.71 mlrd UZS | ✅ 24/24 |

## Tekshiruvlar ro'yxati

- ✅ Kassadan ortiqcha chiqim rad etiladi
- ✅ Nol summali operatsiya rad etiladi
- ✅ Ombordagidan ko'p sotish rad etiladi va hech narsa yozilmaydi
- ✅ Mijozsiz nasiya savdo rad etiladi
- ✅ Hujjatdan kelgan operatsiyani o'chirib bo'lmaydi
- ✅ To'langan vedomostni qayta tasdiqlab bo'lmaydi
- ✅ Matnli buyruq bajarildi
- ✅ Ombor qoldig'i = harakatlar yig'indisi, manfiy emas
- ✅ O'rtacha tannarx to'g'ri (≥ 0)
- ✅ Hech bir hisob minusga tushmagan
- ✅ Savdo summasi = qatorlar yig'indisi, tannarx to'g'ri
- ✅ Hujjat bo'yicha to'lov hujjat summasidan oshmaydi
- ✅ Ishlab chiqarish tannarxi = xomashyo + qo'shimcha xarajat, nol emas
- ✅ Valyuta operatsiyalari bazaviy valyutaga to'g'ri kurs bilan o'girilgan (±0.02%)
- ✅ Hisoblararo o'tkazmalar to'liq (qabul qiluvchi summa > 0)
- ✅ Ish haqi
- ✅ Avans faqat tasdiqlangan vedomostga bog'lanadi
- ✅ Foyda-zarar
- ✅ Barcha hisobotlar ishlaydi va son qiymatlari to'g'ri (NaN/Infinity yo'q)
- ✅ Kassa + bank = hisoblar yig'indisi
- ✅ Valyuta hisoblari bazaviy valyutada ko'rinadi
- ✅ Kontragent qarzlari manfiy emas (ortiqcha to'lov yo'q)
- ✅ AI tahlil hisoboti tuziladi
- ✅ Boshqa korxonalar ma'lumoti ko'rinmaydi (RLS)

## Sinov davomida topilib tuzatilgan xatolar

1. **Valyuta kursi aniqligi.** Kurslar 6 xona aniqlikda saqlanardi: USD/EUR/AED asosiy valyutali korxonada 1 so'm = 0.000079 $ bo'lib, so'mdagi operatsiyalar 0.6% gacha xato bilan o'girilardi. Endi kurslar `numeric(24,12)` (migratsiya `0002_rate_precision`); kichik kurslar ekranda muhim raqamlar bilan ko'rsatiladi.
2. **Ombor harakatlari tartibi.** Bir kunda (bir tranzaksiyada) yozilgan harakatlar bir xil vaqt belgisiga ega bo'lgani uchun "Ombor harakati" sahifasida tartib va "qoldiq" ustuni chalkashardi. Endi `seq` tartib raqami bor (migratsiya `0001_movement_seq`).
3. **AI/Telegram buyrug'i hisob tanlashi.** "chiqim 25 mln elektr" har doim kassaga yozilardi va kassada pul yetmasa rad etilardi, bankda pul bo'lsa ham. Endi pul yetadigan hisob tanlanadi (kassa → karta → bank).
4. **Hisobi yo'q valyutadagi buyruq.** "kirim 1200$ gilam" USD hisobi bo'lmagan korxonada "topilmadi" xatosini berardi. Endi summa kunlik kurs bo'yicha asosiy valyutaga o'giriladi, asl summa tavsifda saqlanadi.
5. **Ruscha buyruqlar tavsifi.** "расход 2.5 млн газ" tavsifida "расход" so'zi qolib ketardi (`\b` kirill harflarida ishlamaydi). Endi Unicode-mos ifoda.
6. **Valyutalarni tanish.** AED, KZT, CNY, TRY, GBP buyruqlarda tanilmasdi ("expense 2500 aed" → tavsifda "aed" qolardi). Qo'shildi.
7. **CBU kurslari.** Asosiy valyutasi so'm bo'lmagan korxonalar CBU kurslarini yuklay olmasdi. Endi kross-kurslar hisoblanadi (masalan USD korxonasi uchun 1 UZS = 1/12650 USD).

## Matnli buyruqlar (AI / Telegram)

- **«Tandir» non sexi:** chiqim 350 000 gaz → Asosiy kassa: 350000.00 UZS
- **«Ipak Yo'li» tikuvchilik:** chiqim 1.2 mln mato tashish dostavka → Asosiy kassa: 1200000.00 UZS
- **«OknaPro» plastik rom zavodi:** kirim 4.2 mln deraza o'rnatish xizmati → Asosiy kassa: 4200000.00 UZS
- **«Shifo-Farm» dorixona:** chiqim 120 000 internet → Asosiy kassa: 120000.00 UZS
- **«AquaShine» avtoyuvish:** kirim 900 000 salon tozalash xizmat → Asosiy kassa: 900000.00 UZS
- **CodeBridge Software LLC:** income 1500$ website service → Asosiy kassa: 1500.00 USD
- **«Qurilish Bozori» savdo:** chiqim 800 ming benzin → Asosiy kassa: 800000.00 UZS
- **«Samarqand Darvoza» restorani:** расход 2.5 млн газ → Asosiy kassa: 2500000.00 UZS
- **«Halol Go'sht» kombinati:** chiqim 3 mln veterinar xizmati → Asosiy kassa: 3000000.00 UZS
- **«Oq Sut» sut zavodi:** chiqim 650 000 benzin → Asosiy kassa: 650000.00 UZS
- **«Yashil Vodiy» issiqxona:** kirim 6 mln pomidor bozor → Asosiy kassa: 6000000.00 UZS
- **«Paxtakor Tekstil» yigiruv:** chiqim 25 mln elektr → Bank hisobi: 25000000.00 UZS
- **«Qizil G'isht» zavodi:** chiqim 4 mln dizel yoqilg'i → Asosiy kassa: 4000000.00 UZS
- **«Mustahkam» beton qorish:** kirim 16.4 mln beton yetkazib berish xizmat → Asosiy kassa: 16400000.00 UZS
- **«TransCargo» yuk tashish:** chiqim 300$ yo'l to'lovi → Valyuta hisobi (USD): 300.00 USD
- **EuroVoyage Tour GmbH:** expense 450 eur marketing ads → Asosiy kassa: 450.00 EUR
- **«Bilim Nuri» o'quv markazi:** kirim 850 000 ielts kursi xizmat → Asosiy kassa: 850000.00 UZS
- **«Oq Tabassum» stomatologiya:** kirim 7 mln implant xizmati → Asosiy kassa: 7000000.00 UZS
- **«Malika» go'zallik saloni:** kirim 450 ming soch xizmat → Asosiy kassa: 450000.00 UZS
- **«Atlet» fitness klubi:** kirim 600 000 abonement → Asosiy kassa: 600000.00 UZS
- **«Registon Palace» mehmonxonasi:** chiqim 150$ booking reklama → Valyuta hisobi (USD): 150.00 USD
- **«MobiMarket» telefonlar do'koni:** chiqim 50$ reklama → Valyuta hisobi (USD): 50.00 USD
- **«Kitobxon» kitob do'koni:** chiqim 90 000 internet → Asosiy kassa: 90000.00 UZS
- **«Lola» gul do'koni:** kirim 1.5 mln guldasta → Asosiy kassa: 1500000.00 UZS
- **«MotorDoc» avtoservis:** kirim 5 mln kapital ta'mir xizmat → Asosiy kassa: 5000000.00 UZS
- **«Shirin Lahza» qandolatchilik:** chiqim 270 ming taksi dostavka → Asosiy kassa: 270000.00 UZS
- **«Choyxona Import» ulgurji:** chiqim 900$ bojxona xizmat → rad etildi: Error: finance.insufficientFunds
- **«Qadam» poyabzal fabrikasi:** chiqim 1.8 mln elektr → Asosiy kassa: 1800000.00 UZS
- **«Xorazm Naqsh» gilam to'quvchilik:** kirim 1200$ gilam turistga → Asosiy kassa: 15061461.65 UZS
- **«Sof Tabiat» sovun ishlab chiqarish:** chiqim 2 mln sertifikat xizmat → Asosiy kassa: 2000000.00 UZS
- **«Chashma» ichimlik suvi:** chiqim 540 000 benzin → Asosiy kassa: 540000.00 UZS
- **«Bol Ari» asalarichilik:** kirim 750 ming asal → Asosiy kassa: 750000.00 UZS
- **«Oltin Baliq» baliqchilik xo'jaligi:** chiqim 5 mln yem dostavka → Asosiy kassa: 5000000.00 UZS
- **«Parranda Plus» tuxum fabrikasi:** chiqim 1.4 mln veterinar xizmat → Asosiy kassa: 1400000.00 UZS
- **«PrintMaster» matbaa:** kirim 1.2 mln dizayn xizmat → Asosiy kassa: 1200000.00 UZS
- **«Kreativ Media» reklama agentligi:** chiqim 600$ meta reklama → Valyuta hisobi (USD): 600.00 USD
- **«Pravo Konsalt» yuridik firma:** расход 15000 аренда → Asosiy kassa: 15000.00 RUB
- **«Toza Kiyim» kir yuvish xizmati:** kirim 300 000 gilam yuvish xizmat → Asosiy kassa: 300000.00 UZS
- **«Fix-It» elektronika ta'miri:** kirim 250 ming ekran xizmat → Asosiy kassa: 250000.00 UZS
- **«AgroTexnika Ijara»:** chiqim 3.5 mln dizel → Asosiy kassa: 3500000.00 UZS
- **Almaty Realty Group:** доход 900000 комиссия услуги → Asosiy kassa: 900000.00 KZT
- **«Zargar» zargarlik ustaxonasi:** chiqim 2.5 mln qo'riqlash xizmati → Asosiy kassa: 2500000.00 UZS
- **«Metall Konstruksiya» payvandlash sexi:** chiqim 900 ming kislorod → Asosiy kassa: 900000.00 UZS
- **«PlastiKo» plastik idishlar zavodi:** chiqim 15 mln elektr → Asosiy kassa: 15000000.00 UZS
- **Dubai Dry Fruits Trading:** expense 2500 aed customs service → Asosiy kassa: 2500.00 AED
- **«Quvonch» bolalar bog'chasi:** chiqim 2.3 mln oziq-ovqat → Asosiy kassa: 2300000.00 UZS
- **«AvtoDetal» ehtiyot qismlar ulgurji:** chiqim 4.5 mln bojxona → Asosiy kassa: 4500000.00 UZS
- **«CyberZone» kompyuter klubi:** chiqim 3 mln elektr → Asosiy kassa: 3000000.00 UZS
- **«LabTest» tibbiy laboratoriya:** kirim 380 ming pcr test xizmat → Asosiy kassa: 380000.00 UZS
- **«Sun Energy» quyosh panellari o'rnatish:** kirim 6 mln montaj xizmati → Asosiy kassa: 6000000.00 UZS
