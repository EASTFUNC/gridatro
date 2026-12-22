# Gridatro — Proje Kuralları ve Geliştirme Rehberi (AGENTS.md)

**Gridatro**, Block Blast'ın akıcı 8×8 blok yerleştirme mekaniği ile Balatro'nun roguelike run, skor hedefi (Blind), `Çip × Çarpan` skor motoru ve Joker/Mağaza ekonomisini birleştiren web tabanlı bir puzzle-roguelike oyunudur.

---

## 1. Teknoloji Yığını ve Kısıtlar

- **Stack:** Vite + TypeScript + HTML5 Canvas 2D (tahta, parçalar, önizlemeler ve efektler) + sade HTML/CSS overlay (üst HUD, `Çip × Çarpan` göstergesi, Joker slotları, Mağaza ve Run ekranları).
- **Harici Oyun Motoru Yok:** Phaser, PixiJS, Three.js vb. ağır motorlar kurulmaz. Runtime bağımlılıkları minimumda (tercihen sıfır) tutulur.
- **Sıfır Harici Asset:**
  - Tüm görseller Canvas üzerinde prosedürel çizilir (keskin, modern, hafif parlayan neon/taktil bloklar ve kilitli taş dokuları).
  - Tüm ses efektleri **Web Audio API** ile prosedürel sentezlenir (harici görsel veya ses dosyası eklenmez).
- **Responsive & Giriş:** Tüm sürükle-bırak ve etkileşimler **Pointer Events** (`pointerdown`, `pointermove`, `pointerup`, `pointercancel`, `touch-action: none`) üzerinden yönetilir; masaüstü fare ve mobil dokunmatikte (parmak altı görünürlük ofsetiyle) kusursuz çalışır.

---

## 2. Mimari ve Modül Sınırları

Oyun mantığı, ses, çizim ve arayüz katmanları kesin sınırlarla ayrılır:

```text
src/
├── core/     # Saf oyun mantığı: 8×8 grid, parçalar, skor motoru, tur/Blind/Boss ve Run durumu.
│             # DOM, Canvas veya Web Audio import ETMEZ; tamamen deterministik ve test edilebilirdir.
├── jokers/   # Veri odaklı Joker tanım ve kayıt sistemi (registry).
│             # Yeni Joker eklemek tek bir tanım objesi eklemek kadar kolay olmalıdır.
├── audio/    # Web Audio API prosedürel ses sentezleyici (blok, kombo pitch, skor tıkırtısı, mağaza).
├── render/   # HTML5 Canvas 2D renderer, ghost/line önizleme, parçacıklar, screen shake, drag controller.
├── ui/       # HTML/CSS HUD, animasyonlu Çip × Çarpan akışı, Joker kartları, Mağaza ve Run ekranları.
└── main.ts   # Katmanları birbirine bağlayan giriş noktası ve oyun döngüsü koordinatörü.
```

### Temel Tasarım Kuralları
- **Skor Akışı Event-Driven Olmalı:** `src/core/scoring.ts` doğrudan sadece nihai sayı döndürmez; her adımı (blok çipi, satır/sütun temizliği, Multi-Clear, Streak, sırayla tetiklenen Jokerler) bir `ScoreStep[]` listesi olarak üretir. `src/ui/` ve `src/render/` bu listeyi zamanlamalı animasyon ve seslerle oynatır.
- **Genişletilebilir Joker Arayüzü:** Jokerler `onHandStart`, `onPlace`, `onClear`, `onScore` gibi standart hook'ları implement eden düz objeler olarak tanımlanır.
- **Hi-DPI & Akıcılık:** Canvas `devicePixelRatio` ölçeklemesi yapar, yeniden boyutlandırmada tahta oranını korur ve 60 FPS hedefler.

---

## 3. Çekirdek Oyun Döngüsü ve "Juice" Standartları

- **8×8 Grid & El Sistemi:** Her Elde 3 poliomino parça gelir; 3'ü de yerleştirilince yeni el verilir. Tahtada hiçbir parça sığmazsa veya El Hakkı bitip Hedef Skora ulaşılmadıysa Run sona erer.
- **Balatro Skor Motoru:** `Kazanılan Skor = Çip × Çarpan`. Skor anında toplam skora eklenmez; `Çip` ve `Çarpan` kutucukları adım adım dolar, Jokerler sırayla zıplayıp parlar, ardından çarpım animasyonla toplam skora akar.
- **Run, Tur (Ante), Boss ve Mağaza:**
  - Her turda artan **Hedef Skor** ve sınırlı **El Hakkı** vardır.
  - Her 3. tur **Boss Turu** olur ve tek turluk özel bir engel ekler.
  - Tur geçilince kalan el hakkına göre **Altın** kazanılır ve **Mağaza** açılır (maksimum 5 Joker slotu; satın alma, satma, Reroll).
- **Zorunlu Game-Feel Detayları:**
  - Sürüklerken tahta üzerinde **hayalet önizleme (ghost preview)**.
  - Bırakıldığında tamamlanacak satır/sütunların **daha bırakmadan** parlak biçimde yanıp sönmesi.
  - Satır patladığında parçacık efekti, hafif ekran sarsıntısı, yüzen `+Çip / +Mult / ×Mult` metinleri, tetiklenen Joker kartlarının zıplayıp parlaması ve komboyla notası yükselen synth sesleri.

---

## 4. Geliştirme ve Doğrulama Akışı

1. Geliştirme **3 fazda** ilerler (Faz 1: Block Blast + Juice/Audio → Faz 2: Balatro Skor + Mağaza + 8+ Joker → Faz 3: Boss Turları + Run Sonu + Dengeleme & Test).
2. Her faz sonunda TypeScript derlemesi, `src/core` + `src/jokers` birim testleri ve canlı tarayıcı kontrolü yapılır.
