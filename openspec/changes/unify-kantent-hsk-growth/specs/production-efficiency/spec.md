## ADDED Requirements

### Requirement: Takror ishlovning oldini olish

Tizim mos va buzilmagan oraliq natijani qayta ishlatishi va qaysi bosqich yangilanishi kerakligini ko‘rsatishi shart (SHALL).

#### Scenario: Bir xil topshiriq

- **WHEN** kirishlar va ishlov versiyasi o‘zgarmagan, tayyor natija tekshirilgan bo‘lsa
- **THEN** takror so‘rov yangi generatsiya, transkripsiya yoki render boshlamaydi

#### Scenario: Muqova o‘zgardi

- **WHEN** faqat muqova yangilansa
- **THEN** ovoz va video qayta yaratilmaydi, yangi muqova bilan paket ruxsati qayta tekshiriladi

#### Scenario: Obyekt o‘zgardi

- **WHEN** bitta sahnadagi obyekt o‘zgarsa
- **THEN** bog‘liq sahna va o‘tishlar qayta tekshiriladi, yakuniy fayl yangi ko‘rikdan o‘tadi

### Requirement: O‘lchanadigan xarajat

Har bir ish bo‘yicha haqiqiy sarf, vaqt, takror ishlov va ma’lumot yetishmovchiligi alohida ko‘rinishi shart (SHALL).

#### Scenario: Tokenlar kelmadi

- **WHEN** provayder token sarfini bermasa
- **THEN** tokenlar noma’lum deb chiqariladi, fayl hajmidan tejam foizi hisoblanmaydi

#### Scenario: Bir xil xato qaytdi

- **WHEN** o‘zgarmagan kirishda yana bir xil xato yuz bersa
- **THEN** cheksiz urinish o‘rniga sabab, saqlangan natija va navbatdagi aniq amal chiqadi

### Requirement: Fon tekshiruvlarini cheklash

Ixtiyoriy bulut xizmati ruxsatli minimal tekshiruvlar bilan chegaralanishi, yangi sarf yoki takror nashrga sabab bo‘lmasligi shart (SHALL).

#### Scenario: Yangi hodisa yo‘q

- **WHEN** navbat yoki jamlanma o‘zgarmagan bo‘lsa
- **THEN** oddiy tekshiruv yangi AI chaqiruvi va foydalanuvchi xabarisiz tugaydi

#### Scenario: Limit yoki aloqa muammosi

- **WHEN** budjet qoldig‘i noma’lum, limit tugagan yoki internet yo‘q bo‘lsa
- **THEN** yangi masofaviy ish to‘xtaydi, mahalliy holat saqlanadi va tiklanganda qayta ishlov boshlanmaydi

#### Scenario: Takroriy signal

- **WHEN** tashqi tekshiruv natijasi ikki marta yetib kelsa
- **THEN** ish bir marta hisoblanadi, yangi ovoz, nashr yoki ikkinchi jadval yaratilmaydi
