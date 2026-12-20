# Préparer et projeter un culte avec MyProjector 0.5.0

Ouvrir **Agenda → Préparer le culte** avec l’icône de presse-papiers cochée. Le raccourci **Ctrl+K** (⌘K sous macOS) ouvre directement la recherche.

## Découvrir la bibliothèque

Ouvrir **Bibliothèque** avec **Alt+3**. L’accueil fonctionne hors ligne. Pour retrouver une rubrique, utiliser **Ctrl+F** et saisir par exemple « mobile » ou « voix ». Dans une collection, le même raccourci recherche parmi les contenus de cette collection.

Pour une première utilisation, ouvrir **Guide et raccourcis**. Les trois étapes permettent de chercher un chant, de contrôler l’agenda puis de revenir à la régie. Les touches de navigation sont réservées à la fenêtre ouverte. Le clavier ne fait donc pas avancer les diapositives pendant la consultation du guide.

![Accueil de la bibliothèque avec un agenda de démonstration](apercus/bibliotheque.png)

## Avant de partir

1. Ajouter les chants, passages et médias à l’agenda. La recherche utilise l’agenda et les bases favorites. Pour chaque catégorie sans favori, elle utilise la première base disponible. Les flèches haut et bas sélectionnent un résultat. Entrée l’ouvre en aperçu.
2. Pour préparer une louange, sélectionner un chant puis ouvrir **Louange**. Cliquer sur les strophes dans l’ordre voulu, autant de fois que nécessaire. Cliquer sur un numéro dans la séquence pour retirer cette occurrence. **Ajouter à l’agenda** crée une copie sous forme de texte libre.
3. Dans **Vérifier**, choisir **Voir les alertes** pour isoler les problèmes, puis **Revérifier** après correction. Cliquer sur une ligne pour ouvrir l’élément. Les vérifications portent sur les écrans détectés, les médias locaux, les contenus en ligne, les références de début et de fin et la longueur des diapos. L’alerte de longueur est une estimation. Tester les codecs et la lisibilité sur le projecteur avant la séance.
4. Utiliser **Exporter le culte portable** pour enregistrer un fichier `.myprojector`. Le sélecteur **Ouvrir un culte enregistré** reconnaît aussi ce format. Les fichiers JSON existants restent compatibles.

Le paquet contient les textes, les médias locaux de l’agenda, les vidéos extraites des présentations, les pistes associées déjà téléchargées et l’apparence initiale de chaque élément. Les réglages particuliers du poste de destination peuvent prendre le dessus. Les variantes de style par diapo, les voix et les versions parallèles de la Bible ne sont pas incluses. YouTube, les liens et les ressources web dans le Markdown restent dépendants du réseau.

La taille cumulée des médias est limitée à 8 Gio et 2 000 fichiers. L’import crée un dossier distinct sous `media` à chaque ouverture. Les médias restent sur le disque après retrait d’un élément de l’agenda. Leur suppression définitive est accessible dans la gestion du stockage.

## En cas de coupure

La fenêtre principale conserve l’agenda et propose une reprise pendant douze heures. L’opérateur décide quand relancer la projection. **Sauvegardes** conserve jusqu’à dix versions antérieures non vides dans le stockage local du navigateur intégré. Cette liste contient les références aux médias. Pour garder une copie des fichiers sur un autre poste, exporter le culte portable.

## Présentation

- **Mode PC modeste** désactive le flou du fond, les transitions de projection et le préchargement de l’image suivante sans écraser le thème.
- Le menu **Thèmes** propose sept modèles ajustables.
- **Ouvrir la sortie OBS** crée une fenêtre indépendante au format 16:9. Dans OBS, ajouter une capture de cette fenêtre et un filtre d’incrustation chromatique vert (`#00ff00`). Les paroles et versets occupent le bas de l’image. L’écran d’accueil, le masquage, le noir et le blanc retirent le texte. La sortie peut servir seule, même sans projecteur.
- Le sélecteur de langue de la préparation modifie aussi l’accueil et la navigation de la bibliothèque, les trois étapes du guide et les alertes de vérification. Le reste de l’interface conserve les libellés français.

## Télécommande

Activer la télécommande depuis la bibliothèque. Scanner le QR de l’adresse correspondant au réseau du téléphone, puis entrer le code à six chiffres et toucher **Demander l’accès**. Comparer les huit caractères affichés sur le téléphone à ceux de la demande sur le PC avant de choisir un rôle. Le code secret ne figure pas dans le QR.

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
