# Ishlab chiqarish: retsept va kunlik nazorat bo'yicha sinov hisoboti

Sana: 2026-12-20 · Har bir korxona uchun 45 kun (yakshanba dam olish) · Skript: `scripts/simulate-production.ts` (`npm run sim:production`)

Sinovdagi jarayon: **kirim omborga tushadi → sex ombordan xomashyo oladi → 1 dona mahsulot uchun retsept (norma) bo'yicha ishlab chiqaradi → kun yakunida sexdagi qoldiq sanalib, kun yopiladi.**
Simulyatsiya sexdagi haqiqiy qoldiqni o'zi alohida yuritadi: haqiqiy sarf retseptdan farq qiladi (−1,2% tejashdan +3% ortiqcha sarfgacha), ba'zi kunlari esa hodisa bo'ladi (bitta xomashyodan 6–20% to'kilish yoki o'g'irlik).
Kun yakunida sanalgan qoldiq kiritiladi va tizim topgan farq simulyatsiyaning mustaqil hisobi bilan solishtiriladi.

**Brak va undirish.** Kun yakunida brak (yaroqsiz tayyor mahsulot) va buzilgan xomashyo kiritiladi va aybdor ishchiga biriktiriladi; yaroqli mahsulotgina omborga o'tadi.
Hodisa bo'lgan kunlari kamomadning yarmi sex boshlig'idan (yozma to'liq moddiy javobgarlik shartnomasi bor) undiriladi, brak tannarxi esa ishchidan — yozma roziligi bilan, roziligi kutilayotgan holda yoki undirilmasdan.
Oylik 3 marta hisoblanib, tasdiqlanib, to'lanadi: roziligi bor undirishlar avans bilan birga hisoblangan oylikning 50% idan oshmagan holda, eskisidan boshlab, kerak bo'lsa qismlarga bo'lib ushlanadi.
Huquqiy asos (O'zR Mehnat kodeksi): 269-modda — zararni oylikdan ushlash xodimning yozma roziligi bilan; 270-modda — har bir to'lovda jami ushlash 50% dan oshmaydi; 340-modda — javobgarlik o'rtacha oylik ish haqi doirasida; 341–342-moddalar — yozma shartnoma bilan to'liq moddiy javobgarlik.

**Natija:** 12/12 korxona barcha tekshiruvlardan o'tdi · 396/396 tekshiruv muvaffaqiyatli.

**Brak va undirish:** 579 brak yozuvi (113.3 mln so'm) · xodimlardan undirishga 402.8 mln so'm · oylikdan ushlandi 380.1 mln so'm · roziligi kutilmoqda 22.7 mln so'm · 36 ta oylik · 50% chegarasiga 12 marta yetdi.

**Jami:** 1287 ishlab chiqarish partiyasi · 468 marta xomashyo berildi · 456 kun yopildi · 70 kirim · 30 hodisa (29 tasi o'sha kuni aniqlandi) · ortiqcha sarf/kamomad −138.1 mln · tejash 17.3 mln so'm.

## Korxonalar

| # | Korxona | Partiya | Yopilgan kun | Xomashyo sarfi (norma) | Kamomad | Tejash | Eng ko'p yo'qotish | Hodisalar | Brak | Undirildi / ushlandi | Tekshiruv |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Oq Non Kombinati | 117 | 38 | 144.0 mln | −1.8 mln | 138 ming | Un (oliy nav): -243,234 kg (−1.5 mln) | 0 | 59 (1.7 mln) | 5.5 mln / 4.9 mln | ✅ 33/33 |
| 2 | Toza Sut Zavodi | 117 | 38 | 466.3 mln | −4.8 mln | 713 ming | Xom sut: -701,041 l (−3.6 mln) | 1 | 62 (5.6 mln) | 17.3 mln / 16.6 mln | ✅ 33/33 |
| 3 | Shirin Qandolat Fabrikasi | 117 | 38 | 244.6 mln | −3.4 mln | 255 ming | Sariyog': -16,965 kg (−1.7 mln) | 3 | 54 (2.0 mln) | 8.7 mln / 8.3 mln | ✅ 33/33 |
| 4 | Mevali Sharbat MChJ | 78 | 38 | 648.0 mln | −8.3 mln | 638 ming | Olma konsentrati: -211,859 kg (−5.1 mln) | 3 | 38 (9.0 mln) | 26.2 mln / 24.4 mln | ✅ 33/33 |
| 5 | Chinor Mebel Fabrikasi | 117 | 38 | 1.35 mlrd | −17.7 mln | 1.9 mln | LDSP plita: -32,613 list (−13.4 mln) | 2 | 9 (191 ming) | 39.5 mln / 39.5 mln | ✅ 33/33 |
| 6 | Charm Poyabzal Ishlab Chiqarish | 117 | 38 | 340.6 mln | −3.7 mln | 613 ming | Tabiiy charm: -1 094,605 dm² (−2.1 mln) | 2 | 36 (2.7 mln) | 12.1 mln / 11.3 mln | ✅ 33/33 |
| 7 | Ipak Libos Tekstil | 117 | 38 | 844.0 mln | −11.5 mln | 1.8 mln | Atlas mato: -96,144 m (−5.6 mln) | 3 | 58 (8.3 mln) | 30.9 mln / 28.8 mln | ✅ 33/33 |
| 8 | Halol Go'sht Kombinati | 117 | 38 | 958.8 mln | −10.3 mln | 1.6 mln | Mol go'shti: -42,261 kg (−3.9 mln) | 2 | 60 (7.6 mln) | 33.2 mln / 31.7 mln | ✅ 33/33 |
| 9 | Polimer Idish Zavodi | 117 | 38 | 740.5 mln | −9.0 mln | 1.1 mln | Polipropilen granula: -428,917 kg (−7.5 mln) | 3 | 56 (8.9 mln) | 27.7 mln / 24.9 mln | ✅ 33/33 |
| 10 | Rang-Barang Bo'yoq Kimyo | 78 | 38 | 1.95 mlrd | −22.5 mln | 4.0 mln | Titan dioksidi: -256,635 kg (−8.7 mln) | 2 | 41 (22.9 mln) | 73.7 mln / 69.7 mln | ✅ 33/33 |
| 11 | Mustahkam Qurilish Bloklari | 117 | 38 | 2.46 mlrd | −34.2 mln | 3.2 mln | Sement M400: -20,048 tonna (−23.1 mln) | 6 | 61 (33.1 mln) | 95.8 mln / 90.3 mln | ✅ 33/33 |
| 12 | Samarqand Choy Qadoqlash | 78 | 38 | 797.4 mln | −11.0 mln | 1.3 mln | Qora choy (quruq): -88,579 kg (−5.5 mln) | 3 | 45 (11.2 mln) | 32.1 mln / 29.7 mln | ✅ 33/33 |

## Tekshiruvlar

- ✅ Retseptlar to'g'ri saqlandi (1 dona uchun xomashyo)
- ✅ Har bir ishlab chiqarishda xomashyo retsept × miqdor bo'yicha (qo'lda kiritilganda — kiritilgancha) hisobdan chiqdi
- ✅ Kunlik nazorat ekrani: kun boshi + berildi − sarflandi = qolishi kerak, sarf = retsept normasi
- ✅ Har bir kun va xomashyo bo'yicha farq = sanalgan − qolishi kerak (simulyatsiyaning mustaqil hisobi bilan aynan)
- ✅ Farq summasi = farq × o'rtacha tannarx; hujjat jami = qatorlar yig'indisi; partiya tannarxi = xomashyo yig'indisi
- ✅ Brak (tayyor mahsulot va buzilgan xomashyo) sexdan hisobdan chiqdi: miqdor, o'rtacha tannarx bo'yicha summa, ombor harakati, xodimga biriktirildi
- ✅ Brak va kamomad undirilishi: tanlangan xodimga, brak tannarxi / kamomaddan oshmaydigan summa, roziligi bilan yoki kutilmoqda
- ✅ Noto'g'ri yopish rad etildi va hech narsa yozilmadi: kamomaddan ko'p undirish, mas'ulsiz, xodimsiz brak, ishdan ketgan xodim, takror qator
- ✅ Oylikdan ushlash: faqat roziligi borlari, avans bilan birga 50% dan oshmaydi (MK 270), eskisidan boshlab, qismlarga bo'lib; net = hisoblangan − avans − ushlangan; to'landi
- ✅ Har bir hodisa (to'kilish/o'g'irlik) shu kunning nazoratida kamomad sifatida chiqdi
- ✅ Yakunda sexdagi xomashyo qoldig'i = haqiqiy (sanalgan) qoldiq
- ✅ Sexda tayyor mahsulot qolmadi: yaroqlisi omborga o'tdi, braki hisobdan chiqdi
- ✅ Har bir filial × tovar bo'yicha harakatlar zanjiri izchil (nazorat yozuvlari ham)
- ✅ Filial qoldig'i = harakatlar yig'indisi, manfiy emas; filiallar yig'indisi = korxona qoldig'i
- ✅ Foyda-zararda ishlab chiqarish yo'qotishi = nazoratlar farqi yig'indisi
- ✅ Foyda-zararda brak = brak yozuvlari yig'indisi; xodimlardan undirilgan = undirishlar yig'indisi (yo'qotishni kamaytiradi)
- ✅ Sof foyda = daromad − tannarx − yo'qotish − brak + undirilgan − xarajatlar − oylik
- ✅ Har bir undirish: ushlangan = oyliklardagi ushlashlar yig'indisi = simulyatsiya hisobi, qoldiq manfiy emas; roziligi yo'q undirish hech qachon ushlanmadi
- ✅ Filiallar foydasi yig'indisi = korxona foydasi; yo'qotish, brak va undirish sex filialiga yozilgan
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
- ✅ Javobgarlik chegarasi: oddiy xodimdan o'rtacha oylikdan ortig'i undirilmaydi (MK 340), to'liq javobgarlik shartnomali boshliqdan — to'liq (MK 342); ishdan ketgan va nol summa rad etiladi
- ✅ Undirishni kechirish: qolgan summa bekor qilinadi, qayta kechirib yoki rozilik berib bo'lmaydi
- ✅ Kun yopilayotganda kelgan berish bilan poyga: ikkalasi ham bajarildi, deadlock yo'q, qoldiq va zanjir to'g'ri
- ✅ Boshqa korxona retsept, nazorat, brak va undirishlarni ko'rmaydi, boshqa korxona sexini yopolmaydi va xodimidan undirolmaydi (RLS)

## Aniqlangan hodisalar (namuna)

| Korxona | Kun | Xomashyo | Yo'qolgan (simulyatsiya) | Nazoratdagi kamomad |
|---|---|---|---|---|
| Toza Sut Zavodi | 2026-11-20 | Qadoq (paket) | 182,345 | 192,262 |
| Shirin Qandolat Fabrikasi | 2026-11-19 | Sariyog' | 3,304 | 3,272 |
| Shirin Qandolat Fabrikasi | 2026-12-16 | Tuxum | 45,663 | 37,302 |
| Mevali Sharbat MChJ | 2026-11-18 | Olma konsentrati | 28,445 | 23,431 |
| Mevali Sharbat MChJ | 2026-12-03 | Shakar | 8,37 | 9,181 |
| Chinor Mebel Fabrikasi | 2026-12-02 | Furnitura to'plami | 2,163 | 2,883 |
| Chinor Mebel Fabrikasi | 2026-12-04 | Oyna | 0,799 | 0,799 |
| Charm Poyabzal Ishlab Chiqarish | 2026-11-05 | Tabiiy charm | 185,674 | 226,184 |
| Charm Poyabzal Ishlab Chiqarish | 2026-11-09 | Ip va tugma | 10,131 | 10,899 |
| Ipak Libos Tekstil | 2026-11-25 | Atlas mato | 14,588 | 13,187 |
| Ipak Libos Tekstil | 2026-11-27 | Tugma/zamok | 12,473 | 16,01 |
| Halol Go'sht Kombinati | 2026-12-08 | Tovuq go'shti | 13,932 | 19,82 |
| Halol Go'sht Kombinati | 2026-12-14 | Ziravorlar | 0,368 | 0,473 |
| Polimer Idish Zavodi | 2026-11-14 | Bo'yoq konsentrati | 0,721 | kun yopilmagan — keyingi kunga o'tdi |
| Polimer Idish Zavodi | 2026-11-20 | Bo'yoq konsentrati | 0,665 | 0,825 |
| Rang-Barang Bo'yoq Kimyo | 2026-11-18 | Titan dioksidi | 45,385 | 42,106 |
| Rang-Barang Bo'yoq Kimyo | 2026-11-25 | Akril bog'lovchi | 63,461 | 67,273 |
| Mustahkam Qurilish Bloklari | 2026-11-07 | Qum | 6,329 | 7,705 |
| Mustahkam Qurilish Bloklari | 2026-11-12 | Qum | 5,872 | 6,004 |
| Samarqand Choy Qadoqlash | 2026-11-06 | Qora choy (quruq) | 14 | 15,625 |
| Samarqand Choy Qadoqlash | 2026-11-17 | Qora choy (quruq) | 8,976 | 10,863 |

Nazoratdagi kamomad hodisadan biroz katta yoki kichik bo'lishi tabiiy: unga o'sha kungi odatdagi ortiqcha sarf yoki tejash ham qo'shiladi.

## Ishlab chiqarilgan mahsulot

- **Oq Non Kombinati:** Patir non 30 983 dona, Buxanka 18 400 dona, Bulochka 23 325 dona
- **Toza Sut Zavodi:** Sut 1 l (3.2%) 41 774 dona, Kefir 1 l 24 103 dona, Pishloq (brinza) 1 923,57 kg
- **Shirin Qandolat Fabrikasi:** Napoleon torti 1 307 dona, Pechenye assorti 5 829,719 kg, Shokoladli keks 19 488 dona
- **Mevali Sharbat MChJ:** Olma sharbati 1 l 53 698 dona, Nektar 1 l 33 477 dona
- **Chinor Mebel Fabrikasi:** Shkaf-kupe 2 m 204 dona, Ofis stoli 629 dona, Kitob javoni 492 dona
- **Charm Poyabzal Ishlab Chiqarish:** Erkaklar tufli 1 238 juft, Ayollar botinkasi 974 juft, Bolalar sandali 1 498 juft
- **Ipak Libos Tekstil:** Erkaklar ko'ylagi 5 810 dona, Atlas ko'ylak 2 067 dona, Bolalar futbolkasi 10 147 dona
- **Halol Go'sht Kombinati:** Doktorskaya kolbasa 5 894,9 kg, Tovuq sosiskasi 7 074,357 kg, Qazi 1 111,74 kg
- **Polimer Idish Zavodi:** Chelak 10 l 29 244 dona, Oziq-ovqat konteyneri 1 l 98 636 dona, Tog'ora 40 l 7 917 dona
- **Rang-Barang Bo'yoq Kimyo:** Emulsion bo'yoq 10 l 5 784 dona, Fasad bo'yog'i 10 l 3 064 dona
- **Mustahkam Qurilish Bloklari:** Penoblok 600×300×200 116 311 dona, Trotuar plitkasi 14 994,282 m², Bordyur 19 752 dona
- **Samarqand Choy Qadoqlash:** Ko'k choy 250 g 25 039 dona, Qora choy 250 g 21 529 dona
