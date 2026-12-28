## ADDED Requirements

### Requirement: Ijtimoiy kirish davomiyligi

HSK AI ruxsatli kampaniya ma’lumotini mavjud kirish va yuklash yo‘llarida maqsad va hisob egasini o‘zgartirmasdan saqlashi shart (SHALL).

#### Scenario: Qisqa manzil

- **WHEN** mavjud kanal, guruh va til manziliga xavfsiz kampaniya bilan kirilsa
- **THEN** belgilangan yuklash sahifasi va to‘g‘ri til ochiladi, profil guruhidan Pro huquqi olinmaydi

#### Scenario: Hisob o‘zgardi

- **WHEN** PWA’dan Android’ga o‘tishda hisob mos kelmasa yoki bog‘lanish yo‘qolsa
- **THEN** avvalgi foydalanuvchining manbasi yoki obunasi boshqa hisobga o‘tmaydi, yetishmagan bog‘lanish qayd etiladi

### Requirement: Ta’lim va qaytish

Hisobot birinchi dars, test va yettinchi kundagi qaytishni bir xil kirish guruhidan hisoblashi shart (SHALL).

#### Scenario: Dars ikki marta boshlandi

- **WHEN** bir foydalanuvchi darsni bir nechta qurilmada boshlasa
- **THEN** birinchi dars guruhiga bir marta kiradi, platformalar alohida tahlil qilinadi

#### Scenario: Kuzatish tugamadi

- **WHEN** kirganiga yetti kun to‘lmagan foydalanuvchilar bo‘lsa
- **THEN** ular yettinchi kun maxrajiga erta qo‘shilmaydi

### Requirement: Tasdiqlangan Pro

Bir real to‘lov bo‘yicha bir nechta signal kelsa ham Pro natijasi bir marta tan olinishi shart (SHALL).

#### Scenario: Bir nechta tasdiq

- **WHEN** bitta to‘lov uchun tasdiq, sinovdan o‘tish va platforma muvaffaqiyati birga qayd etilsa
- **THEN** bitta birinchi xarid hisoblanadi, qayta obuna alohida yuritiladi

#### Scenario: Tasdiq yo‘q

- **WHEN** faqat sinov, chek surati yoki to‘lov oynasi kuzatilsa
- **THEN** tasdiqlangan xarid ko‘rsatilmaydi

### Requirement: SHOP bilan alohida huquqlar

HSK AI takliflari amaldagi ruxsat, mamlakat va ma’lumot yangiligi tekshiruvlarini saqlashi shart (SHALL).

#### Scenario: Taklif yopiq

- **WHEN** funksiya o‘chiq, hudud tasdiqlanmagan yoki katalog eskirgan bo‘lsa
- **THEN** savdo taklifi ochilmaydi va o‘quv jarayoni davom etadi

#### Scenario: SHOP kirishi

- **WHEN** mijoz faqat SHOP’ga kirsa
- **THEN** yangi o‘quvchi, sinov obunasi yoki ta’lim natijasi avtomatik hosil bo‘lmaydi
