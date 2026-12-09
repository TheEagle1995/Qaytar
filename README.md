# Qaytar: chiqindi topshiruvchi ↔ yig'uvchi marketplace (MVP backend)

Do'kon, kafe, ombor va uylardagi qayta ishlanadigan chiqindini (karton, plastik, metall, shisha) tasdiqlangan yig'uvchilar bilan ulaydi. Birinchi bozor: Toshkentning 1–2 tumani. Yig'uvchi topshiruvchiga naqd to'laydi. Komissiya MVP'da yo'q, lekin har bitim summasi ikki tomon tasdig'i bilan qayd etiladi.

**Stack:** NestJS 11 · Prisma 7 (`@prisma/adapter-pg`, Rust engine'siz) · PostgreSQL 16 + PostGIS · Redis · Socket.IO · Docker
**Mobil:** React 18 + TypeScript + Vite → Capacitor 7 (Android APK) · Leaflet/OSM xarita

```
qaytar/
├── .github/workflows/
│   ├── android-apk.yml    APK yig'ish → artifact + apk-builds branch
│   └── api-ci.yml         PostGIS+Redis bilan migratsiya, unit, e2e
├── docker-compose.yml
├── mobile/                Android ilova (Capacitor)
│   ├── src/api/           contract.ts (interfeys), http.ts (backend), demo.ts (serversiz simulyatsiya)
│   ├── src/screens/       supplier/, collector/, shared/ (bitim, chat, sozlamalar)
│   └── android/           Capacitor Android loyihasi (ruxsatlar, ikonka, splash)
└── api/
    ├── prisma/            schema.prisma, migrations/, seed.ts
    ├── src/
    │   ├── config/        env validatsiya (zod), business-rules.ts ← barcha biznes raqamlar shu yerda
    │   ├── auth/          OTP (Redis, hash), JWT + refresh rotatsiya, Eskiz.uz SMS
    │   ├── collectors/    profil, narx ro'yxati (24 soat cooldown + tarix), verifikatsiya
    │   ├── pricing/       hududiy mediana (PostGIS) → seed narxga fallback
    │   ├── requests/      so'rov, geo-lenta, qayta joylash
    │   ├── offers/        taklif yaratish/solishtirish
    │   ├── deals/         holat mashinasi, bitim xizmati, ishonch, reyting, nizo, chat
    │   ├── recurring/     do'konlar uchun haftalik jadval
    │   ├── admin/         verifikatsiya navbati, seed narxlar, nizolar, to'xtatish, GMV
    │   ├── jobs/          cron (Redis lock): muddat, avto-tasdiq, jadval generatori
    │   └── realtime/      Socket.IO /rt (server → klient)
    └── test/              e2e: haqiqiy Postgres + Redis bilan
```

## Ishga tushirish

```bash
docker compose up --build
# Swagger: http://localhost:3000/docs
```

Docker'siz:

```bash
cd api
cp .env.example .env              # DATABASE_URL, REDIS_URL
npm ci
npx prisma generate
npx prisma migrate deploy
npm run seed
npm run start:dev
```

Testlar:

```bash
npm test                                    # unit
# e2e uchun alohida baza: qaytar_test (migratsiya + seed qilingan)
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/qaytar_test npx prisma migrate deploy
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/qaytar_test npm run seed
npm run test:e2e
```

Dev rejimida `OTP_DEV_ECHO=true` bo'lsa, `/v1/auth/otp/request` javobida `devCode` qaytadi. `ADMIN_PHONES` dagi raqam kirganda unga ADMIN roli beriladi.

## Mobil ilova (APK)

Bitta APK ikki rejimda ishlaydi, rejim kirish ekranida tanlanadi:

- **Demo (serversiz).** Hamma narsa telefon ichida bo'ladi, kod `111111`. Qarama-qarshi tomonni ilova o'zi simulyatsiya qiladi: so'rov joylagach 4, 9 va 14 soniyada uchta taklif keladi (bittasi "o'rtachadan past"), qabul qilingach yig'uvchi yo'lga chiqadi, yetib keladi va tortadi. Yig'uvchi rolida esa taklifingiz qabul qilinadi va tortishdan keyin topshiruvchi tasdiqlaydi. "Sardor" degan demo yig'uvchi narxni ataylab tushiradi, shu orqali narx qulfi oqimini sinab ko'rish mumkin. Rolni Sozlamalar'dan almashtirasiz.
- **Server.** Haqiqiy backend'ga ulanadi, masalan `http://192.168.0.10:3000`. Telefon va kompyuter bitta Wi-Fi tarmog'ida bo'lishi kerak. Dev rejimda OTP kodi ekranda ko'rsatiladi.

APK yig'ish: `main` ga push qilinganda `Android APK` workflow ishga tushadi. Tayyor fayl `apk-builds` branch'ida `qaytar.apk` nomi bilan turadi.

Lokal ishlab chiqish (Android SDK kerak emas):

```bash
cd mobile
npm ci
npm run dev        # brauzerda telefon o'lchamida sinash
npm run build      # typecheck + bundle
```

Ikonka va splash `python3 scripts/gen-icons.py` buyrug'i bilan qayta yaratiladi.

## Spetsifikatsiya qarorlari

### 1. Ikki tomon oqimi
```
ACCEPTED ─en-route→ EN_ROUTE ─arrive(GPS ≤300m)→ ARRIVED ─weigh→ WEIGHED ─confirm→ COMPLETED
   │                                               ▲                │                 │
   ├─cancel→ CANCELLED                             └─reject-weighing┘                 │
   └─no-show (oraliq+30 daq)→ NO_SHOW               WEIGHED/COMPLETED(72 soat) ─dispute→ DISPUTED → admin
```
- Holat mashinasi bitta faylda (`deals/deal-state-machine.ts`) yozilgan. Har bir o'tish bitta yo'ldan o'tadi: holat tekshiruvi → domen qoidasi → optimistic update (`version`) → `DealEvent` audit yozuvi → real-time xabar.
- Taklifni qabul qilishda so'rov qatori `SELECT … FOR UPDATE` bilan qulflanadi. Bir paytda ikkita qabul bo'lsa, faqat bittasi o'tadi (e2e'da tekshirilgan).
- Yig'uvchi bekor qilsa yoki kelmasa, so'rov qayta ochiladi va avval rad etilgan takliflar yana kutish holatiga qaytadi. Bitta so'rovda bir vaqtda faqat bitta ochiq bitim bo'lishi partial unique index bilan ta'minlangan.
- Bitim qabul qilinguncha aniq manzil va telefon yashirin turadi. Lentada koordinata ~110 m gacha yaxlitlanadi.

