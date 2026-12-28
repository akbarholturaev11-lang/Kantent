## ADDED Requirements

### Requirement: Harakatning aytilgan ma’noga mosligi

Har bir tushuntirish sahnasida muhim harakat aynan kerakli tilning tekshirilgan so‘zi bilan boshlanishi shart (SHALL).

#### Scenario: Takrorlash kunlari

- **WHEN** ovozda bugun, ertaga, uch va yetti aytilsa
- **THEN** taqvim boshlang‘ich kundan hisoblangan tegishli kunlarni ketma-ket ochadi
- **AND** tarjimani yopish tegishli fikrga yetganda sodir bo‘ladi

#### Scenario: Noma’lum vaqt

- **WHEN** boshqa tilda biror muhim so‘zning boshlanishi aniqlanmasa
- **THEN** ushbu harakat tasdiqqa tayyor deb belgilanmaydi, boshqa tildan vaqt olinmaydi

### Requirement: Matn va obyektlarning o‘qilishi

Tushuntirish har bir kerakli o‘lchamda bir markaziy fikrni aniq ko‘rsatishi va o‘quvchiga javobni vaqtidan oldin ochmasligi shart (SHALL).

#### Scenario: Qisqa o‘tish

- **WHEN** ikki sahna tutashgan kadrlar tekshirilsa
- **THEN** ieroglif, pinyin, ma’no va izohlar kesilmaydi, keyingi javob oldin ochilmaydi

#### Scenario: Mahsulot isboti

- **WHEN** ilova amali yoki mahsulot tuzilishi uchun haqiqiy dalil bo‘lmasa
- **THEN** animatsiya tasdiqlangan mahsulot namoyishi sifatida berilmaydi

### Requirement: Sinov chegarasi

Tashqi animatsiya usuli faqat ajratilgan namuna orqali baholanishi shart (SHALL).

#### Scenario: Taqqoslash

- **WHEN** bir xil ovozning ikki montaji tayyorlansa
- **THEN** asl nusxa saqlanadi, faqat ko‘rsatiladigan harakat o‘zgaradi, yangi ovoz yoki tashqi xizmat ishga tushmaydi

#### Scenario: Tushunish pasaydi

- **WHEN** o‘quvchilar yangi variantda muhim ma’noni kamroq eslasa
- **THEN** joriy variant saqlanadi, kengaytirish bo‘yicha tavsiya berilmaydi
