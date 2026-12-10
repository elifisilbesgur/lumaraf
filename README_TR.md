# LumaRaf 0.2.0 · Okuma defteri

Sürüm etiketi: **LUMARAF-0.2.0-OKUMA-DEFTERI** · Expo SDK 57 · LumaNote 0.5.7 kabuğu

Okudukça kitaplığı, izledikçe kaset rafı dolan piksel bir ev. Tasarım ve kurallar:
`docs/LumaRaf_Urun_ve_Gelistirme_Spesifikasyonu.pdf` (SPEC-0.1).

## Çalıştırma (Mac)
1. Klasörü Masaüstü'ne `LumaRaf` adıyla koy. LumaNote klasörüne dokunmaz, ayrı bir projedir.
2. Terminal'de: `bash "$HOME/Desktop/LumaRaf/BASLAT.command"`
   (ya da Finder'da BASLAT.command dosyasına çift tıkla).
3. İlk açılışta paketler kurulur (birkaç dakika). Sonra QR kodu çıkar; iPhone'da Expo Go ile okut.
4. Telefon ve Mac aynı ağda değilse `TUNEL_ILE_BASLAT.command` kullan.

Varsayılan port **8099**'dur (LumaNote 8098 kullanır; ikisi aynı anda açık kalabilir).
Başka port için: `LUMA_PORT=8100 bash BASLAT.command`

## Bu sürümde olanlar
- **Evim:** okuma odası, TV odası, balkon. Üstteki "Odalar" ya da alttaki oda düğmeleri.
- **Sahneler kodla çiziliyor** (160×200 piksel): yağmur, kar, gece/alacakaranlık, yanıp sönen pencereler, lamba ışığı, uyuyan kedi.
- **Kitaplık gerçek kayıtlardan çiziliyor:** sırt kalınlığı sayfa sayısından, rengi kitaptan; raf dolunca kitaplar üstte yatay yığılır.
- **Okunacaklar** yerde yığın; **okuyorum** sehpada açık kitap.
- **TV odası:** izlenenler TV ünitesindeki kaset kutusunda, izlenecekler duvar rafında; diziler sezon sayısı kadar kasetlik kutu set; "şimdi izliyorum" televizyonda oynar; favoriler afiş duvarında.
- **Yuva sistemi:** koltuğa (veya lamba, halı, bitki, kitaplık, TV, pikap…) dokun → önizle → al/yerleştir. Tek kopya kuralı korunur.
- **Mağaza:** 50+ eşya, manzaralar, 4 kedi. Jeton defterden hesaplanır, çift ödül/ücret olmaz.
- **Ses:** oda başına karışım. Yağmur, şömine, plak çıtırtısı (yeni, özgün sentez), yumuşak gürültü ve 3 piyano.

### 0.2.0 ile gelenler
- **Kitap arama ve barkod:** ad, yazar ya da ISBN ile Google Books / Open Library'de arama; telefonda kamerayla
  ISBN barkodu okutma (`expo-camera`). Seçilen sonuç adı, yazarı ve sayfa sayısını doldurur.
- **Yedekleme:** Ayarlar → Yedekleme. Kayıt tek bir `.json` dosyası olarak paylaşılır (`expo-sharing`),
  aynı yerden geri yüklenir. 5 kitaptan sonra 30 günde bir evde hatırlatma çıkar.
- **Okuma seansı:** "Oku" ile sayaç başlar, lamba yanar; bitirirken kalınan sayfa girilir. Jeton vermez.
- **Sayfa ilerlemesi**, **not** ve **alıntı defteri.** En az 40 harflik not ya da bir alıntı, kitap başına bir kez +20 jeton.
- **Jeton açığı kapatıldı:** ödül kitabın adı + yazarına bağlı; silip yeniden eklemek ödülü tekrarlamaz.
- **Erişilebilirlik:** sahnedeki eşyalar ekran okuyucuyla ve klavyeyle kullanılabilir.

## Henüz olmayanlar
- Film / dizi arama (filmler şimdilik elle ekleniyor).
- Bulut yedeği ve hesap (isteğe bağlı olarak sonraki sürümlerde).
- Bildirimler, yıllık okuma hedefi.

## Kod nerede?
| Değişiklik | Dosya |
|---|---|
| Renkler, katalog, fiyatlar, ses kanalları | `tools/ui/data.js` |
| Kayıt, köprü, sayfa açma | `tools/ui/core.js` |
| Kitap/film/mağaza kuralları, defter, yedek, seans | `tools/ui/model.js` |
| Kitap arama (Google Books, Open Library, ISBN) | `tools/ui/search.js` |
| Model birim testleri | `tools/test-model.cjs` |
| Piksel çizimler (eşyalar, kedi, manzara) | `tools/ui/art.js` |
| Oda yerleşimleri ve dokunma alanları | `tools/ui/scene.js` |
| Ekranlar ve alttan açılan sayfalar | `tools/ui/screens.js` |
| Görünüm | `tools/ui/style.css` |
| Telefon kabuğu, kayıt dosyası, ses motoru | `App.tsx`, `raf/*.ts(x)` |

`raf/UI_HTML.ts` ve `ONIZLEME.html` **üretilmiş** dosyalardır; elle düzenleme.
Değişiklikten sonra: `node tools/build-ui.cjs && node tools/verify.cjs && npm test`
(BASLAT.command bunu her açılışta kendisi yapar.)

`ONIZLEME.html` tarayıcıda açılır; kayıt tarayıcıda tutulur, ses çalmaz.

## Kayıt
Telefonda `Documents/lumaraf-v1/state.json` (önce `.tmp`, önceki sürüm `.previous`). Hesap ve sunucu yok.
Ağa yalnızca kitap ararken çıkılır; giden tek şey arama metni ya da ISBN'dir.

## Test durumu
`npm test`: jeton, satın alma, yerleştirme, normalize, yedek, arama ayrıştırma, not/alıntı ve seans için 32 birim testi.
0.2.0 tarayıcı önizlemesinde uçtan uca denendi (arama sahte API yanıtlarıyla). Barkod okutma ve paylaşma
menüsü yalnızca telefonda çalışır; fiziksel cihazda ayrıca denenmeli.
