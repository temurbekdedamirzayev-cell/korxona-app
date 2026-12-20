# Filiallar va ulgurji savdo bo'yicha sinov hisoboti

Sana: 2026-12-20 · Har bir korxona uchun 75 kunlik operatsiyalar · Skript: `scripts/simulate-branches.ts` (`npm run sim:branches`)

Sinovdagi korxonalar o'z sexida mahsulot ishlab chiqaradi, uni ombor orqali o'z do'konlariga ko'chiradi va yirik xaridorlarga
kredit limiti hamda to'lov muddati bilan ulgurji (nasiya) sotadi. Hammasi UI ishlatadigan servis qatlami orqali bajarildi:
xomashyo xaridi (sexga), ishlab chiqarish, sex → ombor → do'kon ko'chirishlari, do'kon kassasiga chakana savdo, ulgurji nasiya savdo
(so'm va USD da), xaridorlarning to'lov intizomi (o'z vaqtida / kechiktiradi / intizomsiz), filial xarajatlari, inkassatsiya, ish haqi.

**Natija:** 12/12 korxona barcha tekshiruvlardan o'tdi · 395/395 tekshiruv muvaffaqiyatli.

**Jami:** 28345 chakana savdo · 773 ulgurji nasiya savdo · 61 limit tufayli oldindan to'langan buyurtma · 664 marta limit bo'yicha rad etildi · 1930 filiallararo ko'chirish · 1328 ishlab chiqarish · 177 xarid · 311 xaridor to'lovi · 1937 filial xarajati · 36 ish haqi vedomosti.

## Korxonalar

| # | Korxona | Yo'nalish | Filiallar | Chakana | Ulgurji | Limit rad | Ko'chirish | Daromad | Sof foyda | Debitorlik | Muddati o'tgan | Tekshiruv |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Oq Non Kombinati | Non va pishiriqlar | 1 ishlab chiqarish, 3 do'kon | 7273 | 120 | 15 | 199 | 205.8 mln | -46.8 mln | 37.8 mln | 8.8 mln | ✅ 33/33 |
| 2 | Toza Sut Zavodi | Sut mahsulotlari | 1 ishlab chiqarish, 1 ombor, 2 do'kon | 4038 | 131 | 20 | 219 | 628.5 mln | 140.2 mln | 77.3 mln | 5.2 mln | ✅ 33/33 |
| 3 | Shirin Qandolat Fabrikasi | Qandolat | 1 ishlab chiqarish, 2 do'kon | 3088 | 84 | 30 | 149 | 634.4 mln | 253.7 mln | 47.2 mln | 15.8 mln | ✅ 33/33 |
| 4 | Mevali Sharbat MChJ | Sharbat quyish | 1 ishlab chiqarish, 1 ombor, 1 do'kon | 1574 | 82 | 71 | 116 | 852.3 mln | 236.7 mln | 220.4 mln | 67.6 mln | ✅ 33/33 |
| 5 | Chinor Mebel Fabrikasi | Korpus mebel | 1 ishlab chiqarish, 1 ombor, 2 do'kon | 391 | 44 | 48 | 210 | 3.37 mlrd | 1.53 mlrd | 223.3 mln | 40.4 mln | ✅ 32/32 |
| 6 | Charm Poyabzal Ishlab Chiqarish | Poyabzal | 1 ishlab chiqarish, 2 do'kon | 1027 | 24 | 53 | 126 | 1.52 mlrd | 1.13 mlrd | 169.4 mln | 86.6 mln | ✅ 33/33 |
| 7 | Ipak Libos Tekstil | Tikuvchilik (kiyim) | 1 ishlab chiqarish, 1 ombor, 2 do'kon | 1914 | 32 | 83 | 189 | 2.97 mlrd | 1.66 mlrd | 478.1 mln | 18.6 mln | ✅ 33/33 |
| 8 | Halol Go'sht Kombinati | Go'sht mahsulotlari | 1 ishlab chiqarish, 3 do'kon | 4458 | 96 | 14 | 225 | 1.46 mlrd | 152.9 mln | 86.6 mln | 40.0 mln | ✅ 33/33 |
| 9 | Polimer Idish Zavodi | Plastik idishlar | 1 ishlab chiqarish, 1 ombor, 1 do'kon | 1107 | 49 | 102 | 132 | 1.08 mlrd | 383.1 mln | 164.3 mln | 7.5 mln | ✅ 33/33 |
| 10 | Rang-Barang Bo'yoq Kimyo | Lak-bo'yoq | 1 ishlab chiqarish, 2 do'kon | 1325 | 25 | 87 | 112 | 2.10 mlrd | 214.6 mln | 106.3 mln | 20.1 mln | ✅ 33/33 |
| 11 | Mustahkam Qurilish Bloklari | Beton bloklar | 1 ishlab chiqarish, 2 do'kon | 986 | 44 | 71 | 146 | 4.54 mlrd | 1.51 mlrd | 202.5 mln | 71.7 mln | ✅ 33/33 |
| 12 | Samarqand Choy Qadoqlash | Choy qadoqlash va eksport | 1 ishlab chiqarish, 1 ombor, 1 do'kon | 1164 | 42 | 70 | 107 | 874.9 mln | 221.0 mln | 289.9 mln | 7.0 mln | ✅ 33/33 |

## Tekshiruvlar

- ✅ Bir vaqtdagi ikki nasiya savdo kredit limitini birga oshira olmaydi (qulf)
- ✅ Qarama-qarshi ko'chirishlar bir vaqtda — deadlock yo'q
- ✅ Do'konda yetmagan tovar boshqa filialda bo'lsa ham sotilmaydi, hech narsa yozilmaydi
- ✅ Manbada yo'q miqdorni ko'chirish rad etiladi, qoldiq o'zgarmaydi
- ✅ Filialning o'ziga ko'chirish rad etiladi
- ✅ Do'konda ishlab chiqarish rad etiladi
- ✅ Kredit limitidan oshadigan nasiya rad etiladi, hech narsa yozilmaydi
- ✅ Xuddi shu buyurtma to'liq oldindan to'lansa qabul qilinadi
- ✅ Arxivlangan filialga ko'chirib bo'lmaydi
- ✅ Qoldig'i bor filialni arxivlab bo'lmaydi
- ✅ Boshqa korxona filiali (savdo, ko'chirish, xarajat) qabul qilinmaydi
- ✅ Har bir filial qoldig'i = shu filial harakatlari yig'indisi, manfiy emas
- ✅ Filiallar qoldig'i yig'indisi = korxona qoldig'i
- ✅ Korxona bo'yicha harakatlar zanjiri izchil
- ✅ Har bir ko'chirish: manbada chiqim = qabulda kirim, tannarx va o'rtacha narx o'zgarmaydi
- ✅ Ko'chirish hujjati qiymati = qatorlar yig'indisi
- ✅ Hujjat harakatlari va pullari hujjat filialida (sexdan tashqarida ishlab chiqarish yo'q)
- ✅ Hech bir hisob (filial kassalari ham) minusga tushmagan
- ✅ Filiallar foydasi yig'indisi = korxona foyda-zarari (har bir qator)
- ✅ Har bir filial savdo tushumi = simulyatsiya hisobi
- ✅ Har bir filial xarajati (ijara, transport, kassa xarajati) = simulyatsiya hisobi
- ✅ Ish haqi xodim ishlaydigan filialga yoziladi
- ✅ Filiallar bo'yicha ombor qiymati = korxona ombor qiymati
- ✅ Ombor hisoboti: ko'chirishlar kirim/chiqimni sun'iy oshirmaydi (boshlang'ich + kirim − chiqim = qoldiq)
- ✅ Kredit limitidan oshgan nasiya savdo o'tmagan (har bir savdoda mustaqil hisob)
- ✅ Limit ichidagi savdo asossiz rad etilmagan
- ✅ Har bir ulgurji xaridor qarzi = mustaqil hisob-faktura daftari
- ✅ Yakunda hech bir xaridor qarzi limitdan oshmagan
- ✅ Qarz muddati hisoboti jami = qarz qoldig'i
- ✅ Muddati o'tgan qarz (FIFO) = mustaqil hisob
- ✅ Hisobot intizomsiz xaridorni ajratib ko'rsatadi (muddati o'tgan qarz bor)
- ✅ Boshqa korxonalar filiallari va ko'chirishlari ko'rinmaydi (RLS)
- ✅ Filial va qarz hisobotlarida NaN/Infinity yo'q

## Filiallar kesimida (so'm)

### Oq Non Kombinati

| Filial | Turi | Savdo tushumi | Sof foyda | Qoldiq qiymati |
|---|---|---|---|---|
| Non sexi (Chilonzor) | ishlab chiqarish | 108.1 mln | -29.7 mln | 40.3 mln |
| Do'kon — Chorsu | do'kon | 32.6 mln | 1.6 mln | 285 ming |
| Do'kon — Sergeli | do'kon | 33.1 mln | 1.9 mln | 418 ming |
| Do'kon — Yunusobod | do'kon | 32.1 mln | 916 ming | 398 ming |

| Ulgurji xaridor | Limit | Muddat | To'lov intizomi | Qarz | Muddati o'tgan |
|---|---|---|---|---|---|
| Baraka supermarketlar tarmog'i | 60.0 mln | 14 kun | o'z vaqtida | 9.7 mln | 0 |
| Maktab oshxonalari birlashmasi | 25.0 mln | 30 kun | kechiktiradi | 24.1 mln | 5.5 mln |
| Yo'lbo'yi kafelar | 6.0 mln | 7 kun | intizomsiz | 4.0 mln | 3.3 mln |

### Toza Sut Zavodi

| Filial | Turi | Savdo tushumi | Sof foyda | Qoldiq qiymati |
|---|---|---|---|---|
| Sut zavodi (Qibray) | ishlab chiqarish | 0 | -78.8 mln | 50.2 mln |
| Firma do'koni — Mirobod | do'kon | 163.5 mln | 64.4 mln | 1.1 mln |
| Firma do'koni — Olmazor | do'kon | 134.2 mln | 50.0 mln | 451 ming |
| Sovutgichli ombor | ombor | 330.8 mln | 138.2 mln | 17.3 mln |

| Ulgurji xaridor | Limit | Muddat | To'lov intizomi | Qarz | Muddati o'tgan |
|---|---|---|---|---|---|
| Oila market — ulgurji | 120.0 mln | 10 kun | o'z vaqtida | 54.2 mln | 0 |
| Bolalar bog'chalari kombinati | 40.0 mln | 30 kun | kechiktiradi | 20.2 mln | 5.2 mln |
| Shahar kafelari uyushmasi | 15.0 mln | 7 kun | o'z vaqtida | 3.0 mln | 0 |

### Shirin Qandolat Fabrikasi

| Filial | Turi | Savdo tushumi | Sof foyda | Qoldiq qiymati |
|---|---|---|---|---|
| Qandolat sexi | ishlab chiqarish | 200.8 mln | 45.1 mln | 48.6 mln |
| Qandolat do'koni — Markaz | do'kon | 250.3 mln | 137.4 mln | 1.8 mln |
| Qandolat do'koni — Samarqand darvoza | do'kon | 183.2 mln | 95.2 mln | 1.1 mln |

| Ulgurji xaridor | Limit | Muddat | To'lov intizomi | Qarz | Muddati o'tgan |
|---|---|---|---|---|---|
| Bayram to'yxonalari | 50.0 mln | 21 kun | kechiktiradi | 13.1 mln | 3.5 mln |
| Kofe-xaus tarmog'i | 30.0 mln | 14 kun | o'z vaqtida | 15.5 mln | 0 |
| Viloyat ulgurji bazasi | 20.0 mln | 30 kun | intizomsiz | 18.6 mln | 12.3 mln |

### Mevali Sharbat MChJ

| Filial | Turi | Savdo tushumi | Sof foyda | Qoldiq qiymati |
|---|---|---|---|---|
| Quyish liniyasi (Parkent) | ishlab chiqarish | 0 | -67.5 mln | 69.4 mln |
| Distribyutsiya ombori | ombor | 737.9 mln | 289.8 mln | 46.9 mln |
| Savdo nuqtasi — Bozor | do'kon | 114.4 mln | 43.2 mln | 1.2 mln |

| Ulgurji xaridor | Limit | Muddat | To'lov intizomi | Qarz | Muddati o'tgan |
|---|---|---|---|---|---|
| Respublika ulgurji savdo uyi | 180.0 mln | 21 kun | o'z vaqtida | 139.0 mln | 0 |
| Yo'l bo'yi zapravkalar tarmog'i | 35.0 mln | 14 kun | kechiktiradi | 32.6 mln | 32.6 mln |
| Andijon distribyutori | 50.0 mln | 30 kun | intizomsiz | 48.8 mln | 35.0 mln |

### Chinor Mebel Fabrikasi

| Filial | Turi | Savdo tushumi | Sof foyda | Qoldiq qiymati |
|---|---|---|---|---|
| Mebel sexi (Yangiyo'l) | ishlab chiqarish | 0 | -98.6 mln | 306.4 mln |
| Shou-rum — Buyuk Ipak yo'li | do'kon | 1.09 mlrd | 565.0 mln | 7.0 mln |
| Shou-rum — Qo'yliq | do'kon | 1.20 mlrd | 628.7 mln | 16.4 mln |
| Tayyor mahsulot ombori | ombor | 1.09 mlrd | 481.0 mln | 81.3 mln |

| Ulgurji xaridor | Limit | Muddat | To'lov intizomi | Qarz | Muddati o'tgan |
|---|---|---|---|---|---|
| Silk Road mehmonxonalar guruhi | 300.0 mln | 45 kun | o'z vaqtida | 145.5 mln | 0 |
| Biznes-markaz quruvchisi | 150.0 mln | 30 kun | kechiktiradi | 32.7 mln | 0 |
| Viloyat mebel do'konlari | 60.0 mln | 21 kun | intizomsiz | 45.1 mln | 40.4 mln |

### Charm Poyabzal Ishlab Chiqarish

| Filial | Turi | Savdo tushumi | Sof foyda | Qoldiq qiymati |
|---|---|---|---|---|
| Poyabzal sexi (Namangan) | ishlab chiqarish | 409.5 mln | 262.9 mln | 91.5 mln |
| Brend do'kon — Namangan | do'kon | 563.2 mln | 454.1 mln | 1.9 mln |
| Brend do'kon — Toshkent | do'kon | 547.2 mln | 439.9 mln | 2.0 mln |

| Ulgurji xaridor | Limit | Muddat | To'lov intizomi | Qarz | Muddati o'tgan |
|---|---|---|---|---|---|
| Moda savdo markazi | 80.0 mln | 30 kun | o'z vaqtida | 69.1 mln | 0 |
| Qozog'iston distribyutori (USD) | 120.0 mln | 45 kun | kechiktiradi | 90.4 mln | 76.7 mln |
| Bozor ulgurjichisi | 15.0 mln | 14 kun | intizomsiz | 9.9 mln | 9.9 mln |

### Ipak Libos Tekstil

| Filial | Turi | Savdo tushumi | Sof foyda | Qoldiq qiymati |
|---|---|---|---|---|
| Tikuv fabrikasi (Marg'ilon) | ishlab chiqarish | 0 | -93.1 mln | 69.4 mln |
| Kiyim do'koni — Farg'ona | do'kon | 537.9 mln | 337.8 mln | 2.3 mln |
| Kiyim do'koni — Toshkent City | do'kon | 591.5 mln | 370.1 mln | 3.7 mln |
| Markaziy ombor | ombor | 1.84 mlrd | 1.08 mlrd | 43.2 mln |

| Ulgurji xaridor | Limit | Muddat | To'lov intizomi | Qarz | Muddati o'tgan |
|---|---|---|---|---|---|
| Rossiya importyori (USD) | 400.0 mln | 60 kun | o'z vaqtida | 345.4 mln | 0 |
| Maktab formasi tenderi | 120.0 mln | 30 kun | kechiktiradi | 111.0 mln | 0 |
| Kichik butiklar tarmog'i | 25.0 mln | 21 kun | intizomsiz | 21.6 mln | 18.6 mln |

### Halol Go'sht Kombinati

| Filial | Turi | Savdo tushumi | Sof foyda | Qoldiq qiymati |
|---|---|---|---|---|
| Kolbasa sexi | ishlab chiqarish | 382.1 mln | -26.4 mln | 235.0 mln |
| Go'sht do'koni — Beruniy | do'kon | 280.0 mln | 45.7 mln | 3.0 mln |
| Go'sht do'koni — Bodomzor | do'kon | 456.9 mln | 98.2 mln | 3.9 mln |
| Go'sht do'koni — Qoraqamish | do'kon | 341.5 mln | 64.3 mln | 3.4 mln |

| Ulgurji xaridor | Limit | Muddat | To'lov intizomi | Qarz | Muddati o'tgan |
|---|---|---|---|---|---|
| Gipermarket ulgurji bo'limi | 150.0 mln | 14 kun | o'z vaqtida | 26.4 mln | 0 |
| Restoranlar xoldingi | 70.0 mln | 21 kun | kechiktiradi | 49.3 mln | 32.4 mln |
| Fast-fud nuqtalari | 12.0 mln | 7 kun | intizomsiz | 10.9 mln | 7.6 mln |

### Polimer Idish Zavodi

| Filial | Turi | Savdo tushumi | Sof foyda | Qoldiq qiymati |
|---|---|---|---|---|
| Quyish sexi (Chirchiq) | ishlab chiqarish | 0 | -75.4 mln | 138.1 mln |
| Savdo nuqtasi — Abu Saxiy | do'kon | 263.4 mln | 126.2 mln | 3.3 mln |
| Ulgurji ombor | ombor | 821.2 mln | 363.4 mln | 79.9 mln |

| Ulgurji xaridor | Limit | Muddat | To'lov intizomi | Qarz | Muddati o'tgan |
|---|---|---|---|---|---|
| Xo'jalik mollari ulgurji bazasi | 140.0 mln | 21 kun | o'z vaqtida | 97.1 mln | 0 |
| Oziq-ovqat ishlab chiqaruvchilar | 60.0 mln | 30 kun | kechiktiradi | 59.8 mln | 0 |
| Qishloq do'konlari agenti | 10.0 mln | 14 kun | intizomsiz | 7.5 mln | 7.5 mln |

### Rang-Barang Bo'yoq Kimyo

| Filial | Turi | Savdo tushumi | Sof foyda | Qoldiq qiymati |
|---|---|---|---|---|
| Bo'yoq zavodi | ishlab chiqarish | 959.8 mln | 18.6 mln | 505.8 mln |
| Qurilish do'koni — Kuyluk | do'kon | 576.1 mln | 112.4 mln | 6.2 mln |
| Qurilish do'koni — Sebzor | do'kon | 563.7 mln | 110.1 mln | 9.8 mln |

| Ulgurji xaridor | Limit | Muddat | To'lov intizomi | Qarz | Muddati o'tgan |
|---|---|---|---|---|---|
| Qurilish trest №3 | 200.0 mln | 30 kun | o'z vaqtida | 56.8 mln | 0 |
| Ta'mirlash kompaniyalari | 50.0 mln | 21 kun | kechiktiradi | 44.1 mln | 14.7 mln |
| Bozor rastalari | 8.0 mln | 7 kun | intizomsiz | 5.4 mln | 5.4 mln |

### Mustahkam Qurilish Bloklari

| Filial | Turi | Savdo tushumi | Sof foyda | Qoldiq qiymati |
|---|---|---|---|---|
| Blok sexi (Zangiota) | ishlab chiqarish | 1.10 mlrd | 93.6 mln | 634.4 mln |
| Savdo maydoni — Chirchiq | do'kon | 1.56 mlrd | 636.9 mln | 8.4 mln |
| Savdo maydoni — Halqa yo'li | do'kon | 1.88 mlrd | 800.4 mln | 21.3 mln |

| Ulgurji xaridor | Limit | Muddat | To'lov intizomi | Qarz | Muddati o'tgan |
|---|---|---|---|---|---|
| Yangi Shahar quruvchilari | 250.0 mln | 30 kun | o'z vaqtida | 110.2 mln | 0 |
| Hokimiyat obodonlashtirish dasturi | 120.0 mln | 45 kun | kechiktiradi | 88.9 mln | 68.3 mln |
| Xususiy uy quruvchilar brigadasi | 12.0 mln | 14 kun | intizomsiz | 3.4 mln | 3.4 mln |

### Samarqand Choy Qadoqlash

| Filial | Turi | Savdo tushumi | Sof foyda | Qoldiq qiymati |
|---|---|---|---|---|
| Qadoqlash sexi (Samarqand) | ishlab chiqarish | 0 | -44.2 mln | 148.4 mln |
| Choyxona-do'kon — Registon | do'kon | 111.6 mln | 40.8 mln | 1.8 mln |
| Eksport ombori | ombor | 763.2 mln | 243.6 mln | 56.7 mln |

| Ulgurji xaridor | Limit | Muddat | To'lov intizomi | Qarz | Muddati o'tgan |
|---|---|---|---|---|---|
| Almaty choy distribyutori (USD) | 220.0 mln | 45 kun | o'z vaqtida | 200.2 mln | 0 |
| Bishkek savdo uyi (USD) | 90.0 mln | 30 kun | kechiktiradi | 80.7 mln | 0 |
| Mahalliy choyxonalar | 10.0 mln | 14 kun | intizomsiz | 8.9 mln | 7.0 mln |

## Sinovdan oldin topilgan va qo'shilgan narsalar

1. **Filiallar umuman yo'q edi.** Qoldiq butun korxona uchun bitta son edi, shuning uchun bitta do'kondagi tovarni boshqa do'konda "sotish" mumkin edi. Endi `branches` (ishlab chiqarish / do'kon / ombor) va `branch_stock` jadvallari bor; har bir xarid, ishlab chiqarish, savdo va ombor harakati filialga bog'langan (migratsiya `0003_branches` — mavjud ma'lumot "Asosiy ombor"ga ko'chiriladi).
2. **Filiallararo ko'chirish.** Yangi hujjat: manbada chiqim + qabulda kirim, o'rtacha tannarx bo'yicha; korxona qoldig'i va o'rtacha narx o'zgarmaydi. Teskari yo'nalishdagi bir vaqtdagi ko'chirishlar deadlock bermasligi uchun qulflar doimiy tartibda olinadi.
3. **Ishlab chiqarish faqat sex/omborda.** Do'kon turidagi filialda ishlab chiqarish rad etiladi.
4. **Kredit limiti va to'lov muddati.** Xaridorga limit (asosiy valyutada) va muddat qo'yiladi; limitdan oshadigan nasiya rad etiladi, to'liq oldindan to'langan buyurtma esa o'tadi. Xaridor qatori qulflanadi — bir vaqtdagi ikki savdo limitni birga oshira olmaydi.
5. **Filiallar bo'yicha foyda va qarz muddati hisobotlari.** Savdo/tannarx sotgan filialga, xarajat filialga (yoki filial kassasiga), ish haqi xodim filialiga yoziladi; qatorlar yig'indisi korxona foyda-zarariga teng. Debitorlik FIFO bo'yicha muddatlarga ajratiladi (muddati kelmagan, 1–30, 31–60, 61–90, 90+ kun).
6. **Boshqa korxona filiali.** Tashqi kalit boshqa tenant filiali id sini ham qabul qilardi — servis endi filial shu korxonaga tegishliligini tekshiradi.
7. **Zaxira nusxa (backup) RLS bilan ishlamasdi.** `pg_dump` FORCE RLS jadvallarida xato berardi; `scripts/backup.sh` endi `--enable-row-security` va bypass bayrog'i bilan ishlaydi, tiklash buyrug'i ham yangilandi.
8. **Sinov paytida topilgan xato: qarz muddati hisoboti.** Savdo paytida qisman to'langan pul FIFO bo'yicha eng eski hisob-fakturaga yozilib, muddati o'tgan qarz noto'g'ri chiqardi (Samarqand Choy: 7.03 mln o'rniga 5.92 mln). Endi savdoga bog'langan to'lov aynan shu savdoni yopadi, qolgan to'lovlar FIFO bo'yicha taqsimlanadi.
