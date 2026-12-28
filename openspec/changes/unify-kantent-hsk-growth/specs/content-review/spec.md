## ADDED Requirements

### Requirement: Ovoz va vaqtni saqlash

Tizim bir xil matn, profil va til uchun tasdiqlangan ovozni qayta ishlatishi va tekshiruv yetishmagan joydan tiklashi shart (SHALL).

#### Scenario: Model mavjud emas

- **WHEN** o‘zbekcha ovozdan oldin mahalliy transkripsiya modeli ishlamasa
- **THEN** yangi ovoz chaqiruvi bajarilmaydi va aniq sabab ko‘rsatiladi

#### Scenario: Import uzildi

- **WHEN** mos asl audio mavjud, so‘zlarni import qilish yakunlanmagan bo‘lsa
- **THEN** import yoki zarur transkripsiyadan davom etiladi, qayta ovoz yaratilmaydi

#### Scenario: Matn o‘zgardi

- **WHEN** matn, til yoki profil avvalgi yozuvga mos kelmasa
- **THEN** avvalgi vaqtlar yangi manbaga ko‘chmaydi, eski material o‘z holida qoladi

### Requirement: Sahna va vaqt birligi

Barcha tayyorlash yo‘llari aynan bitta manba va bir xil haqiqiy vaqt dalilini talab qilishi shart (SHALL).

#### Scenario: Personajlar ro‘yxati farq qiladi

- **WHEN** saqlangan sahna va joriy manba tafovut qilsa
- **THEN** eski material ogohlantirish bilan ochiladi va yangi nashr uchun tayyor holati berilmaydi

#### Scenario: Mos vaqt

- **WHEN** bir faylga bir xil tilda AI va buyruq satridan murojaat qilinsa
- **THEN** ikkalasida ham bir xil hodisa, so‘z va kadr ochiladi

### Requirement: So‘zdan sahnaga bevosita tuzatish

AI egasining tabiiy tildagi tuzatishini asl nusxadagi so‘z, vaqt va obyektga o‘zi bog‘lashi shart (SHALL).

#### Scenario: Faqat bitta joy mos

- **WHEN** egasi “uch kun deganda taqvim almashsin” desa va haqiqiy nutqda aniq moslik bo‘lsa
- **THEN** AI kadr raqamini so‘ramasdan tegishli sahnani topadi, tuzatadi va tekshiradi

#### Scenario: Ikki joy teng mos

- **WHEN** vazifa tarixidan ham kerakli nusxani aniqlash mumkin bo‘lmasa
- **THEN** AI qisqa farqlovchi savol beradi, tasodifiy videoni o‘zgartirmaydi

#### Scenario: Nusxa o‘zgardi

- **WHEN** ish davomida boshqa tahrir yangi nusxani saqlasa
- **THEN** AI eng so‘nggi manbani qayta solishtiradi, boshqa ishni bosib ketmaydi va eski ruxsatni ko‘chirmaydi

### Requirement: Yakuniy ko‘rik

AI avvalgi va yangi nusxani tekshirishi, amaldagi tasdiq talab etilgan hollardagina egasiga yakuniy paketni chiqarishi shart (SHALL).

#### Scenario: Bitta sahna tuzatildi

- **WHEN** avvalgi va yangi fayllarda davomiylik farqlansa
- **THEN** taqqoslash tegishli hodisa orqali ochiladi va yakuniy fayl to‘liq ko‘rikdan o‘tadi

#### Scenario: Ovoz darajasi farqlanadi

- **WHEN** texnik cho‘qqi chegaradan oshmasa ham tillar o‘rtasida sezilarli farq bo‘lsa
- **THEN** asosiy ovoz bilan tayyor miks alohida ko‘rsatiladi va tinglamasdan sifat tasdiqlanmaydi
