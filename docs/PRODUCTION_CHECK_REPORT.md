# Ishlab chiqarish: retsept va kunlik nazorat bo'yicha sinov hisoboti

Sana: 2026-12-20 · Har bir korxona uchun 45 kun (yakshanba dam olish) · Skript: `scripts/simulate-production.ts` (`npm run sim:production`)

Sinovdagi jarayon: **kirim omborga tushadi → sex ombordan xomashyo oladi → 1 dona mahsulot uchun retsept (norma) bo'yicha ishlab chiqaradi → kun yakunida sexdagi qoldiq sanalib, kun yopiladi.**
Simulyatsiya sexdagi haqiqiy qoldiqni o'zi alohida yuritadi: haqiqiy sarf retseptdan farq qiladi (−1,2% tejashdan +3% ortiqcha sarfgacha), ba'zi kunlari esa hodisa bo'ladi (bitta xomashyodan 6–20% to'kilish yoki o'g'irlik).
Kun yakunida sanalgan qoldiq kiritiladi va tizim topgan farq simulyatsiyaning mustaqil hisobi bilan solishtiriladi.

**Natija:** 12/12 korxona barcha tekshiruvlardan o'tdi · 288/288 tekshiruv muvaffaqiyatli.

**Jami:** 1287 ishlab chiqarish partiyasi · 468 marta xomashyo berildi · 456 kun yopildi · 64 kirim · 33 hodisa (33 tasi o'sha kuni aniqlandi) · ortiqcha sarf/kamomad −127.1 mln · tejash 17.8 mln so'm.

## Korxonalar

| # | Korxona | Partiya | Yopilgan kun | Xomashyo sarfi (norma) | Kamomad | Tejash | Eng ko'p yo'qotish | Hodisalar | Tekshiruv |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Oq Non Kombinati | 117 | 38 | 144.6 mln | −1.6 mln | 327 ming | Un (oliy nav): -177,539 kg (−1.1 mln) | 0 | ✅ 24/24 |
| 2 | Toza Sut Zavodi | 117 | 38 | 460.4 mln | −4.7 mln | 955 ming | Xom sut: -631,686 l (−3.3 mln) | 4 | ✅ 24/24 |
| 3 | Shirin Qandolat Fabrikasi | 117 | 38 | 242.4 mln | −2.7 mln | 412 ming | Sariyog': -10,682 kg (−1.0 mln) | 2 | ✅ 24/24 |
| 4 | Mevali Sharbat MChJ | 78 | 38 | 655.8 mln | −8.6 mln | 1.0 mln | Olma konsentrati: -209,401 kg (−5.0 mln) | 4 | ✅ 24/24 |
| 5 | Chinor Mebel Fabrikasi | 117 | 38 | 1.41 mlrd | −12.3 mln | 2.7 mln | LDSP plita: -17,478 list (−7.2 mln) | 2 | ✅ 24/24 |
| 6 | Charm Poyabzal Ishlab Chiqarish | 117 | 38 | 351.8 mln | −4.4 mln | 673 ming | Tabiiy charm: -1 107,052 dm² (−2.1 mln) | 5 | ✅ 24/24 |
| 7 | Ipak Libos Tekstil | 117 | 38 | 859.4 mln | −10.0 mln | 1.3 mln | Atlas mato: -80,213 m (−4.7 mln) | 4 | ✅ 24/24 |
| 8 | Halol Go'sht Kombinati | 117 | 38 | 940.9 mln | −10.9 mln | 1.5 mln | Mol go'shti: -47,081 kg (−4.3 mln) | 4 | ✅ 24/24 |
| 9 | Polimer Idish Zavodi | 117 | 38 | 737.2 mln | −6.7 mln | 686 ming | Polipropilen granula: -325,77 kg (−5.7 mln) | 2 | ✅ 24/24 |
| 10 | Rang-Barang Bo'yoq Kimyo | 78 | 38 | 1.96 mlrd | −24.1 mln | 3.4 mln | Akril bog'lovchi: -519,008 kg (−14.0 mln) | 2 | ✅ 24/24 |
| 11 | Mustahkam Qurilish Bloklari | 117 | 38 | 2.47 mlrd | −30.1 mln | 3.5 mln | Sement M400: -17,729 tonna (−20.4 mln) | 2 | ✅ 24/24 |
| 12 | Samarqand Choy Qadoqlash | 78 | 38 | 806.7 mln | −10.9 mln | 1.4 mln | Qora choy (quruq): -67,926 kg (−4.2 mln) | 2 | ✅ 24/24 |

## Tekshiruvlar

- ✅ Retseptlar to'g'ri saqlandi (1 dona uchun xomashyo)
- ✅ Har bir ishlab chiqarishda xomashyo retsept × miqdor bo'yicha (qo'lda kiritilganda — kiritilgancha) hisobdan chiqdi
- ✅ Kunlik nazorat ekrani: kun boshi + berildi − sarflandi = qolishi kerak, sarf = retsept normasi
- ✅ Har bir kun va xomashyo bo'yicha farq = sanalgan − qolishi kerak (simulyatsiyaning mustaqil hisobi bilan aynan)
- ✅ Farq summasi = farq × o'rtacha tannarx; hujjat jami = qatorlar yig'indisi; partiya tannarxi = xomashyo yig'indisi
- ✅ Har bir hodisa (to'kilish/o'g'irlik) shu kunning nazoratida kamomad sifatida chiqdi
- ✅ Yakunda sexdagi xomashyo qoldig'i = haqiqiy (sanalgan) qoldiq
- ✅ Har bir filial × tovar bo'yicha harakatlar zanjiri izchil (nazorat yozuvlari ham)
- ✅ Filial qoldig'i = harakatlar yig'indisi, manfiy emas; filiallar yig'indisi = korxona qoldig'i
- ✅ Foyda-zararda ishlab chiqarish yo'qotishi = nazoratlar farqi yig'indisi
- ✅ Sof foyda = daromad − tannarx − yo'qotish − xarajatlar
- ✅ Filiallar foydasi yig'indisi = korxona foydasi; yo'qotish sex filialiga yozilgan
- ✅ Grafikdagi kunlik xarajatlar yig'indisi = foyda-zarar xarajatlari (yo'qotish bilan)
- ✅ Yopilmay qolgan kun: farq keyingi kun nazoratiga to'liq o'tdi (jami farq bo'yicha hech narsa yo'qolmadi)
- ✅ Yopilgan kunni qayta yopib bo'lmaydi
- ✅ Keyingi sanada harakat bor kunni yopib bo'lmaydi (kunlar ketma-ket yopiladi)
- ✅ Do'konda ishlab chiqarish nazorati qilinmaydi
- ✅ Faoliyat bo'lmagan kunni yopib bo'lmaydi
- ✅ Tayyor mahsulotni xomashyo sifatida sanab bo'lmaydi
- ✅ Retsepti yo'q mahsulot xomashyosiz ishlab chiqarilmaydi
- ✅ Sexga berilmagan xomashyo bilan ishlab chiqarib bo'lmaydi (ombordagisi hisobga olinmaydi)
- ✅ Retsept faqat tayyor mahsulotga qo'yiladi; mahsulot o'zining xomashyosi bo'lolmaydi
- ✅ Kun yopilayotganda kelgan berish bilan poyga: ikkalasi ham bajarildi, deadlock yo'q, qoldiq va zanjir to'g'ri
- ✅ Boshqa korxona retsept va nazoratlarni ko'rmaydi, boshqa korxona sexini yopolmaydi (RLS)

