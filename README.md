# modelv3_zero_to_million_trader

Funded hesaptan spot hesaba geçiş için Monte Carlo simülasyon modeli. Mevcut birikimden hedef servete ulaşma süresini, olasılıkları ve servet projeksiyonunu hesaplar.

## Özellikler

- 3000 yol Monte Carlo simülasyonu (40 yıl horizon)
- Edge aşınması, breach, fat-tail, tilt, prop firm riski
- P10 / medyan / P90 senaryo analizi
- Recharts ile servet projeksiyonu ve olasılık grafikleri
- Türkçe arayüz, USD/TRY dönüşümü

## Geliştirme

```bash
npm install
npm run dev
```

Tarayıcıda `http://localhost:5173` adresini aç.

## Production build

```bash
npm run build
npm start
```

Railway / Railpack otomatik olarak `npm run build` ve `npm start` komutlarını çalıştırır.

## Dosyalar

| Dosya | Açıklama |
|-------|----------|
| `src/MilyonModelV3.jsx` | Ana simülasyon bileşeni |
| `src/App.jsx` | Uygulama kabuğu |
| `src/main.jsx` | React giriş noktası |
| `index.html` | Vite HTML şablonu |
| `vite.config.js` | Vite yapılandırması |

## Lisans

MIT
