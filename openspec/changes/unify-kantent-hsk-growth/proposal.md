# Kantent, HSK AI SHOP va HSK AI’ni suhbat orqali boshqarish

**27-dekabr 2026 · Yagona OpenSpec rejasi · Ijro boshlandi**

9 bosqich, 54 vazifa va 77 qabul ssenariysini AI o‘zi yuritadi.

Egasi maqsadni bir marta aytadi. AI qolgan ishni mavjud ruxsatlar bilan oxirigacha olib boradi. Alohida interfeys qurilmaydi. Mavzu, vosita, fayl, vaqt va kanallarni har safar qo‘lda tanlash talab qilinmaydi.

| Egasining gapi | AI o‘zi bajaradigan ish |
|---|---|
| “Haftani tayyorla” | Tayyor ishlarni ajratadi, qolgan ssenariy, ovoz, montaj va sifatni tekshiradi. Nashr faqat tegishli vakolat bor yo‘lda amalga oshadi |
| “Choy buyurtmasidagi harakatni aniqroq qil” | So‘z bo‘yicha sahnani topadi, faqat bog‘liq bo‘lakni tuzatadi va asl ovozni saqlaydi |
| “Qaysi kontent pul olib keldi?” | Pro va SHOP savdosini alohida tekshiradi, qaytarish va xarajatni hisobga oladi, dalil yetishmasa ochiq aytadi |
| “Faqat tekshir”, “UZ’ni to‘xtat”, “Davom et” | Belgilangan doirada ishlaydi, holatni saqlaydi va tayyor natijani takrorlamaydi |

[AI vakolati](specs/ai-control/spec.md) · [Ijro navbati](tasks.md) · [Arxitektura](design.md) · [Dalillar](evidence.md) · [O‘lchash](measurement.md)

**Asosiy mezon** — odatiy ruxsatli ish uchun bitta xabar, ortiqcha savol 0, qayta ishlov 0. Muhim natija uch satrgacha. Tafsilot faqat so‘ralganda.

## Why

Bitta mavzuni formatga ruxsat berilgan tillarda sifatli chiqarish, kerakli joyini tez tuzatish va qaysi material odamni darsga yoki xaridga olib kelganini bilish kerak. Avval tayyor materialning auditoriyaga yetib borishidagi uzilishlarni bartaraf etamiz.

| Tekshiruvda ko‘ringan holat | Birinchi qaror |
|---|---|
| Provayder va mahalliy reja farq qilishi mumkin | Avval asl ID bilan tekshirish |
| Ayrim tasdiqlangan fayllar eski vaqt sxemasida | Asl nusxani saqlash, yangi eksportni tekshirish |
| Natijalar har doim ham aniq manbaga bog‘lanmagan | Noma’lum natijani ajratish |
| Turli nashrlarda bitta video ishlatiladi | Bir xil faylni qayta ishlatish va ruxsatni alohida tekshirish |

[Dalillar](evidence.md). Ijro holati [vazifalar](tasks.md) bilan yangilanadi.

## What Changes

AI maqsadni aniqlaydi → mavjud natijani topadi → yetishmagan bosqichni bajaradi → tekshiradi → xatoni tuzatadi → ruxsatli amal natijasini tasdiqlaydi → keyingi qarorni dalildan oladi.

| Navbat | Natija |
|---|---|
| 1 · AI boshqaruvi va ishonchlilik | Joriy holatni o‘zi topish, ulanish xavfi, tayyor nashrni saqlash, to‘xtatish va tiklash |
| 2 · Montaj | So‘zga mos sahnani AI topadi va tuzatadi. Asl ovoz saqlanadi |
| 3 · Biznes | Ta’lim va SHOP’da bir kampaniya bo‘yicha oxirigacha tekshirilgan natija |
| 4 · O‘sish | AI mos tajribani tanlaydi, bir omilni sinaydi va keyingi hafta taklifini yangilaydi |
| 5 · Tejamkorlik | Avval mavjud resurslar. Bulut faqat vaqt yoki ishonchlilikda foyda bersa fon ishlariga qo‘shiladi |

## Capabilities

### New Capabilities

- `ai-control` — [**Suhbatdagi boshqaruv**](specs/ai-control/spec.md). Bitta topshiriq, mustaqil tekshiruv va tuzatish, to‘xtatish, tiklash va qisqa natija.

- `publication-reliability` — [**Nashr va navbat**](specs/publication-reliability/spec.md). Ulanish, post holati, tillar kesimidagi Expert sanasi va ruxsatlar.
- `content-review` — [**AI montaj nazorati**](specs/content-review/spec.md). So‘z va kadr bo‘yicha avtomatik tuzatish, manba tekshiruvi, ovozni saqlash va versiyalar.
- `explanatory-motion` — [**Mazmunni ko‘rsatadigan animatsiya**](specs/explanatory-motion/spec.md). Haqiqiy vaqt belgilariga bog‘langan, qayta ishlatiladigan tushuntirish sahnalari.
- `campaign-attribution` — [**Kampaniyani kuzatish**](specs/campaign-attribution/spec.md). Har bir post, mahsulot yo‘li va material versiyasini ishonchli ajratish.
- `learning-outcomes` — [**HSK AI natijasi**](specs/learning-outcomes/spec.md). Birinchi dars, test, qaytish va tasdiqlangan Pro to‘lovi.
- `commerce-outcomes` — [**HSK AI SHOP natijasi**](specs/commerce-outcomes/spec.md). Mahsulot, so‘rov, savdo, qaytarish va tasdiqlangan xarajatlardan keyingi marja.
- `growth-experiments` — [**Ijtimoiy tarmoqlarda o‘sish**](specs/growth-experiments/spec.md). To‘rtta formatning o‘z maqsadi, teng davrlar, haftalik qaror.
- `production-efficiency` — [**Vaqt, token va bulut**](specs/production-efficiency/spec.md). Hisoblashni qayta ishlatish, budjet, fon tekshiruvlari va mahalliy rejim.

### Modified Capabilities

Kantentda avvalgi OpenSpec talablari yo‘q. SHOP va HSK AI’ning mavjud shartnomalari o‘z repozitoriylarida qoladi. Ularga tegishli ishlar shu [yagona ro‘yxat](tasks.md) orqali boshqariladi.

## Impact

- [Kantent](../../../hsk-tu-vous/AGENTS.md) bosh loyiha. Mavjud Remotion, MCP, haftalik tayyorlash, Feedback, Zernio va qo‘llab-quvvatlash jarayonlari saqlanadi.
- SHOP va HSK AI o‘z ma’lumotlari, ruxsatlari va chiqarish tartibiga egalik qiladi. Har bir o‘zgarish tegishli repozitoriyda alohida tekshiriladi.
- Taklif yangi obuna, ovoz provayderi, tashqi xizmat, avtomatik yuborish, nashr ruxsati yoki bulutga yuklashni faollashtirmaydi. Ijro tartibi [ro‘yxatda](tasks.md).
