## ADDED Requirements

### Requirement: Mahsulot va reviziya

SHOP har reklama, ommaviy havola va savdo dalilini tegishli tasdiqlangan reviziya bilan bog‘lashi shart (SHALL).

#### Scenario: Ikki reviziya bir vaqtda

- **WHEN** bitta materialning A va B versiyalari davrlari ustma-ust kelsa
- **THEN** har bir tasdiqlangan savdo tegishli nashr yoki havolasi orqali ajratiladi, dalilsizlari alohida qoladi

#### Scenario: Mahsulot o‘zgardi

- **WHEN** narx, qoldiq, kanal ruxsati yoki media huquqi yuborish paytida mos kelmasa
- **THEN** yuborish to‘xtaydi va egaga qayta tekshiriladigan sabab ko‘rinadi

### Requirement: Savdo dalili

Tashrif, mahsulot ko‘rilishi, QR, so‘rov, taklif, to‘lov va haqiqiy savdo bosqichlari alohida sanalishi shart (SHALL).

#### Scenario: Pul kelgan

- **WHEN** mablag‘ qabul qilingan, ammo shartnomaga muvofiq savdo tasdig‘i bo‘lmasa
- **THEN** mablag‘ va savdo alohida ko‘rinadi, daromad qo‘shilmaydi

#### Scenario: Takror hodisa

- **WHEN** bitta buyurtmaning tasdiqlangan holati qayta yetib kelsa
- **THEN** savdo, summa va kampaniya hissasi ikkinchi marta qo‘shilmaydi

#### Scenario: Tashqi savdo noma’lum

- **WHEN** tashqi bozorda faqat havola bosilganini ko‘rish mumkin bo‘lsa
- **THEN** bosish qayd etiladi, yetib kelmagan savdo soni noma’lum bo‘ladi

### Requirement: Tan olingan tushum va marja

Hisobot savdo yo‘nalishi, qaytarish va isbotlangan o‘zgaruvchan xarajatlar asosida marjani ko‘rsatishi shart (SHALL).

#### Scenario: Agentlik buyurtmasi

- **WHEN** mijoz mahsulot puli va alohida xizmat haqi to‘lasa
- **THEN** faqat tan olingan xizmat haqi tushumga kiradi

#### Scenario: Qisman qaytarish

- **WHEN** keyingi davrda savdoning bir qismi qaytarilsa
- **THEN** asl savdoga tegishli summa bir marta ayriladi va avvalgi davr uchun tuzatilgan natija ko‘rinadi

#### Scenario: Xarajat ma’lum emas

- **WHEN** muhim xarajat yetishmasa
- **THEN** marja noma’lum deb ko‘rsatiladi, g‘olib belgilanmaydi

#### Scenario: Zarar

- **WHEN** barcha xarajatlar tasdiqlangan va tushumdan katta bo‘lsa
- **THEN** manfiy natija to‘liq ko‘rinadi
