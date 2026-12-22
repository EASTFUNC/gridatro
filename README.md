# Gridatro

**Block Blast**'ın akıcı 8×8 poliomino yerleştirme mekaniği ile **Balatro**'nun bağımlılık yapıcı `Çip × Çarpan` skor motorunu, Joker sinerjilerini, Taktik Güç Kartlarını ve roguelike run döngüsünü birleştiren sıfır-harici-asset web oyunu.

## Öne Çıkan Özellikler

- **Akıcı 8×8 Block Blast Motoru:** Sürükle-bırak ve tıkla-yerleştir (Pointer Events), akıllı çözülebilir el dağıtımı, 3 hamlelik seri koruma penceresi, 7/8 doluluğa yaklaşan hat fısıltı göstergeleri ve **TAHTA TEMİZ!** bonusu.
- **Balatro Skor Motoru (`Çip × Çarpan`):** Animasyonlu eşzamanlı sayaç, 18 özgün piksel-sanat Joker kartı (Blueprint, Yankı Odası, kalıcı büyüyen Joker'ler, risk/ödül kartları), sürükleyerek Joker sıralama ve önizleme anında `AKTİF!` parlaması.
- **Taktik Güç Kartları (2 Slot):** Mağazadan alınabilen tek kullanımlık 💣 **3×3 Bomba**, ⚡ **Satır Lazeri**, ✨ **Altın 1×1** ve 🔥 **Çifte Hamle (×2 Çarpan)**.
- **Boss Turları, Zorluk Bahisleri & Ekonomi:** Her 3. turda özel kural ekleyen 4 farklı Boss, 3 Zorluk Bahsi (`Klasik`, `Altın`, `Kızıl`), 9. tur zaferi + Sonsuz Mod, Faiz ekonomisi (`$5 → +$1`) ve `1× / 2×` oyun hızı.
- **Sıfır Harici Asset:** Tüm görseller HTML5 Canvas 2D üzerinde prosedürel olarak çizilir; tüm ses efektleri (marimba yerleştirme armonisi, yükselen kombo synth'leri, lazer/bomba/altın efektleri) Web Audio API ile gerçek zamanlı üretilir.

## Kurulum ve Çalıştırma

```bash
npm install
npm run dev
```

## Test ve Derleme

```bash
npm test
npm run build
```
