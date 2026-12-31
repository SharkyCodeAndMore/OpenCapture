// OpenCapture languages. The original text (Spanish) is the key; English and French go here.
// Used in the window (window.I18N) and in the main process (require('./i18n')).
// To add a text: write it in Spanish in the code with t('...') and add its row here.
(function (root) {
  const LANGS = ['es', 'en', 'fr'];

  // [Spanish, English, French]. {name} is replaced with the value passed to t().
  const ROWS = [
    // No capture card screen
    ['No se detecta la capturadora', 'Capture card not detected', 'Carte d\'acquisition introuvable'],
    ['Conecta la capturadora por USB y la consola por HDMI. Se reconecta sola.', 'Connect the capture card by USB and the console by HDMI. It reconnects on its own.', 'Branchez la carte d\'acquisition en USB et la console en HDMI. La connexion se rétablit toute seule.'],
    ['Reintentar', 'Retry', 'Réessayer'],
    ['No hay otra capturadora libre', 'No other capture card available', 'Aucune autre carte d\'acquisition libre'],
    ['Conecta otra capturadora para esta ventana, o elige un dispositivo en Ajustes. Se conecta sola al detectarla.', 'Connect another capture card for this window, or pick a device in Settings. It connects as soon as it is detected.', 'Branchez une autre carte d\'acquisition pour cette fenêtre, ou choisissez un appareil dans les Paramètres. La connexion se fait dès qu\'elle est détectée.'],
    ['La capturadora está ocupada', 'The capture card is busy', 'La carte d\'acquisition est occupée'],
    ['La está usando: {apps}. Ciérralo y la imagen vuelve sola.', 'In use by: {apps}. Close it and the picture comes back on its own.', 'Utilisée par : {apps}. Fermez-le et l\'image revient toute seule.'],
    ['Otra aplicación la está usando. Ciérrala y la imagen vuelve sola.', 'Another app is using it. Close it and the picture comes back on its own.', 'Une autre application l\'utilise. Fermez-la et l\'image revient toute seule.'],
    ['No se pudo abrir la capturadora', 'Couldn\'t open the capture card', 'Impossible d\'ouvrir la carte d\'acquisition'],
    ['Cámara de Windows', 'Windows Camera', 'Caméra Windows'],
    ['Switch Viewer (versión vieja de esta app)', 'Switch Viewer (old version of this app)', 'Switch Viewer (ancienne version de cette app)'],

    // Toolbar
    ['Original', 'Original', 'Original'],
    ['Ajuste personalizado', 'Custom adjustment', 'Réglage personnalisé'],
    ['Silenciar (M)', 'Mute (M)', 'Couper le son (M)'],
    ['Volumen (flechas arriba / abajo)', 'Volume (up / down arrows)', 'Volume (flèches haut / bas)'],
    ['Captura de pantalla (S o F12)', 'Screenshot (S or F12)', 'Capture d\'écran (S ou F12)'],
    ['Grabar / detener (R)', 'Record / stop (R)', 'Enregistrer / arrêter (R)'],
    ['Galería de preajustes (G)', 'Preset gallery (G)', 'Galerie de préréglages (G)'],
    ['Abrir carpeta de archivos (O)', 'Open files folder (O)', 'Ouvrir le dossier des fichiers (O)'],
    ['Nueva ventana para otra capturadora (Ctrl+N)', 'New window for another capture card (Ctrl+N)', 'Nouvelle fenêtre pour une autre carte d\'acquisition (Ctrl+N)'],
    ['Atajos de teclado (H)', 'Keyboard shortcuts (H)', 'Raccourcis clavier (H)'],
    ['Ajustes (A)', 'Settings (A)', 'Paramètres (A)'],
    ['Pantalla completa (F o F11)', 'Full screen (F or F11)', 'Plein écran (F ou F11)'],

    // Settings: input
    ['Ajustes', 'Settings', 'Paramètres'],
    ['Entrada', 'Input', 'Entrée'],
    ['Capturadora de video', 'Video capture card', 'Carte d\'acquisition vidéo'],
    ['Entrada de audio', 'Audio input', 'Entrée audio'],
    ['Resolución', 'Resolution', 'Résolution'],
    ['Cuadros por segundo', 'Frames per second', 'Images par seconde'],
    ['Cámara', 'Camera', 'Caméra'],
    ['(en uso en otra ventana)', '(in use in another window)', '(utilisée dans une autre fenêtre)'],
    ['Sin capturadora', 'No capture card', 'Aucune carte d\'acquisition'],
    ['Automático', 'Automatic', 'Automatique'],
    ['Sin audio', 'No audio', 'Sans audio'],
    ['Señal actual: {w} x {h} a {fps} fps.', 'Current signal: {w} x {h} at {fps} fps.', 'Signal actuel : {w} x {h} à {fps} i/s.'],
    ['Máximo de esta capturadora: {w} x {h} a {fps} fps.', 'This capture card\'s maximum: {w} x {h} at {fps} fps.', 'Maximum de cette carte : {w} x {h} à {fps} i/s.'],
    ['No se pudo abrir el audio de la capturadora', 'Couldn\'t open the capture card\'s audio', 'Impossible d\'ouvrir l\'audio de la carte d\'acquisition'],

    // Settings: picture
    ['Imagen', 'Picture', 'Image'],
    ['Este equipo no permite corregir el color en la tarjeta gráfica.', 'This computer can\'t correct color on the graphics card.', 'Cet ordinateur ne permet pas de corriger les couleurs sur la carte graphique.'],
    ['Rango de la señal', 'Signal range', 'Plage du signal'],
    ['Sin cambio', 'No change', 'Aucun changement'],
    ['Completo a limitado (si se ve quemada o muy saturada)', 'Full to limited (if it looks crushed or oversaturated)', 'Complète vers limitée (si l\'image paraît brûlée ou trop saturée)'],
    ['Limitado a completo (si se ve deslavada o gris)', 'Limited to full (if it looks washed out or gray)', 'Limitée vers complète (si l\'image paraît délavée ou grise)'],
    ['Galería de preajustes', 'Preset gallery', 'Galerie de préréglages'],
    ['Guardar todos los preajustes en un archivo', 'Save all presets to a file', 'Enregistrer tous les préréglages dans un fichier'],
    ['Exportar', 'Export', 'Exporter'],
    ['La capturadora se está desconectando', 'The capture card keeps disconnecting', 'La carte d\'acquisition se déconnecte sans arrêt'],
    ['Se desconectó varias veces en un minuto, y eso puede trabar toda la PC. Revisa el cable y el adaptador USB, o prueba otro puerto.', 'It disconnected several times in a minute, which can make the whole PC stutter. Check the cable and the USB adapter, or try another port.', 'Elle s\'est déconnectée plusieurs fois en une minute, ce qui peut ralentir tout le PC. Vérifiez le câble et l\'adaptateur USB, ou essayez un autre port.'],
    ['Grabar', 'Record', 'Enregistrer'],
    ['General', 'General', 'Général'],
    ['Color y luz', 'Color and light', 'Couleur et lumière'],
    ['Color y luz (L)', 'Color and light (L)', 'Couleur et lumière (L)'],
    ['Color y luz, sin dejar de ver el juego', 'Color and light, while you watch the game', 'Couleur et lumière, sans quitter le jeu des yeux'],
    ['Cada preajuste guarda el color y la luz de un juego, con su nombre y su imagen.', 'Each preset keeps the color and light of a game, with its name and picture.', "Chaque préréglage garde la couleur et la lumière d'un jeu, avec son nom et son image."],
    ['El respaldo incluye las imágenes. Sirve para pasar tus preajustes a otra PC.', 'The backup includes the pictures. Use it to move your presets to another PC.', 'La sauvegarde contient les images. Elle sert à passer vos préréglages sur un autre PC.'],
    ['Orden de los preajustes', 'Order of the presets', 'Ordre des préréglages'],
    ['Último usado primero', 'Last used first', 'Dernier utilisé en premier'],
    ['Por nombre', 'By name', 'Par nom'],
    ['A mi gusto', 'My own order', 'Mon ordre'],
    ['Mover', 'Move', 'Déplacer'],
    ['Abrir carpeta de imágenes', 'Open pictures folder', 'Ouvrir le dossier des images'],
    ['Las imágenes que elegiste para tus preajustes', 'The pictures you chose for your presets', 'Les images choisies pour vos préréglages'],
    ['Agregar preajustes desde un archivo', 'Add presets from a file', 'Ajouter des préréglages depuis un fichier'],
    ['Importar', 'Import', 'Importer'],
    ['Preajuste', 'Preset', 'Préréglage'],
    ['Borrar este preajuste', 'Delete this preset', 'Supprimer ce préréglage'],
    ['Nombre para guardar el ajuste actual', 'Name to save the current adjustment', 'Nom pour enregistrer le réglage actuel'],
    ['Guardar preajuste', 'Save preset', 'Enregistrer le préréglage'],
    ['Luz', 'Light', 'Lumière'],
    ['Color', 'Color', 'Couleur'],
    ['Mantén presionado para ver la señal original (o mantén V)', 'Hold to see the original signal (or hold V)', 'Maintenez pour voir le signal d\'origine (ou maintenez V)'],
    ['Comparar', 'Compare', 'Comparer'],
    ['Restablecer', 'Reset', 'Réinitialiser'],
    ['Doble clic en un control lo regresa a cero. Se aplica a lo que ves, a las capturas y a lo que graba OpenClips; el grabador de OpenCapture guarda la señal original.', 'Double-click a control to reset it to zero. It applies to what you see, to screenshots and to what OpenClips records; OpenCapture\'s own recorder keeps the original signal.', 'Un double-clic sur un réglage le remet à zéro. Cela s\'applique à ce que vous voyez, aux captures d\'écran et à ce qu\'enregistre OpenClips ; l\'enregistreur d\'OpenCapture garde le signal d\'origine.'],
    ['Exposición', 'Exposure', 'Exposition'],
    ['Altas luces', 'Highlights', 'Hautes lumières'],
    ['Medios tonos', 'Midtones', 'Tons moyens'],
    ['Sombras', 'Shadows', 'Ombres'],
    ['Contraste', 'Contrast', 'Contraste'],
    ['Intensidad', 'Vibrance', 'Vibrance'],
    ['Saturación', 'Saturation', 'Saturation'],
    ['Temperatura', 'Temperature', 'Température'],
    ['cálida', 'warm', 'chaude'],
    ['fría', 'cool', 'froide'],
    ['Matiz', 'Tint', 'Teinte'],
    ['magenta', 'magenta', 'magenta'],
    ['verde', 'green', 'vert'],
    ['Doble clic para regresar a cero', 'Double-click to reset to zero', 'Double-cliquez pour remettre à zéro'],
    ['Elegir preajuste', 'Choose a preset', 'Choisir un préréglage'],
    ['Todavía no tienes preajustes', 'You don\'t have any presets yet', 'Vous n\'avez pas encore de préréglages'],
    ['Escribe un nombre para el preajuste', 'Type a name for the preset', 'Saisissez un nom pour le préréglage'],
    ['Clic otra vez para borrar', 'Click again to delete', 'Cliquez à nouveau pour supprimer'],

    // Settings: clips (OpenClips)
    ['Clips', 'Clips', 'Clips'],
    ['Abrir OpenClips', 'Open OpenClips', 'Ouvrir OpenClips'],
    ['Descargar OpenClips', 'Download OpenClips', 'Télécharger OpenClips'],
    ['(versión {v})', '(version {v})', '(version {v})'],
    ['OpenClips no está instalada.', "OpenClips isn't installed.", "OpenClips n'est pas installée."],
    ['Instalada{ver}. Actualízala a la 0.4.0 o posterior para guardar clips con C o F9; mientras, usa su propia tecla.', 'Installed{ver}. Update it to 0.4.0 or later to save clips with C or F9; meanwhile, use its own key.', 'Installée{ver}. Mettez-la à jour vers la 0.4.0 ou plus récente pour enregistrer des clips avec C ou F9 ; en attendant, utilisez sa propre touche.'],
    ['Instalada y abierta{ver}. Usa C, F9 o su propia tecla para guardar un clip.', 'Installed and open{ver}. Use C, F9 or its own key to save a clip.', 'Installée et ouverte{ver}. Utilisez C, F9 ou sa propre touche pour enregistrer un clip.'],
    ['Instalada{ver}, pero cerrada.', 'Installed{ver}, but closed.', 'Installée{ver}, mais fermée.'],
    ['Los clips ahora los guarda OpenClips. Descárgala en Ajustes > Grabar', 'Clips are now saved by OpenClips. Download it in Settings > Record', 'Les clips sont désormais enregistrés par OpenClips. Téléchargez-la dans Paramètres > Enregistrer'],
    ['Actualiza OpenClips a la versión 0.4.0 o posterior para guardar clips desde OpenCapture. Mientras, usa la tecla de OpenClips.', 'Update OpenClips to version 0.4.0 or later to save clips from OpenCapture. Meanwhile, use the OpenClips key.', 'Mettez OpenClips à jour vers la version 0.4.0 ou plus récente pour enregistrer des clips depuis OpenCapture. En attendant, utilisez la touche d\'OpenClips.'],

    // Settings: recording
    ['Grabación', 'Recording', 'Enregistrement'],
    ['Calidad de video', 'Video quality', 'Qualité vidéo'],
    ['Media (archivos ligeros)', 'Medium (smaller files)', 'Moyenne (fichiers légers)'],
    ['Alta', 'High', 'Haute'],
    ['Máxima', 'Maximum', 'Maximale'],
    ['Abrir carpeta de archivos', 'Open files folder', 'Ouvrir le dossier des fichiers'],
    ['Falló el codificador de video: {msg}', 'The video encoder failed: {msg}', 'L\'encodeur vidéo a échoué : {msg}'],
    ['OpenClips se encarga de todo: ahí eliges la calidad, el audio y la carpeta. Si está cerrada, se abre sola al grabar.', 'OpenClips takes care of everything: choose the quality, audio and folder there. If it is closed, it opens by itself when you record.', "OpenClips s'occupe de tout : choisissez-y la qualité, l'audio et le dossier. Si elle est fermée, elle s'ouvre toute seule quand vous enregistrez."],
    ['OpenCapture graba por su cuenta. Con OpenClips, otra app gratuita, también puedes guardar clips de lo que acaba de pasar.', 'OpenCapture records by itself. With OpenClips, another free app, you can also save clips of what just happened.', "OpenCapture enregistre toute seule. Avec OpenClips, une autre app gratuite, vous pouvez aussi garder des clips de ce qui vient de se passer."],
    ['Capturas de pantalla', 'Screenshots', "Captures d'écran"],
    ['Grabaciones y clips', 'Recordings and clips', 'Enregistrements et clips'],
    ['Las capturas se guardan en la carpeta de OpenCapture.', "Screenshots are saved in OpenCapture's folder.", "Les captures sont enregistrées dans le dossier d'OpenCapture."],
    ['Las capturas y las grabaciones se guardan en la carpeta de OpenCapture.', "Screenshots and recordings are saved in OpenCapture's folder.", "Les captures et les enregistrements sont dans le dossier d'OpenCapture."],
    ['Abriendo OpenClips para grabar', 'Opening OpenClips to record', "Ouverture d'OpenClips pour enregistrer"],
    ['OpenClips estaba cerrada y ya se abrió. Los clips se guardan a partir de ahora.', 'OpenClips was closed and is now open. Clips can be saved from now on.', "OpenClips était fermée et vient de s'ouvrir. Les clips sont possibles à partir de maintenant."],
    ['OpenClips no se pudo abrir', "OpenClips couldn't be opened", "Impossible d'ouvrir OpenClips"],
    ['Tu versión de OpenClips todavía no graba desde aquí: actualízala. Mientras, graba OpenCapture.', 'Your version of OpenClips can\'t record from here yet: update it. Meanwhile, OpenCapture records.', 'Votre version d\'OpenClips ne peut pas encore enregistrer depuis ici : mettez-la à jour. En attendant, c\'est OpenCapture qui enregistre.'],
    ['Grabando con OpenCapture: OpenClips no está instalada', 'Recording with OpenCapture: OpenClips isn\'t installed', 'Enregistrement avec OpenCapture : OpenClips n\'est pas installée'],
    ['Grabando con OpenCapture: actualiza OpenClips para grabar con ella', 'Recording with OpenCapture: update OpenClips to record with it', 'Enregistrement avec OpenCapture : mettez OpenClips à jour pour enregistrer avec elle'],
    ['Grabas en ventana', 'Recording in a window', 'Enregistrement dans une fenêtre'],
    ['El video sale menos nítido que en pantalla completa. Este aviso no sale en el video.', 'The video comes out less sharp than in full screen. This notice isn\'t in the video.', 'La vidéo est moins nette qu\'en plein écran. Cet avis n\'apparaît pas dans la vidéo.'],
    ['No volver a avisar', 'Don\'t show again', 'Ne plus afficher'],
    ['Grabando con OpenCapture: OpenClips no se pudo abrir', "Recording with OpenCapture: OpenClips couldn't be opened", "Enregistrement avec OpenCapture : impossible d'ouvrir OpenClips"],
    ['Grabando con OpenCapture: OpenClips no respondió', 'Recording with OpenCapture: OpenClips didn\'t respond', 'Enregistrement avec OpenCapture : OpenClips n\'a pas répondu'],
    ['OpenClips está grabando otra ventana. Detén esa grabación primero.', 'OpenClips is recording another window. Stop that recording first.', 'OpenClips enregistre une autre fenêtre. Arrêtez d\'abord cet enregistrement.'],
    ['OpenClips está guardando otra grabación. Intenta de nuevo en un momento.', 'OpenClips is saving another recording. Try again in a moment.', 'OpenClips sauvegarde un autre enregistrement. Réessayez dans un instant.'],
    ['OpenClips todavía está en otra ventana de OpenCapture. Intenta de nuevo en un momento.', 'OpenClips is still on another OpenCapture window. Try again in a moment.', 'OpenClips est encore sur une autre fenêtre d\'OpenCapture. Réessayez dans un instant.'],
    ['No hay señal para grabar', 'There\'s no signal to record', 'Aucun signal à enregistrer'],
    ['Queda muy poco espacio en el disco ({gb} GB). Libera espacio para grabar.', 'Very little disk space left ({gb} GB). Free up space to record.', 'Il reste très peu d\'espace disque ({gb} Go). Libérez de l\'espace pour enregistrer.'],
    ['Grabando', 'Recording', 'Enregistrement en cours'],
    ['El disco está casi lleno: se detuvo la grabación y se guardó hasta aquí.', 'The disk is almost full: recording stopped and was saved up to this point.', 'Le disque est presque plein : l\'enregistrement s\'est arrêté et a été sauvegardé jusqu\'ici.'],
    ['El disco se llenó: se detuvo la grabación y se guardó hasta donde alcanzó.', 'The disk is full: recording stopped and was saved as far as it got.', 'Le disque est plein : l\'enregistrement s\'est arrêté et a été sauvegardé jusqu\'où il a pu.'],
    ['No se pudo seguir escribiendo la grabación: se guardó hasta donde alcanzó.', 'Couldn\'t keep writing the recording: it was saved as far as it got.', 'Impossible de continuer à écrire l\'enregistrement : il a été sauvegardé jusqu\'où il a pu.'],
    ['Grabación guardada', 'Recording saved', 'Enregistrement sauvegardé'],
    ['Se recuperó una grabación que quedó a medias: {name}', 'Recovered an unfinished recording: {name}', 'Un enregistrement inachevé a été récupéré : {name}'],
    ['La grabación se cortó antes de guardar el primer segundo: no quedó nada.', 'The recording stopped before the first second was saved: nothing was kept.', 'L\'enregistrement s\'est arrêté avant la première seconde : rien n\'a été conservé.'],
    ['La grabación se guardó, pero falta espacio para terminar de prepararla. Libera espacio y vuelve a abrir OpenCapture.', 'The recording was saved, but there isn\'t enough space to finish preparing it. Free up space and open OpenCapture again.', 'L\'enregistrement a été sauvegardé, mais l\'espace manque pour finir de le préparer. Libérez de l\'espace et rouvrez OpenCapture.'],
    ['La grabación se guardó, pero no se pudo terminar de preparar. Se reproduce en la mayoría de los programas.', 'The recording was saved, but couldn\'t be fully prepared. It plays in most programs.', 'L\'enregistrement a été sauvegardé, mais n\'a pas pu être entièrement préparé. Il se lit dans la plupart des logiciels.'],
    ['Se perdió la señal: la grabación se guardó hasta aquí. Se reanuda al volver.', 'Signal lost: the recording was saved up to here. It resumes when the signal returns.', 'Signal perdu : l\'enregistrement a été sauvegardé jusqu\'ici. Il reprend au retour du signal.'],
    ['Volvió la señal: se sigue grabando en un archivo nuevo', 'Signal is back: recording continues in a new file', 'Le signal est revenu : l\'enregistrement continue dans un nouveau fichier'],
    ['La nueva calidad se aplica al terminar la grabación', 'The new quality applies when the recording ends', 'La nouvelle qualité s\'applique à la fin de l\'enregistrement'],
    ['No hay imagen que capturar', 'There\'s no picture to capture', 'Aucune image à capturer'],
    ['Captura guardada', 'Screenshot saved', 'Capture d\'écran enregistrée'],
    ['No se pudo guardar: la imagen es demasiado grande', 'Couldn\'t save: the image is too large', 'Impossible d\'enregistrer : l\'image est trop grande'],

    // Settings: Discord
    ['Discord', 'Discord', 'Discord'],
    ['Mostrar "Jugando a OpenCapture" con el preajuste', 'Show "Playing OpenCapture" with the preset', 'Afficher « Joue à OpenCapture » avec le préréglage'],
    ['Se ve "OpenCapture" y debajo el preajuste. Si mueves un control después de elegir el preajuste, dice "Ajuste personalizado".', 'It shows "OpenCapture" with the preset below. If you move a control after choosing the preset, it says "Custom adjustment".', 'On voit « OpenCapture » et le préréglage en dessous. Si vous modifiez un réglage après avoir choisi le préréglage, il indique « Réglage personnalisé ».'],
    ['Falta el ID de aplicación de Discord en esta versión.', 'This version is missing the Discord application ID.', 'Il manque l\'ID d\'application Discord dans cette version.'],
    ['Imagen del preajuste en Discord', 'Preset image on Discord', 'Image du préréglage sur Discord'],
    ['Importar conexión', 'Import connection', 'Importer la connexion'],
    ['Desconectar', 'Disconnect', 'Déconnecter'],
    ['Tutorial', 'Tutorial', 'Tutoriel'],
    ['Discord solo muestra imágenes que estén en internet. Se conecta con tu propio almacenamiento, por ejemplo en Cloudflare.', 'Discord only shows images that are on the internet. It connects to your own storage, for example on Cloudflare.', 'Discord n\'affiche que des images en ligne. La connexion se fait avec votre propre stockage, par exemple sur Cloudflare.'],
    ['Conectado a {host}. La imagen del preajuste sale en Discord.', 'Connected to {host}. The preset image shows on Discord.', 'Connecté à {host}. L\'image du préréglage s\'affiche sur Discord.'],
    ['Sin conectar: Discord muestra el ícono de OpenCapture.', 'Not connected: Discord shows the OpenCapture icon.', 'Non connecté : Discord affiche l\'icône d\'OpenCapture.'],
    ['Conexión de imágenes guardada. Ya puedes borrar el archivo.', 'Image connection saved. You can delete the file now.', 'Connexion d\'images enregistrée. Vous pouvez supprimer le fichier.'],
    ['{n} consolas', '{n} consoles', '{n} consoles'],
    ['Sin señal', 'No signal', 'Pas de signal'],
    ['Importar conexión de imágenes', 'Import image connection', 'Importer la connexion d\'images'],
    ['Conexión de OpenCapture', 'OpenCapture connection', 'Connexion OpenCapture'],
    ['El archivo no es válido', 'The file isn\'t valid', 'Le fichier n\'est pas valide'],
    ['Al archivo le falta la dirección o la clave', 'The file is missing the address or the key', 'Il manque l\'adresse ou la clé dans le fichier'],

    // Language, updates and About
    ['Idioma', 'Language', 'Langue'],
    ['Idioma de la app', 'App language', 'Langue de l\'app'],
    ['Automático (el del sistema)', 'Automatic (system language)', 'Automatique (langue du système)'],
    ['Detén la grabación antes de cambiar el idioma', 'Stop recording before changing the language', 'Arrêtez l\'enregistrement avant de changer de langue'],
    ['Actualizaciones', 'Updates', 'Mises à jour'],
    ['Buscar actualizaciones', 'Check for updates', 'Rechercher des mises à jour'],
    ['Reiniciar y actualizar', 'Restart and update', 'Redémarrer et mettre à jour'],
    ['Versión {v}', 'Version {v}', 'Version {v}'],
    ['Versión {v}.', 'Version {v}.', 'Version {v}.'],
    ['Microsoft Store la mantiene actualizada.', 'Microsoft Store keeps it up to date.', 'Le Microsoft Store la maintient à jour.'],
    ['Los clips los guarda OpenClips, otra app. No está instalada.', 'OpenClips, another app, saves the clips. It is not installed.', 'C\'est OpenClips, une autre application, qui enregistre les clips. Elle n\'est pas installée.'],
    ['Las actualizaciones solo funcionan en la app instalada.', 'Updates only work in the installed app.', 'Les mises à jour ne fonctionnent que dans l\'app installée.'],
    ['Busca versiones nuevas al abrir la app.', 'Checks for new versions when the app opens.', 'Recherche de nouvelles versions à l\'ouverture de l\'app.'],
    ['Buscando actualizaciones...', 'Checking for updates...', 'Recherche de mises à jour...'],
    ['Tienes la versión más reciente.', 'You have the latest version.', 'Vous avez la version la plus récente.'],
    ['Descargando la versión {v} ({p} %)...', 'Downloading version {v} ({p}%)...', 'Téléchargement de la version {v} ({p} %)...'],
    ['La versión {v} está lista. Se instala al cerrar OpenCapture.', 'Version {v} is ready. It installs when you close OpenCapture.', 'La version {v} est prête. Elle s\'installe à la fermeture d\'OpenCapture.'],
    ['No se pudo buscar actualizaciones. Revisa tu conexión a internet.', 'Couldn\'t check for updates. Check your internet connection.', 'Impossible de rechercher des mises à jour. Vérifiez votre connexion internet.'],
    ['Versión {v} lista: se instala al cerrar la app', 'Version {v} ready: it installs when you close the app', 'Version {v} prête : elle s\'installe à la fermeture de l\'app'],
    ['La versión {v} no se instaló: no se pudo comprobar que sea auténtica.', 'Version {v} was not installed: it couldn\'t be verified as authentic.', 'La version {v} n\'a pas été installée : son authenticité n\'a pas pu être vérifiée.'],
    ['No se instaló la actualización {v}', 'Update {v} was not installed', 'La mise à jour {v} n\'a pas été installée'],
    ['Entendido', 'Got it', 'Compris'],
    ['No se pudo comprobar que sea auténtica. Tu versión actual sigue funcionando.', 'It couldn\'t be verified as authentic. Your current version keeps working.', 'Son authenticité n\'a pas pu être vérifiée. Votre version actuelle continue de fonctionner.'],
    ['Detén la grabación antes de actualizar', 'Stop recording before updating', 'Arrêtez l\'enregistrement avant de mettre à jour'],
    ['Detén la grabación en todas las ventanas antes de actualizar', 'Stop recording in every window before updating', 'Arrêtez l\'enregistrement dans toutes les fenêtres avant de mettre à jour'],
    ['OpenCapture {v} está lista', 'OpenCapture {v} is ready', 'OpenCapture {v} est prête'],
    ['Haz clic para actualizar. La app se cierra y se vuelve a abrir sola.', 'Click to update. The app closes and opens again on its own.', 'Cliquez pour mettre à jour. L\'app se ferme et se rouvre toute seule.'],
    ['La app se cierra y se vuelve a abrir sola, ya actualizada. Si prefieres, se instala cuando la cierres.', 'The app closes and opens again on its own, already updated. If you prefer, it installs when you close it.', 'L\'app se ferme et se rouvre toute seule, déjà à jour. Si vous préférez, elle s\'installe à la fermeture.'],
    ['Actualizar ahora', 'Update now', 'Mettre à jour'],
    ['Novedades', 'What\'s new', 'Nouveautés'],
    ['Después', 'Later', 'Plus tard'],
    ['Actualizando...', 'Updating...', 'Mise à jour...'],
    ['OpenCapture se cierra y se vuelve a abrir sola.', 'OpenCapture closes and opens again on its own.', 'OpenCapture se ferme et se rouvre toute seule.'],
    ['OpenCapture se actualizó a la versión {v}', 'OpenCapture was updated to version {v}', 'OpenCapture a été mise à jour vers la version {v}'],
    ['Antes tenías la {v}.', 'You had {v} before.', 'Vous aviez la {v} auparavant.'],
    ['Ver novedades', 'See what\'s new', 'Voir les nouveautés'],
    ['Cerrar', 'Close', 'Fermer'],
    ['Acerca de OpenCapture', 'About OpenCapture', 'À propos d\'OpenCapture'],
    ['Cerrar (Esc)', 'Close (Esc)', 'Fermer (Échap)'],
    ['Para ver y escuchar tu consola en la PC con una capturadora USB, con corrección de color, capturas y grabación.', 'Watch and hear your console on your PC through a USB capture card, with color correction, screenshots and recording.', 'Pour voir et écouter votre console sur votre PC avec une carte d\'acquisition USB, avec correction des couleurs, captures d\'écran et enregistrement.'],
    ['Gratis y de código abierto, con licencia MIT. Creado por Sharky.', 'Free and open source, under the MIT license. Made by Sharky.', 'Gratuit et open source, sous licence MIT. Créé par Sharky.'],
    ['Código en GitHub', 'Code on GitHub', 'Code sur GitHub'],
    ['Reportar un problema', 'Report a problem', 'Signaler un problème'],
    ['Licencia', 'License', 'Licence'],
    ['Hecho con', 'Built with', 'Réalisé avec'],
    ['Electron, mp4-muxer, electron-updater y los íconos Material Symbols de Google.', 'Electron, mp4-muxer, electron-updater and Google\'s Material Symbols icons.', 'Electron, mp4-muxer, electron-updater et les icônes Material Symbols de Google.'],

    // Discord images tutorial
    ['Discord solo muestra imágenes que estén en internet. OpenCapture las sube a un almacenamiento tuyo (gratis en Cloudflare) y le pasa el enlace a Discord. Solo hay que montarlo una vez.', 'Discord only shows images that are on the internet. OpenCapture uploads them to storage you own (free on Cloudflare) and gives Discord the link. You only need to set it up once.', 'Discord n\'affiche que des images en ligne. OpenCapture les envoie vers un stockage à vous (gratuit sur Cloudflare) et transmet le lien à Discord. Il suffit de le configurer une fois.'],
    ['Con Claude Code u otro asistente', 'With Claude Code or another assistant', 'Avec Claude Code ou un autre assistant'],
    ['Si usas un asistente que pueda ejecutar comandos en tu PC, copia este texto y pégaselo:', 'If you use an assistant that can run commands on your PC, copy this text and paste it there:', 'Si vous utilisez un assistant capable d\'exécuter des commandes sur votre PC, copiez ce texte et collez-le-lui :'],
    [
      'Quiero que OpenCapture muestre en Discord la imagen de mis preajustes. Monta en MI cuenta de Cloudflare el almacenamiento de imágenes de https://github.com/SharkyCodeAndMore/OpenCapture/tree/main/tools/discord-images-worker siguiendo su README.md (opción 2, a mano; la guía está en inglés): 1. Descarga esa carpeta (o el repositorio) en una carpeta temporal. 2. Antes de crear nada, revisa con qué cuenta de Cloudflare estás conectado (npx wrangler whoami) y confírmame que es la mía. 3. Crea el bucket R2 "opencapture-imagenes" y publica el Worker con npx wrangler deploy. 4. Ejecuta node crear-clave.js con la dirección que dio deploy, y guarda la huella que muestra en el secreto TOKEN_HASH (npx wrangler secret put TOKEN_HASH). 5. No me muestres la clave. Al terminar, dime dónde quedó el archivo "OpenCapture imagenes Discord.json". Después yo lo importo en OpenCapture: Ajustes > General > Discord > Importar conexión.',
      'I want OpenCapture to show my presets\' images on Discord. Set up the image storage from https://github.com/SharkyCodeAndMore/OpenCapture/tree/main/tools/discord-images-worker in MY Cloudflare account, following its README.md (option 2, by hand):\n\n1. Download that folder (or the repository) into a temporary folder.\n2. Before creating anything, check which Cloudflare account you are signed in to (npx wrangler whoami) and confirm with me that it is mine.\n3. Create the R2 bucket "opencapture-imagenes" and publish the Worker with npx wrangler deploy.\n4. Run node crear-clave.js with the address deploy gave you, and store the fingerprint it prints in the TOKEN_HASH secret (npx wrangler secret put TOKEN_HASH).\n5. Don\'t show me the key. When you finish, tell me where the file "OpenCapture imagenes Discord.json" ended up.\n\nThen I\'ll import it in OpenCapture: Settings > General > Discord > Import connection.',
      'Je veux qu\'OpenCapture affiche sur Discord l\'image de mes préréglages. Installe dans MON compte Cloudflare le stockage d\'images de https://github.com/SharkyCodeAndMore/OpenCapture/tree/main/tools/discord-images-worker en suivant son README.md (option 2, à la main ; le guide est en anglais) :\n\n1. Télécharge ce dossier (ou le dépôt) dans un dossier temporaire.\n2. Avant de créer quoi que ce soit, vérifie à quel compte Cloudflare tu es connecté (npx wrangler whoami) et confirme-moi que c\'est le mien.\n3. Crée le bucket R2 « opencapture-imagenes » et publie le Worker avec npx wrangler deploy.\n4. Lance node crear-clave.js avec l\'adresse donnée par deploy, et enregistre l\'empreinte qu\'il affiche dans le secret TOKEN_HASH (npx wrangler secret put TOKEN_HASH).\n5. Ne me montre pas la clé. À la fin, dis-moi où se trouve le fichier « OpenCapture imagenes Discord.json ».\n\nEnsuite je l\'importe dans OpenCapture : Paramètres > Général > Discord > Importer la connexion.',
    ],
    ['Copiar texto', 'Copy text', 'Copier le texte'],
    ['Texto copiado. Pégalo en tu asistente.', 'Text copied. Paste it into your assistant.', 'Texte copié. Collez-le dans votre assistant.'],
    ['A mano', 'By hand', 'À la main'],
    ['Crea una cuenta gratis de Cloudflare y activa <b>R2</b> en su panel. Instala <b>Node.js</b>.', 'Create a free Cloudflare account and turn on <b>R2</b> in its dashboard. Install <b>Node.js</b>.', 'Créez un compte Cloudflare gratuit et activez <b>R2</b> dans son tableau de bord. Installez <b>Node.js</b>.'],
    ['Descarga el repositorio de OpenCapture y abre una terminal en <code>tools/discord-images-worker</code>.', 'Download the OpenCapture repository and open a terminal in <code>tools/discord-images-worker</code>.', 'Téléchargez le dépôt d\'OpenCapture et ouvrez un terminal dans <code>tools/discord-images-worker</code>.'],
    ['Ejecuta <code>npx wrangler login</code>, <code>npx wrangler r2 bucket create opencapture-imagenes</code> y <code>npx wrangler deploy</code>.', 'Run <code>npx wrangler login</code>, <code>npx wrangler r2 bucket create opencapture-imagenes</code> and <code>npx wrangler deploy</code>.', 'Exécutez <code>npx wrangler login</code>, <code>npx wrangler r2 bucket create opencapture-imagenes</code> et <code>npx wrangler deploy</code>.'],
    ['Ejecuta <code>node crear-clave.js</code> con la dirección que te dio deploy, y luego <code>npx wrangler secret put TOKEN_HASH</code> pegando la huella que mostró.', 'Run <code>node crear-clave.js</code> with the address deploy gave you, then <code>npx wrangler secret put TOKEN_HASH</code> and paste the fingerprint it printed.', 'Exécutez <code>node crear-clave.js</code> avec l\'adresse donnée par deploy, puis <code>npx wrangler secret put TOKEN_HASH</code> en collant l\'empreinte affichée.'],
    ['Ver la guía completa en GitHub', 'See the full guide on GitHub', 'Voir le guide complet sur GitHub'],
    ['Al final', 'Finally', 'Pour finir'],
    ['Aquí en Ajustes &gt; General &gt; Discord da clic en <b>Importar conexión</b> y elige <b>Documentos\\OpenCapture imagenes Discord.json</b>. Cuando diga "Conectado", borra ese archivo.', 'Here in Settings &gt; General &gt; Discord, click <b>Import connection</b> and choose <b>Documents\\OpenCapture imagenes Discord.json</b>. When it says "Connected", delete that file.', 'Ici, dans Paramètres &gt; Général &gt; Discord, cliquez sur <b>Importer la connexion</b> et choisissez <b>Documents\\OpenCapture imagenes Discord.json</b>. Quand il indique « Connecté », supprimez ce fichier.'],

    // Preset gallery and editor
    ['Preajustes', 'Presets', 'Préréglages'],
    ['Editar', 'Edit', 'Modifier'],
    ['Elegir', 'Choose', 'Choisir'],
    ['Usar', 'Use', 'Utiliser'],
    ['Seguir sin cambiar', 'Continue without changing', 'Continuer sans changer'],
    ['Nuevo preajuste', 'New preset', 'Nouveau préréglage'],
    ['Editar preajuste', 'Edit preset', 'Modifier le préréglage'],
    ['Cancelar (Esc)', 'Cancel (Esc)', 'Annuler (Échap)'],
    ['Nombre', 'Name', 'Nom'],
    ['Por ejemplo: Switch, Zelda, Noche', 'For example: Switch, Zelda, Night', 'Par exemple : Switch, Zelda, Nuit'],
    ['Usar imagen', 'Use image', 'Utiliser une image'],
    ['Quitar imagen', 'Remove image', 'Retirer l\'image'],
    ['O elige un ícono', 'Or choose an icon', 'Ou choisissez une icône'],
    ['Color de fondo', 'Background color', 'Couleur de fond'],
    ['Borrar', 'Delete', 'Supprimer'],
    ['Guardar colores actuales', 'Save current colors', 'Enregistrer les couleurs actuelles'],
    ['Guardar', 'Save', 'Enregistrer'],
    ['Para cambiar los colores de este preajuste, ajústalos en "Color y luz" y usa "Guardar colores actuales".', 'To change this preset\'s colors, adjust them in "Color and light" and use "Save current colors".', 'Pour changer les couleurs de ce préréglage, ajustez-les dans « Couleur et lumière » et utilisez « Enregistrer les couleurs actuelles ».'],
    ['Se guarda con el color y la luz que tienes ahora.', 'It\'s saved with your current color and light.', 'Il est enregistré avec la couleur et la lumière actuelles.'],
    ['No se pudo abrir esa imagen', 'Couldn\'t open that image', 'Impossible d\'ouvrir cette image'],
    ['Escribe un nombre', 'Type a name', 'Saisissez un nom'],
    ['Ya tienes un preajuste con ese nombre', 'You already have a preset with that name', 'Vous avez déjà un préréglage portant ce nom'],
    ['Se guardaron los colores actuales en este preajuste', 'Current colors saved to this preset', 'Les couleurs actuelles ont été enregistrées dans ce préréglage'],

    // Preset backup
    ['{n} preajustes exportados', '{n} presets exported', '{n} préréglages exportés'],
    ['El archivo no es de preajustes de OpenCapture', 'The file isn\'t an OpenCapture presets file', 'Ce fichier n\'est pas un fichier de préréglages OpenCapture'],
    ['El archivo no tiene preajustes', 'The file has no presets', 'Le fichier ne contient aucun préréglage'],
    ['{n} nuevos', '{n} new', '{n} nouveaux'],
    ['{n} actualizados', '{n} updated', '{n} mis à jour'],
    ['Preajustes importados: {list}', 'Presets imported: {list}', 'Préréglages importés : {list}'],
    ['Exportar preajustes', 'Export presets', 'Exporter les préréglages'],
    ['Importar preajustes', 'Import presets', 'Importer des préréglages'],
    ['Preajustes de OpenCapture', 'OpenCapture presets', 'Préréglages OpenCapture'],
    ['El archivo es demasiado grande', 'The file is too large', 'Le fichier est trop volumineux'],

    // Appearance (themes and own pictures)
    ['Apariencia', 'Appearance', 'Apparence'],
    ['Tema', 'Theme', 'Thème'],
    ['Temas', 'Themes', 'Thèmes'],
    ['Usar el mismo tema en mis apps', 'Use the same theme in my apps', 'Utiliser le même thème dans mes apps'],
    ['Cada app usa su propio tema.', 'Each app uses its own theme.', 'Chaque app utilise son propre thème.'],
    ['El tema que elijas aquí cambia también en OpenRack y OpenClips. El aspecto de OpenCapture no se puede compartir.', 'The theme you choose here also changes in OpenRack and OpenClips. The OpenCapture look can\'t be shared.', 'Le thème choisi ici change aussi dans OpenRack et OpenClips. L\'apparence d\'OpenCapture ne peut pas être partagée.'],
    ['Elige primero un tema: el aspecto de OpenCapture no existe en las otras apps', 'Choose a theme first: the OpenCapture look doesn\'t exist in the other apps', 'Choisissez d\'abord un thème : l\'apparence d\'OpenCapture n\'existe pas dans les autres apps'],
    ['Instalar tema', 'Install a theme', 'Installer un thème'],
    ['Abrir carpeta', 'Open folder', 'Ouvrir le dossier'],
    ['Tema instalado: {name}', 'Theme installed: {name}', 'Thème installé : {name}'],
    ['Ese archivo no es un tema válido', 'That file is not a valid theme', 'Ce fichier n\'est pas un thème valide'],
    ['Ese tema necesita una versión más nueva de OpenCapture', 'That theme needs a newer version of OpenCapture', 'Ce thème nécessite une version plus récente d\'OpenCapture'],
    ['Ese tema ya viene incluido en OpenCapture', 'That theme already comes with OpenCapture', 'Ce thème est déjà inclus dans OpenCapture'],
    ['No se pudo guardar el tema', 'Couldn\'t save the theme', 'Impossible d\'enregistrer le thème'],
    ['Tus imágenes', 'Your pictures', 'Vos images'],
    ['Van encima de cualquier tema, también en OpenRack y OpenClips. Aquí se ven en la galería y en la pantalla de espera, nunca sobre el juego.', 'They go over any theme, in OpenRack and OpenClips too. Here they show in the gallery and the waiting screen, never over the game.', 'Elles s\'ajoutent à n\'importe quel thème, aussi dans OpenRack et OpenClips. Ici, elles s\'affichent dans la galerie et l\'écran d\'attente, jamais sur le jeu.'],
    ['Tu fondo', 'Your background', 'Votre fond'],
    ['Tu personaje', 'Your character', 'Votre personnage'],
    ['Tu imagen para avisos', 'Your notice picture', 'Votre image pour les avis'],
    ['Cambiar', 'Change', 'Changer'],
    ['Quitar', 'Remove', 'Retirer'],
    ['Elegir imagen', 'Choose a picture', 'Choisir une image'],
    ['Imágenes', 'Pictures', 'Images'],
    ['Cubrir con el color del tema', 'Cover with the theme color', 'Couvrir avec la couleur du thème'],
    ['Desenfoque', 'Blur', 'Flou'],
    ['Lado', 'Side', 'Côté'],
    ['Izquierda', 'Left', 'Gauche'],
    ['Derecha', 'Right', 'Droite'],
    ['Tamaño', 'Size', 'Taille'],
    ['Opacidad', 'Opacity', 'Opacité'],
    ['No se pudo guardar la imagen', 'Couldn\'t save the picture', 'Impossible d\'enregistrer l\'image'],

    // Keyboard shortcuts
    ['Atajos de teclado', 'Keyboard shortcuts', 'Raccourcis clavier'],
    ['Pantalla completa', 'Full screen', 'Plein écran'],
    ['Salir de pantalla completa / cerrar paneles', 'Exit full screen / close panels', 'Quitter le plein écran / fermer les panneaux'],
    ['Silenciar', 'Mute', 'Couper le son'],
    ['Subir / bajar volumen', 'Volume up / down', 'Monter / baisser le volume'],
    ['Captura de pantalla', 'Screenshot', 'Capture d\'écran'],
    ['Guardar clip con OpenClips', 'Save clip with OpenClips', 'Enregistrer un clip avec OpenClips'],
    ['Iniciar / detener grabación', 'Start / stop recording', 'Démarrer / arrêter l\'enregistrement'],
    ['Nueva ventana para otra capturadora', 'New window for another capture card', 'Nouvelle fenêtre pour une autre carte d\'acquisition'],
    ['(mantener)', '(hold)', '(maintenir)'],
    ['Ver la imagen original, sin corrección de color', 'See the original picture, without color correction', 'Voir l\'image d\'origine, sans correction des couleurs'],
    ['Galería de preajustes (flechas, Enter para usar, E para editar)', 'Preset gallery (arrows, Enter to use, E to edit)', 'Galerie de préréglages (flèches, Entrée pour utiliser, E pour modifier)'],
    ['Esta ayuda', 'This help', 'Cette aide'],
  ];

  const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
  const DICT = { en: new Map(), fr: new Map() };
  for (const [es, en, fr] of ROWS) {
    DICT.en.set(norm(es), en);
    DICT.fr.set(norm(es), fr);
  }

  let lang = 'es';
  const missing = new Set();

  // The user's choice ('' = automatic) or else the system language. No match: English.
  function resolve(pref, system) {
    if (LANGS.includes(pref)) return pref;
    const sys = String(system || '').toLowerCase().slice(0, 2);
    return LANGS.includes(sys) ? sys : 'en';
  }
  function setLang(l) { lang = LANGS.includes(l) ? l : 'es'; }
  function getLang() { return lang; }

  function lookup(text) {
    if (lang === 'es') return null;
    const v = DICT[lang].get(norm(text));
    if (v === undefined && /[a-záéíóúñ]{3}/i.test(text)) missing.add(norm(text));
    return v === undefined ? null : v;
  }

  // Translates a Spanish text; {name} becomes vars.name.
  function t(text, vars) {
    let out = lookup(text);
    if (out === null) out = String(text);
    if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
    return out;
  }

  // Translates the loaded HTML: text nodes, titles, placeholders and data-i18n-html blocks.
  function translateDom(doc) {
    doc.documentElement.lang = lang;
    if (lang === 'es') return;
    for (const el of doc.querySelectorAll('[data-i18n-html]')) {
      const v = lookup(el.innerHTML);
      if (v !== null) el.innerHTML = v;
    }
    const skip = '.material-symbols-outlined, script, style, kbd, [data-i18n-html], [data-i18n-skip]';
    const walker = doc.createTreeWalker(doc.body, 4 /* NodeFilter.SHOW_TEXT */);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const n of nodes) {
      const raw = n.nodeValue;
      if (!raw.trim() || n.parentElement.closest(skip)) continue;
      const v = lookup(raw);
      if (v === null) continue;
      const lead = raw.match(/^\s*/)[0];
      const trail = raw.match(/\s*$/)[0];
      n.nodeValue = lead + v + trail;
    }
    for (const el of doc.querySelectorAll('[title], [placeholder], [aria-label]')) {
      for (const attr of ['title', 'placeholder', 'aria-label']) {
        const val = el.getAttribute(attr);
        if (!val) continue;
        const v = lookup(val);
        if (v !== null) el.setAttribute(attr, v);
      }
    }
  }

  const api = { LANGS, ROWS, resolve, setLang, getLang, t, translateDom, missing };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.I18N = api;
})(typeof window !== 'undefined' ? window : globalThis);