## Aniqlangan hodisalar (namuna)

| Korxona | Kun | Xomashyo | Yo'qolgan (simulyatsiya) | Nazoratdagi kamomad |
|---|---|---|---|---|
| Toza Sut Zavodi | 2026-11-06 | Zakvaska | 0,093 | 0,088 |
| Toza Sut Zavodi | 2026-11-12 | Zakvaska | 0,053 | 0,103 |
| Shirin Qandolat Fabrikasi | 2026-11-24 | Sariyog' | 3,168 | 3,136 |
| Shirin Qandolat Fabrikasi | 2026-12-03 | Sariyog' | 0,471 | 1,218 |
| Mevali Sharbat MChJ | 2026-11-23 | Shisha 1 l | 135,532 | 125,982 |
| Mevali Sharbat MChJ | 2026-11-25 | Qopqoq | 132,557 | 192,931 |
| Chinor Mebel Fabrikasi | 2026-11-07 | Oyna | 1,042 | 1,02 |
| Chinor Mebel Fabrikasi | 2026-11-13 | Furnitura to'plami | 2,666 | 3,465 |
| Charm Poyabzal Ishlab Chiqarish | 2026-11-05 | Tabiiy charm | 174,749 | 215,259 |
| Charm Poyabzal Ishlab Chiqarish | 2026-11-12 | Tabiiy charm | 154,462 | 155,823 |
| Ipak Libos Tekstil | 2026-11-10 | Tugma/zamok | 16,911 | 15,354 |
| Ipak Libos Tekstil | 2026-11-11 | Tugma/zamok | 15,365 | 19,979 |
| Halol Go'sht Kombinati | 2026-11-06 | Mol go'shti | 4,225 | 6,819 |
| Halol Go'sht Kombinati | 2026-11-07 | Qobiq (obolochka) | 227,87 | 210,424 |
| Polimer Idish Zavodi | 2026-11-07 | Bo'yoq konsentrati | 0,557 | 0,636 |
| Polimer Idish Zavodi | 2026-11-20 | Bo'yoq konsentrati | 0,387 | 0,543 |
| Rang-Barang Bo'yoq Kimyo | 2026-11-20 | Akril bog'lovchi | 68,509 | 63,829 |
| Rang-Barang Bo'yoq Kimyo | 2026-12-02 | Akril bog'lovchi | 50,465 | 54,277 |
| Mustahkam Qurilish Bloklari | 2026-11-25 | Plastifikator | 9,287 | 9,842 |
| Mustahkam Qurilish Bloklari | 2026-12-12 | Qum | 5,449 | 7,005 |
| Samarqand Choy Qadoqlash | 2026-12-03 | Ko'k choy (quruq) | 19,766 | 19,32 |
| Samarqand Choy Qadoqlash | 2026-12-04 | Folga paket | 15,159 | 46,507 |

