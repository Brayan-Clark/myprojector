# Journal des modifications

## 0.6.7 — Connexion d’Adventools au partage Wi-Fi Linux

- Mise à jour de sécurité des dépendances Rust zbus et zvariant. La version 0.6.6 est restée en test interne.
- Le point d’accès temporaire Linux utilise WPA2 avec chiffrement AES pour améliorer la connexion des téléphones Android.
- Dans **Bibliothèque → Télécommande**, l’adresse du partage apparaît en premier avec son QR. Si Android signale une absence d’Internet, choisissez de rester connecté.
- Si UFW bloque les demandes, **Autoriser le partage dans UFW** permet de créer une règle limitée au réseau du partage, à son interface et au port TCP 11224 du PC. La règle persiste et peut être retirée depuis le même panneau. Chaque téléphone doit toujours être validé individuellement.
- La régie signale si le partage est interrompu depuis Linux. Consultez le [guide du partage Wi-Fi](https://github.com/Brayan-Clark/myprojector/blob/v0.6.7/docs/EVENEMENTS.md#créer-un-wi-fi-local-sous-linux).

## 0.6.5 — Préparation en équipe et régie à distance

- Avec Adventools 1.3.17, sélectionnez l’envoi à relire avant son ajout à l’agenda. La régie conserve les 20 derniers envois en attente sur le PC.
- Dans **Bibliothèque → Télécommande**, adressez une consigne à un prédicateur ou à un opérateur et proposez-lui une copie des textes de l’agenda sans les fichiers ni les notes de régie.
- Activez au besoin le mode Tailscale avant la séance, sur un réseau privé déjà configuré. Le code et l’autorisation individuelle restent nécessaires. Consultez le [guide de connexion](https://github.com/Brayan-Clark/myprojector/blob/v0.6.5/docs/EVENEMENTS.md).
- Ajoutez une pause de dix minutes au programme de conférence. Dans **Diagnostic**, surveillez la charge du PC, les conversions FFmpeg et les vidéos les plus lourdes.
- La reprise vérifie les indices de page et de diapositive. Si l’agenda enregistré est illisible, MyProjector essaie de récupérer la copie précédente sans lancer la projection.

## 0.6.4 — Charge CPU et présentation des sermons

- MyProjector traite les médias importés un par un et arrête sa conversion FFmpeg à la fermeture. Sous Linux, la conversion s’arrête également si MyProjector quitte brutalement.
- Au démarrage, la bibliothèque n’est plus analysée automatiquement et la recherche des caméras attend leur activation. Le bouton **Optimiser** reste disponible.
- Depuis Adventools 1.3.16, envoyez un sermon depuis **Notes** ou partagez son fichier JSON. Le sermon occupe une seule ligne et peut être ajouté sans remplacer l’agenda.
- Les textes disposent de boutons **Projeter**, **Précédent** et **Suivant** avec un indicateur de progression. Consultez le [guide et le modèle en malagasy](https://github.com/Brayan-Clark/myprojector/blob/v0.6.4/docs/PREPARATION.md).

## 0.6.3 — Connexion des téléphones et transfert du programme

- Dans **Bibliothèque → Télécommande**, choisissez le QR pour Adventools 1.3.15 ou pour le navigateur. Chaque personne saisit le code de session et reçoit son rôle sur le PC.
- Si aucune demande n’arrive, consultez l’aide Windows ou gérez une autorisation individuelle sous Linux avec UFW et une confirmation graphique.
- Après un envoi depuis Adventools, revenez à la régie et cliquez sur **Ajouter à l’agenda**. Le programme reçu est visible avant l’ajout.
- La télécommande Adventools distingue le passage au prochain élément de l’agenda du passage à la diapositive suivante. Voir le [guide de connexion](docs/PREPARATION.md#télécommande).

## 0.6.2 — Missions, déroulé du sabbat et télécommande

- Correction du contrôle de taille qui pouvait supprimer un fichier missionnaire complet. La progression est visible sous la publication. L’AppImage utilise aussi les certificats du système.
- Le déroulé du sabbat tient dans un seul élément modifiable. Cliquez sur une ligne pour projeter son titre. Les notes de régie restent privées.
- La fenêtre de projection prépare la lecture vidéo avant d’afficher le fond sous Linux. Les transitions évitent de relancer une vidéo sortante.
- Un QR facilite la connexion au Wi-Fi temporaire. Le code de session comporte deux mots bibliques et trois chiffres. Autorisez chaque téléphone sur le PC.
- Pour piloter la projection directement dans Adventools, installez la version 1.3.14 puis ouvrez **Outils → MyProjector → Télécommande**. Voir le [guide de préparation](docs/EVENEMENTS.md).

## 0.6.1 — Corrections de projection et préparation des conférences

- Retrouvez les playbacks des cantiques, les repères de synchronisation et les images des thèmes.
- Préparez un culte malgache ou une conférence, importez un PowerPoint avec LibreOffice et projetez les pages fixes hors ligne.
- Consultez les publications Adventech en priorité en malagasy, puis en français ou en anglais. Les grands catalogues s’affichent progressivement.
- Recevez un programme depuis Adventools et validez les textes avant projection.
- Sauvegardez la bibliothèque ou copiez-la vers un autre disque. Les originaux sont conservés, sans synchronisation automatique.
- Mise à jour du traitement HTML et limitation des téléchargements. Voir le [guide des événements](docs/EVENEMENTS.md).

## 0.6.0 — Vidéos hors ligne et modèles personnalisables

- Dans **Agenda → + → YouTube**, installez et mettez à jour la copie privée de yt-dlp depuis GitHub. Le téléchargement vérifie la taille et l’empreinte SHA-256. La commande du système reste inchangée.
- Recherchez une vidéo ou collez son lien. Téléchargez les contenus autorisés avant la projection, puis gardez une copie ou effacez le fichier temporaire au retrait de l’agenda. Les liens web non intégrables sont signalés avant projection.
- Les sept thèmes fournis sont modifiables et réinitialisables sans doublon.
- Les catégories de l’École du sabbat suivent le classement par trimestre. « Boky Mivelatra » rejoint « Lesona Zatovo ». Mofon’aina propose uniquement les trimestres.
- Le diagnostic teste la lecture d’un extrait H.264 directement dans le lecteur.

## 0.5.0 — Préparation et projection

- La bibliothèque propose un accueil hors ligne, la recherche de rubriques et un guide de première projection. Le menu Thèmes montre les fonds et les polices avant application. Sur téléphone, seules les commandes autorisées sont affichées.
- **Agenda → Préparer le culte** regroupe la recherche (Ctrl+K), le contrôle des médias et passages, les arrangements de louange et dix sauvegardes locales.
- Le format portable `.myprojector` permet de transférer le programme avec ses fichiers locaux. Les agendas JSON restent lisibles.
- Les listes de chants affichent uniquement les lignes proches de la zone visible. La recherche biblique conserve en mémoire la dernière traduction normalisée.
- Les fenêtres de projection et de retour ne modifient plus l’état de reprise. La caméra attend une activation explicite. Le mode PC modeste réduit les effets graphiques.
- Sept modèles de thèmes et une sortie de texte sur fond vert pour OBS sont disponibles. La navigation principale de gauche et les commandes de préparation sont proposées en français, malgache et anglais.
- La télécommande demande une validation par téléphone avec choix du rôle. Le QR contient uniquement l’adresse. HTTPS est configurable avec un certificat et une clé PEM. Sans configuration, la télécommande utilise HTTP sur réseau privé.
- Voir le [guide de préparation](docs/PREPARATION.md) pour les limites de l’export, les réglages et la reprise.

## 0.4.0

### Lecture et projection

- Dans **Bibliothèque → Voix**, explorez les modèles Piper, MMS et MG-Voca. Le catalogue recherche les nouveautés à l’ouverture, au plus une fois par jour si la connexion fonctionne. Seules les voix choisies sont téléchargées.
- À côté de **Lire**, choisissez une voix et mémorisez-la par contenu, livre, recueil, traduction ou langue. Le mode automatique estime la langue du texte.
- **Alt + V** lit la diapo projetée ou arrête la lecture. **Alt + Maj + V** continue jusqu’à la fin du chapitre ou du contenu. Le menu permet aussi de lire un livre biblique entier et fait défiler la projection avec la voix.
- Les listes déroulantes utilisent les couleurs du thème sombre.

### Télécommande

- **Bibliothèque → Télécommande** permet de créer un réseau Wi-Fi temporaire sur les PC compatibles Windows et Linux, même sans routeur. Le démarrage peut interrompre la connexion Wi-Fi en cours.
- Le code de télécommande est renouvelé à chaque activation. Il ne figure plus dans les adresses ni les journaux. Après dix codes incorrects en une minute, l’accès est temporairement suspendu. Rechargez la page du téléphone après la mise à jour.
- Les adresses IPv4 sont affichées sur Windows, Linux et macOS. Le service reste en HTTP et doit être utilisé sur un réseau de confiance.

### Maintenance

- Mise à jour des dépendances, retrait de permissions inutilisées et réduction des lectures disque pendant la synthèse d’un chapitre.

## 0.3.0

### Lecture à voix haute

- **Bouton « Lire »** sur l'aperçu de projection : la diapo affichée (verset,
  strophe, annonce, texte) est lue sur les haut-parleurs de ce poste, donc la
  sono de l'église s'il y est branché. Un second appui arrête. Jamais de
  lecture sans un clic de l'opérateur.
- **Une vraie voix malgache** (MG-Voca), au choix **Vehivavy** (femme) ou
  **Lehilahy** (homme) : les nombres, les dates et les heures sont dits en
  malgache. Le texte malgache est reconnu tout seul ; les autres langues sont
  lues par la voix du système quand il en propose une.
- **Bibliothèque → Voix** : télécharger la voix (une seule fois : le moteur,
  13 Mo sous Linux, puis la voix, 21 Mo), l'écouter, choisir la voix et la
  vitesse, la supprimer. Rien n'est téléchargé sans un clic ; tout fonctionne
  ensuite sans Internet.

### Technique

- Synthèse côté Rust avec la version officielle d'ONNX Runtime, chargée
  dynamiquement et téléchargée avec la voix (empreinte SHA-256 vérifiée).
  Mesuré sur un Celeron N4020 : 2,1 s de calcul pour 8,4 s de voix. Le
  WebAssembly dans la webview a été écarté : sous WebKitGTK, sur un processeur
  sans AVX, il ne démarrait pas.
- Traitement du texte malgache transposé de mg-voca (Apache 2.0), vérifié
  identique à l'original (même empreinte, mêmes jetons).

## 0.2.0

### ⚠ À lire avant de mettre à jour

**Le rendu des vidéos n'est plus imposé en logiciel.** Jusqu'ici l'application
forçait `WEBKIT_DISABLE_COMPOSITING_MODE` et `WEBKIT_DISABLE_DMABUF_RENDERER`
sur toutes les machines, pour corriger une fenêtre noire sur certaines d'entre
elles. Le prix n'avait pas été mesuré : chaque image de vidéo était calculée
par le processeur. Sur un petit poste (Celeron deux cœurs), la projection
saccadait et l'audio hachait avec elle, alors que la machine savait décoder en
matériel.

Le mode se choisit désormais dans **Bibliothèque → Diagnostic → Rendu des
vidéos** : `Accélérée` (nouveau défaut), `Compatibilité`, `Logicielle`.

**Si la fenêtre reste noire après la mise à jour, il suffit de relancer
l'application** : elle redescend d'un cran toute seule et affiche pourquoi. Le
réglage reste modifiable à la main, et une variable d'environnement posée dans
un terminal garde la priorité.

### Fluidité audio et vidéo

- Mode de rendu choisissable, décodage matériel VA-API privilégié, et repli
  automatique si un démarrage n'affiche rien.
- Les écoutes en ligne ne téléchargent plus tout le fichier avant le premier
  son : un relais local sert la piste par tranches, avec gestion des en-têtes
  `Range`. Le départ est immédiat au lieu d'attendre 3 à 15 Mo.
- L'optimisation ffmpeg en arrière-plan ne tourne plus sur les machines de
  moins de quatre cœurs : `nice` ne suffisait pas à l'empêcher de voler le
  processeur à la lecture.
- Moins de travail inutile pendant la lecture : la position audio n'est plus
  suivie quand la barre de progression n'est pas affichée.
- Le port du serveur média peut basculer : tous ses ports de repli sont
  désormais autorisés par la CSP. Les médias locaux restaient invisibles quand
  le port 11223 était occupé.

### Transitions

- Le fondu n'est plus un fondu croisé : les deux textes s'affichaient
  simultanément au milieu de la transition, ce qui dédoublait les couplets et
  faisait clignoter le fond. Les phases sont décalées.
- Courbes distinctes à l'entrée et à la sortie, déplacements en `translate3d`
  pour passer par le compositeur, et `prefers-reduced-motion` respecté.
- L'ancien fondu croisé reste disponible comme choix explicite
  (« Fondu croisé »), utile sur une image ou une vidéo.

### École du Sabbat (nouveau)

- Leçons du trimestre dans **95 langues**, lues depuis l'API amont : rien n'est
  codé en dur, ni les langues, ni les classes — elles diffèrent d'une langue à
  l'autre et l'amont en ajoute.
- Trimestres, leçons et jours, avec la semaine en cours mise en avant.
- Chaque jour s'ajoute à l'agenda comme texte projetable, découpé en diapos.
  Un aperçu montre le découpage réel avant le culte.
- Cache local : hors ligne, ce qui a été consulté reste lisible.

### Mofon'aina

- Les champs du livret sont affichés : source de la citation, jour de la
  semaine, plan de lecture biblique (« Diabe »), lecture du livre
  (« Velomin'ny teniny ») et coucher du soleil. Ils sont intermittents, chaque
  ligne est donc conditionnelle.
- Les **abréviations** publiées avec chaque trimestre sont enfin consultables.
- Le manifeste des trimestres est lu : titre réel, vraies dates, nombre de
  méditations et poids.

### Préparation du culte

- **Le culte devient un document** : format versionné avec titre, notes et
  horodatage. Les anciens fichiers (un tableau JSON nu) sont toujours lus et
  convertis. Une version plus récente est refusée explicitement au lieu d'être
  lue à moitié.
- Ouvrir un culte demande confirmation quand l'agenda en cours n'est pas vide,
  et le bouton « vider » aussi — il effaçait tout d'un seul clic.
- Les échecs d'enregistrement et d'ouverture sont **affichés**. Ils
  n'allaient jusqu'ici que dans une console inaccessible : « rien ne se
  passe » était le seul retour.
- **Sept déroulés de culte documentés** : les ordres long et court du Manuel
  d'Église 2022 (repris mot pour mot), École du Sabbat, culte des jeunes,
  réunion de prière, accueil du sabbat, Sainte Cène. Chacun affiche sa source,
  son déroulé minuté, et peut être dupliqué, adapté ou remplacé par le vôtre.
- **« Préparer le sabbat »** réunit en un geste la leçon de la semaine, la
  méditation du jour et le déroulé du culte. Ce qui manque est annoncé plutôt
  que livré en silence.

### Bibliothèque

- Rail regroupé en trois familles au lieu d'une liste de douze entrées,
  en-tête retravaillée, intention de chaque section énoncée.
- Recherche contextuelle (`Ctrl+F`), `Échap` pour fermer.
- Cartes, squelettes de chargement et en-têtes unifiés : trois sections
  redessinaient chacune les leurs.

### Démarrage et fiabilité

- Le JavaScript initial passe de **1 442 Ko à 560 Ko** : pdf.js, KaTeX et la
  bibliothèque sont chargés séparément. Les visionneuses sont préchargées au
  repos, jamais au moment de projeter.
- **Reprise après incident** : la position réellement projetée est conservée et
  proposée au redémarrage. Elle n'est jamais rétablie d'office — cela
  enverrait du contenu à l'écran de la salle sans qu'on l'ait demandé.
- Un agenda illisible dans le stockage local ne bloque plus le démarrage.
- Les identifiants d'éléments ne peuvent plus entrer en collision lors d'un
  ajout en lot.

### Corrections

- La source d'une méditation Mofon'aina partait seule sur une diapo au lieu de
  terminer la précédente.
- La sélection automatique du trimestre de l'École du Sabbat prenait le livre
  compagnon (« Boky Mivelatra ») au lieu de la leçon principale.
- Le résolveur de références bibliques est désormais couvert par des tests, y
  compris les livres dont le nom commence par un chiffre.

### Pour les développeurs

- **255 tests** (`npm test`) sur les modules purs, exécutés en CI avant la
  construction et bloquant la publication.
- Le domaine est typé : `PlaylistItem` en union discriminée, et des prédicats
  qui testent une intention plutôt qu'une liste de chaînes.
- Nouvelle documentation : [docs/CULTE.md](docs/CULTE.md).

---

## 0.1.1

Vidéos des présentations PowerPoint, et une seule instance à la fois.

## 0.1.0

Polices hors ligne, recherche biblique plein texte, écran retour et refonte de
la barre d'outils.
