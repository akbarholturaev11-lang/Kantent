# Kantent studiyasi · davom etish nuqtasi

[Yagona ish ro‘yxati](tasks.md) · [Qabul tartibi](design.md) · [Server dalillari](cloud-delivery.md) · [Ijodiy xarita](creative-scope.md) · [Agentga topshiriq](handoff.md)

## 2026-12-30 · yangi ssenariydan videoga

[Haftalik yopiq ishlar](cloud-delivery.md#haftalik-ishlab-chiqarish) to‘qqizta yo‘nalish va til juftligini qamraydi. RU, TG va UZ uchun matn, yozuv va vaqt mustaqil. MCP orqali har bir tilni alohida tekshiring. Avvalgi o‘nta paket va erkin buyurtma saqlandi. Jismoniy Mac sinovi, tarif tekshiruvi va ijtimoiy nashr alohida qabul qilinadi.

## 2026-12-29 tekshiruvi · main 85eccdc5

Server tayyor kirish paketini mustaqil render qildi. R2 da 10 ta texnik namuna va MCP da 14 ta vosita tekshirilgan. [Navbat sinovi](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/52505913507) qo‘lda chaqirilgan. Jadval bo‘yicha avtomatik ishga tushish va Mac o‘chirilgan paytda yangi topshiriqni oxirigacha yetkazish 3.5 da tekshiriladi.

| Tekshiruv | Aniqlangan farq | Mas’ul band |
|---|---|---|
| Format va til | Sakkizta mustaqil til va yo‘nalish uchun taklif bor. Barchasida yangi montaj, ovoz va inson ko‘rigi hali tasdiqlanmagan. | 2.2, 2.4, 5.3 |
| Agentlar | Yakshanba tadqiqoti yozuvchiga vazifa beradi. Yozuvchidan render kirishigacha uzluksiz avtomatik yo‘lni isbotlash kerak. | 3.4, 3.5 |
| Nashr | Zernio tekshiruvida 16 hisobdan 14 tasi sog‘lom. RU/TJ Facebook qayta ulanishi kerak. Daftar mahsuloti faol, sotuv taklifi yopiq edi. | 4.1, 4.2 |
| O‘lchash | 104 kuzatuv, 21 ssenariy, 7 kanal. 44 ta postda kerakli davr o‘lchovi topilmadi. 58 tasi dars va serial tahlilidan tashqarida. | 4.6 |
| Qaror | RU YouTube’da bitta ijobiy signal bor. Yetti boshqa variantda o‘z natijasidan kelgan signal ko‘rsatilmagan. Mahsulot natijasidan yangi postgacha dalil kerak. | 4.4, 4.7, 4.5 |

Hisobni yangilash uchun `hsk-tu-vous` ichida `node scripts/scenario.mjs learn` va `node scripts/scenario.mjs due` ni ishlating. Sonlar tarixiy kesim. 44 va 58 ni 104 ga qo‘shib qamrov foizini hisoblamang. Har bir post holatini o‘z reyestridan qayta aniqlang.

[Montaj qoidasida](../../../hsk-tu-vous/content/visual-system.json) 2027-01-04 dan dars va serial uchun sahnalashtirish majburiy. Expert va reklamada tayyor sahna bo‘lmasa ruxsatli avvalgi montaj saqlanadi. SHOP o‘z yo‘lini ishlatadi. [Ssenariy siyosatida](../../../hsk-tu-vous/content/studio/scenario-policy.json) dars va serial takliflari 2027-01-11 dan amal qiladi. Bu sanalar tekshiruv paytidagi holat. Ijroda joriy sozlamalar ustun.

## Ish tartibi

- Ijodiy guruh 2.2 va 2.4 ni, SHOP ovozi uchun 5.3 ni olib boradi. 2.3 dagi sinov sahnalari asos bo‘ladi.
- Server guruhi 3.2–3.5 ni yakunlaydi. Akkauntlar 4.1 va ma’lumot yig‘ish 4.6 mustaqil boshlanadi. Mahsulot natijalari 4.4 da tekshiriladi.
- 4.7 avvalgi natija asosida qoralamani tekshiradi. 4.5 tasdiqlangan jonli sinov va undan keyingi samarani o‘lchaydi. 4.3 dagi yozuvchini ko‘chirish alohida qabul qilinadi.

Bajarilgan bandga versiya, sana, manba, sarf va qayta tekshiruv natijasini yozing. Maxfiy ma’lumot va media yopiq saqlanadi. Reja nashr, xarajat yoki akkaunt vakolatini kengaytirmaydi.
