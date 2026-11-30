const rows:Record<string,[string,string,string]>={
 en:['Clone stamp','Set source','Click to sample a source first, then paint. Alt/Option-click or Set source to resample. Samples original pixels of the current layer.'],
 'zh-CN':['仿制图章','设置源点','先点击取样，再绘制。按 Alt/Option 点击或使用设置源点重新取样。仅采样当前图层的原始像素。'],
 'zh-TW':['仿製印章','設定來源','先點擊取樣，再繪製。按 Alt/Option 點擊或設定來源重新取樣。僅取樣目前圖層的原始像素。'],
 ja:['コピースタンプ','コピー元を設定','最初にクリックしてサンプルを取り、描画します。Alt/Optionクリックまたはコピー元を設定して再サンプル。現在のレイヤーの元のピクセルを使用します。'],
 ko:['복제 도장','원본 설정','먼저 클릭해 샘플을 지정한 뒤 그리세요. Alt/Option 클릭 또는 원본 설정으로 다시 지정합니다. 현재 레이어의 원본 픽셀을 사용합니다.'],
 de:['Kopierstempel','Quelle festlegen','Zuerst eine Quelle anklicken, dann malen. Alt/Option-Klick oder Quelle festlegen zum erneuten Abtasten. Verwendet Originalpixel der aktuellen Ebene.'],
 fr:['Tampon de duplication','Définir la source','Cliquez pour choisir la source, puis peignez. Alt/Option-clic ou Définir la source pour changer. Utilise les pixels originaux du calque actif.'],
 es:['Tampón de clonar','Definir origen','Haz clic para tomar una muestra y pinta. Alt/Option-clic o Definir origen para cambiarla. Usa los píxeles originales de la capa activa.'],
 'pt-BR':['Carimbo de clonagem','Definir origem','Clique para escolher a origem e pinte. Alt/Option-clique ou Definir origem para mudar. Usa os pixels originais da camada atual.'],
 ru:['Штамп','Задать источник','Сначала щёлкните для выбора источника, затем рисуйте. Alt/Option-щелчок или кнопка задания источника меняют образец. Используются исходные пиксели текущего слоя.'],
 ms:['Cop klon','Tetapkan sumber','Klik untuk memilih sumber, kemudian lukis. Alt/Option-klik atau Tetapkan sumber untuk menukar sampel. Menggunakan piksel asal lapisan semasa.'],
 id:['Stempel klon','Atur sumber','Klik untuk memilih sumber, lalu lukis. Alt/Option-klik atau Atur sumber untuk memilih ulang. Menggunakan piksel asli lapisan saat ini.'],
 ar:['ختم الاستنساخ','تعيين المصدر','انقر لاختيار المصدر ثم ارسم. انقر مع Alt/Option أو اختر تعيين المصدر لتغييره. يستخدم بكسلات الطبقة الحالية الأصلية.']
};
export const m9Messages=Object.fromEntries(Object.entries(rows).map(([code,[pixelTool_clone,cloneSetSource,cloneHint]])=>[code,{pixelTool_clone,cloneSetSource,cloneHint}]));
