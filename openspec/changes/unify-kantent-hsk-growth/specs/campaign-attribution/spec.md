## ADDED Requirements

### Requirement: Kampaniya va versiya izlari

Har yangi tasdiqlangan nashrning material, til, versiya, maqsad, kanal va chiqarilish dalili topilishi shart (SHALL).

#### Scenario: Bir fayl ikki akkauntda

- **WHEN** bitta MP4 ikki ruxsatli akkauntga chiqarilsa
- **THEN** fayl umumiy bo‘lishi mumkin, har post o‘z ruxsati va natijasiga ega

#### Scenario: Manba topilmadi

- **WHEN** tarixiy postning aniq manbasi bo‘lmasa
- **THEN** bog‘lanmagan holat saqlanadi, sarlavha yoki yaqin vaqt bilan bog‘lanish o‘ylab topilmaydi

### Requirement: Dalilga yarasha aniqlik

Hisobot natijani faqat manba isbotlaydigan darajada ajratishi shart (SHALL).

#### Scenario: Umumiy profil havolasi

- **WHEN** bir nechta video bir xil profil havolasini ishlatsa
- **THEN** kirish profil yoki kampaniyada qoladi, bir videoga berilmaydi

#### Scenario: Ikki nomzod

- **WHEN** bitta xaridga ikki manba mos kelsa va yagona tasdiqlangan bog‘lanish bo‘lmasa
- **THEN** xarid mahsulot jami hisobiga bir marta kiradi, videolar bo‘yicha bahsli deb ajratiladi

#### Scenario: Eski havola

- **WHEN** kampaniya belgisi yo‘q, noto‘g‘ri yoki takror yuborilsa
- **THEN** amaldagi ruxsatli yo‘nalish saqlanadi, ishonchsiz belgi natija uchun ishlatilmaydi

### Requirement: Mahsulotlar chegarasi

Umumiy hisobot faqat ruxsatli jamlanmani qabul qilishi shart (SHALL).

#### Scenario: Nomaqbul maydon

- **WHEN** eksportda shaxsiy yozishma, foydalanuvchi identifikatori yoki sir bo‘lsa
- **THEN** ma’lumot qabul qilinmaydi va qiymatning o‘zi jurnalga yozilmaydi

#### Scenario: Mahsulot javob bermadi

- **WHEN** SHOP yoki HSK AI hisoboti yetib kelmasa
- **THEN** oxirgi tekshirilgan vaqt ko‘rinadi, yetishmagan natija nolga aylanmaydi va boshqa mahsulot ishlayveradi
