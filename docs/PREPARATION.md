# Préparer et projeter un culte avec MyProjector

Ouvrir **Agenda → Préparer le culte** avec l’icône de presse-papiers cochée. Le raccourci **Ctrl+K** (⌘K sous macOS) ouvre directement la recherche.

## Découvrir la bibliothèque

Ouvrir **Bibliothèque** avec **Alt+3**. L’accueil fonctionne hors ligne. Pour retrouver une rubrique, utiliser **Ctrl+F** et saisir par exemple « mobile » ou « voix ». Dans une collection, le même raccourci recherche parmi les contenus de cette collection.

Pour une première utilisation, ouvrir **Guide et raccourcis**. Les trois étapes permettent de chercher un chant, de contrôler l’agenda puis de revenir à la régie. Les touches de navigation sont réservées à la fenêtre ouverte. Le clavier ne fait donc pas avancer les diapositives pendant la consultation du guide.

![Accueil de la bibliothèque avec un agenda de démonstration](apercus/bibliotheque.png)

## Avant de partir

1. Ajouter les chants, passages et médias à l’agenda. La recherche utilise l’agenda et les bases favorites. Pour chaque catégorie sans favori, elle utilise la première base disponible. Les flèches haut et bas sélectionnent un résultat. Entrée l’ouvre en aperçu.
2. Pour préparer une louange, sélectionner un chant puis ouvrir **Louange**. Cliquer sur les strophes dans l’ordre voulu, autant de fois que nécessaire. Cliquer sur un numéro dans la séquence pour retirer cette occurrence. **Ajouter à l’agenda** crée une copie sous forme de texte libre avec le playback du cantique quand il existe.
3. Dans **Vérifier**, choisir **Voir les alertes** pour isoler les problèmes, puis **Revérifier** après correction. Cliquer sur une ligne pour ouvrir l’élément. Les vérifications portent sur les écrans détectés, les médias locaux, les contenus en ligne, les références de début et de fin et la longueur des diapos. L’alerte de longueur est une estimation. Tester les codecs et la lisibilité sur le projecteur avant la séance.
4. Utiliser **Exporter le culte portable** pour enregistrer un fichier `.myprojector`. Le sélecteur **Ouvrir un culte enregistré** reconnaît aussi ce format. Les fichiers JSON existants restent compatibles.

Le paquet contient les textes, les médias locaux de l’agenda, les vidéos extraites des présentations, les pistes associées déjà téléchargées et l’apparence initiale de chaque élément. Les réglages particuliers du poste de destination peuvent prendre le dessus. Les variantes de style par diapo, les voix et les versions parallèles de la Bible ne sont pas incluses. Les vidéos YouTube ajoutées en ligne, les liens et les ressources web dans le Markdown restent dépendants du réseau.

La taille cumulée des médias est limitée à 8 Gio et 2 000 fichiers. L’import crée un dossier distinct sous `media` à chaque ouverture. Les médias restent sur le disque après retrait d’un élément de l’agenda. Leur suppression définitive est accessible dans la gestion du stockage.

## Vidéos de l’agenda

Dans **Agenda → + → YouTube**, collez un lien ou cherchez par titre. Choisissez **Ajouter en ligne** pour diffuser depuis Internet ou **Télécharger hors ligne** pour une vidéo dont le téléchargement est autorisé. La flèche de téléchargement d’une vidéo en ligne remplace cette entrée dans l’agenda. Pour vérifier le son et l’image avant le culte, sélectionnez ensuite la vidéo locale et lancez son aperçu.

Le bouton **Installer** télécharge la version stable officielle de yt-dlp adaptée au poste. L’application compare la taille et l’empreinte SHA-256 avec celles publiées sur GitHub avant activation. Cette copie privée reste indépendante de la commande du système. **Vérifier** recherche une nouvelle version sur demande. Utilisez **Mettre à jour** ou **Réinstaller** si le fichier a été endommagé. La recherche et le téléchargement utilisent uniquement cette copie. Selon le format, prévoyez aussi FFmpeg et un moteur JavaScript (Deno ou Node.js récent). La vidéo doit être disponible en MP4 H.264 avec son AAC, jusqu’à 720p et 500 Mo. Certains contenus refusent la lecture intégrée ou le téléchargement. Pour les sites web, utilisez HTTPS. Une page qui interdit l’intégration est présentée sous forme d’adresse.

**Garder une copie** enregistre le MP4 à l’endroit choisi. Lors du retrait de la dernière occurrence ou du vidage de l’agenda, vous pouvez encore choisir **Garder une copie et retirer**. Annuler la sélection du fichier conserve l’élément. **Effacer** supprime la vidéo temporaire. Les médias importés et les copies personnelles restent sur le disque. Si vous remplacez l’agenda en ouvrant un autre culte, vérifiez les fichiers inutilisés dans la gestion du stockage.

Les sauvegardes JSON et l’historique retiennent le lien YouTube d’origine. Pour transférer la vidéo hors ligne avec le culte, utilisez le format portable.

## Personnaliser un modèle

Dans **Thèmes**, appliquez un modèle puis ajustez le fond, le texte et les transitions dans la barre d’apparence. Rouvrez **Thèmes**, cliquez sur **Modifier** sous le modèle puis **Mettre à jour**. Le modèle garde son nom. **Réinitialiser** puis **Confirmer** rétablit le modèle fourni. Les diapositives déjà préparées conservent leurs réglages.

## En cas de coupure

La fenêtre principale conserve l’agenda et propose une reprise pendant douze heures. L’opérateur décide quand relancer la projection. **Sauvegardes** conserve jusqu’à dix versions antérieures non vides dans le stockage local du navigateur intégré. Cette liste contient les références aux médias. Pour garder une copie des fichiers sur un autre poste, exporter le culte portable.