Nazoratdagi kamomad hodisadan biroz katta yoki kichik bo'lishi tabiiy: unga o'sha kungi odatdagi ortiqcha sarf yoki tejash ham qo'shiladi.

## Ishlab chiqarilgan mahsulot

- **Oq Non Kombinati:** Patir non 31 303 dona, Buxanka 18 300 dona, Bulochka 23 622 dona
- **Toza Sut Zavodi:** Sut 1 l (3.2%) 41 594 dona, Kefir 1 l 23 397 dona, Pishloq (brinza) 1 911,138 kg
- **Shirin Qandolat Fabrikasi:** Napoleon torti 1 275 dona, Pechenye assorti 5 833,287 kg, Shokoladli keks 19 258 dona
- **Mevali Sharbat MChJ:** Olma sharbati 1 l 55 256 dona, Nektar 1 l 32 789 dona
- **Chinor Mebel Fabrikasi:** Shkaf-kupe 2 m 214 dona, Ofis stoli 652 dona, Kitob javoni 511 dona
- **Charm Poyabzal Ishlab Chiqarish:** Erkaklar tufli 1 281 juft, Ayollar botinkasi 960 juft, Bolalar sandali 1 620 juft
- **Ipak Libos Tekstil:** Erkaklar ko'ylagi 5 832 dona, Atlas ko'ylak 2 187 dona, Bolalar futbolkasi 9 668 dona
- **Halol Go'sht Kombinati:** Doktorskaya kolbasa 5 765,042 kg, Tovuq sosiskasi 7 067,431 kg, Qazi 1 060,276 kg
- **Polimer Idish Zavodi:** Chelak 10 l 29 729 dona, Oziq-ovqat konteyneri 1 l 96 826 dona, Tog'ora 40 l 7 709 dona
- **Rang-Barang Bo'yoq Kimyo:** Emulsion bo'yoq 10 l 5 829 dona, Fasad bo'yog'i 10 l 3 060 dona
- **Mustahkam Qurilish Bloklari:** Penoblok 600×300×200 116 778 dona, Trotuar plitkasi 15 064,999 m², Bordyur 19 541 dona
- **Samarqand Choy Qadoqlash:** Ko'k choy 250 g 25 323 dona, Qora choy 250 g 21 785 dona
