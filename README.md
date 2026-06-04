# modelv3_zero_to_million_trader

Funded hesaptan spot hesaba geçiş için Monte Carlo simülasyon modeli. Mevcut birikimden hedef servete ulaşma süresini, olasılıkları ve servet projeksiyonunu hesaplar.

## Özellikler

- 3000 yol Monte Carlo simülasyonu (40 yıl horizon)
- Edge aşınması, breach, fat-tail, tilt, prop firm riski
- P10 / medyan / P90 senaryo analizi
- Recharts ile servet projeksiyonu ve olasılık grafikleri
- Türkçe arayüz, USD/TRY dönüşümü

## Kullanım

React projesine `MilyonModelV3.jsx` bileşenini import edin:

```jsx
import MilyonModelV3 from "./MilyonModelV3";

export default function App() {
  return <MilyonModelV3 />;
}
```

### Bağımlılıklar

- React
- recharts

```bash
npm install react recharts
```

## Dosyalar

| Dosya | Açıklama |
|-------|----------|
| `MilyonModelV3.jsx` | Ana simülasyon bileşeni |

## Lisans

MIT
