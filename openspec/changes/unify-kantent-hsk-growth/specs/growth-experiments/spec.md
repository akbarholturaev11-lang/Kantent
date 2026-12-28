## ADDED Requirements

### Requirement: Format maqsadini ajratish

Hisobot har formatni o‘zining tasdiqlangan asosiy o‘lchovi va dalil mavjudligi bilan ko‘rsatishi shart (SHALL).

#### Scenario: Serial obunasi yetishmaydi

- **WHEN** tarmoq ko‘rish bergan, yangi obuna sonini bermagan bo‘lsa
- **THEN** ko‘rish alohida qoladi, obuna nisbati noma’lum ko‘rsatiladi

#### Scenario: Izoh va qamrov

- **WHEN** dars izoh va reklama qamrov olsa
- **THEN** izoh ro‘yxatdan o‘tish deb, qamrov esa xarid deb sanalmaydi

### Requirement: Teng davrli tajriba

Faqat sinovdan tashqari shartlari mos va dalil chegaralari bajarilgan variantlar uchun qaror tavsiya qilinishi shart (SHALL).

#### Scenario: Turli yoshdagi postlar

- **WHEN** ikki akkauntda bir xil video turli vaqtda chiqqan bo‘lsa
- **THEN** umumiy natijalar yonma-yon ko‘rinadi va sabab yoki g‘olib e’lon qilinmaydi

#### Scenario: Jamlanma va aniq davr

- **WHEN** post yetti kundan oshgan, lekin faqat umumiy jamlanma mavjud bo‘lsa
- **THEN** u aniq yetti kunlik ko‘rsatkichga aylantirilmaydi

#### Scenario: Dalil yetarli

- **WHEN** aniq davr, tanlama, asosiy va himoya o‘lchovlari amaldagi mezondan o‘tsa
- **THEN** egaga tavsiya va unga asos ko‘rsatiladi, faol variant o‘z-o‘zidan almashmaydi

### Requirement: Haftalik qaror

Egasi har davrda eng muhim uzilish va navbatdagi bitta tekshiriladigan taklifni ko‘rishi shart (SHALL).

#### Scenario: Takroriy savol

- **WHEN** shaxssiz jamlanmada ruxsatli mavzu takrorlansa
- **THEN** mavzu til va manba bilan taklif qilinadi, shaxsiy yozishma chiqarilmaydi

#### Scenario: Ma’lumot kelmadi

- **WHEN** asosiy o‘lchov qamrovi yetarli bo‘lmasa
- **THEN** qaysi o‘lchovni tiklash kerakligi tavsiya qilinadi va mavjud ijodiy qoida saqlanadi