### 2. Narx shaffofligi
- Narxni yig'uvchi belgilaydi. Platforma faqat bozorni ko'rsatadi.
- Tayanch narx "tuman" bo'yicha emas, **shu nuqtaga xizmat ko'rsatadigan tasdiqlangan yig'uvchilar** bo'yicha hisoblanadi (`ST_DWithin` va har yig'uvchining o'z radiusi). Material bo'yicha kamida 5 ta narx bo'lsa, mediana (p10–p90 oralig'i bilan) chiqadi. Kam bo'lsa, admin kiritgan seed narx "taxminiy" yorlig'i bilan ko'rsatiladi.
- Medianadan 40% dan ortiq past taklif "o'rtachadan past" belgisini oladi, lekin bloklanmaydi.
- **Narx qulfi:** joyida narxni oshirish erkin. Pasaytirish uchun esa topshiruvchi qayta tasdiqlashi kerak. U rad etsa, bu yig'uvchining `priceCutCount` hisobiga yoziladi. Topshiruvchi 24 soat jim tursa, bitim avtomatik tasdiqlanmaydi, o'rniga avto-nizo ochiladi.
- SALE bitimida tarozi rasmi majburiy. Haqiqiy va taxminiy vazn nisbati kuzatiladi: o'rtacha 0.7 dan past bo'lsa (kamida 5 bitimda), profilda belgi paydo bo'ladi.

### 3. Komissiya (MVP'da o'chirilgan, lekin o'lchanadi)
- `Deal.totalAmount` vazn × narx asosida, butun so'mda hisoblanadi va topshiruvchi "Pulni oldim" deb tasdiqlagach qat'iylashadi.
- `GET /v1/admin/stats` davr bo'yicha GMV va materiallar kesimida kg/summani beradi. Komissiya ulanganda prognoz shu raqamlardan chiqadi.
- Ulash yo'li (keyingi bosqich): yig'uvchining oldindan to'ldiriladigan balansi (Payme/Click) va bitim yakunida undan avtomatik yechish. Bu YaTT yoki MChJ ochilgandan keyin bo'ladi.

### 4. Ishonch tizimi
- **Verifikatsiya:** yakka yig'uvchi pasport va selfi yuklaydi, kompaniya STIR va guvohnoma. Ular admin navbatiga tushadi. Tasdiqlanmagan yig'uvchi lentani ko'rmaydi va taklif yubora olmaydi.
- **Reyting:** bitim yakunlangach ikki tomon ham bir martadan baholaydi (1–5 va har tomonning o'z teglari).
- **Avto-to'xtatish:** 3 marta kelmaslik yoki 3 ta yutqazilgan nizo bo'lsa, hisob to'xtatiladi. Faol bitimlar davom etadi, admin qayta ochadi.
- **Nizo:** ikki tomon yoki tizim ochadi. Admin bitim jurnali, chat va tarozi rasmini ko'rib hal qiladi.

### 5. MVP'da nima QILINMAYDI
- Komissiya va onlayn to'lov (faqat o'lchov bor)
- Yakuniy xaridor bozori, ya'ni yig'uvchi → zavod (B yo'nalish)
- Material navlari (toza/iflos), hajmga qarab pog'onali narx
- Push-bildirishnomalar (hozircha Socket.IO va mobil ilovada 4–5 soniyalik so'rov; FCM keyin qo'shiladi)
- Yig'uvchini xaritada jonli kuzatish (faqat "yetib keldim" GPS tekshiruvi bor)
- S3 saqlash (hozircha lokal disk va Docker volume; `FileStorage` abstraksiyasi tayyor)
- Ko'p shahar va tumanlar (xizmat chegarasi `common/geo.ts` da Toshkent bo'yicha belgilangan)
- Admin uchun alohida UI (API va Swagger orqali ishlaydi)

## API qisqacha (`/v1`)

| Kim | Endpoint |
|---|---|
| Hamma | `POST auth/otp/request`, `auth/otp/verify`, `auth/refresh`, `auth/logout` · `GET materials` · `GET/PATCH me`, `POST me/role` · `POST files?purpose=` · `GET prices/reference?lat&lng` |
| Topshiruvchi | `POST requests` · `GET requests/mine`, `requests/:id`, `requests/:id/offers` · `POST requests/:id/cancel`, `requests/:id/repost` · `POST offers/:id/accept` · `POST recurring` |
| Yig'uvchi | `POST/PATCH collector/profile` · `PUT collector/prices` · `POST collector/verification` · `GET requests/feed` · `POST requests/:id/offers` · `POST offers/:id/withdraw` |
| Bitim | `GET deals`, `deals/:id` (`allowedActions` bilan), `deals/:id/events` · `POST deals/:id/{en-route,arrive,weigh,reject-weighing,confirm,cancel,no-show,dispute,rating,messages}` |
| Admin | `GET/POST admin/verifications` · `PUT admin/seed-prices/:materialId` · `GET admin/disputes`, `POST admin/disputes/:id/resolve` · `POST admin/users/:id/{suspend,unsuspend}` · `GET admin/stats` |

Real-time: `io('/rt', { auth: { token } })` orqali `deal.updated`, `offer.created`, `message.created` hodisalari keladi.

## Muhim eslatmalar

1. **Migratsiya qo'lda yozilgan.** Prisma PostGIS'ning generated geography ustunlari, GIST indekslari va partial unique index'ni modellashtira olmaydi, shuning uchun ular `20261209000000_init/migration.sql` ga qo'lda qo'shilgan. Keyingi migratsiyalarni `prisma migrate dev --create-only` bilan yarating va SQL'dagi shu obyektlarga tegishli `DROP` qatorlarini o'chirib tashlang.
2. **Seed narxlar.** `seed.ts` dagi narxlar faqat demo uchun (`source: DEMO`), production'da qo'yilmaydi. Haqiqiy boshlang'ich narxlarni qabul punktlari so'rovnomasidan keyin `PUT /v1/admin/seed-prices/:id` orqali kiritasiz.
3. **Ko'p instansiya.** Cron vazifalari Redis lock bilan himoyalangan. Socket.IO uchun esa `@socket.io/redis-adapter` ulash kerak.
