import {m14Messages} from './m14-locales';
import { m13Messages } from './m13-locales';
import { m12Messages } from './m12-locales';
import { m11Messages } from './m11-locales';
import { createI18n } from 'vue-i18n';
import { extraMessages } from './locales-extra';
import { m1Messages } from './m1-locales';
import { m2Messages } from './m2-locales';
import { m3Messages } from './m3-locales';
import { m4Messages } from './m4-locales';
import { m5Messages } from './m5-locales';
import { m6Messages } from './m6-locales';
import { m7Messages } from './m7-locales';
import { m8Messages } from './m8-locales';
import { m9Messages } from './m9-locales';
import { m9PhotoMessages } from './m9-photo-locales';
import { m10Messages } from './m10-locales';
export const languageOptions = [
 ['system','System'],['en','English'],['zh-CN','简体中文'],['zh-TW','繁體中文'],['ja','日本語'],['ko','한국어'],['de','Deutsch'],['fr','Français'],['es','Español'],['pt-BR','Português'],['ru','Русский'],['ms','Bahasa Melayu'],['id','Bahasa Indonesia'],['ar','العربية']
] as const;
const en = {
 rasterScope:'Rasterization in this preview supports adjacent objects at the page root with normal blending. Select a top-level frame or group to flatten its contents.',
 file:'File', new:'New document', open:'Open…', save:'Save', saveAs:'Save as…', export:'Export PNG', import:'Import image',
 undo:'Undo', redo:'Redo', layers:'Layers', assets:'Assets', pages:'Pages', addPage:'Add page', properties:'Properties',
 select:'Select', frame:'Frame', rectangle:'Rectangle', ellipse:'Ellipse', path:'Path', text:'Text', hand:'Hand',
 position:'Position & size', appearance:'Appearance', fill:'Fill', stroke:'Stroke', opacity:'Opacity', radius:'Corner radius',
 typography:'Typography', fontSize:'Font size', content:'Content', name:'Name', rotation:'Rotation',
 theme:'Theme', black:'Black', gray:'Graphite', white:'White', soft:'Soft white', language:'Language', system:'Follow system',
 saved:'Saved', unsaved:'Unsaved changes', saving:'Saving…', ready:'Ready', fit:'Fit canvas', zoom:'Zoom',
 group:'Group', ungroup:'Ungroup', duplicate:'Duplicate', delete:'Delete', up:'Bring forward', down:'Send backward',
 visible:'Show / hide', lock:'Lock / unlock', help:'Keyboard shortcuts', close:'Close', cancel:'Cancel', discard:'Discard',
 confirmClose:'Save your changes?', confirmDetail:'This document has changes that have not been saved to a file.',
 recovery:'Recover your work', recoveryDetail:'A recovery copy is available from your previous session.', resume:'Recover document',
 empty:'Your next idea starts here.', emptyHint:'Draw a shape, add a frame, or import an image.', noSelection:'Select a layer to edit its properties.',
 noAssets:'Imported images appear here.', image:'Image', raster:'Raster layer', rasterize:'Rasterize selection',
 normal:'Normal', multiply:'Multiply', screen:'Screen', blend:'Blend mode', clip:'Clip contents',
 selection:'{count} selected', objects:'{count} objects', untitled:'Untitled', pageName:'Page {number}', newText:'Your text',
 exportScale:'Export scale', error:'The operation could not be completed', fileError:'This file could not be opened.',
 exportDone:'PNG exported', saveDone:'Document saved', imported:'Image imported', deleted:'Deleted', copied:'Duplicated',
 assetHint:'PNG and JPEG · Original image data is preserved', emptyPage:'Empty page', allPages:'Pages',
 reset:'Reset view', minimize:'Minimize', maximize:'Maximize / restore', design:'Design', preview:'M0 Preview',
 loading:'Preparing canvas…', renderingError:'Canvas is unavailable', retry:'Reload',
 storageError:'Recovery could not be saved. Save your document to a file.', restoreDone:'Document recovered',
 panHint:'Space + drag to pan', zoomHint:'Scroll to zoom', move:'Move', resize:'Resize', rotate:'Rotate',
 cpu:'Software', gpu:'GPU surface', renderer:'Renderer', backend:'Rendering backend', automatic:'Automatic',
 example:'Open example', helpDraw:'Draw shapes', helpSelect:'Select / move', helpPan:'Pan canvas', helpZoom:'Zoom to fit',
 helpSave:'Save document', helpOpen:'Open document', helpUndo:'Undo / redo', helpGroup:'Group / ungroup', helpDuplicate:'Duplicate selection',
 helpDelete:'Delete selection', helpNudge:'Move by 1 px / 10 px', helpCancel:'Cancel active drag', helpNote:'Text input keeps its native keyboard shortcuts.',
 working:'Working…', assetMissing:'Image data is unavailable', frameLabel:'Frame', transparent:'Transparent',
 strokeWidth:'Stroke width', width:'Width', height:'Height', fileName:'Document name', exportSelection:'Selection', exportPage:'Current page',
 view:'View', noEditableSelection:'Select an unlocked layer first.', invalidImage:'Choose a PNG or JPEG image.',
 recoverError:'Recovery could not be opened. You can discard it and start a new document.',
 savedBrowser:'Document downloaded', operationChanged:'The document changed during this operation. Try again.',
 exportHint:'Exports artwork only. Canvas grid and selection handles are excluded.',
 unsupported:'This feature is not available in this preview.', exampleName:'First canvas', title:'EX Design',
 renderInfo:'Rendering details', actualBackend:'Active surface', frameTime:'Last frame', cache:'Cached images',
 localOnly:'Local document', editing:'Editing', show:'Show', hide:'Hide',
 recoverySaved:'Recovery saved locally', noRecovery:'No recovery copy', textEdit:'Edit text',
 clearFill:'Remove fill', clearStroke:'Remove stroke', scale:'Scale',
};
const zh: typeof en = {
 rasterScope:'此预览版支持栅格化页面根层级中相邻、正常混合的对象。可选中顶层画板或组以合成其中内容。',
 file:'文件',new:'新建文档',open:'打开…',save:'保存',saveAs:'另存为…',export:'导出 PNG',import:'导入图片',
 undo:'撤销',redo:'重做',layers:'图层',assets:'资源',pages:'页面',addPage:'添加页面',properties:'属性',
 select:'选择',frame:'画板',rectangle:'矩形',ellipse:'椭圆',path:'路径',text:'文字',hand:'抓手',
 position:'位置与尺寸',appearance:'外观',fill:'填充',stroke:'描边',opacity:'不透明度',radius:'圆角',
 typography:'文字样式',fontSize:'字号',content:'内容',name:'名称',rotation:'旋转',
 theme:'主题',black:'纯黑',gray:'灰色',white:'白色',soft:'柔和白',language:'语言',system:'跟随系统',
 saved:'已保存',unsaved:'有未保存的更改',saving:'正在保存…',ready:'就绪',fit:'适应画布',zoom:'缩放',
 group:'编组',ungroup:'取消编组',duplicate:'创建副本',delete:'删除',up:'上移一层',down:'下移一层',
 visible:'显示 / 隐藏',lock:'锁定 / 解锁',help:'快捷键',close:'关闭',cancel:'取消',discard:'放弃更改',
 confirmClose:'要保存更改吗？',confirmDetail:'此文档有尚未保存到文件的更改。',
 recovery:'恢复工作',recoveryDetail:'上次会话留有一份恢复副本。',resume:'恢复文档',
 empty:'从这里开始新的创意。',emptyHint:'绘制图形、创建画板，或导入一张图片。',noSelection:'选择图层以编辑属性。',
 noAssets:'导入的图片会显示在这里。',image:'图片',raster:'像素图层',rasterize:'栅格化选中对象',
 normal:'正常',multiply:'正片叠底',screen:'滤色',blend:'混合模式',clip:'裁剪内容',
 selection:'已选中 {count} 个对象',objects:'{count} 个对象',untitled:'未命名',pageName:'页面 {number}',newText:'输入文字',
 exportScale:'导出比例',error:'操作未能完成',fileError:'无法打开此文件。',
 exportDone:'PNG 已导出',saveDone:'文档已保存',imported:'图片已导入',deleted:'已删除',copied:'已创建副本',
 assetHint:'PNG 和 JPEG · 保留原始图片数据',emptyPage:'空白页面',allPages:'页面',
 reset:'重置视图',minimize:'最小化',maximize:'最大化 / 还原',design:'设计',preview:'M0 预览版',
 loading:'正在准备画布…',renderingError:'画布不可用',retry:'重新加载',
 storageError:'无法保存恢复副本，请将文档保存到文件。',restoreDone:'文档已恢复',
 panHint:'空格 + 拖动平移',zoomHint:'滚轮缩放',move:'移动',resize:'调整尺寸',rotate:'旋转',
 cpu:'软件渲染',gpu:'GPU 表面',renderer:'渲染器',backend:'渲染后端',automatic:'自动',
 example:'打开示例',helpDraw:'绘制图形',helpSelect:'选择 / 移动',helpPan:'平移画布',helpZoom:'适应画布',
 helpSave:'保存文档',helpOpen:'打开文档',helpUndo:'撤销 / 重做',helpGroup:'编组 / 取消编组',helpDuplicate:'创建选中对象副本',
 helpDelete:'删除选中对象',helpNudge:'移动 1 / 10 像素',helpCancel:'取消当前拖动',helpNote:'在文字输入框内保留原生编辑快捷键。',
 working:'正在处理…',assetMissing:'图片数据不可用',frameLabel:'画板',transparent:'透明',
 strokeWidth:'描边宽度',width:'宽度',height:'高度',fileName:'文档名称',exportSelection:'选中对象',exportPage:'当前页面',
 view:'视图',noEditableSelection:'请先选择未锁定的图层。',invalidImage:'请选择 PNG 或 JPEG 图片。',
 recoverError:'恢复副本无法打开，可以放弃副本并新建文档。',
 savedBrowser:'文档已下载',operationChanged:'操作期间文档已更改，请重试。',
 exportHint:'仅导出作品内容，不包含画布网格和选择控制点。',
 unsupported:'此预览版暂未提供该功能。',exampleName:'第一张画布',title:'EX Design',
 renderInfo:'渲染详情',actualBackend:'当前表面',frameTime:'上一帧',cache:'已缓存图片',
 localOnly:'本地文档',editing:'编辑中',show:'显示',hide:'隐藏',
 recoverySaved:'恢复副本已保存到本机',noRecovery:'暂无恢复副本',textEdit:'编辑文字',
 clearFill:'移除填充',clearStroke:'移除描边',scale:'比例',
};
const zhTW = {...zh, file:'檔案',new:'新增文件',open:'開啟…',save:'儲存',saveAs:'另存新檔…',export:'匯出 PNG',import:'匯入圖片',undo:'復原',redo:'重做',layers:'圖層',assets:'資源',pages:'頁面',addPage:'新增頁面',properties:'屬性',select:'選取',frame:'畫板',rectangle:'矩形',ellipse:'橢圓',path:'路徑',text:'文字',hand:'抓手',position:'位置與尺寸',appearance:'外觀',fill:'填色',stroke:'筆畫',opacity:'不透明度',radius:'圓角',typography:'文字樣式',fontSize:'字級',content:'內容',name:'名稱',rotation:'旋轉',theme:'主題',black:'純黑',gray:'灰色',white:'白色',soft:'柔和白',language:'語言',system:'跟隨系統',saved:'已儲存',unsaved:'有尚未儲存的變更',saving:'儲存中…',ready:'就緒',fit:'符合畫布',zoom:'縮放',group:'群組',ungroup:'取消群組',duplicate:'建立副本',delete:'刪除',up:'上移一層',down:'下移一層',visible:'顯示 / 隱藏',lock:'鎖定 / 解鎖',help:'快捷鍵',close:'關閉',cancel:'取消',discard:'放棄變更',confirmClose:'要儲存變更嗎？',confirmDetail:'此文件有尚未儲存至檔案的變更。',recovery:'復原工作',recoveryDetail:'上次工作階段留有一份復原副本。',resume:'復原文件',empty:'從這裡開始新的創意。',emptyHint:'繪製圖形、建立畫板，或匯入圖片。',noSelection:'選取圖層以編輯屬性。',noAssets:'匯入的圖片會顯示在這裡。',image:'圖片',raster:'像素圖層',rasterize:'點陣化選取物件',normal:'正常',multiply:'色彩增值',screen:'濾色',blend:'混合模式',clip:'裁切內容',selection:'已選取 {count} 個物件',objects:'{count} 個物件',untitled:'未命名',pageName:'頁面 {number}',newText:'輸入文字'};
// Compact dictionaries cover the primary controls; supplemental catalogs provide
// the remaining M0 dialogs and help text. Human linguistic review remains separate.
const keys='file|new|open|save|saveAs|export|import|undo|redo|layers|assets|pages|addPage|properties|select|frame|rectangle|ellipse|path|text|hand|position|appearance|fill|stroke|opacity|radius|typography|fontSize|content|name|rotation|theme|black|gray|white|soft|language|system|saved|unsaved|saving|ready|fit|zoom|group|ungroup|duplicate|delete|up|down|visible|lock|help|close|cancel|discard|image|raster|normal|multiply|screen|blend|clip|untitled|newText'.split('|');
const rows:Record<string,string>={
 ja:'ファイル|新規ドキュメント|開く…|保存|名前を付けて保存…|PNGを書き出す|画像を読み込む|元に戻す|やり直す|レイヤー|アセット|ページ|ページを追加|プロパティ|選択|フレーム|長方形|楕円|パス|テキスト|手のひら|位置とサイズ|外観|塗り|線|不透明度|角丸|文字設定|文字サイズ|内容|名前|回転|テーマ|黒|グレー|白|ソフトホワイト|言語|システムに従う|保存済み|未保存の変更|保存中…|準備完了|画面に合わせる|ズーム|グループ化|グループ解除|複製|削除|前面へ|背面へ|表示 / 非表示|ロック / 解除|ショートカット|閉じる|キャンセル|破棄|画像|ラスターレイヤー|通常|乗算|スクリーン|描画モード|内容をクリップ|名称未設定|テキストを入力',
 ko:'파일|새 문서|열기…|저장|다른 이름으로 저장…|PNG 내보내기|이미지 가져오기|실행 취소|다시 실행|레이어|에셋|페이지|페이지 추가|속성|선택|프레임|사각형|타원|패스|텍스트|손 도구|위치 및 크기|모양|채우기|선|불투명도|모서리 반경|문자 설정|글꼴 크기|내용|이름|회전|테마|검정|회색|흰색|부드러운 흰색|언어|시스템 설정|저장됨|저장하지 않은 변경 사항|저장 중…|준비됨|화면에 맞추기|확대/축소|그룹화|그룹 해제|복제|삭제|앞으로|뒤로|표시 / 숨기기|잠금 / 해제|단축키|닫기|취소|버리기|이미지|래스터 레이어|표준|곱하기|스크린|혼합 모드|내용 자르기|제목 없음|텍스트 입력',
 de:'Datei|Neues Dokument|Öffnen…|Speichern|Speichern unter…|PNG exportieren|Bild importieren|Rückgängig|Wiederholen|Ebenen|Ressourcen|Seiten|Seite hinzufügen|Eigenschaften|Auswahl|Rahmen|Rechteck|Ellipse|Pfad|Text|Hand|Position und Größe|Darstellung|Füllung|Kontur|Deckkraft|Eckenradius|Typografie|Schriftgröße|Inhalt|Name|Drehung|Design|Schwarz|Grau|Weiß|Sanftes Weiß|Sprache|Systemeinstellung|Gespeichert|Ungespeicherte Änderungen|Speichern…|Bereit|Leinwand einpassen|Zoom|Gruppieren|Gruppierung aufheben|Duplizieren|Löschen|Nach vorne|Nach hinten|Anzeigen / Ausblenden|Sperren / Entsperren|Tastenkürzel|Schließen|Abbrechen|Verwerfen|Bild|Rasterebene|Normal|Multiplizieren|Negativ multiplizieren|Mischmodus|Inhalt beschneiden|Unbenannt|Text eingeben',
 fr:'Fichier|Nouveau document|Ouvrir…|Enregistrer|Enregistrer sous…|Exporter en PNG|Importer une image|Annuler|Rétablir|Calques|Ressources|Pages|Ajouter une page|Propriétés|Sélection|Cadre|Rectangle|Ellipse|Tracé|Texte|Main|Position et dimensions|Aspect|Fond|Contour|Opacité|Rayon des coins|Typographie|Taille de police|Contenu|Nom|Rotation|Thème|Noir|Gris|Blanc|Blanc doux|Langue|Suivre le système|Enregistré|Modifications non enregistrées|Enregistrement…|Prêt|Ajuster au canevas|Zoom|Grouper|Dissocier|Dupliquer|Supprimer|Avancer|Reculer|Afficher / Masquer|Verrouiller / Déverrouiller|Raccourcis clavier|Fermer|Annuler|Abandonner|Image|Calque matriciel|Normal|Produit|Superposition|Mode de fusion|Rogner le contenu|Sans titre|Saisir du texte',
 es:'Archivo|Nuevo documento|Abrir…|Guardar|Guardar como…|Exportar PNG|Importar imagen|Deshacer|Rehacer|Capas|Recursos|Páginas|Añadir página|Propiedades|Selección|Marco|Rectángulo|Elipse|Trazado|Texto|Mano|Posición y tamaño|Apariencia|Relleno|Trazo|Opacidad|Radio de esquina|Tipografía|Tamaño de fuente|Contenido|Nombre|Rotación|Tema|Negro|Gris|Blanco|Blanco suave|Idioma|Seguir sistema|Guardado|Cambios sin guardar|Guardando…|Listo|Ajustar al lienzo|Zoom|Agrupar|Desagrupar|Duplicar|Eliminar|Adelantar|Retrasar|Mostrar / Ocultar|Bloquear / Desbloquear|Atajos de teclado|Cerrar|Cancelar|Descartar|Imagen|Capa ráster|Normal|Multiplicar|Trama|Modo de fusión|Recortar contenido|Sin título|Escribe tu texto',
 'pt-BR':'Arquivo|Novo documento|Abrir…|Salvar|Salvar como…|Exportar PNG|Importar imagem|Desfazer|Refazer|Camadas|Recursos|Páginas|Adicionar página|Propriedades|Selecionar|Quadro|Retângulo|Elipse|Caminho|Texto|Mão|Posição e tamanho|Aparência|Preenchimento|Traço|Opacidade|Raio dos cantos|Tipografia|Tamanho da fonte|Conteúdo|Nome|Rotação|Tema|Preto|Cinza|Branco|Branco suave|Idioma|Seguir sistema|Salvo|Alterações não salvas|Salvando…|Pronto|Ajustar à tela|Zoom|Agrupar|Desagrupar|Duplicar|Excluir|Avançar|Recuar|Mostrar / Ocultar|Bloquear / Desbloquear|Atalhos de teclado|Fechar|Cancelar|Descartar|Imagem|Camada raster|Normal|Multiplicar|Tela|Modo de mesclagem|Recortar conteúdo|Sem título|Digite seu texto',
 ru:'Файл|Новый документ|Открыть…|Сохранить|Сохранить как…|Экспорт PNG|Импорт изображения|Отменить|Повторить|Слои|Ресурсы|Страницы|Добавить страницу|Свойства|Выделение|Фрейм|Прямоугольник|Эллипс|Контур|Текст|Рука|Положение и размер|Внешний вид|Заливка|Обводка|Непрозрачность|Радиус углов|Типографика|Размер шрифта|Содержимое|Имя|Поворот|Тема|Чёрная|Серая|Белая|Мягкая белая|Язык|Как в системе|Сохранено|Несохранённые изменения|Сохранение…|Готово|Вписать холст|Масштаб|Сгруппировать|Разгруппировать|Дублировать|Удалить|Вперёд|Назад|Показать / Скрыть|Заблокировать / Разблокировать|Горячие клавиши|Закрыть|Отмена|Отбросить|Изображение|Растровый слой|Обычный|Умножение|Экран|Режим наложения|Обрезать содержимое|Без названия|Введите текст',
 ms:'Fail|Dokumen baharu|Buka…|Simpan|Simpan sebagai…|Eksport PNG|Import imej|Buat asal|Buat semula|Lapisan|Aset|Halaman|Tambah halaman|Sifat|Pilih|Bingkai|Segi empat tepat|Elips|Laluan|Teks|Tangan|Kedudukan dan saiz|Rupa|Isian|Garis|Kelegapan|Jejari bucu|Tipografi|Saiz fon|Kandungan|Nama|Putaran|Tema|Hitam|Kelabu|Putih|Putih lembut|Bahasa|Ikut sistem|Disimpan|Perubahan belum disimpan|Menyimpan…|Sedia|Muatkan kanvas|Zum|Kumpulkan|Nyahkumpul|Pendua|Padam|Ke hadapan|Ke belakang|Tunjuk / Sembunyi|Kunci / Buka kunci|Pintasan papan kekunci|Tutup|Batal|Buang|Imej|Lapisan raster|Normal|Darab|Skrin|Mod campuran|Potong kandungan|Tanpa tajuk|Masukkan teks',
 id:'Berkas|Dokumen baru|Buka…|Simpan|Simpan sebagai…|Ekspor PNG|Impor gambar|Urungkan|Ulangi|Lapisan|Aset|Halaman|Tambah halaman|Properti|Pilih|Bingkai|Persegi panjang|Elips|Jalur|Teks|Tangan|Posisi dan ukuran|Tampilan|Isian|Garis|Opasitas|Radius sudut|Tipografi|Ukuran huruf|Konten|Nama|Rotasi|Tema|Hitam|Abu-abu|Putih|Putih lembut|Bahasa|Ikuti sistem|Tersimpan|Perubahan belum disimpan|Menyimpan…|Siap|Sesuaikan kanvas|Zum|Kelompokkan|Pisahkan grup|Duplikat|Hapus|Ke depan|Ke belakang|Tampilkan / Sembunyikan|Kunci / Buka kunci|Pintasan keyboard|Tutup|Batal|Buang|Gambar|Lapisan raster|Normal|Kalikan|Layar|Mode campuran|Potong konten|Tanpa judul|Masukkan teks',
 ar:'ملف|مستند جديد|فتح…|حفظ|حفظ باسم…|تصدير PNG|استيراد صورة|تراجع|إعادة|الطبقات|الأصول|الصفحات|إضافة صفحة|الخصائص|تحديد|إطار|مستطيل|شكل بيضاوي|مسار|نص|يد|الموضع والحجم|المظهر|تعبئة|حد|عتامة|نصف قطر الزاوية|الخطوط|حجم الخط|المحتوى|الاسم|دوران|المظهر|أسود|رمادي|أبيض|أبيض ناعم|اللغة|اتباع النظام|تم الحفظ|تغييرات غير محفوظة|جارٍ الحفظ…|جاهز|ملاءمة اللوحة|تكبير|تجميع|فك التجميع|تكرار|حذف|إلى الأمام|إلى الخلف|إظهار / إخفاء|قفل / إلغاء القفل|اختصارات لوحة المفاتيح|إغلاق|إلغاء|تجاهل|صورة|طبقة نقطية|عادي|ضرب|شاشة|وضع المزج|قص المحتوى|بدون عنوان|اكتب النص',
};
const messages:Record<string, Record<string,string>>={en,'zh-CN':zh,'zh-TW':zhTW};
for(const [locale,row] of Object.entries(rows)){
 const values=row.split('|');
 if(values.length!==keys.length)throw new Error(`Invalid locale ${locale}: ${values.length}/${keys.length}`);
 messages[locale]=Object.fromEntries(keys.map((key,i)=>[key,values[i]]));
}
for(const [code,extra] of Object.entries(extraMessages))Object.assign(messages[code]??={},extra);
for(const [code,extra] of Object.entries(m1Messages))Object.assign(messages[code]??={},extra);
for(const [code,extra] of Object.entries(m2Messages))Object.assign(messages[code]??={},extra);
for(const [code,extra] of Object.entries(m3Messages))Object.assign(messages[code]??={},extra);
for(const [code,extra] of Object.entries(m4Messages))Object.assign(messages[code]??={},extra);
for(const [code,extra] of Object.entries(m5Messages))Object.assign(messages[code]??={},extra);
for(const [code,extra] of Object.entries(m6Messages))Object.assign(messages[code]??={},extra);
for(const [code,extra] of Object.entries(m7Messages)){Object.assign(messages[code]??={},extra);messages[code].preview=messages[code].preview.replace("M5","M7");}
for(const [code,extra] of Object.entries(m9PhotoMessages))Object.assign(messages[code]??={},extra);
for(const [code,extra] of Object.entries(m9Messages))Object.assign(messages[code]??={},extra);
for(const [code,extra] of Object.entries(m8Messages)){Object.assign(messages[code]??={},extra);messages[code].preview=messages[code].preview.replace("M7","M9");}
for(const [code,extra] of Object.entries(m10Messages))Object.assign(messages[code]??={},extra);
for(const [code,extra] of Object.entries(m11Messages))Object.assign(messages[code]??={},extra);
for(const [code,extra] of Object.entries(m12Messages))Object.assign(messages[code]??={},extra);
for(const [code,extra] of Object.entries(m13Messages))Object.assign(messages[code]??={},extra);
for(const [code,extra] of Object.entries(m14Messages))Object.assign(messages[code]??={},extra);
for(const value of Object.values(messages)){value.preview=value.preview.replace('M9','M15');value.title='EX Design';}
export { messages as localeMessages };
export function resolveLocale(value:string){
 const code=value==='system'?(navigator.language||'en'):value;
 if(code.startsWith('zh'))return /TW|HK|Hant/i.test(code)?'zh-TW':'zh-CN';
 if(code.startsWith('pt'))return 'pt-BR';
 const short=code.split('-')[0];return messages[code]?code:messages[short]?short:'en';
}
let preferred='system';try{preferred=localStorage.getItem('design-ex.locale')||'system';}catch{/* local preference unavailable */}
export const i18n=createI18n({legacy:false,locale:resolveLocale(preferred),fallbackLocale:'en',messages,missingWarn:false,fallbackWarn:false});
export const initialLanguage=preferred;