## Présentation

- **Mode PC modeste** désactive le flou du fond, les transitions de projection et le préchargement de l’image suivante sans écraser le thème.
- Le menu **Thèmes** propose sept modèles ajustables.
- **Ouvrir la sortie OBS** crée une fenêtre indépendante au format 16:9. Dans OBS, ajouter une capture de cette fenêtre et un filtre d’incrustation chromatique vert (`#00ff00`). Les paroles et versets occupent le bas de l’image. L’écran d’accueil, le masquage, le noir et le blanc retirent le texte. La sortie peut servir seule, même sans projecteur.
- Le sélecteur de langue de la préparation modifie aussi l’accueil et la navigation de la bibliothèque, les trois étapes du guide et les alertes de vérification. Le reste de l’interface conserve les libellés français.

## Préparer un sermon dans Adventools

[Exemple en malagasy à ouvrir dans MyProjector](sermon-finoana.json)

1. Dans **Notes**, ouvrez une note texte ou créez une note **Sermon MyProjector**. Le modèle propose un exemple en malagasy. Remplacez aussi le titre, visible dans l’agenda.
2. Séparez les écrans par une ligne vide. Commencez chaque ligne personnelle par `//`. Les pièces jointes restent sur le téléphone.
3. Dans **⋯ → MyProjector**, parcourez les diapositives et retirez celles à garder privées. Seuls le titre et les écrans retenus sont copiés. Cette copie est indépendante de la note et de son verrouillage.
4. **Ajouter au programme** conserve le sermon dans Adventools avec les annonces. Choisissez **Envoyer ce sermon seul** ou **Transférer au PC** pour tout le programme. Une fois la connexion autorisée, confirmez l’envoi puis cliquez sur **Ajouter à l’agenda** dans la régie.
5. Sans réseau ou au-delà de 7 500 caractères, choisissez **Partager le fichier avec la régie** dans l’aperçu. Sur le PC, ouvrez le fichier JSON via **Agenda → Ouvrir un culte enregistré**. Vérifiez que le dialogue propose bien un ajout avant de confirmer. Les anciennes versions peuvent proposer de remplacer le programme.

Sélectionnez le sermon dans l’agenda, puis **Projeter**. Les boutons **Précédent** et **Suivant** changent de diapositive dans le même élément. Les flèches et la télécommande restent disponibles.

## Télécommande

Activer la télécommande depuis la bibliothèque. Scanner le QR de l’adresse correspondant au réseau du téléphone, puis entrer le code de session (deux mots bibliques et trois chiffres) et toucher **Demander l’accès**. Comparer les huit caractères affichés sur le téléphone à ceux de la demande sur le PC avant de choisir un rôle. Le code secret ne figure pas dans le QR.

### Connecter plusieurs téléphones

1. Connectez le PC et les téléphones au même Wi-Fi privé. Inutile de créer un point d’accès si les appareils communiquent déjà. Évitez les réseaux invités qui isolent les appareils.
2. Dans **Bibliothèque → Télécommande**, choisissez **Adventools** pour préremplir l’adresse du PC ou **Navigateur** pour ouvrir les commandes sans installer l’application. Si le téléphone ne reconnaît pas le QR, recopiez l’adresse dans **Adventools → Outils → MyProjector → Télécommande**.
3. Chaque personne utilise le même code de session. Comparez chaque identifiant séparément avant d’autoriser son rôle.
4. Pour transférer une préparation, choisissez **Prédicateur** ou **Opérateur**. Dans Adventools, touchez **Envoyer mon programme** et confirmez. Sur le PC, revenez à la régie puis cliquez sur **Ajouter à l’agenda**.

Si aucune demande n’arrive, actualisez l’adresse du PC. Sous Windows, autorisez MyProjector sur les réseaux privés dans **Sécurité Windows → Pare-feu et protection réseau → Autoriser une application à travers le pare-feu**. Sous Linux avec UFW, ouvrez **Aucune demande reçue ? Pare-feu Linux** sous la bonne adresse du PC. Saisissez l’adresse Wi-Fi du téléphone et confirmez dans la fenêtre système. Répétez uniquement pour les téléphones bloqués. La règle TCP 11224 reste liée aux deux adresses et à l’interface, même après la séance. Utilisez **Retirer la règle** avant de changer de réseau ou si l’autorisation est temporaire. Une adresse peut être réattribuée.

| Rôle | Actions |
| --- | --- |
| Lecture seule | Consulter l’agenda, le texte courant et le texte suivant |
| Prédicateur | Lecture et navigation précédente ou suivante |
| Opérateur | Toutes les commandes et projection directe d’un élément de l’agenda |
| Bloqué | Aucun accès aux contenus et commandes |

Le téléphone affiche uniquement les commandes du rôle attribué. [Aperçu du téléphone en mode opérateur](apercus/telecommande.png). Recharger la page crée une nouvelle demande. Une désactivation réinitialise la liste et le code. Couper le service après le culte.

Par défaut, le serveur fonctionne en HTTP sur le port 11224. Utiliser uniquement un réseau privé de confiance. Pour HTTPS, définir les variables d’environnement **avant de lancer l’application**.

| Variable | Fichier |
| --- | --- |
| `MYPROJECTOR_TLS_CERT` | Chaîne de certificats PEM valide pour l’adresse utilisée et reconnue par le téléphone |
| `MYPROJECTOR_TLS_KEY` | Clé privée PEM correspondante, lisible uniquement par le compte de l’opérateur |

Conserver la clé hors des dossiers de médias. Si la configuration est incomplète ou illisible, l’activation échoue. Vérifier la présence de `https://` sur l’adresse et la validité du certificat sur le téléphone.
