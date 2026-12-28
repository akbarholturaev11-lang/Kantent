## ADDED Requirements

### Requirement: Akkaunt va post holatini qayta tekshirish

Tizim ulanish holati bilan postning haqiqiy holatini alohida, tekshiruv vaqti bilan ko‘rsatishi shart (SHALL).

#### Scenario: Ulanish uzilgan

- **WHEN** kelgusi nashr bor akkaunt qayta ulanishni so‘rasa
- **THEN** faqat shu akkauntdagi tegishli rejalar xavf ostida belgilanadi
- **AND** kanal tiklanganda eski post identifikatori bilan holat qayta o‘qiladi

#### Scenario: Eski reja amalda chiqqan

- **WHEN** mahalliy reja mavjud bo‘lsa va provayderdagi mos post chiqqan bo‘lsa
- **THEN** haqiqiy holat va dalil ko‘rsatiladi, yangi post yaratilmaydi

#### Scenario: Yuborish natijasi noaniq

- **WHEN** javob kelmasa yoki akkaunt, vaqt yoki post identifikatori mos kelmasa
- **THEN** avtomatik qayta jo‘natish to‘xtaydi va tafovut saqlanadi

### Requirement: Tillar uchun mustaqil Expert sanasi

Bitta materialning faol tillariga mustaqil sana ajratish va har bir akkauntdagi vaqt to‘qnashuvini tekshirish shart (SHALL).

#### Scenario: Boshqa til band

- **WHEN** ruscha post avval chiqqan, o‘zbekcha nusxa tayyor va bo‘sh vaqt bor
- **THEN** o‘zbekcha vaqtga taklif tuziladi, ruscha tarix o‘zgarmaydi

#### Scenario: Ikki urinish

- **WHEN** bitta akkaunt va vaqtga ikki ish bir vaqtda murojaat qilsa
- **THEN** bir xil so‘rov avvalgi natijani oladi, boshqa materialga band vaqt berilmaydi

#### Scenario: Pauzadagi format

- **WHEN** TJ Expert ovozi tanlanmagan bo‘lsa
- **THEN** shu format uchun ovoz, vaqt va yuborish bosqichlari ochilmaydi, faol til ishlayveradi

### Requirement: Har bir yo‘lning ruxsat chegarasi

Tizim faqat amaldagi ruxsat va aynan shu paketning to‘liq tekshiruv dalili mavjud bo‘lganda yuborishga yo‘l berishi shart (SHALL).

#### Scenario: Expert ruxsatlari mos kelmaydi

- **WHEN** qaror, sozlama va ishlaydigan nashr yo‘li turli qamrov ko‘rsatsa
- **THEN** noaniq yo‘lda avtomatik yuborish ochilmaydi, sabab ko‘rsatiladi

#### Scenario: Faqat bog‘liq takroriy nashr

- **WHEN** birinchi nashrga bog‘langan yo‘lda asosiy Expert posti hali rejalashtirilgan yoki holati noma’lum bo‘lsa
- **THEN** ikkinchi akkauntdagi nashr uchun haqiqiy birinchi nashr dalili talab qilinadi

#### Scenario: Mustaqil Professional RU

- **WHEN** AI hafta qamrovini tekshirsa
- **THEN** ikkala Professional RU akkaunti o‘z jadvali bo‘yicha tekshiriladi, faqat bandlov mavjudligi tasdiqlangan nashr o‘rniga o‘tmaydi

#### Scenario: Alohida formatlar

- **WHEN** statik yangilik uchun ruxsat topilsa
- **THEN** bu ruxsat video, SHOP yoki boshqa akkauntga o‘tmaydi
